import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/matches.repository.js', () => ({
  getMatchesForUser: vi.fn(),
  respondToMatch: vi.fn(),
  loadMatchingInputs: vi.fn(),
  saveDrop: vi.fn(),
}));

const repo = await import('../repositories/matches.repository.js');
const { acceptMatch, skipMatch, getMyMatches, requireDropSecret, runDrop } = await import('./matches.controller.js');

const MATCH_ID = '0b6f9a52-1a7e-4c1e-9f41-000000000001';
const user = { id: 'user-1' };

function fakeRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (d) => ((res.body = d), res);
  return res;
}

beforeEach(() => vi.resetAllMocks());

describe('accept / skip', () => {
  const call = async (fn, id, result) => {
    repo.respondToMatch.mockResolvedValue(result);
    const res = fakeRes();
    await fn({ user, params: { id } }, res);
    return res;
  };

  it('accept passes accepted=true for the logged-in user and returns the status', async () => {
    const res = await call(acceptMatch, MATCH_ID, { status: 'active' });
    expect(repo.respondToMatch).toHaveBeenCalledWith(MATCH_ID, 'user-1', true);
    expect(res.body).toEqual({ status: 'active' });
  });

  it('skip passes accepted=false', async () => {
    await call(skipMatch, MATCH_ID, { status: 'closed' });
    expect(repo.respondToMatch).toHaveBeenCalledWith(MATCH_ID, 'user-1', false);
  });

  it.each(['abc', '123', `${MATCH_ID}x`, "'; drop table matches;--", ''])('rejects bad id %j with 400', async (id) => {
    const res = await call(acceptMatch, id, {});
    expect(res.statusCode).toBe(400);
    expect(repo.respondToMatch).not.toHaveBeenCalled();
  });

  it.each([
    ['not_found', 404], ['not_pending', 409], ['already_answered', 409],
  ])('maps %s to %i', async (error, code) => {
    const res = await call(acceptMatch, MATCH_ID, { error });
    expect(res.statusCode).toBe(code);
    expect(res.body.error).toBeTruthy();
  });

  it('an unknown error code from the database goes to the error handler instead of returning 200', async () => {
    await expect(call(acceptMatch, MATCH_ID, { error: 'something_new' })).rejects.toThrow('something_new');
  });

  it('lists the caller\'s own matches only', async () => {
    repo.getMatchesForUser.mockResolvedValue([{ id: 1 }]);
    const res = fakeRes();
    await getMyMatches({ user }, res);
    expect(repo.getMatchesForUser).toHaveBeenCalledWith('user-1');
    expect(res.body).toEqual([{ id: 1 }]);
  });
});

describe('requireDropSecret', () => {
  const OLD = process.env.MATCH_DROP_SECRET;
  afterEach(() => { process.env.MATCH_DROP_SECRET = OLD; if (OLD === undefined) delete process.env.MATCH_DROP_SECRET; });

  const run = (header) => {
    const res = fakeRes();
    const next = vi.fn();
    requireDropSecret({ get: () => header }, res, next);
    return { res, next };
  };

  it('503 when the secret is not configured (never lets anyone in)', () => {
    delete process.env.MATCH_DROP_SECRET;
    expect(run('').res.statusCode).toBe(503);
    expect(run(undefined).next).not.toHaveBeenCalled();
  });

  it('403 for missing, wrong, shorter, longer and non-ascii secrets', () => {
    process.env.MATCH_DROP_SECRET = 's3cret';
    for (const bad of [undefined, '', 'nope', 's3cre', 's3cret!', 's3cré7']) {
      const { res, next } = run(bad);
      expect(res.statusCode).toBe(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('calls next for the right secret', () => {
    process.env.MATCH_DROP_SECRET = 's3cret';
    expect(run('s3cret').next).toHaveBeenCalled();
  });
});

describe('runDrop', () => {
  it('loads inputs, runs the engine, saves and returns the save summary', async () => {
    repo.loadMatchingInputs.mockResolvedValue({ users: [], history: undefined });
    repo.saveDrop.mockResolvedValue({ expired: 0, saved: 0, skipped: 0 });
    const res = fakeRes();
    await runDrop({}, res);
    expect(repo.saveDrop).toHaveBeenCalledWith(expect.objectContaining({ cafe: [], study: [] }));
    expect(res.body).toEqual({ expired: 0, saved: 0, skipped: 0 });
  });

  it('409 when another drop is saving at the same time', async () => {
    repo.loadMatchingInputs.mockResolvedValue({ users: [], history: undefined });
    repo.saveDrop.mockResolvedValue({ error: 'drop_in_progress' });
    const res = fakeRes();
    await runDrop({}, res);
    expect(res.statusCode).toBe(409);
  });
});
