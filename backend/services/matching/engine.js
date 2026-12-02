// Step 3: turn scored pairs into this week's quest drop.
//
// Each user gets at most one match per category, and matches are symmetric
// (if A is shown B, B is shown A), so mutual acceptance can work.
// Pairs use greedy max-weight matching: sort compatible pairs by score and
// take the best one whose members are both still free. Groups grow from the
// hardest-to-place user outward, only adding people compatible with everyone
// already in the group.
import { makeConfig } from "./config.js";
import { fitsYear, passesHardFilters } from "./filters.js";
import { ALL_CATEGORIES, intersectAll, makeHistory, normalizeUser } from "./models.js";
import { scorePair } from "./scoring.js";

export const WIDENED_NOTE = "We widened your year range to find this match.";

const round2 = (x) => Math.round(x * 100) / 100;
// Works for numeric ids and uuid strings alike.
const idCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function* pairs(arr) {
  for (let i = 0; i < arr.length; i++)
    for (let j = i + 1; j < arr.length; j++) yield [arr[i], arr[j]];
}

/**
 * Run one weekly quest drop.
 * @param users   plain user objects (see normalizeUser in models.js)
 * @param options { history, config, now }
 * @returns { [category]: Match[] } where
 *   Match = { category, memberIds, score, sharedInterests, sharedAvailability, notes }
 *   notes = { [userId]: string[] } messages to show that user
 */
export function runQuestDrop(users, { history, config, now } = {}) {
  const pool = users.map(normalizeUser);
  history = history ?? makeHistory();
  const cfg = config ?? makeConfig();
  now = now ?? new Date();

  const drop = {};
  for (const category of ALL_CATEGORIES) {
    const eligible = pool.filter((u) => u.interests[category]);
    const size = cfg.groupSizes.get(category);
    drop[category] = size
      ? formGroups(eligible, category, history, cfg, now, size)
      : pairUsers(eligible, category, history, cfg, now);
  }
  return drop;
}

export function pairUsers(pool, category, history, cfg, now) {
  const matches = [];
  const taken = new Set();

  // relax=0 is the strict pass; later passes only see people still unmatched.
  for (let relax = 0; relax <= cfg.maxYearRelax; relax++) {
    const free = pool.filter((u) => !taken.has(u.userId)).sort((a, b) => idCmp(a.userId, b.userId));
    const edges = [];
    for (const [a, b] of pairs(free)) {
      if (passesHardFilters(a, b, category, history, cfg, relax)) {
        edges.push([scorePair(a, b, category, cfg, now), a, b]);
      }
    }
    edges.sort((x, y) => y[0] - x[0] || idCmp(x[1].userId, y[1].userId) || idCmp(x[2].userId, y[2].userId));
    for (const [score, a, b] of edges) {
      if (taken.has(a.userId) || taken.has(b.userId)) continue;
      taken.add(a.userId).add(b.userId);
      matches.push(buildMatch(category, [a, b], score, relax));
    }
  }
  return matches;
}

export function formGroups(pool, category, history, cfg, now, size) {
  const matches = [];
  const taken = new Set();

  for (let relax = 0; relax <= cfg.maxYearRelax; relax++) {
    const free = new Map(
      pool.filter((u) => !taken.has(u.userId)).map((u) => [u.userId, u]),
    );
    const ids = [...free.keys()].sort(idCmp);
    const compat = new Map(ids.map((i) => [i, new Map()]));
    for (const [i, j] of pairs(ids)) {
      const a = free.get(i), b = free.get(j);
      if (passesHardFilters(a, b, category, history, cfg, relax)) {
        const s = scorePair(a, b, category, cfg, now);
        compat.get(i).set(j, s);
        compat.get(j).set(i, s);
      }
    }

    // Place the people with the fewest options first.
    const order = [...ids].sort((a, b) => compat.get(a).size - compat.get(b).size || idCmp(a, b));
    for (const seed of order) {
      if (taken.has(seed)) continue;
      const group = [seed];
      while (group.length < size) {
        let best = null, bestScore = -Infinity;
        for (const c of compat.get(seed).keys()) {
          if (taken.has(c) || group.includes(c)) continue;
          if (!group.every((m) => compat.get(c).has(m))) continue;
          const s = group.reduce((acc, m) => acc + compat.get(c).get(m), 0);
          if (s > bestScore || (s === bestScore && c < best)) {
            best = c;
            bestScore = s;
          }
        }
        if (best === null) break;
        group.push(best);
      }

      if (group.length >= cfg.minGroupSize) {
        group.forEach((id) => taken.add(id));
        const scores = [...pairs(group)].map(([x, y]) => compat.get(x).get(y));
        const avg = round2(scores.reduce((a, b) => a + b, 0) / scores.length);
        matches.push(buildMatch(category, group.map((id) => free.get(id)), avg, relax));
      }
    }
  }
  return matches;
}

function buildMatch(category, members, score, relax) {
  const notes = {};
  if (relax > 0) {
    for (const m of members) {
      if (members.some((o) => o !== m && !fitsYear(m, o))) notes[m.userId] = [WIDENED_NOTE];
    }
  }
  return {
    category,
    memberIds: members.map((m) => m.userId),
    score,
    sharedInterests: [...intersectAll(members.map((m) => m.interests[category]))].sort(),
    sharedAvailability: [...intersectAll(members.map((m) => m.availability))].sort(),
    notes,
  };
}
