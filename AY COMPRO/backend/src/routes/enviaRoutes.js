import { Router } from "express";
import { quoteOrderGuide, createOrderGuide, cancelOrderGuide, listBoxes, createBox, updateBox, deleteBox, lookupPostal } from "../controllers/enviaController.js";

const router = Router();
router.get("/postal/:postalCode", lookupPostal);
router.get("/boxes", listBoxes);
router.post("/boxes", createBox);
router.patch("/boxes/:id", updateBox);
router.delete("/boxes/:id", deleteBox);
router.post("/orders/:id/quote", quoteOrderGuide);
router.post("/orders/:id/ship", createOrderGuide);
router.post("/orders/:id/cancel", cancelOrderGuide);
export default router;
