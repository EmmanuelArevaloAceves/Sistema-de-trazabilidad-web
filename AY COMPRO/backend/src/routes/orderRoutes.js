import { Router } from "express";
import { getOrders, patchOrderStatus, postOrder, postOrderItems, deleteOrderItemController, scanSku, bulkOrderStatusController, bulkReturnInventoryForceController, postOrderFinanceIncome } from "../controllers/orderController.js";
import { paymentProofUpload } from "../middleware/upload.js";

const router = Router();
router.get("/", getOrders);
router.post("/", postOrder);
router.post("/bulk-status", bulkOrderStatusController);
router.post("/bulk-return-inventory-force", bulkReturnInventoryForceController);
router.patch("/:id/status", paymentProofUpload.fields([{ name: "payment_proofs", maxCount: 12 }, { name: "payment_proof", maxCount: 1 }]), patchOrderStatus);
router.post("/:id/finance-income", postOrderFinanceIncome);
router.post("/:id/items", postOrderItems);
router.delete("/:id/items/:itemId", deleteOrderItemController);
router.post("/scan-sku", scanSku);

export default router;
