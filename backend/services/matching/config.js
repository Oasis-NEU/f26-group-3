// Every tunable number lives here so weights can be tuned against synthetic
// users without touching the matching logic.
import { Category, GRAD } from "./models.js";

export const defaultConfig = Object.freeze({
  // --- Scoring weights (max total is about 95) ---
  wInterest: 50, // overlapping specific interests: highest weight
  wAvailability: 25,
  wGroupSize: 10, // only a score bonus: a "1on1" user can still land in a study/night group of 3-4
  wNewUser: 5, // per new, never-matched member
  availabilityCap: 6, // shared slots beyond this add nothing
  newUserDays: 14,

  // --- Year bands (open question 9.3) ---
  // year -> years that user may be matched with. Applied in both directions,
  // so a 4th-year never sees a first-year either.
  yearBands: { 1: [1, 2], [GRAD]: [4, 5, GRAD] },
  // Hard filter in these categories (8.6: strict for night plans);
  // everywhere else a band violation is only a score penalty.
  yearBandHard: [Category.NIGHT],
  yearBandPenalty: 30,

  // --- Category rules ---
  // Must share at least one specific interest (same concert, same Dialogue).
  requireOverlap: [Category.CONCERT, Category.DIALOGUE],
  // Ignore home campus; Dialogues match on the program instead.
  crossCampus: [Category.DIALOGUE],
  // Group categories and their fixed target size (8.7).
  groupSizes: { [Category.STUDY]: 4, [Category.NIGHT]: 4 },
  minGroupSize: 3,

  // --- Empty-app fallback (8.1) ---
  // Widen each user's own year preference by up to this many years for
  // people left unmatched. Gender preferences and hard bands never relax.
  maxYearRelax: 1,
});

/** defaultConfig with overrides, e.g. makeConfig({ wInterest: 60 }). */
export function makeConfig(overrides = {}) {
  const c = { ...defaultConfig, ...overrides };
  return {
    ...c,
    yearBands: new Map(Object.entries(c.yearBands).map(([y, v]) => [Number(y), new Set(v)])),
    yearBandHard: new Set(c.yearBandHard),
    requireOverlap: new Set(c.requireOverlap),
    crossCampus: new Set(c.crossCampus),
    groupSizes: new Map(Object.entries(c.groupSizes)),
  };
}
