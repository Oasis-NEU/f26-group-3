// Step 1: hard filters. Every check must pass in both directions.
import { ALL_YEARS } from "./models.js";

export function widenYears(pref, relax) {
  if (pref == null || relax <= 0) return pref;
  return new Set(ALL_YEARS.filter((y) => [...pref].some((p) => Math.abs(y - p) <= relax)));
}

// "unspecified" only fits someone who is open to anyone or who explicitly
// included "unspecified" in their preference.
export const fitsGender = (viewer, other) =>
  viewer.genderPref == null || viewer.genderPref.has(other.gender);

export function fitsYear(viewer, other, relax = 0) {
  const pref = widenYears(viewer.yearPref, relax);
  return pref == null || pref.has(other.year);
}

export function inYearBand(a, b, cfg) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const band = cfg.yearBands.get(x.year);
    if (band && !band.has(y.year)) return false;
  }
  return true;
}

function sharesInterest(a, b, category) {
  for (const x of a.interests[category]) if (b.interests[category].has(x)) return true;
  return false;
}

export function passesHardFilters(a, b, category, history, cfg, relax = 0) {
  if (a.userId === b.userId) return false;
  if (!a.interests[category] || !b.interests[category]) return false;
  if (!cfg.crossCampus.has(category) && a.campus !== b.campus) return false;
  if (cfg.requireOverlap.has(category) && !sharesInterest(a, b, category)) return false;
  if (!(fitsGender(a, b) && fitsGender(b, a))) return false;
  if (!(fitsYear(a, b, relax) && fitsYear(b, a, relax))) return false;
  if (cfg.yearBandHard.has(category) && !inYearBand(a, b, cfg)) return false;
  if (history.isBlocked(a.userId, b.userId)) return false;
  if (history.wasSeen(category, a.userId, b.userId)) return false;
  return true;
}
