import { ok, fail } from "../utils/respond.js";
import { createOrder, listOrders, updateOrderStatus, updateOrderDetails, scanSkuPayload, addItemsToExistingOrder, deleteOrderItem, bulkUpdateOrderStatuses, bulkReturnInventoryAndForce, registerOrderFinanceIncome } from "../services/orderService.js";
import { uploadedFileUrl } from "../services/storageService.js";

function getUploadedPaymentFiles(req) {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") {
    return [
      ...(req.files.payment_proofs || []),
      ...(req.files.payment_proof || [])
    ];
  }
  return req.file ? [req.file] : [];
}

export async function getOrders(req, res) {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    const data = await listOrders(req.query || {});
    return ok(res, "Pedidos cargados exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function postOrder(req, res) {
  try {
    const result = await createOrder(req.body);
    return ok(res, "Pedido creado exitosamente.", result, 201);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function patchOrderStatus(req, res) {
  try {
    const parsedItems = req.body.items ? JSON.parse(req.body.items) : [];
    const hasDetailChanges = parsedItems.length
      || req.body.payment_account_id
      || getUploadedPaymentFiles(req).length
      || req.body.payment_proof_url
      || req.body.customer_id !== undefined
      || req.body.account_reference
      || req.body.paid_total !== undefined
      || req.body.discount_amount !== undefined
      || req.body.shipping_method_id !== undefined;

    if (!hasDetailChanges && req.body.status) {
      const result = await updateOrderStatus({
        orderId: Number(req.params.id),
        status: req.body.status
      });
      return ok(res, "Estado de pedido actualizado exitosamente.", result);
    }

    const payload = {
      orderId: Number(req.params.id),
      status: req.body.status,
      payment_account_id: req.body.payment_account_id || null,
      customer_id: req.body.customer_id !== undefined ? req.body.customer_id : undefined,
      shipping_method_id: req.body.shipping_method_id !== undefined ? req.body.shipping_method_id : undefined,
      payment_proof_url: getUploadedPaymentFiles(req)[0] ? uploadedFileUrl(getUploadedPaymentFiles(req)[0], "payments") : (req.body.payment_proof_url || null),
      payment_proofs: getUploadedPaymentFiles(req).map(file => ({
        url: uploadedFileUrl(file, "payments"),
        original_name: file.originalname || file.filename || "comprobante"
      })),
      account_reference: req.body.account_reference || null,
      paid_total: req.body.paid_total,
      discount_amount: req.body.discount_amount,
      items: parsedItems
    };
    const result = await updateOrderDetails(payload);
    return ok(res, "Pedido actualizado exitosamente.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function postOrderFinanceIncome(req, res) {
  try {
    const result = await registerOrderFinanceIncome({
      orderId: Number(req.params.id),
      description: req.body.description || req.body.observations || "",
      payment_date: req.body.payment_date || null
    });
    return ok(res, result.already_registered ? "El ingreso ya estaba registrado." : "Ingreso registrado en finanzas.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}


export async function postOrderItems(req, res) {
  try {
    const result = await addItemsToExistingOrder({
      orderId: Number(req.params.id),
      items: req.body.items || []
    });
    return ok(res, "Productos agregados al pedido exitosamente.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}
export async function deleteOrderItemController(req, res) {
  try {
    const result = await deleteOrderItem({
      orderId: Number(req.params.id),
      itemId: Number(req.params.itemId)
    });
    return ok(res, "Producto eliminado del pedido e inventario regresado correctamente.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function bulkOrderStatusController(req, res) {
  try {
    const result = await bulkUpdateOrderStatuses({
      order_ids: req.body.order_ids || req.body.orderIds || [],
      status: req.body.status
    });
    return ok(res, "Pedidos actualizados masivamente.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function bulkReturnInventoryForceController(req, res) {
  try {
    const result = await bulkReturnInventoryAndForce({
      order_ids: req.body.order_ids || req.body.orderIds || []
    });
    return ok(res, "Inventario regresado y productos marcados como forzados.", result);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function scanSku(req, res) {
  try {
    const result = await scanSkuPayload({ text: req.body.text || req.body.qr_text || req.body.code || req.body.sku, qty: req.body.qty });
    return ok(res, "Lectura realizada exitosamente.", result);
  } catch (error) {
    return fail(res, error.message, 400);
  }
}
