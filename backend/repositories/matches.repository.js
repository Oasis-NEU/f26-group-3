// All database access for matching. Each function is one RPC call to a
// Postgres function defined in db/matching_schema.sql.
import { supabase } from "../config/supabase.js";
import { buildMatchingInputs, storedCategory } from "../services/matching/fromRows.js";

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/** Everything the engine needs for one weekly drop: { users, history }. */
export async function loadMatchingInputs() {
  return buildMatchingInputs(await rpc("load_matching_inputs"));
}

/** Save a drop from runQuestDrop(). Returns { expired, saved, skipped }. */
export async function saveDrop(drop) {
  const payload = Object.values(drop).flat().map((m) => ({
    category: storedCategory(m.category),
    score: m.score,
    sharedInterests: m.sharedInterests,
    members: m.memberIds.map((userId) => ({ userId, note: m.notes[userId]?.[0] ?? null })),
  }));
  return rpc("save_quest_drop", { p_matches: payload });
}

/** The user's open quests, with other members' first name, year and campus only. */
export async function getMatchesForUser(userId) {
  return rpc("get_my_matches", { p_user_id: userId });
}

/** Returns { status } or { error: "not_found" | "not_pending" | "already_answered" }. */
export async function respondToMatch(matchId, userId, accepted) {
  return rpc("respond_to_match", { p_match_id: matchId, p_user_id: userId, p_accepted: accepted });
}
