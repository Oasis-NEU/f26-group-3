import { test } from "vitest";
import assert from "node:assert/strict";
import { buildMatchingInputs } from "../services/matching/fromRows.js";
import { runQuestDrop } from "../services/matching/index.js";

// Supabase Auth ids are uuids.
const A = "0b6f9a52-1a7e-4c1e-9f41-000000000001";
const B = "0b6f9a52-1a7e-4c1e-9f41-000000000002";
const C = "0b6f9a52-1a7e-4c1e-9f41-000000000003";
const D = "0b6f9a52-1a7e-4c1e-9f41-000000000004";

// Same shape load_matching_inputs() returns.
const rows = {
  users: [A, B, C].map((id) => ({ id, created_at: "2026-10-01T00:00:00Z" })), // D not verified
  profiles: [A, B, C, D].map((id) => ({
    user_id: id, gender: "woman", year: "2nd", campus: "boston",
    group_size_pref: "1on1", gender_pref: [], year_pref: null,
  })),
  categories: [A, B, C, D].map((id) => ({ user_id: id, category: "cafe", interest_details: ["fenway"] })),
  blocks: [{ reporter_id: B, target_id: A }],
  members: [{ match_id: "m1", user_id: A }, { match_id: "m1", user_id: C }],
  matches: [{ id: "m1", category: "cafe" }],
};

test("only verified users, empty prefs mean open", () => {
  const { users } = buildMatchingInputs(rows);
  assert.deepEqual(users.map((u) => u.userId), [A, B, C]);
  assert.equal(users[0].genderPref, null);
  assert.equal(users[0].hasBeenMatched, true);
  assert.equal(users[1].hasBeenMatched, false);
});

test("blocks and past matches keep pairs apart (uuid ids)", () => {
  const { users, history } = buildMatchingInputs(rows);
  assert.ok(history.isBlocked(A, B));
  assert.ok(history.wasSeen("cafe", C, A));
  // A is blocked by B and already matched with C, so only B + C can pair.
  const cafe = runQuestDrop(users, { history }).cafe;
  assert.deepEqual(cafe.map((m) => m.memberIds), [[B, C]]);
});

test("empty database gives an empty drop", () => {
  const empty = { users: [], profiles: [], categories: [], blocks: [], members: [], matches: [] };
  const { users, history } = buildMatchingInputs(empty);
  const drop = runQuestDrop(users, { history });
  assert.ok(Object.values(drop).every((list) => list.length === 0));
});
