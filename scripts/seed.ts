/**
 * Demo seed. Run with `npm run seed` after applying the migrations.
 *
 * Uses the SERVICE ROLE key (server-side only, never shipped to the browser) to create the auth users
 * and to write history that the app itself would refuse to create (appointments in the past, in every
 * status, with their timeline). Safe to re-run: it skips anything that already exists.
 * To start from a clean slate use `supabase db reset` (the timeline table is append-only by design).
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { addDays, format } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import type { Database } from "../src/types/database";

config({ path: ".env.local" });
config();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TZ = process.env.NEXT_PUBLIC_CLINIC_TIMEZONE || "Asia/Kolkata";
if (!url || !serviceKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const PASSWORD = "Clinic#Demo2026";

const FRONT_DESK = [
  { email: "frontdesk1@clinic.test", name: "Priya Sharma" },
  { email: "frontdesk2@clinic.test", name: "Rahul Verma" },
];
const PROVIDERS = [
  { email: "dr.mehta@clinic.test", name: "Dr. Anita Mehta", specialty: "General Medicine" },
  { email: "dr.iyer@clinic.test", name: "Dr. Suresh Iyer", specialty: "Dentistry" },
  { email: "dr.khan@clinic.test", name: "Dr. Farah Khan", specialty: "Physiotherapy" },
  { email: "dr.rao@clinic.test", name: "Dr. Vikram Rao", specialty: "Cardiology" },
];
const PATIENTS = [
  "Aarav Patel", "Diya Nair", "Kabir Singh", "Meera Joshi", "Rohan Gupta", "Sana Ali", "Vihaan Reddy", "Isha Kapoor",
  "Arjun Menon", "Tara Bose", "Nikhil Das", "Pooja Rane", "Karan Malhotra", "Anjali Desai", "Dev Chauhan", "Riya Sethi",
  "Manav Shah", "Zoya Qureshi", "Harsh Vora", "Neha Pillai", "Yash Thakur", "Kiara Bhat", "Ishaan Roy", "Mira Kulkarni",
];
const NOTES = [
  "Patient reports improvement since last visit. Vitals stable. Continue current plan.",
  "Examined and discussed treatment options. Follow-up in two weeks.",
  "Procedure completed without complications. Aftercare instructions given.",
  "Mild discomfort on movement; exercises demonstrated and written plan provided.",
];

const check = <D>(res: { data: D; error: { message: string } | null }, what: string): NonNullable<D> => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<D>;
};

async function ensureUser(email: string, fullName: string): Promise<string> {
  const created = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } });
  if (created.data.user) return created.data.user.id;
  const list = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = list.data.users.find((u) => u.email === email);
  if (!existing) throw new Error(`Could not create or find ${email}: ${created.error?.message}`);
  await db.auth.admin.updateUserById(existing.id, { password: PASSWORD });
  return existing.id;
}

async function main() {
  console.log("Creating users and profiles…");
  const fdIds: string[] = [];
  for (const u of FRONT_DESK) {
    const id = await ensureUser(u.email, u.name);
    check(await db.from("profiles").upsert({ id, full_name: u.name, role: "front_desk", is_active: true }), "profile");
    fdIds.push(id);
  }
  const providers: { id: string; profileId: string; name: string }[] = [];
  for (const p of PROVIDERS) {
    const profileId = await ensureUser(p.email, p.name);
    check(await db.from("profiles").upsert({ id: profileId, full_name: p.name, role: "provider", is_active: true }), "profile");
    const row = check(
      await db.from("providers").upsert({ profile_id: profileId, specialty: p.specialty, display_name: p.name }, { onConflict: "profile_id" }).select("id").single(),
      "provider",
    );
    providers.push({ id: row.id, profileId, name: p.name });
  }
  const fd = fdIds[0];

  const { count } = await db.from("availability_slots").select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) {
    console.log("Slots already exist: skipping schedule and appointment seeding.");
    return printCredentials();
  }

  // ---- slots: 7 days of history + 14 days ahead, 09-12 and 14-17 clinic time, 30 minutes each
  console.log("Generating slots…");
  const today = format(new Date(), "yyyy-MM-dd");
  const slotRows: Database["public"]["Tables"]["availability_slots"]["Insert"][] = [];
  const dayOf = (offset: number) => format(addDays(new Date(`${today}T00:00:00`), offset), "yyyy-MM-dd");
  for (let off = -7; off <= 14; off++) {
    const day = dayOf(off);
    for (const p of providers) {
      for (const [from, to] of [[9, 12], [14, 17]]) {
        for (let h = from * 2; h < to * 2; h++) {
          const hh = String(Math.floor(h / 2)).padStart(2, "0");
          const mm = h % 2 ? "30" : "00";
          const start = fromZonedTime(`${day}T${hh}:${mm}:00`, TZ);
          slotRows.push({
            provider_id: p.id, start_time: start.toISOString(), end_time: new Date(start.getTime() + 30 * 60_000).toISOString(),
            status: "available", created_by: p.profileId,
          });
        }
      }
    }
  }
  for (let i = 0; i < slotRows.length; i += 400) check(await db.from("availability_slots").insert(slotRows.slice(i, i + 400)), "insert slots");

  const slots = check(await db.from("availability_slots").select("*").order("start_time"), "load slots");
  const now = Date.now();
  const H = 3_600_000;
  const t = (s: { start_time: string }) => Date.parse(s.start_time);
  const profileOf = new Map(providers.map((p) => [p.id, p.profileId]));
  const used = new Set<string>();
  const take = (pred: (s: (typeof slots)[number]) => boolean, n: number, reverse = false) => {
    const out: typeof slots = [];
    const pool = reverse ? [...slots].reverse() : slots;
    const perProvider = new Map<string, number>();
    for (const s of pool) {
      if (out.length >= n) break;
      if (used.has(s.id) || !pred(s)) continue;
      const c = perProvider.get(s.provider_id) ?? 0;
      if (c >= Math.ceil(n / providers.length)) continue; // spread across providers
      perProvider.set(s.provider_id, c + 1);
      used.add(s.id);
      out.push(s);
    }
    return out;
  };

  type Status = Database["public"]["Tables"]["appointments"]["Row"]["status"];
  let patientIdx = 0;
  const nextPatient = () => PATIENTS[patientIdx++ % PATIENTS.length];
  const clamp = (ms: number) => new Date(Math.min(ms, now - 60_000)).toISOString();
  const apptIds: { id: string; providerId: string; status: Status }[] = [];

  async function book(slot: (typeof slots)[number], status: Status, opts: { dismissed?: boolean; reason?: string } = {}) {
    const start = t(slot);
    const end = Date.parse(slot.end_time);
    const bookedAt = start - 2 * 24 * H;
    const providerProfile = profileOf.get(slot.provider_id)!;
    const name = nextPatient();
    const appt = check(
      await db.from("appointments").insert({
        slot_id: slot.id, scheduling_provider_id: slot.provider_id, patient_name: name,
        patient_phone: `+91 98${String(10000000 + Math.floor(Math.random() * 89999999))}`,
        status, cancellation_reason: status === "cancelled" ? (opts.reason ?? "Patient could not attend") : null,
        start_time: slot.start_time, end_time: slot.end_time, created_by: fd,
        created_at: clamp(bookedAt), updated_at: clamp(bookedAt),
        dismissed_at: opts.dismissed ? new Date(now - 20 * 60_000).toISOString() : null,
        dismissed_by: opts.dismissed ? fd : null,
      }).select("id").single(),
      "insert appointment",
    );
    if (status !== "cancelled") check(await db.from("availability_slots").update({ status: "booked" }).eq("id", slot.id), "book slot");

    const events: Database["public"]["Tables"]["appointment_events"]["Insert"][] = [];
    const ev = (event_type: string, from: Status | null, to: Status | null, at: number, actor: string, role: "front_desk" | "provider", details = {}) =>
      events.push({ appointment_id: appt.id, event_type, from_status: from, to_status: to, actor_id: actor, actor_role: role, details, created_at: clamp(at) });
    ev("booked", null, "requested", bookedAt, fd, "front_desk", { patient_name: name });
    if (status === "cancelled") ev("cancelled", "requested", "cancelled", bookedAt + 6 * H, fd, "front_desk", { reason: opts.reason ?? "Patient could not attend" });
    if (["confirmed", "checked_in", "completed", "no_show"].includes(status)) ev("status_changed", "requested", "confirmed", bookedAt + 3 * H, fdIds[1], "front_desk");
    if (["checked_in", "completed"].includes(status)) ev("status_changed", "confirmed", "checked_in", start + 3 * 60_000, providerProfile, "provider");
    if (status === "completed") ev("status_changed", "checked_in", "completed", end, providerProfile, "provider");
    if (status === "no_show") ev("status_changed", "confirmed", "no_show", start + 20 * 60_000, providerProfile, "provider");
    check(await db.from("appointment_events").insert(events), "insert events");
    apptIds.push({ id: appt.id, providerId: slot.provider_id, status });
    return { id: appt.id, start, end, providerProfile, providerId: slot.provider_id };
  }

  console.log("Creating appointments…");
  const completed = take((s) => t(s) < now - 3 * H, 12, true);
  const noShows = take((s) => t(s) < now - 3 * H, 5, true);
  const cancelledPast = take((s) => t(s) < now - 3 * H, 3, true);
  const checkedIn = take((s) => t(s) < now && t(s) > now - 3 * H, 2, true);
  const overdue = take((s) => t(s) < now && t(s) > now - 3 * H, 1, true); // confirmed, start passed -> "mark no-show" demo
  const alerts = take((s) => t(s) > now + 1 * H && t(s) < now + 23 * H, 5);
  const soonConfirmed = take((s) => t(s) > now + 1 * H && t(s) < now + 23 * H, 3);
  const later = take((s) => t(s) > now + 25 * H, 12);
  const laterRequested = take((s) => t(s) > now + 25 * H, 4);
  const laterCancelled = take((s) => t(s) > now + 25 * H, 2);

  const written: Awaited<ReturnType<typeof book>>[] = [];
  for (const s of completed) written.push(await book(s, "completed"));
  for (const s of noShows) await book(s, "no_show");
  for (const s of cancelledPast) await book(s, "cancelled", { reason: "Patient called to cancel" });
  for (const s of checkedIn) written.push(await book(s, "checked_in"));
  for (const s of overdue) await book(s, "confirmed");
  for (const [i, s] of alerts.entries()) await book(s, "requested", { dismissed: i === 0 });
  for (const s of soonConfirmed) await book(s, "confirmed");
  for (const s of later) await book(s, "confirmed");
  for (const s of laterRequested) await book(s, "requested");
  for (const s of laterCancelled) await book(s, "cancelled", { reason: "Rescheduled by patient" });

  // ---- visit notes (completed + checked-in visits)
  console.log("Adding visit notes and supporting providers…");
  for (const [i, w] of written.entries()) {
    const note = check(
      await db.from("visit_notes").insert({
        appointment_id: w.id, author_provider_id: w.providerId, content: NOTES[i % NOTES.length],
        created_at: new Date(Math.min(w.end, now - 120_000)).toISOString(), updated_at: new Date(Math.min(w.end, now - 120_000)).toISOString(),
      }).select("id").single(),
      "insert note",
    );
    check(await db.from("appointment_events").insert({
      appointment_id: w.id, event_type: "note_added", actor_id: w.providerProfile, actor_role: "provider",
      details: { note_id: note.id, author_provider_id: w.providerId }, created_at: new Date(Math.min(w.end, now - 120_000)).toISOString(),
    }), "note event");
  }

  // ---- a few supporting providers
  const supportTargets = apptIds.filter((a) => ["completed", "confirmed", "checked_in"].includes(a.status)).slice(0, 4);
  for (const [i, a] of supportTargets.entries()) {
    const other = providers.find((p) => p.id !== a.providerId && p.id !== providers[i % providers.length].id) ?? providers.find((p) => p.id !== a.providerId)!;
    check(await db.from("appointment_supporting_providers").insert({ appointment_id: a.id, provider_id: other.id, added_by: fd }), "supporting");
    check(await db.from("appointment_events").insert({
      appointment_id: a.id, event_type: "supporting_added", actor_id: fd, actor_role: "front_desk",
      details: { provider_id: other.id, provider_name: other.name }, created_at: new Date(now - 90_000).toISOString(),
    }), "supporting event");
  }

  // ---- two archived future slots (to demo restore)
  const spare = slots.filter((s) => !used.has(s.id) && t(s) > now + 48 * H).slice(0, 2);
  for (const s of spare) check(await db.from("availability_slots").update({ archived_at: new Date().toISOString() }).eq("id", s.id), "archive");

  console.log(`Seeded ${slots.length} slots and ${apptIds.length} appointments.`);
  printCredentials();
}

function printCredentials() {
  console.log("\nDemo credentials (password for all accounts: " + PASSWORD + ")");
  for (const u of FRONT_DESK) console.log(`  front desk  ${u.email}`);
  for (const p of PROVIDERS) console.log(`  provider    ${p.email}  (${p.specialty})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
