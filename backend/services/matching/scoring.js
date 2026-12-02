// Step 2: score pairs that passed the hard filters.
import { inYearBand } from "./filters.js";
import { intersect } from "./models.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (x) => Math.round(x * 100) / 100;

export function jaccard(x, y) {
  if (!x.size || !y.size) return 0;
  const inter = intersect(x, y).size;
  return inter / (x.size + y.size - inter);
}

export const isNewUser = (u, cfg, now) =>
  !u.hasBeenMatched && u.createdAt != null && now - u.createdAt <= cfg.newUserDays * DAY_MS;

export function scorePair(a, b, category, cfg, now) {
  let s = cfg.wInterest * jaccard(a.interests[category], b.interests[category]);

  const sharedSlots = intersect(a.availability, b.availability).size;
  s += (cfg.wAvailability * Math.min(sharedSlots, cfg.availabilityCap)) / cfg.availabilityCap;

  if (a.groupSizePref === b.groupSizePref) s += cfg.wGroupSize;

  s += cfg.wNewUser * (isNewUser(a, cfg, now) + isNewUser(b, cfg, now));

  // Soft year band outside the hard-band categories.
  if (!cfg.yearBandHard.has(category) && !inYearBand(a, b, cfg)) s -= cfg.yearBandPenalty;

  return round2(s);
}
