import { Router } from "express";
import { getUsers, postUser, patchUser, putPermissions, sendUserEmail, validateMasterKey, patchUserProfileImage } from "../controllers/userController.js";

const router = Router();
router.post("/master-key/validate", validateMasterKey);
router.get("/", getUsers);
router.post("/", postUser);
router.patch("/:id/profile-image", patchUserProfileImage);
router.patch("/:id", patchUser);
router.put("/:id/permissions", putPermissions);
router.post("/:id/permissions", putPermissions);
router.post("/:id/email", sendUserEmail);

export default router;
