"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { AuthError, CredentialsSignin } from "next-auth";
import { platformSignIn, platformSignOut, updatePlatformSession } from "@/lib/auth/platform-auth";
import { sessionProof } from "@/lib/auth/session-proof";
import { rateLimit } from "@/lib/rate-limit";
import { platformAction } from "@/lib/auth/actions";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { isProvisionerConfigured, withPlatform, withProvisioner } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { OPERATOR_PASSWORD_MIN } from "@/lib/auth/passwords";
import {
  checkbox,
  clinicCodeField,
  emailField,
  idField,
  nameField,
  optionalEmail,
  optionalId,
  optionalPhone,
  optionalText,
  passwordChangeSchema,
  requiredText,
  stringList,
  timezoneField,
} from "@/lib/validation";
import { onboardClinic, rescueClinicAdmin } from "./onboarding.service";
import { beginOperatorMfaSetup, finishOperatorMfaSetup, newOperatorRecoveryCodes, resetOperatorMfa, turnOffOperatorMfa } from "./operator-mfa.service";
import { confirmOperatorEmailCode, sendOperatorEmailCode } from "./operator-email.service";
import { setClinicPlan, setClinicStatus, updateClinicContact } from "./clinics.service";
import { createPlan, updatePlan } from "./plans.service";
import { setClinicSeatLimits, type ClinicSeatInput, type PlanSeatLimits } from "./seats.service";
import { MAX_SEATS, roleName, SEAT_ROLE_KEYS } from "@/lib/access/seats";
import type { SystemRoleKey } from "@/lib/access/roles";
import {
  changeOperatorPassword,
  createOperator,
  resetOperatorPassword,
  updateOperator,
} from "./operators.service";

const PROVISIONER_OFF =
  "Clinic onboarding and admin rescue are switched off: PROVISIONER_DATABASE_URL is not configured on this server.";

// ---------------------------------------------------------------------------
// Sign in / out
// ---------------------------------------------------------------------------

const signInSchema = z.object({
  email: z.string().trim().min(1, "Enter your email"),
  password: z.string().min(1, "Enter your password"),
  // Without these the two-step code never reached Auth.js, so an operator with
  // two-step on could not sign in.
  code: z.string().trim().max(20).optional(),
  remember: z.literal("on").optional(),
});

export async function operatorSignInAction(formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail("Enter your email and password.");

  try {
    await platformSignIn("operator", { ...parsed.data, redirect: false });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      if (error.code === "mfa_required") return fail("Enter the 6-digit code from your authenticator app.", { code: "Enter the 6-digit code from your authenticator app." });
      if (error.code === "mfa_invalid") return fail("That code is not right. Enter the newest code, or one of your recovery codes.", { code: "That code is not right." });
      if (error.code === "rate_limited") return fail("Too many attempts. Wait 15 minutes and try again.");
      if (error.code === "account_disabled") return fail("This operator account is disabled.");
      return fail("Incorrect email or password.");
    }
    if (error instanceof AuthError) return fail("Incorrect email or password.");
    throw error;
  }
  return ok();
}

export async function operatorSignOutAction() {
  await platformSignOut({ redirect: false });
  redirect("/platform/login");
}

export const changeOperatorPasswordAction = platformAction(
  {
    name: "platform.changeOwnPassword",
    schema: passwordChangeSchema(OPERATOR_PASSWORD_MIN),
    allowPendingPasswordChange: true,
  },
  async ({ operator, db, audit }, input) => {
    // Counted outside the transaction: a wrong password rolls that back.
    const { allowed } = await withPlatform((conn) => rateLimit(conn, `password-change:operator:${operator.id}`, { limit: 5, windowMs: 15 * 60_000 }));
    if (!allowed) throw new AppError("Too many attempts. Wait 15 minutes and try again.");
    const sessionVersion = await db((d) =>
      changeOperatorPassword(d, { id: operator.id, currentPassword: input.currentPassword, newPassword: input.newPassword }),
    );
    await db((d) => audit(d, { action: "OPERATOR_PASSWORD_CHANGED", targetType: "operator", targetId: operator.id }));
    // Other sessions end; this one continues on the new version.
    await updatePlatformSession({ sv: sessionVersion, proof: sessionProof(process.env.PLATFORM_AUTH_SECRET, operator.id, sessionVersion) });
  },
);

