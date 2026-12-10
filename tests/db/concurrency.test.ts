import { describe, expect, it } from "vitest";
import pg from "pg";

/**
 * True concurrency test. PGlite is single-connection, so this one needs a real
 * Postgres with the migrations + seed applied (local Supabase or a dev project):
 *
 *   TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm test
 *
 * Two front-desk sessions race to book the same slot; exactly one must win.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("concurrent booking (real Postgres)", () => {
  it("exactly one of two simultaneous bookings succeeds", async () => {
    const admin = new pg.Client({ connectionString: url });
    const a = new pg.Client({ connectionString: url });
    const b = new pg.Client({ connectionString: url });
    await Promise.all([admin.connect(), a.connect(), b.connect()]);
    try {
      const fd = (await admin.query(`select id from profiles where role = 'front_desk' and is_active order by created_at limit 2`)).rows;
      expect(fd.length).toBeGreaterThanOrEqual(2);
      const prov = (await admin.query(`select id, profile_id from providers order by created_at limit 1`)).rows[0];
      const slot = (await admin.query(
        `insert into availability_slots (provider_id, start_time, end_time, created_by)
         values ($1, '2040-01-01 09:00+00', '2040-01-01 09:30+00', $2)
         on conflict do nothing returning id`, [prov.id, fd[0].id])).rows[0]
        ?? (await admin.query(`select id from availability_slots where provider_id = $1 and start_time = '2040-01-01 09:00+00' and archived_at is null`, [prov.id])).rows[0];

      const attempt = async (c: pg.Client, uid: string, name: string) => {
        await c.query("begin");
        await c.query("set local role authenticated");
        await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        try {
          const r = await c.query(`select id from book_slot($1, $2, null, null)`, [slot.id, name]);
          await c.query("commit");
          return { ok: true as const, id: r.rows[0].id as string };
        } catch (e) {
          await c.query("rollback");
          return { ok: false as const, error: (e as Error).message };
        }
      };

      const results = await Promise.all([attempt(a, fd[0].id, "Racer A"), attempt(b, fd[1].id, "Racer B")]);
      const winners = results.filter((r) => r.ok);
      const losers = results.filter((r) => !r.ok);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect((losers[0] as { error: string }).error).toMatch(/no longer available/);

      // Tidy up so the test can be re-run: cancel the winner (releases the slot).
      await attempt2(admin, fd[0].id, (winners[0] as { id: string }).id);
    } finally {
      await Promise.all([admin.end(), a.end(), b.end()]);
    }
  });
});

async function attempt2(c: pg.Client, uid: string, apptId: string) {
  await c.query("begin");
  await c.query("set local role authenticated");
  await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await c.query(`select transition_appointment_status($1, 'cancelled', 'test cleanup')`, [apptId]);
  await c.query("commit");
}
