// Turns the rows from load_matching_inputs() into what the engine expects.
// No Supabase here, so it can be tested without a database.
//
// The database stores the app's short codes ('non_binary', '2nd', 'night_out');
// the engine uses its own vocabulary (models.js). This file is the only place
// that translates between them. An unknown code throws: the database has
// check constraints, so one means the two sides have drifted apart and the
// drop should stop rather than quietly mis-match people.
import { Category, GRAD, makeHistory } from "./models.js";

const STORED = {
  category: { concert: Category.CONCERT, study: Category.STUDY, cafe: Category.CAFE,
    night_out: Category.NIGHT, gym: Category.GYM, dialogue: Category.DIALOGUE },
  gender: { woman: "woman", man: "man", non_binary: "nonbinary", prefer_not_to_say: "unspecified" },
  year: { "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, grad: GRAD },
};

function translate(field, code) {
  if (!Object.hasOwn(STORED[field], code)) throw new Error(`Unknown ${field} "${code}" in matching inputs`);
  return STORED[field][code];
}

const mapAll = (field, codes) => (codes ?? []).map((c) => translate(field, c));
const orNull = (arr) => (arr.length ? arr : null); // [] means "no preference"

// Engine category -> the code stored in the database (inverse of the category map above).
export const storedCategory = (category) =>
  Object.keys(STORED.category).find((code) => STORED.category[code] === category);

export function buildMatchingInputs({
  users, profiles, categories, blocks, members, matches, availability = [],
}) {
  const verified = new Map(users.map((u) => [u.id, u]));
  const byUser = new Map();

  for (const p of profiles) {
    const u = verified.get(p.user_id);
    if (!u) continue; // only verified students get matched
    byUser.set(p.user_id, {
      userId: p.user_id,
      campus: p.campus,
      year: translate("year", p.year),
      gender: translate("gender", p.gender),
      genderPref: orNull(mapAll("gender", p.gender_pref)),
      yearPref: orNull(mapAll("year", p.year_pref)),
      groupSizePref: p.group_size_pref,
      createdAt: u.created_at,
      hasBeenMatched: false,
      interests: {},
      availability: [],
    });
  }
  for (const c of categories) {
    const u = byUser.get(c.user_id);
    if (u) u.interests[translate("category", c.category)] = c.interest_details ?? [];
  }
  for (const a of availability) byUser.get(a.user_id)?.availability.push(a.slot);

  // Everyone who has shared a match in a category counts as "seen" there,
  // whether they accepted, skipped, or the quest expired.
  const categoryOf = new Map(matches.map((m) => [m.id, translate("category", m.category)]));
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
