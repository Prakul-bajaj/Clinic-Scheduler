import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Boots an in-process Postgres (PGlite), stubs the pieces of Supabase the
 * migrations depend on (auth.users, auth.uid(), the three API roles and their
 * default grants) and applies every migration in order.
 */
const BOOTSTRAP = `
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase's default privileges for the public schema:
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export const IDS = {
  fd1: "00000000-0000-0000-0000-0000000000f1",
  fd2: "00000000-0000-0000-0000-0000000000f2",
  u1: "00000000-0000-0000-0000-000000000101",
  u2: "00000000-0000-0000-0000-000000000102",
  u3: "00000000-0000-0000-0000-000000000103",
  inactive: "00000000-0000-0000-0000-000000000199",
} as const;

export async function createDb() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(BOOTSTRAP);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  // Fixtures (inserted as the superuser, like the seed script does with service_role).
  await db.exec(`
    insert into auth.users (id, email) values
      ('${IDS.fd1}', 'fd1@x.test'), ('${IDS.fd2}', 'fd2@x.test'),
      ('${IDS.u1}', 'p1@x.test'), ('${IDS.u2}', 'p2@x.test'),
      ('${IDS.u3}', 'p3@x.test'), ('${IDS.inactive}', 'gone@x.test');
    insert into profiles (id, full_name, role, is_active) values
      ('${IDS.fd1}', 'Front Desk One', 'front_desk', true),
      ('${IDS.fd2}', 'Front Desk Two', 'front_desk', true),
      ('${IDS.u1}', 'Dr One', 'provider', true),
      ('${IDS.u2}', 'Dr Two', 'provider', true),
      ('${IDS.u3}', 'Dr Three', 'provider', true),
      ('${IDS.inactive}', 'Gone Staff', 'front_desk', false);
    insert into providers (profile_id, specialty, display_name) values
      ('${IDS.u1}', 'Dentistry', 'Dr One'),
      ('${IDS.u2}', 'Physiotherapy', 'Dr Two'),
      ('${IDS.u3}', 'Cardiology', 'Dr Three');
  `);
  return new Db(db);
}

type Row = Record<string, unknown>;

export class Db {
  constructor(public readonly raw: PGlite) {}

  /** Run SQL as a signed-in user (role `authenticated`, auth.uid() = userId). */
  async as<T = Row>(userId: string, sql: string, params: unknown[] = []): Promise<T[]> {
    await this.raw.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
    try {
      return (await this.raw.query<T>(sql, params)).rows;
    } finally {
      await this.raw.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  }

  /** Run SQL as the anonymous API role. */
  async asAnon<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.raw.exec(`set role anon;`);
    try {
      return (await this.raw.query<T>(sql, params)).rows;
    } finally {
      await this.raw.exec(`reset role;`);
    }
  }

  /** Run SQL as the database owner (fixtures, time travel). */
  async su<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.raw.query<T>(sql, params)).rows;
  }

  async providerId(userId: string): Promise<string> {
    return (await this.su<{ id: string }>(`select id from providers where profile_id = $1`, [userId]))[0].id;
  }

  /** Create a future available slot for a provider (as that provider's owner). */
  async slot(providerId: string, startOffset: string, minutes = 30): Promise<string> {
    const r = await this.su<{ id: string }>(
      `insert into availability_slots (provider_id, start_time, end_time, created_by)
       select $1, now() + $2::interval, now() + $2::interval + make_interval(mins => $3), $4
       returning id`,
      [providerId, startOffset, minutes, IDS.fd1],
    );
    return r[0].id;
  }
}

export async function expectError(p: Promise<unknown>, pattern: RegExp) {
  try {
    await p;
  } catch (e) {
    const msg = (e as Error).message;
    if (!pattern.test(msg)) throw new Error(`Expected error matching ${pattern}, got: ${msg}`);
    return;
  }
  throw new Error(`Expected error matching ${pattern}, but the call succeeded`);
}
