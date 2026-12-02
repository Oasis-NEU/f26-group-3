// Sidequest matching engine (v1). The API layer loads rows from Postgres,
// builds plain user objects + history, calls runQuestDrop(), and writes the
// returned matches into the matches / match_members tables.
export { runQuestDrop, WIDENED_NOTE } from "./engine.js";
export { defaultConfig, makeConfig } from "./config.js";
export {
  Category, Campus, GroupSize, GRAD, GENDERS, slot, pairKey, makeHistory, normalizeUser,
} from "./models.js";
