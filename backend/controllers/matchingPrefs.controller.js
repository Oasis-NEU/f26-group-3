import { getProfile } from '../repositories/profiles.repository.js';
import { getMatchingPrefs, saveMatchingPrefs } from '../repositories/matchingPrefs.repository.js';
import { validateMatchingPrefs } from '../validation/matching.js';

// GET /api/users/me/matching  ->  { availability, genderPref, yearPref, groupSize, details }
export async function getMyMatchingPrefs(req, res) {
  res.json(await getMatchingPrefs(req.user.id));
}

// PUT /api/users/me/matching  body: the same object; replaces everything.
export async function putMyMatchingPrefs(req, res) {
  const { value, error, field } = validateMatchingPrefs(req.body);
  if (error) return res.status(400).json({ error, field });
  // Preferences hang off the student's row in users, which exists once signup is done.
  if (!(await getProfile(req.user.id))) {
    return res.status(404).json({ error: 'Finish signing up before setting preferences.' });
  }
  res.json(await saveMatchingPrefs(req.user.id, value));
}
