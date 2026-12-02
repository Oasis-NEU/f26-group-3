// Rules for the matching preferences a student can set: when they're free,
// who they'd like to meet, and the specific things they're into inside each
// interest (a concert, a course, a program). The API uses the same labels as
// the profile ('woman', '2nd', 'concert buddies'); repositories/matchingPrefsRows.js
// converts to the stored codes. frontend/lib/matching-options.ts mirrors the lists.
import { GENDERS, INTERESTS, YEARS } from './profile.js';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const BLOCKS = ['morning', 'afternoon', 'evening'];
export const GROUP_SIZES = ['1on1', 'small', 'large'];

// Matching only works if two people pick the exact same value, so these are
// fixed lists. The concert list is a placeholder until real events are chosen.
export const DETAIL_OPTIONS = {
  'concert buddies': ['indie-night', 'hip-hop-showcase', 'symphony-pops', 'campus-battle-of-bands'],
  'cafe hopping': ['fenway', 'back-bay', 'south-end', 'cambridge', 'jamaica-plain', 'north-end'],
  'night out': ['comedy', 'live-shows', 'late-food', 'board-games', 'museum-nights'],
  'gym buddies': ['marino', 'squashbusters', 'cabot', 'off-campus'],
  'dialogue buddies': ['japan', 'greece', 'iceland', 'morocco', 'peru', 'ghana'],
};
// Study groups use course codes typed by the student, e.g. CS3500.
export const COURSE_CODE = /^[A-Z]{2,5}\d{4}$/;
export const MAX_DETAILS = 8;

const fail = (error, field) => ({ error, field });

function pickMany(value, options, field, what) {
  if (!Array.isArray(value)) return fail(`${what} must be a list.`, field);
  const unique = [...new Set(value)];
  if (!unique.every((v) => options.includes(v))) return fail(`Pick ${what} from the list.`, field);
  return { value: unique };
}

function details(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return fail('details must be an object.', 'details');
  }
  const clean = {};
  for (const [interest, list] of Object.entries(value)) {
    if (!INTERESTS.includes(interest)) return fail(`${interest} isn't an interest.`, 'details');
    if (!Array.isArray(list) || list.length > MAX_DETAILS) {
      return fail(`Pick at most ${MAX_DETAILS} for ${interest}.`, 'details');
    }
    const items = [...new Set(interest === 'study groups' ? list.map((c) => String(c).trim().toUpperCase()) : list)];
    const valid = interest === 'study groups'
      ? items.every((c) => COURSE_CODE.test(c))
      : items.every((v) => DETAIL_OPTIONS[interest].includes(v));
    if (!valid) {
      return fail(interest === 'study groups' ? 'Course codes look like CS3500.' : `Pick ${interest} options from the list.`, 'details');
    }
    if (items.length) clean[interest] = items;
  }
  return { value: clean };
}

const SLOTS = DAYS.flatMap((d) => BLOCKS.map((b) => `${d}:${b}`));

// Validates the whole preferences object (PUT replaces everything). Missing
// fields fall back to "open to anyone", nothing picked, 1-on-1.
export function validateMatchingPrefs(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Send the preferences as a JSON object.');
  }
  const known = ['availability', 'genderPref', 'yearPref', 'groupSize', 'details'];
  const unknown = Object.keys(body).find((k) => !known.includes(k));
  if (unknown) return fail(`${unknown} can't be set here.`, unknown);

  const availability = pickMany(body.availability ?? [], SLOTS, 'availability', 'times');
  if (availability.error) return availability;
  const genderPref = pickMany(body.genderPref ?? [], GENDERS, 'genderPref', 'genders');
  if (genderPref.error) return genderPref;
  const yearPref = pickMany(body.yearPref ?? [], YEARS, 'yearPref', 'years');
  if (yearPref.error) return yearPref;
  const groupSize = body.groupSize ?? '1on1';
  if (!GROUP_SIZES.includes(groupSize)) return fail('Pick a valid group size.', 'groupSize');
  const detail = details(body.details ?? {});
  if (detail.error) return detail;

  return {
    value: {
      availability: availability.value,
      genderPref: genderPref.value,
      yearPref: yearPref.value,
      groupSize,
      details: detail.value,
    },
  };
}
