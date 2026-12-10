import { beforeEach, describe, expect, it } from "vitest";
import { createDb, expectError, IDS, type Db } from "./harness";
import { bookNew, transition, travel } from "./helpers";

let db: Db;
beforeEach(async () => {
  db = await createDb();
});

describe("double-booking prevention", () => {
  it("rejects overlapping active slots for one provider at the database level", async () => {
    const p = await db.providerId(IDS.u1);
    await db.slot(p, "5 hours", 30);
    await expectError(db.slot(p, "5 hours 15 minutes", 30), /slot_no_overlap|conflicting key/);
  });

  it("allows back-to-back slots and overlapping slots for different providers", async () => {
    const p1 = await db.providerId(IDS.u1);
    const p2 = await db.providerId(IDS.u2);
    await db.slot(p1, "5 hours", 30);
    await db.slot(p1, "5 hours 30 minutes", 30);
    await db.slot(p2, "5 hours", 30);
  });

  it("create_slot translates the exclusion violation into a friendly message", async () => {
    const p = await db.providerId(IDS.u1);
    await db.as(IDS.fd1, `select * from create_slot($1, now() + interval '6 hours', 30)`, [p]);
    await expectError(
      db.as(IDS.fd1, `select * from create_slot($1, now() + interval '6 hours 10 minutes', 30)`, [p]),
      /already has a slot overlapping that time/,
    );
  });

  it("the second booking of a slot fails with 'no longer available'", async () => {
    const { slot } = await bookNew(db);
    await expectError(
      db.as(IDS.fd2, `select * from book_slot($1, 'Someone Else', null, null)`, [slot]),
      /no longer available/,
    );
  });

  it("the database refuses two live appointments on one slot even if the RPC is bypassed", async () => {
    const { appt, slot } = await bookNew(db);
    await expectError(
      db.su(
        `insert into appointments (slot_id, scheduling_provider_id, patient_name, start_time, end_time, created_by)
         select slot_id, scheduling_provider_id, 'Dup', start_time, end_time, created_by from appointments where id = $1`,
        [appt.id],
      ),
      /appointments_slot_unique/,
    );
    expect(slot).toBeTruthy();
  });

  it("cannot book past or archived slots", async () => {
    const p = await db.providerId(IDS.u1);
    const past = (await db.su<{ id: string }>(
      `insert into availability_slots (provider_id, start_time, end_time, created_by)
       values ($1, now() - interval '2 hours', now() - interval '90 minutes', $2) returning id`, [p, IDS.fd1]))[0].id;
    await expectError(db.as(IDS.fd1, `select * from book_slot($1, 'X', null, null)`, [past]), /already started/);

    const s = await db.slot(p, "8 hours");
    await db.as(IDS.fd1, `select * from archive_slot($1)`, [s]);
    await expectError(db.as(IDS.fd1, `select * from book_slot($1, 'X', null, null)`, [s]), /archived/);
  });

  it("rejects slots created in the past", async () => {
    const p = await db.providerId(IDS.u1);
    await expectError(
      db.as(IDS.fd1, `select * from create_slot($1, now() - interval '1 hour', 30)`, [p]),
      /in the past/,
    );
  });
});