// ---------------------------------------------------------------------------
// Clinics
// ---------------------------------------------------------------------------

const onboardSchema = z.object({
  name: requiredText(200, "Clinic name"),
  code: clinicCodeField,
  planId: optionalId,
  timezone: timezoneField,
  contactName: optionalText(200),
  contactEmail: optionalEmail,
  contactPhone: optionalPhone,
  adminFirstName: nameField,
  adminLastName: nameField,
  adminEmail: emailField,
});

export const onboardClinicAction = platformAction(
  { name: "platform.onboardClinic", schema: onboardSchema },
  async ({ operator, meta }, input) => {
    if (!isProvisionerConfigured()) throw new AppError(PROVISIONER_OFF);
    return withProvisioner((tx) =>
      onboardClinic(
        tx,
        {
          name: input.name,
          code: input.code,
          planId: input.planId,
          timezone: input.timezone,
          contactName: input.contactName,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          admin: { firstName: input.adminFirstName, lastName: input.adminLastName, email: input.adminEmail },
        },
        operator.id,
        meta,
      ),
    );
  },
);

export const setClinicStatusAction = platformAction(
  {
    name: "platform.setClinicStatus",
    schema: z.object({
      clinicId: idField,
      status: z.enum(["active", "suspended"]),
      reason: optionalText(500),
    }),
  },
  async ({ db, audit }, input) => {
    if (input.status === "suspended" && !input.reason) {
      throw new AppError("Give a reason for the suspension; it is recorded in the audit trail.");
    }
    await db(async (d) => {
      const clinic = await setClinicStatus(d, input);
      await audit(d, {
        action: input.status === "suspended" ? "CLINIC_SUSPENDED" : "CLINIC_RESTORED",
        targetType: "clinic",
        targetId: clinic.id,
        details: { code: clinic.code, reason: input.reason },
      });
    });
  },
);

export const setClinicPlanAction = platformAction(
  { name: "platform.setClinicPlan", schema: z.object({ clinicId: idField, planId: optionalId }) },
  async ({ db, audit }, input) => {
    await db(async (d) => {
      await setClinicPlan(d, input);
      await audit(d, {
        action: "CLINIC_PLAN_CHANGED",
        targetType: "clinic",
        targetId: input.clinicId,
        details: { planId: input.planId },
      });
    });
  },
);

export const updateClinicContactAction = platformAction(
  {
    name: "platform.updateClinicContact",
    schema: z.object({
      clinicId: idField,
      name: requiredText(200, "Clinic name"),
      contactName: optionalText(200),
      contactEmail: optionalEmail,
      contactPhone: optionalPhone,
    }),
  },
  async ({ db, audit }, input) => {
    await db(async (d) => {
      await updateClinicContact(d, input);
      await audit(d, { action: "CLINIC_UPDATED", targetType: "clinic", targetId: input.clinicId });
    });
  },
);

export const rescueClinicAdminAction = platformAction(
  {
    name: "platform.rescueClinicAdmin",
    role: "platform_admin",
    schema: z.object({ clinicId: idField, userId: idField }),
  },
  async ({ operator, meta }, input) => {
    if (!isProvisionerConfigured()) throw new AppError(PROVISIONER_OFF);
    return withProvisioner((tx) => rescueClinicAdmin(tx, input, operator.id, meta));
  },
);

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

// One field per role, "seat_doctor" and so on: blank for no limit.
const seatCount = (role: string, min: number) =>
  z
    .union([z.literal(""), z.coerce.number({ message: `Enter a number for ${roleName(role)}` }).int(`Whole numbers only for ${roleName(role)}`).min(min, min === 1 ? `A clinic needs at least 1 ${roleName(role)}` : "Cannot be negative").max(MAX_SEATS)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? undefined : v));
