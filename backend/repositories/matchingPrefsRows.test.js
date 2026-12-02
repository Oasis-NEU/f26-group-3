import { describe, expect, it } from 'vitest';
import { toPrefs, toStored } from './matchingPrefsRows.js';

const prefs = {
  availability: ['mon:evening'],
  genderPref: ['non-binary', 'prefer not to say'],
  yearPref: ['grad'],
  groupSize: 'large',
  details: { 'night out': ['comedy'], 'study groups': ['CS3500'] },
};
const stored = {
  availability: ['mon:evening'],
  genderPref: ['non_binary', 'prefer_not_to_say'],
  yearPref: ['grad'],
  groupSize: 'large',
  details: { night_out: ['comedy'], study: ['CS3500'] },
};

describe('matching prefs rows', () => {
  it('converts labels to stored codes', () => expect(toStored(prefs)).toEqual(stored));
  it('converts stored codes back to labels', () => expect(toPrefs(stored)).toEqual(prefs));
  it('fills defaults for an empty row', () =>
    expect(toPrefs({})).toEqual({ availability: [], genderPref: [], yearPref: [], groupSize: '1on1', details: {} }));
});
