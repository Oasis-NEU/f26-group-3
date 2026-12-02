import { describe, expect, it } from 'vitest';
import { validateMatchingPrefs } from './matching.js';

const ok = (body) => validateMatchingPrefs(body).value;
const bad = (body) => validateMatchingPrefs(body);

describe('validateMatchingPrefs', () => {
  it('an empty object means open to anyone, no times, 1-on-1', () => {
    expect(ok({})).toEqual({ availability: [], genderPref: [], yearPref: [], groupSize: '1on1', details: {} });
  });

  it('accepts a full, realistic submission', () => {
    const body = {
      availability: ['mon:evening', 'sat:afternoon'],
      genderPref: ['woman', 'non-binary'],
      yearPref: ['2nd', '3rd'],
      groupSize: 'small',
      details: {
        'cafe hopping': ['fenway', 'back-bay'],
        'study groups': [' cs3500 ', 'DS3000'],
        'concert buddies': ['indie-night'],
        'dialogue buddies': ['japan'],
      },
    };
    expect(ok(body)).toEqual({ ...body, details: { ...body.details, 'study groups': ['CS3500', 'DS3000'] } });
  });

  it('removes duplicates and drops empty detail lists', () => {
    expect(ok({ availability: ['mon:evening', 'mon:evening'], details: { 'cafe hopping': ['fenway', 'fenway'], 'gym buddies': [] } }))
      .toMatchObject({ availability: ['mon:evening'], details: { 'cafe hopping': ['fenway'] } });
  });

  it.each([
    [null], [[]], ['x'],
  ])('rejects a non-object body %j', (body) => expect(bad(body).error).toBeTruthy());

  it.each([
    ['unknown key', { nope: 1 }, 'nope'],
    ['bad slot', { availability: ['mon:midnight'] }, 'availability'],
    ['slot not a list', { availability: 'mon:evening' }, 'availability'],
    ['bad day', { availability: ['funday:evening'] }, 'availability'],
    ['bad gender', { genderPref: ['alien'] }, 'genderPref'],
    ['stored code instead of label', { genderPref: ['non_binary'] }, 'genderPref'],
    ['bad year', { yearPref: ['6th'] }, 'yearPref'],
    ['bad group size', { groupSize: 'huge' }, 'groupSize'],
    ['details not object', { details: [] }, 'details'],
    ['unknown interest', { details: { karaoke: ['x'] } }, 'details'],
    ['option from the wrong interest', { details: { 'cafe hopping': ['marino'] } }, 'details'],
    ['bad course code', { details: { 'study groups': ['computer science'] } }, 'details'],
    ['course code with injection', { details: { 'study groups': ["CS3500'; drop table"] } }, 'details'],
    ['too many details', { details: { 'study groups': Array.from({ length: 9 }, (_, i) => `CS${3000 + i}`) } }, 'details'],
    ['details value not a list', { details: { 'cafe hopping': 'fenway' } }, 'details'],
  ])('rejects %s', (_name, body, field) => expect(bad(body)).toMatchObject({ field }));
});
