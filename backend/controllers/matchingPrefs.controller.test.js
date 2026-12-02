import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/profiles.repository.js', () => ({ getProfile: vi.fn() }));
vi.mock('../repositories/matchingPrefs.repository.js', () => ({ getMatchingPrefs: vi.fn(), saveMatchingPrefs: vi.fn() }));

const profiles = await import('../repositories/profiles.repository.js');
const repo = await import('../repositories/matchingPrefs.repository.js');
const { getMyMatchingPrefs, putMyMatchingPrefs } = await import('./matchingPrefs.controller.js');

const user = { id: 'user-1' };
const fakeRes = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (d) => ((res.body = d), res);
  return res;
};

beforeEach(() => vi.resetAllMocks());

describe('matching prefs controller', () => {
  it('GET returns the saved preferences for the logged-in student', async () => {
    repo.getMatchingPrefs.mockResolvedValue({ groupSize: 'small' });
    const res = fakeRes();
    await getMyMatchingPrefs({ user }, res);
    expect(repo.getMatchingPrefs).toHaveBeenCalledWith('user-1');
    expect(res.body).toEqual({ groupSize: 'small' });
  });

  it('PUT validates, saves the cleaned values and returns them', async () => {
    profiles.getProfile.mockResolvedValue({});
    repo.saveMatchingPrefs.mockImplementation(async (_id, v) => v);
    const res = fakeRes();
    await putMyMatchingPrefs({ user, body: { details: { 'study groups': ['cs3500'] } } }, res);
    expect(repo.saveMatchingPrefs).toHaveBeenCalledWith('user-1', expect.objectContaining({ details: { 'study groups': ['CS3500'] } }));
    expect(res.statusCode).toBe(200);
  });

  it('PUT rejects bad input with 400 and field, without saving', async () => {
    const res = fakeRes();
    await putMyMatchingPrefs({ user, body: { yearPref: ['6th'] } }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('yearPref');
    expect(repo.saveMatchingPrefs).not.toHaveBeenCalled();
  });

  it('PUT returns 404 if signup is not finished', async () => {
    profiles.getProfile.mockResolvedValue(null);
    const res = fakeRes();
    await putMyMatchingPrefs({ user, body: {} }, res);
    expect(res.statusCode).toBe(404);
    expect(repo.saveMatchingPrefs).not.toHaveBeenCalled();
  });
});
