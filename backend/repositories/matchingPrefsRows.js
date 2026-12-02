import { STORED_VALUE } from '../validation/profile.js';

// Converts matching preferences between the API (labels: 'non-binary', '2nd',
// 'concert buddies') and the database (codes: 'non_binary', 'concert').
const invert = (map) => Object.fromEntries(Object.entries(map).map(([label, stored]) => [stored, label]));
const LABEL = {
  gender: invert(STORED_VALUE.gender),
  year: invert(STORED_VALUE.year),
  interests: invert(STORED_VALUE.interests),
};

export function toStored(prefs) {
  return {
    availability: prefs.availability,
    genderPref: prefs.genderPref.map((g) => STORED_VALUE.gender[g]),
    yearPref: prefs.yearPref.map((y) => STORED_VALUE.year[y]),
    groupSize: prefs.groupSize,
    details: Object.fromEntries(Object.entries(prefs.details).map(([i, v]) => [STORED_VALUE.interests[i], v])),
  };
}

export function toPrefs(row) {
  return {
    availability: row.availability ?? [],
    genderPref: (row.genderPref ?? []).map((g) => LABEL.gender[g] ?? g),
    yearPref: (row.yearPref ?? []).map((y) => LABEL.year[y] ?? y),
    groupSize: row.groupSize ?? '1on1',
    details: Object.fromEntries(Object.entries(row.details ?? {}).map(([c, v]) => [LABEL.interests[c] ?? c, v])),
  };
}
