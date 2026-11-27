// Staff account limits per role, end to end: a plan's defaults, a clinic's own
// limits set by the platform, enforcement on create / new role / enable again,
// two admins racing for the last place, and each clinic seeing only its own.
import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerSql } from "./test-db";
import { createTestClinic, OPERATOR_ID } from "./fixtures";
import { withClinic, withPlatform } from "@/lib/db";
import { currentClinicSeatLimits } from "@/lib/db/schema";
import { createPlan, listPlans, updatePlan } from "@/features/platform/plans.service";
import { setClinicPlan } from "@/features/platform/clinics.service";
import { getClinicSeats, setClinicSeatLimits } from "@/features/platform/seats.service";
import { createStaff, setStaffStatus, updateStaff, type StaffInput } from "@/features/staff/staff.service";
import { getSeatUsage } from "@/features/staff/seats.service";

const owner = ownerSql();
type Clinic = Awaited<ReturnType<typeof createTestClinic>> & { adminId: string };
let a: Clinic;
let b: Clinic;
let planId: string;

async function clinicWithAdmin(label: string): Promise<Clinic> {
  const clinic = await createTestClinic(label);
  const [admin] = await owner`select id from app.users where clinic_id = ${clinic.clinicId}`;
  return { ...clinic, adminId: admin.id };
}
const as = <T,>(c: Clinic, fn: Parameters<typeof withClinic<T>>[1]) => withClinic({ clinicId: c.clinicId, userId: c.adminId }, fn);
const person = (roleKeys: string[]): StaffInput => ({ firstName: "Sam", lastName: randomUUID().slice(0, 6), email: `${randomUUID()}@seats.test`, roleKeys });
const add = (c: Clinic, roleKeys: string[]) => as(c, (tx) => createStaff(tx, c.clinicId, person(roleKeys), c.adminId));
const FULL = /Your plan allows 1 Doctor account, and it is in use/;

beforeAll(async () => {
  a = await clinicWithAdmin("seats-a");
  b = await clinicWithAdmin("seats-b");
  const plan = await withPlatform((db) => createPlan(db, { name: `Basic ${randomUUID().slice(0, 8)}`, modules: [], seatLimits: { doctor: 1, nurse: 1, receptionist: 1 } }));
  planId = plan.id;
  for (const c of [a, b]) await withPlatform((db) => setClinicPlan(db, { clinicId: c.clinicId, planId }));
});
afterAll(() => owner.end());

describe("a plan's account limits", () => {
  it("are saved with the plan, and shown to the clinic as its limits", async () => {
    const plan = (await withPlatform((db) => listPlans(db))).find((p) => p.id === planId)!;
    expect(plan.seatLimits).toEqual({ doctor: 1, nurse: 1, receptionist: 1 });
    const usage = await as(a, (tx) => getSeatUsage(tx));
    expect(usage.find((s) => s.key === "doctor")).toMatchObject({ used: 0, limit: 1 });
    expect(usage.find((s) => s.key === "pharmacist")).toMatchObject({ limit: null });
    expect(usage.find((s) => s.key === "clinic_admin")).toMatchObject({ used: 1, limit: null });
  });

  it("refuse a second doctor; other roles are unaffected", async () => {
    const doctor = await add(a, ["doctor"]);
    await expect(add(a, ["doctor"])).rejects.toThrow(FULL);
    await expect(add(a, ["pharmacist"])).resolves.toBeTruthy();
    await expect(add(a, ["nurse"])).resolves.toBeTruthy();
    await expect(add(a, ["nurse"])).rejects.toThrow(/1 Nurse account/);
    // Nothing was half-created by the refusals.
    const usage = await as(a, (tx) => getSeatUsage(tx));
    expect(usage.find((s) => s.key === "doctor")!.used).toBe(1);
    expect(usage.find((s) => s.key === "nurse")!.used).toBe(1);

    // Disabling the doctor frees the place; enabling them again once it is taken is refused.
    await as(a, (tx) => setStaffStatus(tx, doctor.id, "disabled", a.adminId));
    const second = await add(a, ["doctor"]);
    await expect(as(a, (tx) => setStaffStatus(tx, doctor.id, "active", a.adminId))).rejects.toThrow(FULL);
    await as(a, (tx) => setStaffStatus(tx, second.id, "disabled", a.adminId));
    await expect(as(a, (tx) => setStaffStatus(tx, doctor.id, "active", a.adminId))).resolves.toBeUndefined();
  });

  it("refuse giving a full role to an existing account, but let it keep the roles it has", async () => {
    const receptionist = await add(a, ["receptionist"]);
    const input = { ...person(["receptionist", "doctor"]) };
    await expect(as(a, (tx) => updateStaff(tx, a.clinicId, receptionist.id, input, a.adminId))).rejects.toThrow(FULL);
    // Editing their details with the same role is fine, though receptionists are full.
    await expect(as(a, (tx) => updateStaff(tx, a.clinicId, receptionist.id, person(["receptionist"]), a.adminId))).resolves.toBeTruthy();
  });

  it("let only one of two admins take the last place at the same moment", async () => {
    const results = await Promise.allSettled([add(b, ["doctor"]), add(b, ["doctor"])]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason))).toEqual([expect.stringMatching(FULL)]);
  });
});

