import { describe, expect, it } from "vitest";
import {
  appointmentsQuerySchema, bookSlotSchema, cancelReasonSchema, createSlotSchema, recurringSlotsSchema,
} from "@/lib/validation";

const id = "6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f";

describe("validation", () => {
  it("requires a non-blank cancellation reason", () => {
    expect(cancelReasonSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(cancelReasonSchema.safeParse({ reason: "Patient ill" }).success).toBe(true);
  });
  it("rejects bad slot input", () => {
    expect(createSlotSchema.safeParse({ providerId: id, date: "2026-13-40x", time: "09:00", durationMinutes: 30 }).success).toBe(false);
    expect(createSlotSchema.safeParse({ providerId: id, date: "2026-12-10", time: "25:00", durationMinutes: 30 }).success).toBe(false);
    expect(createSlotSchema.safeParse({ providerId: id, date: "2026-12-10", time: "09:00", durationMinutes: 2 }).success).toBe(false);
    expect(createSlotSchema.safeParse({ providerId: "nope", date: "2026-12-10", time: "09:00", durationMinutes: 30 }).success).toBe(false);
  });
  it("caps recurring ranges at 90 days and validates blocks", () => {
    const base = { providerId: id, weekdays: [1], blocks: [{ start: "09:00", end: "12:00" }], durationMinutes: 30 };
    expect(recurringSlotsSchema.safeParse({ ...base, fromDate: "2026-12-01", toDate: "2027-02-28" }).success).toBe(true); // 90 days
    expect(recurringSlotsSchema.safeParse({ ...base, fromDate: "2026-12-01", toDate: "2027-03-01" }).success).toBe(false); // 91 days
    expect(recurringSlotsSchema.safeParse({ ...base, fromDate: "2026-12-05", toDate: "2026-12-01" }).success).toBe(false);
    expect(recurringSlotsSchema.safeParse({ ...base, blocks: [{ start: "12:00", end: "09:00" }], fromDate: "2026-12-01", toDate: "2026-12-02" }).success).toBe(false);
    expect(recurringSlotsSchema.safeParse({ ...base, weekdays: [], fromDate: "2026-12-01", toDate: "2026-12-02" }).success).toBe(false);
  });
  it("requires a patient name when booking", () => {
    expect(bookSlotSchema.safeParse({ slotId: id, patientName: "  " }).success).toBe(false);
    expect(bookSlotSchema.safeParse({ slotId: id, patientName: "Jane Doe" }).success).toBe(true);
  });
  it("falls back to safe defaults for junk query-string values", () => {
    const q = appointmentsQuerySchema.parse({ sort: "drop table", dir: "sideways", page: "-4", status: "bogus", provider: "x", from: "yesterday" });
    expect(q).toMatchObject({ sort: "start_time", dir: "asc", page: 1 });
    expect(q.status).toBeUndefined();
    expect(q.provider).toBeUndefined();
    expect(q.from).toBeUndefined();
  });
});
