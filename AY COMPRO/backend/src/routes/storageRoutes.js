import { Router } from "express";
import { streamStorageObject } from "../services/storageService.js";

const router = Router();
router.get("/*", streamStorageObject);
export default router;
