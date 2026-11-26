// Confirming an email address once, with a code sent to it, through the real
// session gates and database. The "log" mail driver keeps messages in memory.
import { randomUUID } from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestClinic } from "./fixtures";
import { ownerSql } from "./test-db";
import { withClinic, withPlatform } from "@/lib/db";
import { logOutbox } from "@/lib/email/mailer";
import { loadClinicContext } from "@/features/auth/clinic-context.service";
import { confirmStaffEmailCode, sendStaffEmailCode } from "@/features/auth/email-verification.service";
import { createStaff, updateStaff } from "@/features/staff/staff.service";
import { createOperator } from "@/features/platform/operators.service";
import { confirmOperatorEmailCode, sendOperatorEmailCode } from "@/features/platform/operator-email.service";
import { EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_RESEND_MS } from "@/features/auth/email-code-rules";

const owner = ownerSql();
const saved = { driver: process.env.EMAIL_DRIVER, auth: process.env.AUTH_SECRET, platform: process.env.PLATFORM_AUTH_SECRET };
let clinic: Awaited<ReturnType<typeof createTestClinic>>;
let adminId: string;

beforeAll(async () => {
  process.env.EMAIL_DRIVER = "log";
  process.env.AUTH_SECRET ??= "integration-clinic-secret-for-email-codes";
  process.env.PLATFORM_AUTH_SECRET ??= "integration-platform-secret-for-email-codes";
  clinic = await createTestClinic("email");
  const [admin] = await owner`select id from app.users where clinic_id = ${clinic.clinicId}`;
  adminId = admin.id;
  await owner`update app.users set must_change_password = false where id = ${adminId}`;
});
afterAll(async () => {
  process.env.EMAIL_DRIVER = saved.driver;
  if (saved.driver === undefined) delete process.env.EMAIL_DRIVER;
  await owner.end();
});

const as = <T,>(userId: string, fn: Parameters<typeof withClinic<T>>[1]) => withClinic({ clinicId: clinic.clinicId, userId }, fn);
const sessionVersion = async (id: string) => (await owner`select session_version from app.users where id = ${id}`)[0].session_version as number;
const lastCodeTo = (email: string) => {
  const mail = [...logOutbox].reverse().find((m) => m.to === email);
  return mail?.subject.match(/^(\d{6}) is your NuvaLyf code$/)?.[1];
};
const mustVerify = async (userId: string) => {
  const state = await loadClinicContext(clinic.clinicId, userId, await sessionVersion(userId));
  return state.status === "ok" && state.ctx.mustVerifyEmail;
};