describe("slot lifecycle", () => {
  it("a booked slot cannot be edited or archived (RPC and trigger)", async () => {
    const { slot } = await bookNew(db);
    await expectError(db.as(IDS.fd1, `select * from archive_slot($1)`, [slot]), /booked slot cannot be archived/);
    await expectError(
      db.as(IDS.fd1, `select * from update_slot($1, now() + interval '9 hours', 30)`, [slot]),
      /booked slot cannot be edited/,
    );
    // Trigger as a last line of defence, bypassing the RPCs entirely:
    await expectError(db.su(`update availability_slots set archived_at = now() where id = $1`, [slot]), /booked slot cannot be edited or archived/);
  });

  it("restore fails with an explanation when it now conflicts", async () => {
    const p = await db.providerId(IDS.u1);
    const a = await db.slot(p, "10 hours", 30);
    await db.as(IDS.fd1, `select * from archive_slot($1)`, [a]);
    await db.slot(p, "10 hours 10 minutes", 30); // new active slot overlapping the archived one
    await expectError(db.as(IDS.fd1, `select * from restore_slot($1, 'Asia/Kolkata')`, [a]), /Cannot restore this slot: it now overlaps/);
  });

  it("cancelling releases the slot so it can be booked again; the appointment stays", async () => {
    const { appt, slot } = await bookNew(db);
    await transition(db, IDS.fd1, appt.id, "cancelled", "Patient called");
    expect((await db.su<{ status: string }>(`select status from availability_slots where id = $1`, [slot]))[0].status).toBe("available");
    const [again] = await db.as<{ id: string }>(IDS.fd1, `select * from book_slot($1, 'Next Patient', null, null)`, [slot]);
    expect(again.id).not.toBe(appt.id);
    expect((await db.su(`select 1 from appointments where id = $1`, [appt.id])).length).toBe(1);
  });

  it("recurring generation reports created and skipped slots and never aborts the batch", async () => {
    const p = await db.providerId(IDS.u1);
    // Pre-existing slot colliding with one generated slot: tomorrow 10:00-10:30 UTC.
    await db.su(
      `insert into availability_slots (provider_id, start_time, end_time, created_by)
       values ($1, date_trunc('day', now() + interval '1 day') + interval '10 hours',
                   date_trunc('day', now() + interval '1 day') + interval '10 hours 30 minutes', $2)`, [p, IDS.fd1]);
    const [r] = await db.as<{ r: { created: unknown[]; skipped: { reason: string }[] } }>(
      IDS.fd1,
      `select create_recurring_slots($1, (now() + interval '1 day')::date, (now() + interval '1 day')::date,
         array[1,2,3,4,5,6,7], '[{"start":"09:00","end":"11:00"}]'::jsonb, 30, 'UTC') as r`, [p]);
    expect(r.r.created.length).toBe(3);
    expect(r.r.skipped.length).toBe(1);
    expect(r.r.skipped[0].reason).toMatch(/existing available slot/);
  });

  it("caps recurring generation (90 days / 500 slots)", async () => {
    const p = await db.providerId(IDS.u1);
    await expectError(
      db.as(IDS.fd1, `select create_recurring_slots($1, current_date, current_date + 120, array[1], '[{"start":"09:00","end":"10:00"}]'::jsonb, 30, 'UTC')`, [p]),
      /cannot exceed 90 days/,
    );
    await expectError(
      db.as(IDS.fd1, `select create_recurring_slots($1, current_date, current_date + 89, array[1,2,3,4,5,6,7], '[{"start":"00:00","end":"12:00"}]'::jsonb, 5, 'UTC')`, [p]),
      /limit is 500/,
    );
  });
});

describe("transition rules", () => {
  it("walks the happy path and writes one timeline entry per change", async () => {
    const { appt } = await bookNew(db);
    await transition(db, IDS.fd1, appt.id, "confirmed");
    await transition(db, IDS.u1, appt.id, "checked_in");
    await transition(db, IDS.u1, appt.id, "completed");
    const ev = await db.su<{ event_type: string; from_status: string | null; to_status: string }>(
      `select event_type, from_status, to_status from appointment_events where appointment_id = $1 order by id`, [appt.id]);
    expect(ev.map((e) => e.to_status)).toEqual(["requested", "confirmed", "checked_in", "completed"]);
    expect(ev[2]).toMatchObject({ from_status: "confirmed", to_status: "checked_in" });
  });

  it("rejects illegal moves with a human-readable reason", async () => {
    const { appt } = await bookNew(db);
    await expectError(transition(db, IDS.u1, appt.id, "checked_in"), /must be confirmed before/);
    await transition(db, IDS.fd1, appt.id, "confirmed");
    await expectError(transition(db, IDS.u1, appt.id, "completed"), /must be checked in before it can be completed/);
    await expectError(transition(db, IDS.u1, appt.id, "no_show"), /before its scheduled start time/);
    await expectError(transition(db, IDS.fd1, appt.id, "confirmed"), /Only the main scheduling provider|Only a requested|can only confirm or cancel|requested appointment/);
    await transition(db, IDS.u1, appt.id, "checked_in");
    await expectError(transition(db, IDS.fd1, appt.id, "cancelled", "late"), /only allowed before check-in/);
  });

  it("requires a non-empty cancellation reason", async () => {
    const { appt } = await bookNew(db);
    await expectError(transition(db, IDS.fd1, appt.id, "cancelled"), /reason is required/);
    await expectError(transition(db, IDS.fd1, appt.id, "cancelled", "   "), /reason is required/);
    await transition(db, IDS.fd1, appt.id, "cancelled", "Patient is ill");
    const [ev] = await db.su<{ details: { reason: string } }>(`select details from appointment_events where appointment_id = $1 and event_type = 'cancelled'`, [appt.id]);
    expect(ev.details.reason).toBe("Patient is ill");
  });

  it("no-show: only from confirmed and only after the start time", async () => {
    const { appt } = await bookNew(db);
    await expectError(transition(db, IDS.u1, appt.id, "no_show"), /Only a confirmed appointment/); // still requested
    await transition(db, IDS.fd1, appt.id, "confirmed");
    await expectError(transition(db, IDS.u1, appt.id, "no_show"), /before its scheduled start time/);
    await travel(db, appt.id, "-1 hour");
    await transition(db, IDS.u1, appt.id, "no_show");
  });

  it("enforces who may do what", async () => {
    const { appt } = await bookNew(db);
    await expectError(transition(db, IDS.u1, appt.id, "confirmed"), /cannot confirm or cancel/);
    await expectError(transition(db, IDS.fd1, appt.id, "checked_in"), /can only confirm or cancel/);
    await transition(db, IDS.fd1, appt.id, "confirmed");
    // Supporting providers can see but not change status.
    const p2 = await db.providerId(IDS.u2);
    await db.as(IDS.fd1, `select add_supporting_provider($1, $2)`, [appt.id, p2]);
    await expectError(transition(db, IDS.u2, appt.id, "checked_in"), /Only the main scheduling provider/);
  });

  it("blocks raw status updates by clients and by anyone outside the RPC", async () => {
    const { appt } = await bookNew(db);
    await expectError(db.as(IDS.fd1, `update appointments set status = 'completed' where id = $1`, [appt.id]), /permission denied/);
    await expectError(db.su(`update appointments set status = 'completed' where id = $1`, [appt.id]), /only be changed through/);
    await db.su(`select set_config('app.rpc', 'on', false)`);
    await expectError(db.su(`update appointments set status = 'completed' where id = $1`, [appt.id]), /Invalid status change/);
  });

  it("deactivated users cannot do anything", async () => {
    const { appt } = await bookNew(db);
    await expectError(transition(db, IDS.inactive, appt.id, "confirmed"), /signed in with an active account/);
    expect(await db.as(IDS.inactive, `select * from appointments`)).toHaveLength(0);
  });
});

