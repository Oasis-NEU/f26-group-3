// Data shapes. They mirror the profiles / user_categories / availability /
// blocks_reports tables but know nothing about the database. Only fields
// that matching needs are here (data minimization, section 6).

export const Category = Object.freeze({
  CONCERT: "concert",
  STUDY: "study",
  CAFE: "cafe",
  NIGHT: "night",
  GYM: "gym",
  DIALOGUE: "dialogue",
});
export const ALL_CATEGORIES = Object.freeze(Object.values(Category));

export const Campus = Object.freeze({
  BOSTON: "boston",
  OAKLAND: "oakland",
  LONDON: "london",
  NYC: "nyc",
});

export const GroupSize = Object.freeze({
  ONE_ON_ONE: "1on1",
  SMALL: "small", // 3-4
  LARGE: "large",
});

// Years 1-5 are undergrad; 6 is grad (keeps "distance" between years simple).
export const GRAD = 6;
export const ALL_YEARS = Object.freeze([1, 2, 3, 4, 5, 6]);

export const GENDERS = Object.freeze(["woman", "man", "nonbinary", "unspecified"]);

/** Availability slot as a string key, e.g. slot("mon", "evening") -> "mon:evening". */
export const slot = (day, block) => `${day}:${block}`;

/** Order-independent key for a pair of user ids. */
export const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

const toSet = (v) => (v == null ? null : v instanceof Set ? v : new Set(v));

/**
 * Turn a plain object (e.g. built from DB rows / JSON) into the shape the
 * engine uses: arrays become Sets, dates become Date objects.
 *
 * Input shape:
 * {
 *   userId: 12,
 *   campus: "boston",
 *   year: 2,                      // 1-5, or 6 for grad
 *   gender: "woman",              // woman | man | nonbinary | unspecified
 *   interests: {                  // category -> specific interests
 *     concert: ["tm_123"],        //   event ids
 *     study: ["CS3500"],          //   course codes
 *     dialogue: ["dialogue_japan"]//   program id
 *   },
 *   availability: ["mon:evening", ...] or [["mon","evening"], ...],
 *   genderPref: ["woman"] | null, // null = open to anyone
 *   yearPref: [1, 2] | null,      // null = open to any year
 *   groupSizePref: "1on1",
 *   createdAt: Date | ISO string,
 *   hasBeenMatched: false
 * }
 */
export function normalizeUser(u) {
  const interests = {};
  for (const [cat, vals] of Object.entries(u.interests ?? {})) {
    interests[cat] = toSet(vals);
  }
  const availability = new Set(
    [...(u.availability ?? [])].map((s) => (Array.isArray(s) ? slot(s[0], s[1]) : s)),
  );
  return {
    userId: u.userId,
    campus: u.campus,
    year: u.year,
    gender: u.gender,
    interests,
    availability,
    genderPref: toSet(u.genderPref),
    yearPref: toSet(u.yearPref),
    groupSizePref: u.groupSizePref ?? GroupSize.ONE_ON_ONE,
    createdAt: u.createdAt == null ? null : new Date(u.createdAt),
    hasBeenMatched: Boolean(u.hasBeenMatched),
  };
}

/**
 * Build match history.
 *   blocked: [[a, b], ...]               block OR report, either direction
 *   seen:    { cafe: [[a, b], ...], ...} pairs already matched or skipped
 */
export function makeHistory({ blocked = [], seen = {} } = {}) {
  const toKeys = (pairs) => new Set(pairs.map(([a, b]) => pairKey(a, b)));
  const seenSets = {};
  for (const [cat, pairs] of Object.entries(seen)) seenSets[cat] = toKeys(pairs);
  const blockedSet = toKeys(blocked);
  return {
    isBlocked: (a, b) => blockedSet.has(pairKey(a, b)),
    wasSeen: (category, a, b) => seenSets[category]?.has(pairKey(a, b)) ?? false,
  };
}

export const intersect = (a, b) => {
  const out = new Set();
  for (const x of a) if (b.has(x)) out.add(x);
  return out;
};

export const intersectAll = (sets) =>
  sets.length === 0 ? new Set() : sets.slice(1).reduce(intersect, new Set(sets[0]));
