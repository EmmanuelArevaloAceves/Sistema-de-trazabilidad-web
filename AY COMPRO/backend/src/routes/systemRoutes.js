import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getAdminPlatformConfig, getPublicPlatformConfig, health, patchAdminPlatformConfig, verifyMasterKey } from "../controllers/systemController.js";

const router = Router();
router.get("/health", health);
router.post("/verify-master-key", verifyMasterKey);
router.get("/platform-config", getPublicPlatformConfig);
router.get("/platform-config/admin", requireAuth, getAdminPlatformConfig);
router.patch("/platform-config/admin", requireAuth, patchAdminPlatformConfig);

export default router;
