import { Router } from "express";
import { chatWithAy } from "../controllers/ayAgentController.js";

const router = Router();

router.post("/chat", chatWithAy);

export default router;
