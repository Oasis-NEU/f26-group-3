import { execFileSync } from "node:child_process";
import type { BrowserContext, Page } from "@playwright/test";
import { DB } from "./global-setup";

export const FRONTEND = "http://localhost:3100";
export const BACKEND = "http://localhost:5055";
const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

// Seeded students: Ana(1) Bo(2) cafe | Cy(3) Di(4) Ed(5) study | Fay(6) Gus(7) concert | Hal(8) london cafe.
export const sql = (q: string) => execFileSync("psql", ["-h", "localhost", "-d", DB, "-AtX", "-c", q], { encoding: "utf8" }).trim();

export function resetMatching() {
  sql("truncate matches cascade; delete from blocks; delete from user_availability; delete from user_interest_details; delete from user_matching_prefs");
}

// Inserts a pending match directly, for UI states that are awkward to reach through a drop.
export function insertMatch(category: string, userIds: number[], note: string | null = null, shared = "{}") {
  const id = sql(`insert into matches (category, score, shared_interests) values ('${category}', 50, '${shared}') returning id`).split("\n")[0];
  for (const u of userIds) sql(`insert into match_members (match_id, user_id, note) values ('${id}', '${uid(u)}', ${note && u === userIds[0] ? `'${note}'` : "null"})`);
  return id;
}

export async function runDrop() {
  const res = await fetch(`${BACKEND}/api/matches/drop`, { method: "POST", headers: { "x-drop-secret": "e2e-secret" } });
  return res.json() as Promise<{ saved: number; expired: number; skipped: number }>;
}

// A browser logged in as seeded student n (the fake Supabase treats the token as the user id).
export async function pageAs(context: BrowserContext, n: number): Promise<Page> {
  const ctx = await context.browser()!.newContext();
  await ctx.addCookies([{ name: "sb_access", value: uid(n), url: FRONTEND }]);
  return ctx.newPage();
}