describe("a clinic's own limits, set by the platform", () => {
  it("replace the plan's for that clinic only, and are reported with use", async () => {
    const changes = await withPlatform((db) => setClinicSeatLimits(db, b.clinicId, { doctor: { mode: "custom", max: 3 }, pharmacist: { mode: "custom", max: 0 } }, OPERATOR_ID));
    expect(changes).toEqual([
      { role: "doctor", from: 1, to: 3 },
      { role: "pharmacist", from: null, to: 0 },
    ]);
    await expect(add(b, ["doctor"])).resolves.toBeTruthy();
    await expect(add(b, ["doctor"])).resolves.toBeTruthy();
    await expect(add(b, ["doctor"])).rejects.toThrow(/allows 3 Doctor accounts, and they are in use/);
    await expect(add(b, ["pharmacist"])).rejects.toThrow("Your plan does not include Pharmacist accounts. Contact NuvaLyf to add them.");
    // Clinic A is still on the plan's 1.
    await expect(add(a, ["doctor"])).rejects.toThrow(FULL);

    const seats = await withPlatform((db) => getClinicSeats(db, b.clinicId));
    expect(seats.find((s) => s.key === "doctor")).toMatchObject({ used: 3, planLimit: 1, mode: "custom", limit: 3 });
    expect(seats.find((s) => s.key === "nurse")).toMatchObject({ used: 0, planLimit: 1, mode: "plan", limit: 1 });
  });

  it("can lift a limit entirely, or go back to the plan's; lowering it disables nobody", async () => {
    await withPlatform((db) => setClinicSeatLimits(db, b.clinicId, { doctor: { mode: "unlimited" } }, OPERATOR_ID));
    await expect(add(b, ["doctor"])).resolves.toBeTruthy();
    await withPlatform((db) => setClinicSeatLimits(db, b.clinicId, { doctor: { mode: "plan" } }, OPERATOR_ID));
    const doctor = (await withPlatform((db) => getClinicSeats(db, b.clinicId))).find((s) => s.key === "doctor")!;
    expect(doctor).toMatchObject({ used: 4, mode: "plan", limit: 1 });
    await expect(add(b, ["doctor"])).rejects.toThrow(FULL);
  });

  it("always leave a clinic at least one Clinic Admin", async () => {
    await expect(withPlatform((db) => setClinicSeatLimits(db, b.clinicId, { clinic_admin: { mode: "custom", max: 0 } }, OPERATOR_ID))).rejects.toThrow(/at least 1 Clinic Admin/);
    await expect(owner`insert into platform.plan_seat_limits (plan_id, role_key, max_users) values (${planId}, 'clinic_admin', 0)`).rejects.toThrow(/plan_seat_limits_admin_check/);
  });

  it("are visible to each clinic for itself only", async () => {
    const seenByB = await as(b, (tx) => tx.select().from(currentClinicSeatLimits));
    expect(seenByB.find((r) => r.roleKey === "pharmacist")).toEqual({ roleKey: "pharmacist", maxUsers: 0 });
    const seenByA = await as(a, (tx) => tx.select().from(currentClinicSeatLimits));
    expect(seenByA.find((r) => r.roleKey === "pharmacist")).toBeUndefined();
    // The clinic role cannot read the tables behind the view.
    // 42501: insufficient_privilege.
    await expect(as(a, (tx) => tx.execute(sql`select * from platform.clinic_seat_limits`))).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("follow a plan change: editing the plan applies to clinics on it", async () => {
    await withPlatform((db) => updatePlan(db, { id: planId, name: `Basic ${randomUUID().slice(0, 8)}`, modules: [], isActive: true, seatLimits: { doctor: 2 } }));
    const usage = await as(a, (tx) => getSeatUsage(tx));
    expect(usage.find((s) => s.key === "doctor")).toMatchObject({ limit: 2 });
    expect(usage.find((s) => s.key === "nurse")).toMatchObject({ limit: null });
  });
});
