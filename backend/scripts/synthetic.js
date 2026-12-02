// Synthetic users + match-quality report for tuning and the demo-day data slide.
//
//   node scripts/synthetic.js            # 400 users
//   node scripts/synthetic.js 1000 7     # 1000 users, seed 7
import { fileURLToPath } from "node:url";
import { runQuestDrop } from "../services/matching/engine.js";
import { Campus, Category, GRAD, GroupSize, slot } from "../services/matching/models.js";

export const INTERESTS = {
  [Category.CONCERT]: Array.from({ length: 15 }, (_, i) => `concert_${String(i + 1).padStart(2, "0")}`),
  [Category.STUDY]: ["CS2510", "CS3500", "CS3650", "DS3000", "MATH1342",
    "PHYS1151", "ECON1116", "CHEM1211", "BIOL1111", "PSYC1101"],
  [Category.CAFE]: ["fenway", "back_bay", "south_end", "cambridge", "jamaica_plain", "north_end"],
  [Category.NIGHT]: ["comedy", "shows", "late_food", "board_games", "museum_nights"],
  [Category.GYM]: ["marino", "squashbusters", "cabot", "off_campus"],
  [Category.DIALOGUE]: ["dialogue_japan", "dialogue_greece", "dialogue_iceland",
    "dialogue_morocco", "dialogue_peru", "dialogue_ghana"],
};
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const BLOCKS = ["morning", "afternoon", "evening"];
const DAY_MS = 24 * 60 * 60 * 1000;

// Small seeded RNG (mulberry32) so runs are reproducible.
function rng(seed) {
  let t = seed >>> 0;
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random: next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (weights) => {
      let x = next() * Object.values(weights).reduce((a, b) => a + b, 0);
      for (const [k, w] of Object.entries(weights)) if ((x -= w) <= 0) return k;
      return Object.keys(weights).at(-1);
    },
    sample: (arr, k) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a.slice(0, k);
    },
  };
}

export function makeUsers(n, seed = 42, now = new Date()) {
  const r = rng(seed);
  const allSlots = DAYS.flatMap((d) => BLOCKS.map((b) => slot(d, b)));
  const users = [];
  for (let userId = 1; userId <= n; userId++) {
    const gender = r.pick({ woman: 0.5, man: 0.4, nonbinary: 0.06, unspecified: 0.04 });
    const year = Number(r.pick({ 1: 0.25, 2: 0.22, 3: 0.2, 4: 0.18, 5: 0.07, [GRAD]: 0.08 }));

    const g = r.random();
    const genderPref = g < 0.6 ? null : g < 0.9 ? [gender] : ["woman", "nonbinary"];
    const yearPref = r.random() < 0.5 ? [1, 2, 3, 4, 5, 6].filter((y) => Math.abs(y - year) <= 1) : null;

    const interests = {};
    for (const [cat, options] of Object.entries(INTERESTS)) {
      if (r.random() < 0.35) {
        interests[cat] = r.sample(options, cat === Category.DIALOGUE ? 1 : r.int(1, 3));
      }
    }
    if (Object.keys(interests).length === 0) {
      const cat = r.sample(Object.keys(INTERESTS), 1)[0];
      interests[cat] = r.sample(INTERESTS[cat], 1);
    }

    users.push({
      userId,
      campus: r.pick({ [Campus.BOSTON]: 0.8, [Campus.OAKLAND]: 0.08, [Campus.LONDON]: 0.06, [Campus.NYC]: 0.06 }),
      year,
      gender,
      interests,
      availability: r.sample(allSlots, r.int(3, 10)),
      genderPref,
      yearPref,
      groupSizePref: r.sample(Object.values(GroupSize), 1)[0],
      createdAt: new Date(now - r.int(0, 60) * DAY_MS),
      hasBeenMatched: r.random() < 0.3,
    });
  }
  return users;
}

function quartiles(xs) {
  if (xs.length < 2) return [0, 0, 0];
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => {
    const i = (s.length - 1) * p, lo = Math.floor(i);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
  };
  return [q(0.25), q(0.5), q(0.75)];
}

export function report(users, options = {}) {
  const drop = runQuestDrop(users, options);
  const r1 = (x) => Math.round(x * 10) / 10;
  return Object.entries(drop).map(([category, matches]) => {
    const eligible = users.filter((u) => u.interests[category]).length;
    const matched = matches.reduce((a, m) => a + m.memberIds.length, 0);
    const scores = matches.map((m) => m.score);
    const [p25, p50, p75] = quartiles(scores);
    return {
      category,
      eligible,
      matched,
      matchRate: eligible ? Math.round((matched / eligible) * 1000) / 1000 : 0,
      matches: matches.length,
      widened: matches.filter((m) => Object.keys(m.notes).length).length,
      scoreMean: scores.length ? r1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
      scoreP25: r1(p25), scoreP50: r1(p50), scoreP75: r1(p75),
    };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const n = Number(process.argv[2] ?? 400);
  const seed = Number(process.argv[3] ?? 42);
  console.table(report(makeUsers(n, seed)));
}
