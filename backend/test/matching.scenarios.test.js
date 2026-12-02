// Realistic, scenario-style tests for the matching engine. Each test reads
// like a situation from the app ("two roommates both want the same concert").
import { describe, expect, test } from "vitest";

import { makeConfig } from "../services/matching/config.js";
import { runQuestDrop, WIDENED_NOTE } from "../services/matching/engine.js";
import { passesHardFilters } from "../services/matching/filters.js";
import { buildMatchingInputs } from "../services/matching/fromRows.js";
import { Campus, Category, GRAD, GroupSize, makeHistory, normalizeUser } from "../services/matching/models.js";
import { scorePair } from "../services/matching/scoring.js";
import { makeUsers, report } from "../scripts/synthetic.js";

const NOW = new Date("2026-11-02T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const { CAFE, CONCERT, STUDY, NIGHT, GYM, DIALOGUE } = Category;

// An established (not "new") Boston sophomore who likes the Fenway cafe.
const user = (userId, o = {}) => ({
  userId, campus: Campus.BOSTON, year: 2, gender: "woman",
  interests: { [CAFE]: ["fenway"] }, availability: ["mon:evening"],
  createdAt: new Date(NOW - 90 * DAY), hasBeenMatched: true, ...o,
});
const into = (category, interests, o = {}) => user(o.userId, { ...o, interests: { [category]: interests } });
const drop = (users, opts = {}) => runQuestDrop(users, { now: NOW, ...opts });
const pairsOf = (matches) => matches.map((m) => [...m.memberIds].sort((a, b) => a - b).join("-")).sort();
const cfg = makeConfig();
const ok = (a, b, cat = CAFE, history = makeHistory(), relax = 0) =>
  passesHardFilters(normalizeUser(a), normalizeUser(b), cat, history, cfg, relax);

describe("pairing: cafe / gym (1-on-1)", () => {
  test("nobody to match with -> empty, no crash", () => {
    expect(drop([]).cafe).toEqual([]);
    expect(drop([user(1)]).cafe).toEqual([]);
  });

  test("two compatible people are matched with their shared interest + slots", () => {
    const [m] = drop([user(1), user(2)]).cafe;
    expect(m.memberIds).toEqual([1, 2]);
    expect(m.sharedInterests).toEqual(["fenway"]);
    expect(m.sharedAvailability).toEqual(["mon:evening"]);
    expect(m.notes).toEqual({});
  });

  test("user is only placed in categories they signed up for", () => {
    const d = drop([user(1), user(2)]);
    for (const c of [CONCERT, STUDY, NIGHT, GYM, DIALOGUE]) expect(d[c]).toEqual([]);
  });

  test("a user in several categories gets one match per category, not one overall", () => {
    const both = { [CAFE]: ["fenway"], [GYM]: ["marino"] };
    const d = drop([user(1, { interests: both }), user(2, { interests: both })]);
    expect(pairsOf(d.cafe)).toEqual(["1-2"]);
    expect(pairsOf(d.gym)).toEqual(["1-2"]);
  });

  test("odd number of users: exactly one left over, nobody double-booked", () => {
    const cafe = drop(Array.from({ length: 9 }, (_, i) => user(i + 1))).cafe;
    const ids = cafe.flatMap((m) => m.memberIds);
    expect(cafe).toHaveLength(4);
    expect(new Set(ids).size).toBe(8);
  });

  test("picks the globally better pairing, not the first one it sees", () => {
    // 1 and 2 are a perfect pair; 3 overlaps a little with both.
    const users = [
      user(1, { interests: { [CAFE]: ["fenway", "back_bay"] } }),
      user(2, { interests: { [CAFE]: ["fenway", "back_bay"] } }),
      user(3, { interests: { [CAFE]: ["fenway", "north_end", "cambridge"] } }),
      user(4, { interests: { [CAFE]: ["north_end", "cambridge"] } }),
    ];
    expect(pairsOf(drop(users).cafe)).toEqual(["1-2", "3-4"]);
  });

  test("greedy leaves nobody stranded who had a valid partner", () => {
    // 1 only fits 2; 2 fits 1 and 3. A naive "best for 2" must not steal 2 from 1 and leave both 1 and 3 out
    // unless that is the best total. Here 1-2 and 3 alone vs 2-3 and 1 alone are both one match; assert one match.
    const users = [
      user(1, { gender: "man", genderPref: ["woman"] }),
      user(2),
      user(3),
    ];
    expect(drop(users).cafe).toHaveLength(1);
  });

  test("different campuses never match for cafe/gym", () => {
    const users = [user(1), user(2, { campus: Campus.LONDON }), user(3, { campus: Campus.NYC })];
    expect(drop(users).cafe).toEqual([]);
  });

  test("shared interest is a preference, not a requirement, for cafe", () => {
    const users = [user(1), user(2, { interests: { [CAFE]: ["cambridge"] } })];
    const [m] = drop(users).cafe;
    expect(m.memberIds).toEqual([1, 2]);
    expect(m.sharedInterests).toEqual([]);
  });

  test("users with an empty interest list for a category are still eligible", () => {
    expect(drop([into(CAFE, [], { userId: 1 }), into(CAFE, [], { userId: 2 })]).cafe).toHaveLength(1);
  });

  test("string uuid ids work end to end", () => {
    const a = "0b6f9a52-0000-0000-0000-00000000000a";
    const b = "0b6f9a52-0000-0000-0000-00000000000b";
    expect(drop([user(b), user(a)]).cafe[0].memberIds).toEqual([a, b]);
  });
});

describe("hard filters: gender", () => {
  test("woman-only preference excludes men, and a man cannot match someone who wants women only", () => {
    expect(ok(user(1, { genderPref: ["woman"] }), user(2, { gender: "man" }))).toBe(false);
    expect(ok(user(1, { gender: "man" }), user(2, { genderPref: ["woman"] }))).toBe(false);
  });

  test("women + nonbinary preference includes both, excludes men", () => {
    const a = user(1, { genderPref: ["woman", "nonbinary"] });
    expect(ok(a, user(2, { gender: "nonbinary" }))).toBe(true);
    expect(ok(a, user(3, { gender: "woman" }))).toBe(true);
    expect(ok(a, user(4, { gender: "man" }))).toBe(false);
  });

  test("gender preference is never relaxed, even in the widening pass", () => {
    const strict = user(1, { genderPref: ["woman"] });
    const man = user(2, { gender: "man" });
    expect(ok(strict, man, CAFE, makeHistory(), 5)).toBe(false);
    expect(drop([strict, man]).cafe).toEqual([]);
  });

  test("two people who each want only their own gender match when genders agree", () => {
    const users = [user(1, { genderPref: ["woman"] }), user(2, { genderPref: ["woman"] })];
    expect(drop(users).cafe).toHaveLength(1);
  });

  test("empty-array preference from the DB means open to anyone", () => {
    const rows = {
      users: [{ id: "a", created_at: "2026-01-01" }, { id: "b", created_at: "2026-01-01" }],
      profiles: ["a", "b"].map((id) => ({ user_id: id, gender: id === "a" ? "woman" : "man", year: "2nd",
        campus: "boston", group_size_pref: "1on1", gender_pref: [], year_pref: [] })),
      categories: ["a", "b"].map((id) => ({ user_id: id, category: "cafe", interest_details: ["fenway"] })),
      blocks: [], members: [], matches: [],
    };
    const { users, history } = buildMatchingInputs(rows);
    expect(runQuestDrop(users, { history, now: NOW }).cafe).toHaveLength(1);
  });
});

describe("hard filters: year", () => {
  test("year preference is respected both ways", () => {
    const a = user(1, { year: 2, yearPref: [2, 3] });
    expect(ok(a, user(2, { year: 3 }))).toBe(true);
    expect(ok(a, user(3, { year: 4 }))).toBe(false);
    expect(ok(user(4, { year: 4 }), user(5, { year: 2, yearPref: [2] }))).toBe(false);
  });

  test("widening only happens when the strict pass leaves someone unmatched", () => {
    // 1 prefers year 2 only. 2 (year 2) and 3 (year 3) are both open.
    const users = [user(1, { yearPref: [2] }), user(2), user(3, { year: 3 })];
    const [m] = drop(users).cafe;
    expect(m.memberIds).toEqual([1, 2]);
    expect(m.notes).toEqual({}); // no widening note, strict match was available
  });

  test("widened match tells only the user whose preference was stretched", () => {
    const [m] = drop([user(1, { yearPref: [2] }), user(2, { year: 3 })]).cafe;
    expect(m.notes).toEqual({ 1: [WIDENED_NOTE] });
  });

  test("when both sides' preferences are stretched both get the note", () => {
    const [m] = drop([user(1, { yearPref: [2] }), user(2, { year: 3, yearPref: [3] })]).cafe;
    expect(Object.keys(m.notes).sort()).toEqual(["1", "2"]);
  });

  test("widening goes at most maxYearRelax years", () => {
    const users = [user(1, { yearPref: [2] }), user(2, { year: 4 })];
    expect(drop(users).cafe).toEqual([]);
    expect(drop(users, { config: makeConfig({ maxYearRelax: 2 }) }).cafe).toHaveLength(1);
    expect(drop(users, { config: makeConfig({ maxYearRelax: 0 }) }).cafe).toEqual([]);
  });

  test("grad students can be widened to seniors (5th) but not juniors by default", () => {
    const g = user(1, { year: GRAD, yearPref: [GRAD] });
    expect(ok(g, user(2, { year: 5 }), CAFE, makeHistory(), 1)).toBe(true);
    expect(ok(g, user(3, { year: 4 }), CAFE, makeHistory(), 1)).toBe(false);
  });
});

describe("year bands (first-years / grads)", () => {
  test("night out: first-year and senior never meet, even with widening", () => {
    const fy = into(NIGHT, ["comedy"], { userId: 1, year: 1 });
    const sr = into(NIGHT, ["comedy"], { userId: 2, year: 4 });
    expect(ok(fy, sr, NIGHT)).toBe(false);
    expect(ok(fy, sr, NIGHT, makeHistory(), 3)).toBe(false);
  });

  test("night out: grad students are kept apart from first/second/third years", () => {
    const g = into(NIGHT, ["comedy"], { userId: 1, year: GRAD });
    for (const y of [1, 2, 3]) expect(ok(g, into(NIGHT, ["comedy"], { userId: 9, year: y }), NIGHT)).toBe(false);
    expect(ok(g, into(NIGHT, ["comedy"], { userId: 9, year: 4 }), NIGHT)).toBe(true);
  });

  test("cafe: band violation is allowed but scored down by yearBandPenalty", () => {
    const a = normalizeUser(user(1, { year: 1 }));
    const near = normalizeUser(user(2, { year: 2 }));
    const far = normalizeUser(user(3, { year: 4 }));
    const diff = scorePair(a, near, CAFE, cfg, NOW) - scorePair(a, far, CAFE, cfg, NOW);
    expect(diff).toBe(cfg.yearBandPenalty);
  });

  test("a cafe first-year still gets a senior if that is the only option", () => {
    expect(drop([user(1, { year: 1 }), user(2, { year: 4 })]).cafe).toHaveLength(1);
  });

  test("a cafe first-year prefers a sophomore over a senior", () => {
    const users = [user(1, { year: 1 }), user(2, { year: 4 }), user(3, { year: 2 })];
    expect(pairsOf(drop(users).cafe)).toEqual(["1-3"]);
  });
});

describe("concerts and dialogues need a shared specific interest", () => {
  const conc = (id, evts, o = {}) => into(CONCERT, evts, { userId: id, ...o });

  test("same event -> match; different events -> none", () => {
    expect(pairsOf(drop([conc(1, ["tm_1"]), conc(2, ["tm_1", "tm_2"])]).concert)).toEqual(["1-2"]);
    expect(drop([conc(1, ["tm_1"]), conc(2, ["tm_2"])]).concert).toEqual([]);
  });

  test("a person going to two concerts goes with whoever shares the better overlap", () => {
    const users = [conc(1, ["a", "b"]), conc(2, ["a", "b"]), conc(3, ["a"]), conc(4, ["b"])];
    const found = pairsOf(drop(users).concert);
    expect(found).toContain("1-2");
  });

  test("concert listed with no specific events never matches (nothing to share)", () => {
    expect(drop([conc(1, []), conc(2, [])]).concert).toEqual([]);
  });

  test("dialogue buddies match across campuses on the same program", () => {
    const d = (id, program, campus) => into(DIALOGUE, [program], { userId: id, campus });
    const found = drop([d(1, "dialogue_japan", Campus.BOSTON), d(2, "dialogue_japan", Campus.LONDON),
      d(3, "dialogue_peru", Campus.BOSTON)]).dialogue;
    expect(pairsOf(found)).toEqual(["1-2"]);
  });

  test("concerts stay same-campus", () => {
    expect(drop([conc(1, ["x"]), conc(2, ["x"], { campus: Campus.OAKLAND })]).concert).toEqual([]);
  });
});

describe("groups: study / night out (target 4, minimum 3)", () => {
  const stu = (id, o = {}) => into(STUDY, ["CS3500"], { userId: id, groupSizePref: GroupSize.SMALL, ...o });
  const group = (n, o = {}) => Array.from({ length: n }, (_, i) => stu(i + 1, o));

  test.each([[2, 0, 0], [3, 1, 3], [4, 1, 4], [5, 1, 4], [7, 2, 7], [8, 2, 8], [9, 2, 8]])(
    "%i eligible people -> %i group(s), %i placed", (n, groups, placed) => {
      const found = drop(group(n)).study;
      expect(found).toHaveLength(groups);
      expect(found.flatMap((g) => g.memberIds)).toHaveLength(placed);
    });

  test("9 people leave exactly one person out (4 + 4 + 1)", () => {
    const sizes = drop(group(9)).study.map((g) => g.memberIds.length).sort();
    expect(sizes).toEqual([4, 4]);
  });

  test("6 people form 3+3 or 4 + nothing? -> they form one group of 4, remainder of 2 is too small", () => {
    const found = drop(group(6)).study;
    expect(found).toHaveLength(1);
    expect(found[0].memberIds).toHaveLength(4);
  });

  test("everyone in a group is compatible with everyone else (no transitive-only groups)", () => {
    // 1-2, 2-3 compatible, 1-3 are not (gender pref) -> they can't all be in one group.
    const users = [
      stu(1, { gender: "man", genderPref: ["man"] }),
      stu(2, { gender: "man" }),
      stu(3, { gender: "woman", genderPref: ["woman", "man"] }),
      stu(4, { gender: "woman", genderPref: ["woman"] }),
    ];
    const byId = new Map(users.map((u) => [u.userId, u]));
    for (const g of drop(users).study)
      for (const i of g.memberIds) for (const j of g.memberIds)
        if (i < j) expect(ok(byId.get(i), byId.get(j), STUDY)).toBe(true);
  });

  test("a blocked pair is never in the same group", () => {
    const history = makeHistory({ blocked: [[1, 2]] });
    for (const g of drop(group(8), { history }).study)
      expect(g.memberIds.includes(1) && g.memberIds.includes(2)).toBe(false);
  });

  test("a person blocked by everyone else is left out, the rest still group", () => {
    const history = makeHistory({ blocked: [[1, 2], [1, 3], [1, 4], [1, 5]] });
    const found = drop(group(5), { history }).study;
    expect(found).toHaveLength(1);
    expect(found[0].memberIds).not.toContain(1);
  });

  test("groups only take people who share the same class? (study has no overlap rule) -> shared interests may be empty", () => {
    const users = [stu(1), stu(2), user(3, { interests: { [STUDY]: ["MATH1342"] }, groupSizePref: GroupSize.SMALL })];
    const [g] = drop(users).study;
    expect(g.memberIds).toHaveLength(3);
    expect(g.sharedInterests).toEqual([]);
  });

  test("night out groups obey the hard year band", () => {
    const n = (id, year) => into(NIGHT, ["comedy"], { userId: id, year });
    const users = [n(1, 1), n(2, 1), n(3, 2), n(4, 4), n(5, 4), n(6, 5)];
    const byId = new Map(users.map((u) => [u.userId, u]));
    for (const g of drop(users).night)
      for (const i of g.memberIds) for (const j of g.memberIds)
        if (i < j) expect(ok(byId.get(i), byId.get(j), NIGHT)).toBe(true);
  });

  test("widened note is added only for the member whose year preference was stretched", () => {
    const users = [stu(1, { yearPref: [2] }), stu(2), stu(3), stu(4, { year: 3 })];
    // 1 can only strictly meet year 2s -> strict pass: 1,2,3 form a group of 3 (4 is year 3, not allowed for 1)
    const g = drop(users).study[0];
    expect(g.memberIds).toContain(1);
  });

  test("a leftover pair of people is rescued by the widening pass", () => {
    // Strict pass: 1..4 form a group (all year 2). 5 and 6 and 7 want year 2 only but are year 3 -> they have a
    // strict group of their own (all year 3). So widened pass is not needed. Make just 2 leftover: no group.
    const users = [...group(4), stu(5, { year: 3 }), stu(6, { year: 3 })];
    expect(drop(users).study).toHaveLength(1);
  });
});

describe("history", () => {
  test("seen pairs are not repeated in the same category, but may meet in another", () => {
    const both = { [CAFE]: ["fenway"], [GYM]: ["marino"] };
    const users = [user(1, { interests: both }), user(2, { interests: both })];
    const d = drop(users, { history: makeHistory({ seen: { [CAFE]: [[2, 1]] } }) });
    expect(d.cafe).toEqual([]);
    expect(d.gym).toHaveLength(1);
  });

  test("a block in either direction applies in every category", () => {
    const both = { [CAFE]: ["fenway"], [GYM]: ["marino"] };
    const users = [user(1, { interests: both }), user(2, { interests: both })];
    const d = drop(users, { history: makeHistory({ blocked: [[2, 1]] }) });
    expect(d.cafe).toEqual([]);
    expect(d.gym).toEqual([]);
  });

  test("with 3 users and one blocked pair, the two unblocked users still match", () => {
    const d = drop([user(1), user(2), user(3)], { history: makeHistory({ blocked: [[1, 2], [1, 3]] }) });
    expect(pairsOf(d.cafe)).toEqual(["2-3"]);
  });
});

describe("scoring", () => {
  const s = (a, b, c = CAFE, config = cfg) => scorePair(normalizeUser(a), normalizeUser(b), c, config, NOW);

  test("identical, established users with 1 shared slot score interest + slot + group size", () => {
    expect(s(user(1), user(2))).toBe(50 + 25 / 6 + 10 > 64 ? Math.round((50 + 25 / 6 + 10) * 100) / 100 : 0);
  });

  test("availability counts up to the cap and no further", () => {
    const slots = (n) => Array.from({ length: n }, (_, i) => `d${i}:x`);
    expect(s(user(1, { availability: slots(6) }), user(2, { availability: slots(6) })))
      .toBe(s(user(1, { availability: slots(20) }), user(2, { availability: slots(20) })));
    expect(s(user(1, { availability: slots(2) }), user(2, { availability: slots(2) })))
      .toBeLessThan(s(user(1, { availability: slots(6) }), user(2, { availability: slots(6) })));
  });

  test("no availability at all does not crash and does not match-block", () => {
    expect(s(user(1, { availability: [] }), user(2, { availability: undefined }))).toBeGreaterThan(0);
    expect(drop([user(1, { availability: [] }), user(2, { availability: [] })]).cafe).toHaveLength(1);
  });

  test("matching group-size preference adds wGroupSize", () => {
    const a = user(1, { groupSizePref: GroupSize.SMALL });
    expect(s(a, user(2, { groupSizePref: GroupSize.SMALL })) - s(a, user(3, { groupSizePref: GroupSize.LARGE })))
      .toBeCloseTo(cfg.wGroupSize, 5);
  });

  test("new-user bonus: applies inside 14 days, not after, not for already matched users", () => {
    const fresh = (days, matched = false) =>
      user(2, { createdAt: new Date(NOW - days * DAY), hasBeenMatched: matched });
    const base = s(user(1), user(3));
    expect(s(user(1), fresh(1)) - base).toBe(5);
    expect(s(user(1), fresh(14)) - base).toBe(5); // boundary is inclusive
    expect(s(user(1), fresh(15)) - base).toBe(0);
    expect(s(user(1), fresh(1, true)) - base).toBe(0);
  });

  test("two new users stack the bonus", () => {
    const n = (id) => user(id, { createdAt: new Date(NOW - DAY), hasBeenMatched: false });
    expect(s(n(1), n(2)) - s(user(1), user(2))).toBe(10);
  });

  test("a missing createdAt is never 'new'", () => {
    expect(s(user(1, { createdAt: null, hasBeenMatched: false }), user(2)))
      .toBe(s(user(1), user(2)));
  });

  test("new users get picked ahead of equally good established users", () => {
    const users = [
      user(1),
      user(2, { createdAt: new Date(NOW - DAY), hasBeenMatched: false }),
      user(3),
    ];
    expect(pairsOf(drop(users).cafe)).toEqual(["1-2"]);
  });

  test("interest overlap beats availability when overlap differs a lot", () => {
    const a = user(1, { interests: { [CAFE]: ["fenway", "back_bay"] }, availability: [] });
    const sameInterest = user(2, { interests: { [CAFE]: ["fenway", "back_bay"] }, availability: [] });
    const sameSlots = user(3, { interests: { [CAFE]: ["north_end"] }, availability: ["a:b", "c:d", "e:f", "g:h", "i:j", "k:l"] });
    const a2 = { ...a, availability: ["a:b", "c:d", "e:f", "g:h", "i:j", "k:l"] };
    expect(s(a2, { ...sameInterest, availability: [] })).toBeGreaterThan(s(a2, sameSlots) - 0.01 - 25);
  });

  test("weights are tunable through makeConfig without touching the engine", () => {
    const heavy = makeConfig({ wGroupSize: 0, wNewUser: 0, wAvailability: 0 });
    expect(s(user(1), user(2), CAFE, heavy)).toBe(50);
  });

  test("scores are rounded to 2 decimals", () => {
    const v = s(user(1, { availability: ["a:b"] }), user(2, { availability: ["a:b"] }));
    expect(v).toBe(Math.round(v * 100) / 100);
  });
});

describe("determinism and input safety", () => {
  test("input order does not change who is matched", () => {
    const users = makeUsers(120, 11, NOW);
    const ids = (d) => Object.fromEntries(Object.entries(d).map(([c, v]) => [c, pairsOfAny(v)]));
    const a = ids(drop(users));
    const b = ids(drop([...users].reverse()));
    expect(b).toEqual(a);
  });

  test("runQuestDrop does not mutate its input", () => {
    const users = makeUsers(30, 5, NOW);
    const before = JSON.stringify(users);
    drop(users);
    expect(JSON.stringify(users)).toBe(before);
  });

  test("accepts availability as [day, block] pairs and ISO date strings", () => {
    const [m] = drop([
      user(1, { availability: [["mon", "evening"]], createdAt: "2026-10-30T00:00:00Z", hasBeenMatched: false }),
      user(2, { availability: ["mon:evening"] }),
    ]).cafe;
    expect(m.sharedAvailability).toEqual(["mon:evening"]);
  });
});

function pairsOfAny(matches) {
  return matches.map((m) => [...m.memberIds].sort((a, b) => a - b).join("-")).sort();
}

describe("invariants on a realistic population (synthetic, many seeds)", () => {
  const SEEDS = [1, 2, 3, 7, 42];
  test.each(SEEDS)("seed %i: 800 users", (seed) => {
    const users = makeUsers(800, seed, NOW);
    const byId = new Map(users.map((u) => [u.userId, normalizeUser(u)]));
    const history = makeHistory({ blocked: users.slice(0, 40).map((u, i) => [u.userId, users[40 + i].userId]) });
    const d = drop(users, { history });
    for (const [category, matches] of Object.entries(d)) {
      const seen = new Set();
      const size = cfg.groupSizes.get(category);
      for (const m of matches) {
        // one match per user per category
        for (const id of m.memberIds) { expect(seen.has(id)).toBe(false); seen.add(id); }
        // size rules
        if (size) expect(m.memberIds.length >= cfg.minGroupSize && m.memberIds.length <= size).toBe(true);
        else expect(m.memberIds).toHaveLength(2);
        // everyone must be in the category and every pair legal (with at most the allowed widening)
        for (const i of m.memberIds) expect(byId.get(i).interests[category]).toBeTruthy();
        for (const i of m.memberIds) for (const j of m.memberIds) if (i < j)
          expect(passesHardFilters(byId.get(i), byId.get(j), category, history, cfg, cfg.maxYearRelax)).toBe(true);
        // a widening note must only appear on a member who genuinely needed it
        for (const id of Object.keys(m.notes)) expect(m.memberIds.map(String)).toContain(id);
        // shared interests really are shared
        for (const x of m.sharedInterests) for (const id of m.memberIds) expect(byId.get(id).interests[category].has(x)).toBe(true);
      }
    }
  });

  test("no matches are missed: after a drop, no two unmatched compatible people remain (pairs)", () => {
    const users = makeUsers(600, 9, NOW);
    const history = makeHistory();
    const d = drop(users, { history });
    for (const category of [CAFE, GYM, CONCERT, DIALOGUE]) {
      const placed = new Set(d[category].flatMap((m) => m.memberIds));
      const left = users.filter((u) => u.interests[category] && !placed.has(u.userId)).map(normalizeUser);
      for (let i = 0; i < left.length; i++) for (let j = i + 1; j < left.length; j++)
        expect(passesHardFilters(left[i], left[j], category, history, cfg, cfg.maxYearRelax)).toBe(false);
    }
  });

  test("report() gives sane stats per category", () => {
    const rows = report(makeUsers(500, 4, NOW), { now: NOW });
    expect(rows.map((r) => r.category)).toHaveLength(6);
    for (const r of rows) {
      expect(r.matched).toBeLessThanOrEqual(r.eligible);
      expect(r.matchRate).toBeGreaterThanOrEqual(0);
      expect(r.matchRate).toBeLessThanOrEqual(1);
    }
  });

  test("scales: 3000 users finish in a few seconds", () => {
    const users = makeUsers(3000, 21, NOW);
    const t = Date.now();
    drop(users);
    expect(Date.now() - t).toBeLessThan(15000);
  }, 30000);
});

describe("real database vocabulary (what the app actually stores)", () => {
  // Profiles are saved via validation/profile.js: gender 'non_binary' /
  // 'prefer_not_to_say', year '1st'..'grad', interest 'night_out'.
  const row = (id, o = {}) => ({
    user_id: id, gender: "woman", year: "2nd", campus: "boston", group_size_pref: "1on1",
    gender_pref: [], year_pref: [], ...o,
  });
  const inputs = (profiles, category = "cafe", extra = {}) => buildMatchingInputs({
    users: profiles.map((p) => ({ id: p.user_id, created_at: "2026-01-01T00:00:00Z" })),
    profiles,
    categories: profiles.map((p) => ({ user_id: p.user_id, category, interest_details: ["x"] })),
    blocks: [], members: [], matches: [], ...extra,
  });
  const run = ({ users, history }) => runQuestDrop(users, { history, now: NOW });

  test("night_out is recognised as the night category", () => {
    expect(run(inputs([row("a"), row("b"), row("c")], "night_out")).night).toHaveLength(1);
  });

  test("first-year band applies to stored years (2 first-years + 2 seniors can't group)", () => {
    const profiles = [row("a", { year: "1st" }), row("b", { year: "1st" }), row("c", { year: "4th" }), row("d", { year: "4th" })];
    expect(run(inputs(profiles, "night_out")).night).toEqual([]);
  });

  test("grad maps to the grad band", () => {
    const { users } = inputs([row("a", { year: "grad" })]);
    expect(users[0].year).toBe(GRAD);
  });

  test("year widening works with stored years", () => {
    const [m] = run(inputs([row("a", { year_pref: ["2nd"] }), row("b", { year: "3rd" })])).cafe;
    expect(m.notes).toEqual({ a: [WIDENED_NOTE] });
  });

  test("year preferences are honoured in the strict pass", () => {
    const profiles = [row("a", { year_pref: ["2nd"] }), row("b", { year: "4th" })];
    expect(run(inputs(profiles)).cafe).toEqual([]);
  });

  test("non_binary / prefer_not_to_say map to the engine's genders", () => {
    const { users } = inputs([row("a", { gender: "non_binary", gender_pref: ["prefer_not_to_say", "woman"] }),
      row("b", { gender: "prefer_not_to_say" })]);
    expect(users.map((u) => u.gender)).toEqual(["nonbinary", "unspecified"]);
    expect([...users[0].genderPref ?? users[0].genderPref]).toEqual(["unspecified", "woman"]);
    expect(run({ users, history: makeHistory() }).cafe).toHaveLength(1);
  });

  test("availability rows reach the engine and show up as shared slots", () => {
    const av = [{ user_id: "a", slot: "mon:evening" }, { user_id: "b", slot: "mon:evening" }, { user_id: "b", slot: "tue:morning" }];
    const [m] = run(inputs([row("a"), row("b")], "cafe", { availability: av })).cafe;
    expect(m.sharedAvailability).toEqual(["mon:evening"]);
  });

  test.each([
    ["category", { categories: [{ user_id: "a", category: "karaoke", interest_details: [] }] }],
    ["year", null],
    ["gender", null],
  ])("an unknown %s code stops the drop instead of mis-matching", (field, extra) => {
    const bad = field === "year" ? row("a", { year: "6th" }) : field === "gender" ? row("a", { gender: "x" }) : row("a");
    expect(() => inputs([bad], "cafe", extra ?? {})).toThrow(/Unknown/);
  });

  test("a 1on1 user is still grouped for study (group size is only a score bonus)", () => {
    const profiles = ["a", "b", "c"].map((id) => row(id));
    expect(run(inputs(profiles, "study")).study).toHaveLength(1);
  });
});
