import { Router } from "express";
import { deleteBranchInventory, getBranchInventory, getBranchInventoryMatch, getBranches, getBranchesMetrics, patchBranch, postBranch, removeBranch } from "../controllers/branchController.js";

const router = Router();
router.get("/", getBranches);
router.post("/", postBranch);
router.get("/metrics/summary", getBranchesMetrics);
router.get("/:id/inventory-match", getBranchInventoryMatch);
router.get("/:id/inventory", getBranchInventory);
router.delete("/:id/inventory", deleteBranchInventory);
router.patch("/:id", patchBranch);
router.delete("/:id", removeBranch);

export default router;
