// Run with `npm test` (uses Node's built-in test runner, no dependencies).
import { test } from "node:test";
import assert from "node:assert/strict";

import { makeConfig } from "../services/matching/config.js";
import { runQuestDrop, WIDENED_NOTE } from "../services/matching/engine.js";
import { passesHardFilters } from "../services/matching/filters.js";
import { Campus, Category, GroupSize, makeHistory, normalizeUser } from "../services/matching/models.js";
import { scorePair } from "../services/matching/scoring.js";
import { makeUsers } from "../services/matching/synthetic.js";

const NOW = new Date("2026-11-02T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const CFG = makeConfig();
const EMPTY = makeHistory();

const user = (userId, overrides = {}) => ({
  userId,
  campus: Campus.BOSTON,
  year: 2,
  gender: "woman",
  interests: { [Category.CAFE]: ["fenway"] },
  availability: ["mon:evening"],
  createdAt: new Date(NOW - 90 * DAY),
  hasBeenMatched: true,
  ...overrides,
});

const ok = (a, b, cat = Category.CAFE, history = EMPTY, relax = 0) =>
  passesHardFilters(normalizeUser(a), normalizeUser(b), cat, history, CFG, relax);

const score = (a, b, cat = Category.CAFE) =>
  scorePair(normalizeUser(a), normalizeUser(b), cat, CFG, NOW);

// ---------- hard filters ----------

test("same campus required", () => {
  assert.ok(ok(user(1), user(2)));
  assert.ok(!ok(user(1), user(2, { campus: Campus.LONDON })));
});

test("dialogues match on program, not campus", () => {
  const d = Category.DIALOGUE;
  const a = user(1, { interests: { [d]: ["dialogue_japan"] } });
  const b = user(2, { campus: Campus.OAKLAND, interests: { [d]: ["dialogue_japan"] } });
  const c = user(3, { interests: { [d]: ["dialogue_peru"] } });
  assert.ok(ok(a, b, d));
  assert.ok(!ok(a, c, d));
});

test("concert buddies must share a concert", () => {
  const c = Category.CONCERT;
  const a = user(1, { interests: { [c]: ["concert_01"] } });
  assert.ok(ok(a, user(2, { interests: { [c]: ["concert_01", "concert_02"] } }), c));
  assert.ok(!ok(a, user(3, { interests: { [c]: ["concert_09"] } }), c));
});

test("gender preference checked both ways", () => {
  const a = user(1, { genderPref: ["woman"] });
  assert.ok(ok(a, user(2)));
  assert.ok(!ok(a, user(3, { gender: "man" })));
  assert.ok(!ok(user(4, { gender: "man" }), user(5, { genderPref: ["woman"] })));
});

test("unspecified gender only fits open or explicit prefs", () => {
  const a = user(1, { gender: "unspecified" });
  assert.ok(ok(a, user(2)));
  assert.ok(!ok(a, user(3, { genderPref: ["woman"] })));
  assert.ok(ok(a, user(4, { genderPref: ["woman", "unspecified"] })));
});

test("year preference and relaxation", () => {
  const a = user(1, { year: 2, yearPref: [2] });
  const b = user(2, { year: 3 });
  assert.ok(!ok(a, b));
  assert.ok(ok(a, b, Category.CAFE, EMPTY, 1));
});

test("first-year band is hard for night plans, even when relaxing", () => {
  const n = Category.NIGHT;
  const fy = user(1, { year: 1, interests: { [n]: ["comedy"] } });
  const senior = user(2, { year: 4, interests: { [n]: ["comedy"] } });
  assert.ok(!ok(fy, senior, n));
  assert.ok(!ok(fy, senior, n, EMPTY, 5));
});

test("first-year band is a penalty elsewhere", () => {
  const fy = user(1, { year: 1 });
  assert.ok(ok(fy, user(2, { year: 4 })));
  assert.ok(score(fy, user(2, { year: 4 })) < score(fy, user(3, { year: 2 })));
});

test("blocked and seen pairs excluded", () => {
  const h = makeHistory({ blocked: [[2, 1]], seen: { [Category.CAFE]: [[1, 3]] } });
  assert.ok(!ok(user(1), user(2), Category.CAFE, h));
  assert.ok(!ok(user(1), user(3), Category.CAFE, h));
  const gym = { interests: { [Category.GYM]: ["marino"] } };
  assert.ok(ok(user(1, gym), user(3, gym), Category.GYM, h)); // seen is per category
});

// ---------- scoring ----------

test("interest overlap outweighs other signals", () => {
  const a = user(1);
  const same = user(2, { availability: [] });
  const diff = user(3, { interests: { [Category.CAFE]: ["cambridge"] } });
  assert.ok(score(a, same) > score(a, diff));
});

test("new user bonus", () => {
  const fresh = user(2, { createdAt: new Date(NOW - 2 * DAY), hasBeenMatched: false });
  assert.ok(score(user(1), fresh) > score(user(1), user(3)));
});

// ---------- engine ----------

test("one match per user per category", () => {
  const users = Array.from({ length: 7 }, (_, i) => user(i + 1));
  const cafe = runQuestDrop(users, { now: NOW })[Category.CAFE];
  const ids = cafe.flatMap((m) => m.memberIds);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(cafe.length, 3); // 7 users -> 3 pairs, 1 left over
});

test("best pair wins", () => {
  const c = Category.CAFE;
  const users = [
    user(1, { interests: { [c]: ["fenway", "back_bay"] } }),
    user(2, { interests: { [c]: ["fenway", "back_bay"] } }),
    user(3, { interests: { [c]: ["cambridge"] } }),
    user(4, { interests: { [c]: ["north_end"] } }),
  ];
  const pairsFound = runQuestDrop(users, { now: NOW })[c].map((m) => [...m.memberIds].sort().join(","));
  assert.ok(pairsFound.includes("1,2"));
});

test("widened note only for the relaxed user", () => {
  const [m] = runQuestDrop([user(1, { yearPref: [2] }), user(2, { year: 3 })], { now: NOW })[Category.CAFE];
  assert.deepEqual(m.notes, { 1: [WIDENED_NOTE] });
});

test("groups are mutually compatible and sized", () => {
  const s = Category.STUDY;
  const users = Array.from({ length: 9 }, (_, i) =>
    user(i + 1, { interests: { [s]: ["CS3500"] }, groupSizePref: GroupSize.SMALL }));
  users[0].gender = users[1].gender = users[2].gender = "man";
  users[8].genderPref = ["woman"]; // can't be grouped with 1-3
  const groups = runQuestDrop(users, { now: NOW })[s];
  const placed = groups.flatMap((g) => g.memberIds);
  assert.equal(new Set(placed).size, placed.length);
  const byId = new Map(users.map((u) => [u.userId, u]));
  for (const g of groups) {
    assert.ok(g.memberIds.length >= CFG.minGroupSize && g.memberIds.length <= 4);
    for (const i of g.memberIds)
      for (const j of g.memberIds)
        if (i < j) assert.ok(ok(byId.get(i), byId.get(j), s));
  }
});

test("deterministic", () => {
  const users = makeUsers(150, 3, NOW);
  const ids = (d) => Object.fromEntries(Object.entries(d).map(([c, v]) => [c, v.map((m) => m.memberIds)]));
  assert.deepEqual(ids(runQuestDrop(users, { now: NOW })), ids(runQuestDrop(users, { now: NOW })));
});
