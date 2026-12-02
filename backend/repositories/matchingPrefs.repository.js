// Matching preferences: one RPC each, defined in
// supabase/migrations/20261202000000_matching_prefs.sql.
import { supabase } from '../config/supabase.js';
import { toPrefs, toStored } from './matchingPrefsRows.js';

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(`Failed to ${name}: ${error.message}`);
  return data;
}

export async function getMatchingPrefs(userId) {
  return toPrefs(await rpc('get_matching_prefs', { p_user_id: userId }));
}

/** Replaces all of the student's preferences; returns what was saved. */
export async function saveMatchingPrefs(userId, prefs) {
  await rpc('save_matching_prefs', { p_user_id: userId, p_prefs: toStored(prefs) });
  return prefs;
}