describe("timeline immutability", () => {
  it("cannot be updated, deleted or truncated by anyone", async () => {
    const { appt } = await bookNew(db);
    await expectError(db.as(IDS.fd1, `update appointment_events set details = '{}'`), /permission denied/);
    await expectError(db.as(IDS.fd1, `delete from appointment_events`), /permission denied/);
    await expectError(db.as(IDS.fd1, `insert into appointment_events (appointment_id, event_type, actor_id, actor_role) values ($1, 'x', $2, 'front_desk')`, [appt.id, IDS.fd1]), /permission denied/);
    await expectError(db.su(`update appointment_events set details = '{}'`), /permanent/);
    await expectError(db.su(`delete from appointment_events`), /permanent/);
    await expectError(db.su(`truncate appointment_events`), /permanent/);
    await db.raw.exec(`set role service_role`);
    await expectError(db.raw.query(`delete from appointment_events`), /permission denied/);
    await db.raw.exec(`reset role`);
    expect((await db.su(`select 1 from appointment_events`)).length).toBeGreaterThan(0);
  });

  it("clients cannot write to tables directly or call internal helpers", async () => {
    await expectError(db.as(IDS.fd1, `insert into availability_slots (provider_id, start_time, end_time, created_by) values (gen_random_uuid(), now(), now(), $1)`, [IDS.fd1]), /permission denied/);
    await expectError(db.as(IDS.fd1, `select _log_event(gen_random_uuid(), 'x', null, null)`), /permission denied/);
    await expectError(db.asAnon(`select * from appointments`), /permission denied/);
  });
});

