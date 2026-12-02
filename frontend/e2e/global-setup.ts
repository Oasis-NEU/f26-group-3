import { execFileSync } from "node:child_process";
import path from "node:path";

export const DB = "sq_e2e_ui";
const migrations = path.join(__dirname, "../../supabase/migrations");

const psql = (db: string, args: string[]) => execFileSync("psql", ["-h", "localhost", "-d", db, "-q", "-v", "ON_ERROR_STOP=1", ...args], { stdio: ["ignore", "ignore", "inherit"] });

// Fresh local Postgres with Supabase's roles/auth table stubbed, the real
// matching migrations applied, and 8 seeded students (see e2e/users.ts).
// Next compiles each route on first request in dev, which would eat the first
// tests' timeouts, so touch every page the tests use before they start.
async function warmUp() {
  for (const route of ["/login", "/quests", "/profile"]) await fetch(`http://localhost:3100${route}`).catch(() => {});
}

export default async function globalSetup() {
  psql("postgres", ["-c", `drop database if exists ${DB}`, "-c", `create database ${DB}`]);
  psql(DB, ["-c", `
    do $$ begin create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    exception when duplicate_object then null; end $$;
    create schema auth;
    create table auth.users (id uuid primary key, email_confirmed_at timestamptz, created_at timestamptz default now());
    create table public.users (user_id uuid primary key references auth.users(id), username text unique, northeastern_email text);
    create table public.user_information (user_id uuid primary key references public.users(user_id), first_name text,
      academic_year text, gender text, major text, campus text, interests text[]);`]);
  for (const file of ["20261201000000_matching.sql", "20261202000000_matching_prefs.sql"]) {
    psql(DB, ["-f", path.join(migrations, file)]);
  }
  psql(DB, ["-c", `
    insert into auth.users (id, email_confirmed_at) select ('00000000-0000-0000-0000-00000000000'||g)::uuid, now() from generate_series(1,8) g;
    insert into public.users select id, 'user'||right(id::text,1), 'user'||right(id::text,1)||'@northeastern.edu' from auth.users;
    insert into public.user_information values
      ('00000000-0000-0000-0000-000000000001','Ana','2nd','woman','CS','boston','{cafe}'),
      ('00000000-0000-0000-0000-000000000002','Bo','2nd','man','CS','boston','{cafe}'),
      ('00000000-0000-0000-0000-000000000003','Cy','3rd','man','CS','boston','{study}'),
      ('00000000-0000-0000-0000-000000000004','Di','3rd','woman','CS','boston','{study}'),
      ('00000000-0000-0000-0000-000000000005','Ed','3rd','man','CS','boston','{study}'),
      ('00000000-0000-0000-0000-000000000006','Fay','4th','woman','CS','boston','{concert}'),
      ('00000000-0000-0000-0000-000000000007','Gus','4th','man','CS','boston','{concert}'),
      ('00000000-0000-0000-0000-000000000008','Hal','2nd','man','CS','london','{cafe}');`]);
  await warmUp();
}
