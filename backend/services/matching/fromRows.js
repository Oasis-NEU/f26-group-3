// Turns the rows from load_matching_inputs() into what the engine expects.
// No Supabase here, so it can be tested without a database.
import { makeHistory } from "./models.js";

const orNull = (arr) => (arr && arr.length ? arr : null); // [] means "no preference"

export function buildMatchingInputs({ users, profiles, categories, blocks, members, matches }) {
  const verified = new Map(users.map((u) => [u.id, u]));
  const byUser = new Map();

  for (const p of profiles) {
    const u = verified.get(p.user_id);
    if (!u) continue; // only verified students get matched
    byUser.set(p.user_id, {
      userId: p.user_id,
      campus: p.campus,
      year: p.year,
      gender: p.gender,
      genderPref: orNull(p.gender_pref),
      yearPref: orNull(p.year_pref),
      groupSizePref: p.group_size_pref,
      createdAt: u.created_at,
      hasBeenMatched: false,
      interests: {},
    });
  }
  for (const c of categories) {
    const u = byUser.get(c.user_id);
    if (u) u.interests[c.category] = c.interest_details ?? [];
  }

  // Everyone who has shared a match in a category counts as "seen" there,
  // whether they accepted, skipped, or the quest expired.
  const categoryOf = new Map(matches.map((m) => [m.id, m.category]));
  const membersOf = new Map();
  for (const mm of members) {
    if (!membersOf.has(mm.match_id)) membersOf.set(mm.match_id, []);
    membersOf.get(mm.match_id).push(mm.user_id);
    const u = byUser.get(mm.user_id);
    if (u) u.hasBeenMatched = true;
  }
  const seen = {};
  for (const [matchId, ids] of membersOf) {
    const cat = categoryOf.get(matchId);
    if (!cat) continue;
    seen[cat] ??= [];
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) seen[cat].push([ids[i], ids[j]]);
  }

  return {
    users: [...byUser.values()],
    history: makeHistory({ blocked: blocks.map((b) => [b.reporter_id, b.target_id]), seen }),
  };
}