describe("provider isolation", () => {
  it("providers only see their own appointments, slots and timeline", async () => {
    const a = await bookNew(db, IDS.u1, "3 hours", "Alice");
    const b = await bookNew(db, IDS.u2, "4 hours", "Bob");
    const seen = await db.as<{ patient_name: string }>(IDS.u1, `select patient_name from appointments`);
    expect(seen.map((r) => r.patient_name)).toEqual(["Alice"]);
    expect(await db.as(IDS.u1, `select 1 from appointment_events where appointment_id = $1`, [b.appt.id])).toHaveLength(0);
    expect(await db.as(IDS.u1, `select 1 from availability_slots where provider_id = $1`, [b.provider])).toHaveLength(0);
    expect(await db.as(IDS.u1, `select 1 from profiles where id = $1`, [IDS.u2])).toHaveLength(0);
    expect((await db.as(IDS.fd1, `select 1 from appointments`)).length).toBe(2);
    expect(a.appt.id).toBeTruthy();
  });

  it("a supporting provider sees the appointment; removing them hides it again", async () => {
    const { appt } = await bookNew(db, IDS.u1);
    const p3 = await db.providerId(IDS.u3);
    expect(await db.as(IDS.u3, `select 1 from appointments`)).toHaveLength(0);
    await db.as(IDS.fd1, `select add_supporting_provider($1, $2)`, [appt.id, p3]);
    expect(await db.as(IDS.u3, `select 1 from appointments`)).toHaveLength(1);
    await expectError(db.as(IDS.fd1, `select add_supporting_provider($1, $2)`, [appt.id, p3]), /already a supporting provider/);
    await db.as(IDS.fd1, `select remove_supporting_provider($1, $2)`, [appt.id, p3]);
    expect(await db.as(IDS.u3, `select 1 from appointments`)).toHaveLength(0);
  });

  it("the scheduling provider cannot be added as a supporting provider", async () => {
    const { appt, provider } = await bookNew(db, IDS.u1);
    await expectError(db.as(IDS.fd1, `select add_supporting_provider($1, $2)`, [appt.id, provider]), /cannot also be a supporting provider/);
  });

  it("providers cannot touch other providers' slots, appointments or the front-desk RPCs", async () => {
    const { appt, slot } = await bookNew(db, IDS.u1);
    const p2 = await db.providerId(IDS.u2);
    await expectError(db.as(IDS.u2, `select * from create_slot($1, now() + interval '20 hours', 30)`, [await db.providerId(IDS.u1)]), /only manage their own/);
    await expectError(db.as(IDS.u2, `select * from archive_slot($1)`, [slot]), /only manage their own/);
    await expectError(transition(db, IDS.u2, appt.id, "checked_in"), /Appointment not found/);
    await expectError(db.as(IDS.u2, `select * from book_slot($1, 'X', null, null)`, [slot]), /Only front desk/);
    await expectError(db.as(IDS.u1, `select * from reassign_appointment($1, $2, $3)`, [appt.id, p2, slot]), /Only front desk/);
    await expectError(db.as(IDS.u1, `select * from list_unconfirmed_alerts()`), /Only front desk/);
    await db.as(IDS.u2, `select * from create_slot($1, now() + interval '20 hours', 30)`, [p2]); // own: fine
  });

  it("visit notes: only providers on the appointment add; only the author edits", async () => {
    const { appt } = await bookNew(db, IDS.u1);
    const p2 = await db.providerId(IDS.u2);
    await expectError(db.as(IDS.u2, `select * from add_visit_note($1, 'sneaky')`, [appt.id]), /Appointment not found/);
    await expectError(db.as(IDS.fd1, `select * from add_visit_note($1, 'desk')`, [appt.id]), /Only providers/);
    const [note] = await db.as<{ id: string }>(IDS.u1, `select * from add_visit_note($1, 'Observed swelling')`, [appt.id]);
    await db.as(IDS.fd1, `select add_supporting_provider($1, $2)`, [appt.id, p2]);
    const [n2] = await db.as<{ id: string }>(IDS.u2, `select * from add_visit_note($1, 'Second opinion')`, [appt.id]);
    await expectError(db.as(IDS.u2, `select * from update_visit_note($1, 'rewrite')`, [note.id]), /Only the provider who wrote/);
    await db.as(IDS.u1, `select * from update_visit_note($1, 'Observed swelling, resolved')`, [note.id]);
    const types = (await db.su<{ event_type: string }>(`select event_type from appointment_events where appointment_id = $1 and event_type like 'note%' order by id`, [appt.id])).map((e) => e.event_type);
    expect(types).toEqual(["note_added", "note_added", "note_edited"]);
    expect(n2.id).toBeTruthy();
    // Direct write is also blocked by the guard trigger:
    await expectError(db.su(`insert into visit_notes (appointment_id, author_provider_id, content) values ($1, $2, 'x')`, [appt.id, await db.providerId(IDS.u3)]), /Only providers on this appointment/);
  });

  it("reassign moves the booking atomically and releases the old slot", async () => {
    const { appt, slot: oldSlot, provider } = await bookNew(db, IDS.u1);
    const p2 = await db.providerId(IDS.u2);
    const newSlot = await db.slot(p2, "3 hours");
    await expectError(db.as(IDS.fd1, `select * from reassign_appointment($1, $2, $3)`, [appt.id, provider, newSlot]), /already with this provider/);
    await db.as(IDS.fd1, `select * from reassign_appointment($1, $2, $3)`, [appt.id, p2, newSlot]);
    const [row] = await db.su<{ scheduling_provider_id: string; slot_id: string }>(`select * from appointments where id = $1`, [appt.id]);
    expect(row).toMatchObject({ scheduling_provider_id: p2, slot_id: newSlot });
    expect((await db.su<{ status: string }>(`select status from availability_slots where id = $1`, [oldSlot]))[0].status).toBe("available");
    expect((await db.su<{ status: string }>(`select status from availability_slots where id = $1`, [newSlot]))[0].status).toBe("booked");
    // New slot already taken -> rejected
    const other = await bookNew(db, IDS.u3, "7 hours");
    await expectError(db.as(IDS.fd1, `select * from reassign_appointment($1, $2, $3)`, [appt.id, other.provider, other.slot]), /no longer available/);
  });
});

