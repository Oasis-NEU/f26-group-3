import { Router } from "express";
import requireAuth from "../middleware/requireAuth.js";
import {
  acceptMatch, getMyMatches, requireDropSecret, runDrop, skipMatch,
} from "../controllers/matches.controller.js";
 
const router = Router();
 
router.get("/me", requireAuth, getMyMatches);   
router.post("/:id/accept", requireAuth, acceptMatch);
router.post("/:id/skip", requireAuth, skipMatch);
router.post("/drop", requireDropSecret, runDrop);
 
export default router;
 