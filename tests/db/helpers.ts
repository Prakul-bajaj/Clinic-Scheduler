import { Db, IDS } from "./harness";

export type Appt = { id: string; status: string; slot_id: string; scheduling_provider_id: string };

/** Book a fresh slot as front desk and return the appointment. */
export async function bookNew(db: Db, providerUser: string = IDS.u1, offset = "3 hours", name = "Pat Ient") {
  const provider = await db.providerId(providerUser);
  const slot = await db.slot(provider, offset);
  const [appt] = await db.as<Appt>(IDS.fd1, `select * from book_slot($1, $2, '555-0100', null)`, [slot, name]);
  return { appt, slot, provider };
}

/** Move an appointment in time (test-only; bypasses the guard like a migration would). */
export async function travel(db: Db, apptId: string, startOffset: string, minutes = 30) {
  await db.su(`select set_config('app.rpc', 'on', false)`);
  await db.su(
    `update appointments set start_time = now() + $2::interval,
       end_time = now() + $2::interval + make_interval(mins => $3) where id = $1`,
    [apptId, startOffset, minutes],
  );
  await db.su(`select set_config('app.rpc', '', false)`);
}

export const transition = (db: Db, user: string, id: string, status: string, reason: string | null = null) =>
  db.as(user, `select * from transition_appointment_status($1, $2::appointment_status, $3)`, [id, status, reason]);
