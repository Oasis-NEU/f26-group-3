import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../config/supabase.js', () => ({ supabase: { rpc } }));

const { saveDrop, respondToMatch } = await import('./matches.repository.js');

beforeEach(() => rpc.mockReset());

describe('saveDrop', () => {
  it('flattens every category and attaches each member\'s first note', async () => {
    rpc.mockResolvedValue({ saved: 2 });
    await saveDrop({
      cafe: [{ category: 'cafe', score: 70, sharedInterests: ['fenway'], memberIds: ['a', 'b'], notes: { a: ['widened'] } }],
      night: [{ category: 'night', score: 40, sharedInterests: [], memberIds: ['e', 'f', 'g'], notes: {} }],
      gym: [{ category: 'gym', score: 55, sharedInterests: [], memberIds: ['c', 'd'], notes: {} }],
      study: [],
    });
    expect(rpc).toHaveBeenCalledWith('save_quest_drop', {
      p_matches: [
        { category: 'cafe', score: 70, sharedInterests: ['fenway'],
          members: [{ userId: 'a', note: 'widened' }, { userId: 'b', note: null }] },
        { category: 'night_out', score: 40, sharedInterests: [],
          members: [{ userId: 'e', note: null }, { userId: 'f', note: null }, { userId: 'g', note: null }] },
        { category: 'gym', score: 55, sharedInterests: [],
          members: [{ userId: 'c', note: null }, { userId: 'd', note: null }] },
      ],
    });
  });

  it('an empty drop still calls save so stale quests can expire', async () => {
    rpc.mockResolvedValue({});
    await saveDrop({ cafe: [] });
    expect(rpc).toHaveBeenCalledWith('save_quest_drop', { p_matches: [] });
  });

  it('surfaces database errors', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('boom') });
    await expect(respondToMatch('m', 'u', true)).rejects.toThrow('boom');
  });
});