describe("unconfirmed alerts", () => {
  const visible = async () =>
    (await db.as<{ appointment_id: string }>(IDS.fd1, `select * from list_unconfirmed_alerts()`)).map((r) => r.appointment_id);

  it("shows requested appointments within 24h only", async () => {
    const soon = await bookNew(db, IDS.u1, "5 hours");
    const later = await bookNew(db, IDS.u2, "30 hours");
    expect(await visible()).toEqual([soon.appt.id]);
    expect((await db.as<{ count_unconfirmed_alerts: number }>(IDS.fd1, `select count_unconfirmed_alerts()`))[0].count_unconfirmed_alerts).toBe(1);
    await transition(db, IDS.fd1, soon.appt.id, "confirmed");
    expect(await visible()).toEqual([]);
    expect(later.appt.id).toBeTruthy();
  });

  it("a dismissed alert stays hidden until one hour before start, then reappears", async () => {
    const { appt } = await bookNew(db, IDS.u1, "5 hours");
    await db.as(IDS.fd1, `select * from dismiss_alert($1)`, [appt.id]);
    expect(await visible()).toEqual([]);

    await travel(db, appt.id, "2 hours"); // still > 1h away, dismissal stands
    expect(await visible()).toEqual([]);

    // Time passes: the appointment is now 50 minutes away; the dismissal was made 4h before start.
    await travel(db, appt.id, "50 minutes");
    await db.su(`update appointments set dismissed_at = start_time - interval '4 hours' where id = $1`, [appt.id]);
    expect(await visible()).toEqual([appt.id]);

    // Dismissing again inside the final hour sticks.
    await db.as(IDS.fd1, `select * from dismiss_alert($1)`, [appt.id]);
    expect(await visible()).toEqual([]);
  });

  it("dismiss_alert rejects appointments that are not alerting", async () => {
    const { appt } = await bookNew(db, IDS.u1, "40 hours");
    await expectError(db.as(IDS.fd1, `select * from dismiss_alert($1)`, [appt.id]), /no longer active/);
  });
});

describe("reporting functions", () => {
  it("search paginates server-side with a correct total under filters", async () => {
    for (let i = 0; i < 5; i++) await bookNew(db, IDS.u1, `${3 + i} hours`, `Smith ${i}`);
    await bookNew(db, IDS.u2, "3 hours", "Jones");
    const page = await db.as<{ total_count: string; patient_name: string }>(
      IDS.fd1, `select * from search_appointments('smith', null, null, null, null, 'start_time', 'asc', 2, 2)`);
    expect(page).toHaveLength(2);
    expect(Number(page[0].total_count)).toBe(5);
    const wild = await db.as(IDS.fd1, `select * from search_appointments('%', null, null, null, null, 'status', 'desc', 10, 0)`);
    expect(wild).toHaveLength(0); // LIKE wildcards are matched literally
    const mine = await db.as(IDS.u2, `select * from search_appointments(null, null, null, null, null, 'provider', 'asc', 10, 0)`);
    expect(mine).toHaveLength(1);
  });

  it("dashboard stats and by-status counts reflect appointments", async () => {
    const { appt } = await bookNew(db, IDS.u1, "3 hours");
    await transition(db, IDS.fd1, appt.id, "confirmed");
    const [s] = await db.as<{ s: { upcoming_confirmed: number } }>(IDS.fd1, `select get_dashboard_stats('UTC') as s`);
    expect(Number(s.s.upcoming_confirmed)).toBe(1);
    const st = await db.as<{ status: string; total: string }>(IDS.fd1, `select * from get_appointments_by_status(null, null)`);
    expect(st).toHaveLength(6);
    expect(Number(st.find((r) => r.status === "confirmed")!.total)).toBe(1);
    const rate = await db.as(IDS.fd1, `select * from get_weekly_no_show_rate('Asia/Kolkata', 8)`);
    expect(rate).toHaveLength(8);
  });
});
