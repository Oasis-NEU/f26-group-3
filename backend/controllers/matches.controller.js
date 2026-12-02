// Express 5 passes errors from async handlers to the error middleware,
// so these don't need try/catch. User routes run after requireAuth,
// so req.user.id is always the verified, logged-in user.
import { timingSafeEqual } from "node:crypto";
import * as repo from "../repositories/matches.repository.js";
import { runQuestDrop } from "../services/matching/index.js";
 
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 
export async function getMyMatches(req, res) {
  res.json(await repo.getMatchesForUser(req.user.id));
}
 
async function respond(req, res, accepted) {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: "Invalid match id" });
 
  const result = await repo.respondToMatch(req.params.id, req.user.id, accepted);
  if (result.error === "not_found") return res.status(404).json({ error: "Match not found" });
  if (result.error === "not_pending") return res.status(409).json({ error: "This quest is no longer open" });
  if (result.error === "already_answered") return res.status(409).json({ error: "You already answered this quest" });
  if (result.error) throw new Error(`Unexpected respond_to_match error: ${result.error}`);
  res.json({ status: result.status }); // "active" means the chat can open
}
 
export const acceptMatch = (req, res) => respond(req, res, true);
export const skipMatch = (req, res) => respond(req, res, false);
 
// Weekly drop, called by a scheduled job with the x-drop-secret header.
export function requireDropSecret(req, res, next) {
  const expected = process.env.MATCH_DROP_SECRET;
  const given = req.get("x-drop-secret") ?? "";
  if (!expected) return res.status(503).json({ error: "Drop secret not configured" });
  const a = Buffer.from(given), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(403).json({ error: "Forbidden" });
  next();
}
 
export async function runDrop(req, res) {
  const { users, history } = await repo.loadMatchingInputs();
  const drop = runQuestDrop(users, { history });
  const result = await repo.saveDrop(drop);
  if (result.error === "drop_in_progress") return res.status(409).json({ error: "A drop is already running" });
  res.json(result);
}