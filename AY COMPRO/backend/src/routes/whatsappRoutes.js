import { Router } from "express";
import { sendOrderWhatsapp } from "../controllers/whatsappController.js";

const router = Router();

router.post("/send-order/:orderId", sendOrderWhatsapp);

export default router;