describe("clinic staff", () => {
  it("holds a new account at the email step until its address is confirmed", async () => {
    expect(await mustVerify(adminId)).toBe(true);
  });

  it("emails a code, stores only its HMAC, and confirms the address with it", async () => {
    const sent = await as(adminId, (tx) => sendStaffEmailCode(tx, clinic.clinicId, adminId));
    expect(sent).toMatchObject({ status: "sent" });
    expect(sent.to).toMatch(/^.\*{3,}@/);
    const code = lastCodeTo(clinic.adminEmail)!;
    expect(code).toMatch(/^\d{6}$/);
    const [row] = await owner`select email_code_hash, email_code_attempts, email_verified_at from app.users where id = ${adminId}`;
    expect(row.email_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.email_code_hash).not.toContain(code);

    // A second request within the minute sends nothing new.
    const again = await as(adminId, (tx) => sendStaffEmailCode(tx, clinic.clinicId, adminId));
    expect(again.status).toBe("wait");
    expect(lastCodeTo(clinic.adminEmail)).toBe(code);

    const wrong = code === "000000" ? "111111" : "000000";
    expect(await as(adminId, (tx) => confirmStaffEmailCode(tx, adminId, wrong))).toMatchObject({ verified: false, message: expect.stringContaining("4 tries left") });
    expect(await as(adminId, (tx) => confirmStaffEmailCode(tx, adminId, code))).toEqual({ verified: true });
    expect(await mustVerify(adminId)).toBe(false);
    const [after] = await owner`select email_code_hash, email_verified_at from app.users where id = ${adminId}`;
    expect(after.email_code_hash).toBeNull();
    expect(after.email_verified_at).not.toBeNull();

    // Once confirmed, nothing more is sent.
    expect((await as(adminId, (tx) => sendStaffEmailCode(tx, clinic.clinicId, adminId))).status).toBe("verified");
  });

  it("needs a new code after too many wrong ones", async () => {
    const email = `wrong-${randomUUID().slice(0, 6)}@email.test`;
    const staff = await as(adminId, (tx) => createStaff(tx, clinic.clinicId, { firstName: "Wren", lastName: "Wrong", email, roleKeys: ["nurse"] }, adminId));
    await as(staff.id, (tx) => sendStaffEmailCode(tx, clinic.clinicId, staff.id));
    const code = lastCodeTo(email)!;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < EMAIL_CODE_MAX_ATTEMPTS; i++) await as(staff.id, (tx) => confirmStaffEmailCode(tx, staff.id, wrong));
    expect(await as(staff.id, (tx) => confirmStaffEmailCode(tx, staff.id, code))).toMatchObject({ verified: false });
    expect(await mustVerify(staff.id)).toBe(true);
  });

  it("asks again after an administrator changes the address", async () => {
    const email = `move-${randomUUID().slice(0, 6)}@email.test`;
    const staff = await as(adminId, (tx) => createStaff(tx, clinic.clinicId, { firstName: "Mo", lastName: "Mover", email, roleKeys: ["receptionist"] }, adminId));
    await owner`update app.users set email_verified_at = now() where id = ${staff.id}`;
    // Saving with the same address (in another case) keeps it confirmed.
    await as(adminId, (tx) => updateStaff(tx, clinic.clinicId, staff.id, { firstName: "Mo", lastName: "Mover", email: email.toUpperCase(), roleKeys: ["receptionist"] }, adminId));
    expect(await mustVerify(staff.id)).toBe(false);
    await as(adminId, (tx) => updateStaff(tx, clinic.clinicId, staff.id, { firstName: "Mo", lastName: "Mover", email: `new-${email}`, roleKeys: ["receptionist"] }, adminId));
    expect(await mustVerify(staff.id)).toBe(true);
  });

  it("stores no code when the email cannot be sent", async () => {
    const email = `down-${randomUUID().slice(0, 6)}@email.test`;
    const staff = await as(adminId, (tx) => createStaff(tx, clinic.clinicId, { firstName: "Dan", lastName: "Down", email, roleKeys: ["nurse"] }, adminId));
    process.env.EMAIL_DRIVER = "smtp-with-no-settings";
    const host = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;
    try {
      await expect(as(staff.id, (tx) => sendStaffEmailCode(tx, clinic.clinicId, staff.id))).rejects.toThrow(/could not be sent/);
    } finally {
      process.env.EMAIL_DRIVER = "log";
      if (host !== undefined) process.env.SMTP_HOST = host;
    }
    const [row] = await owner`select email_code_hash, email_code_sent_at from app.users where id = ${staff.id}`;
    expect(row).toMatchObject({ email_code_hash: null, email_code_sent_at: null });
  });
});

describe("console operators", () => {
  it("confirm their address once, with a code, under the same rules", async () => {
    const email = `op-${randomUUID().slice(0, 8)}@email.test`;
    const created = await withPlatform((db) => createOperator(db, { email, name: "Esha Operator", role: "operator", createdBy: null as unknown as string }));
    const opId = (created as { id: string }).id;
    const start = new Date();
    expect((await withPlatform((db) => sendOperatorEmailCode(db, opId, start))).status).toBe("sent");
    const code = lastCodeTo(email)!;
    expect((await withPlatform((db) => sendOperatorEmailCode(db, opId, new Date(start.getTime() + 10_000)))).status).toBe("wait");
    // A minute on, a new code replaces the old one.
    expect((await withPlatform((db) => sendOperatorEmailCode(db, opId, new Date(start.getTime() + EMAIL_CODE_RESEND_MS)))).status).toBe("sent");
    const newer = lastCodeTo(email)!;
    if (newer !== code) expect(await withPlatform((db) => confirmOperatorEmailCode(db, opId, code))).toMatchObject({ verified: false });
    expect(await withPlatform((db) => confirmOperatorEmailCode(db, opId, newer))).toEqual({ verified: true });
    const [row] = await owner`select email_verified_at, email_code_hash from platform.operators where id = ${opId}`;
    expect(row.email_verified_at).not.toBeNull();
    expect(row.email_code_hash).toBeNull();
  });
});
