import { describe, expect, it } from "vitest";
import { friendlyDbError } from "@/lib/errors";
import { clearFailures, isLimited, recordFailure } from "@/lib/rate-limit";
import { addDaysStr, clinicRange, clinicToUtc, weekStartOf } from "@/lib/time";

describe("clinic timezone helpers (Asia/Kolkata, UTC+5:30, no DST)", () => {
  it("converts clinic-local wall time to the right UTC instant", () => {
    expect(clinicToUtc("2026-12-10", "09:30")).toBe("2026-12-10T04:00:00.000Z");
    expect(clinicToUtc("2026-12-10")).toBe("2026-12-09T18:30:00.000Z");
  });
  it("a clinic day spans 24h starting at local midnight", () => {
    const { from, to } = clinicRange("2026-12-10", "2026-12-10");
    expect(from).toBe("2026-12-09T18:30:00.000Z");
    expect(to).toBe("2026-12-10T18:30:00.000Z");
  });
  it("finds the Monday of a week and adds days across month ends", () => {
    expect(weekStartOf("2026-12-09")).toBe("2026-12-07"); // Wednesday -> Monday
    expect(weekStartOf("2026-12-13")).toBe("2026-12-07"); // Sunday belongs to the same ISO week
    expect(addDaysStr("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("login throttle", () => {
  it("locks after 5 failures and unlocks after the window or a success", () => {
    const k = "email:test@example.com";
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordFailure(k, t0 + i);
    expect(isLimited(k, t0 + 10)).toBe(false);
    recordFailure(k, t0 + 5);
    expect(isLimited(k, t0 + 10)).toBe(true);
    expect(isLimited(k, t0 + 16 * 60_000)).toBe(false);
    recordFailure(k, t0 + 20 * 60_000);
    clearFailures(k);
    expect(isLimited(k, t0 + 20 * 60_000)).toBe(false);
  });
});

describe("database error translation", () => {
  it("translates the exclusion constraint", () => {
    const e = friendlyDbError({ message: 'conflicting key value violates exclusion constraint "slot_no_overlap"', code: "23P01" });
    expect(e.message).toBe("This provider already has a slot overlapping that time");
  });
  it("passes through our own RAISE messages", () => {
    expect(friendlyDbError({ message: "This slot is no longer available", code: "23505" }).message).toBe("This slot is no longer available");
  });
  it("hides raw driver errors", () => {
    expect(friendlyDbError({ message: 'permission denied for table appointments', code: "42501" }).message).toBe("You do not have permission to do that");
    expect(friendlyDbError({ message: 'relation "x" does not exist', code: "42P01" }).message).not.toMatch(/relation/);
  });
});