type SeatCount = ReturnType<typeof seatCount>;
const seatFields = Object.fromEntries(SEAT_ROLE_KEYS.map((key) => [`seat_${key}`, seatCount(key, key === "clinic_admin" ? 1 : 0)])) as { [K in `seat_${SystemRoleKey}`]: SeatCount };
const clinicSeatFields = Object.fromEntries(
  SEAT_ROLE_KEYS.flatMap((key) => [
    [`mode_${key}`, z.enum(["plan", "custom", "unlimited"]).default("plan")],
    [`max_${key}`, seatCount(key, key === "clinic_admin" ? 1 : 0)],
  ]),
) as { [K in `mode_${SystemRoleKey}`]: z.ZodDefault<z.ZodEnum<{ plan: "plan"; custom: "custom"; unlimited: "unlimited" }>> } & { [K in `max_${SystemRoleKey}`]: SeatCount };
const toSeatLimits = (input: object): PlanSeatLimits =>
  Object.fromEntries(SEAT_ROLE_KEYS.flatMap((key) => {
    const v = (input as Record<string, unknown>)[`seat_${key}`];
    return typeof v === "number" ? [[key, v]] : [];
  }));

const planSchema = z.object({
  name: requiredText(100, "Plan name"),
  description: optionalText(500),
  modules: stringList,
  ...seatFields,
});

export const createPlanAction = platformAction(
  { name: "platform.createPlan", role: "platform_admin", schema: planSchema },
  async ({ db, audit }, input) => {
    await db(async (d) => {
      const seatLimits = toSeatLimits(input);
      const plan = await createPlan(d, { name: input.name, description: input.description, modules: input.modules, seatLimits });
      await audit(d, { action: "PLAN_CREATED", targetType: "plan", targetId: plan.id, details: { modules: input.modules, seatLimits } });
    });
  },
);

export const updatePlanAction = platformAction(
  {
    name: "platform.updatePlan",
    role: "platform_admin",
    schema: planSchema.extend({ id: idField, isActive: checkbox }),
  },
  async ({ db, audit }, input) => {
    await db(async (d) => {
      const seatLimits = toSeatLimits(input);
      await updatePlan(d, { id: input.id, name: input.name, description: input.description, modules: input.modules, isActive: input.isActive, seatLimits });
      await audit(d, {
        action: "PLAN_UPDATED",
        targetType: "plan",
        targetId: input.id,
        details: { modules: input.modules, isActive: input.isActive, seatLimits },
      });
    });
  },
);

/** A clinic's own account limits, e.g. after it buys 2 more doctor accounts. */
export const setClinicSeatLimitsAction = platformAction(
  {
    name: "platform.setClinicSeatLimits",
    role: "platform_admin",
    schema: z.object({
      clinicId: idField,
      note: optionalText(300),
      ...clinicSeatFields,
    }),
  },
  async ({ db, audit, operator }, input) => {
    const values = input as Record<string, unknown>;
    const limits: ClinicSeatInput = Object.fromEntries(
      SEAT_ROLE_KEYS.map((key) => [key, { mode: values[`mode_${key}`] as "plan" | "custom" | "unlimited", max: values[`max_${key}`] as number | undefined }]),
    );
    return db(async (d) => {
      const changes = await setClinicSeatLimits(d, input.clinicId, limits, operator.id);
      if (changes.length > 0) {
        await audit(d, { action: "CLINIC_SEATS_CHANGED", targetType: "clinic", targetId: input.clinicId, details: { changes, note: input.note } });
      }
      return { changed: changes.length };
    });
  },
);

// ---------------------------------------------------------------------------
// Operators (Platform Admin only)
// ---------------------------------------------------------------------------

export const createOperatorAction = platformAction(
  {
    name: "platform.createOperator",
    role: "platform_admin",
    schema: z.object({
      name: requiredText(200, "Name"),
      email: emailField,
      role: z.enum(["platform_admin", "operator"]),
    }),
  },
  async ({ operator, db, audit }, input) => {
    return db(async (d) => {
      const created = await createOperator(d, { ...input, createdBy: operator.id });
      await audit(d, {
        action: "OPERATOR_CREATED",
        targetType: "operator",
        targetId: created.id,
        details: { email: input.email, role: input.role },
      });
      return { email: input.email, oneTimePassword: created.oneTimePassword };
    });
  },
);

