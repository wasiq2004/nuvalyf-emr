// Staff account limits per role: the rules both panels share.
import { describe, expect, it } from "vitest";
import { effectiveLimit, fullReason, isFull, isOver, seatProblem, seatText, seatUsage, SEAT_ROLE_KEYS } from "@/lib/access/seats";
import { SYSTEM_ROLE_KEYS } from "@/lib/access/roles";

describe("account limits per role", () => {
  it("covers every role a clinic has", () => {
    expect([...SEAT_ROLE_KEYS].sort()).toEqual([...SYSTEM_ROLE_KEYS].sort());
  });

  it("uses the clinic's own limit if the platform set one, otherwise the plan's", () => {
    expect(effectiveLimit(1, undefined)).toBe(1);
    expect(effectiveLimit(1, { maxUsers: 3 })).toBe(3);
    expect(effectiveLimit(1, { maxUsers: null })).toBeNull(); // bought unlimited
    expect(effectiveLimit(undefined, undefined)).toBeNull(); // plan sets no limit
    expect(effectiveLimit(null, { maxUsers: 2 })).toBe(2);
  });

  it("allows the last place and refuses one more", () => {
    const limits = { doctor: 1, nurse: 2, receptionist: null };
    expect(seatProblem(limits, {}, ["doctor"])).toBeNull();
    expect(seatProblem(limits, { nurse: 1 }, ["nurse"])).toBeNull();
    expect(seatProblem(limits, { receptionist: 40 }, ["receptionist"])).toBeNull();
    expect(seatProblem(limits, { pharmacist: 9 }, ["pharmacist"])).toBeNull(); // not limited
    expect(seatProblem(limits, { doctor: 1 }, ["doctor"])).toBe(
      "Your plan allows 1 Doctor account, and it is in use. Disable an account that is no longer needed, or contact NuvaLyf to add more.",
    );
  });

  it("says a role is not in the plan when its limit is 0", () => {
    expect(seatProblem({ pharmacist: 0 }, {}, ["pharmacist"])).toBe("Your plan does not include Pharmacist accounts. Contact NuvaLyf to add them.");
    expect(seatProblem({ pharmacist: 0, doctor: 1 }, { doctor: 1 }, ["doctor", "pharmacist"])).toMatch(/^Your plan does not include Pharmacist accounts. Your plan allows 1 Doctor account, and it is in use./);
  });

  it("names every full role when a person would take several", () => {
    const problem = seatProblem({ doctor: 1, nurse: 2 }, { doctor: 1, nurse: 2 }, ["doctor", "nurse", "pharmacist"]);
    expect(problem).toMatch(/^Your plan allows 1 Doctor account and 2 Nurse accounts, and they are in use\./);
  });

  it("reports use against each limit, over the limit after a downgrade too", () => {
    const usage = seatUsage({ doctor: 1, nurse: 1 }, { doctor: 1, nurse: 3, receptionist: 2 });
    const by = (key: string) => usage.find((s) => s.key === key)!;
    expect(by("doctor")).toMatchObject({ name: "Doctor", used: 1, limit: 1 });
    expect(isFull(by("doctor"))).toBe(true);
    expect(isOver(by("doctor"))).toBe(false);
    expect(isOver(by("nurse"))).toBe(true);
    expect(by("receptionist")).toMatchObject({ used: 2, limit: null });
    expect(isFull(by("receptionist"))).toBe(false);
    expect(seatText(by("doctor"))).toBe("1 of 1");
    expect(seatText(by("receptionist"))).toBe("2 (no limit)");
    expect(fullReason(by("doctor"))).toMatch(/^Plan limit reached: 1 of 1 in use./);
    expect(fullReason(by("receptionist"))).toBeUndefined();
    expect(fullReason({ used: 0, limit: 0 })).toBe("Not included in your plan. Contact NuvaLyf to add it.");
  });
});
