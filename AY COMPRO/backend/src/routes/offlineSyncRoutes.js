import { Router } from "express";
import { receiveBranchExport, syncLogs, prepareOfflineTables } from "../controllers/offlineSyncController.js";
const router = Router();
router.post("/branch-export", receiveBranchExport);
router.post("/prepare", prepareOfflineTables);
router.get("/sync-logs", syncLogs);
export default router;