export const updateOperatorAction = platformAction(
  {
    name: "platform.updateOperator",
    role: "platform_admin",
    schema: z.object({
      id: idField,
      role: z.enum(["platform_admin", "operator"]),
      status: z.enum(["active", "disabled"]),
    }),
  },
  async ({ operator, db, audit }, input) => {
    await db(async (d) => {
      await updateOperator(d, { ...input, actorId: operator.id });
      await audit(d, { action: "OPERATOR_UPDATED", targetType: "operator", targetId: input.id, details: input });
    });
  },
);

const codeField = z.object({ code: z.string({ message: "Enter the code" }).trim().min(6, "Enter the 6-digit code").max(20) });

export const beginOperatorMfaSetupAction = platformAction(
  { name: "platform.beginTwoStep", schema: z.object({}), allowPendingMfa: true },
  async ({ operator, db }) => db((d) => beginOperatorMfaSetup(d, operator.id)),
);

export const finishOperatorMfaSetupAction = platformAction(
  { name: "platform.finishTwoStep", schema: codeField, allowPendingMfa: true },
  async ({ operator, db, audit }, input) =>
    db(async (d) => {
      const result = await finishOperatorMfaSetup(d, operator.id, input.code);
      await audit(d, { action: "MFA_ENABLED", targetType: "operator", targetId: operator.id });
      return result;
    }),
);

export const newOperatorRecoveryCodesAction = platformAction(
  { name: "platform.newRecoveryCodes", schema: codeField },
  async ({ operator, db, audit }, input) =>
    db(async (d) => {
      const result = await newOperatorRecoveryCodes(d, operator.id, input.code);
      await audit(d, { action: "MFA_RECOVERY_CODES_RENEWED", targetType: "operator", targetId: operator.id });
      return result;
    }),
);

export const sendOperatorEmailCodeAction = platformAction(
  { name: "platform.sendEmailCode", schema: z.object({}), allowPendingEmail: true },
  async ({ operator, db, audit }) =>
    db(async (d) => {
      const result = await sendOperatorEmailCode(d, operator.id);
      if (result.status === "sent") await audit(d, { action: "EMAIL_CODE_SENT", targetType: "operator", targetId: operator.id });
      return result;
    }),
);

export const confirmOperatorEmailCodeAction = platformAction(
  { name: "platform.confirmEmail", schema: codeField, allowPendingEmail: true },
  async ({ operator, db, audit }, input) =>
    db(async (d) => {
      const result = await confirmOperatorEmailCode(d, operator.id, input.code);
      await audit(d, result.verified ? { action: "EMAIL_VERIFIED", targetType: "operator", targetId: operator.id } : { action: "EMAIL_CODE_FAILED", targetType: "operator", targetId: operator.id, outcome: "denied" });
      return result;
    }),
);

export const turnOffOperatorMfaAction = platformAction(
  { name: "platform.turnOffTwoStep", schema: codeField },
  async ({ operator, db, audit }, input) =>
    db(async (d) => {
      await turnOffOperatorMfa(d, operator.id, input.code);
      await audit(d, { action: "MFA_DISABLED", targetType: "operator", targetId: operator.id });
    }),
);

export const resetOperatorMfaAction = platformAction(
  { name: "platform.resetOperatorTwoStep", role: "platform_admin", schema: z.object({ id: idField }) },
  async ({ operator, db, audit }, input) =>
    db(async (d) => {
      const result = await resetOperatorMfa(d, input.id, operator.id);
      await audit(d, { action: "OPERATOR_MFA_RESET", targetType: "operator", targetId: input.id, details: { email: result.email } });
      return result;
    }),
);

export const resetOperatorPasswordAction = platformAction(
  { name: "platform.resetOperatorPassword", role: "platform_admin", schema: z.object({ id: idField }) },
  async ({ operator, db, audit }, input) => {
    if (input.id === operator.id) throw new AppError("Use 'Change password' for your own account.");
    return db(async (d) => {
      const result = await resetOperatorPassword(d, input.id);
      await audit(d, { action: "OPERATOR_PASSWORD_RESET", targetType: "operator", targetId: input.id });
      return result;
    });
  },
);
