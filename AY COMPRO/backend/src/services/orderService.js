import { pool, query } from "../db.js";
import { logMovement } from "./movementService.js";
import { notifyOrderCreated, notifyOrderStatusChanged } from "./pwaNotificationService.js";
import { createPayment } from "./financeService.js";

function normalizeItems(items = []) {
  return Array.isArray(items) ? items : [];
}

function normalizeSteps(steps = []) {
  return Array.isArray(steps) ? steps : [];
}

async function safeNotifyOrderCreated(orderId) {
  try {
    return await notifyOrderCreated(orderId);
  } catch (err) {
    console.warn('[PWA Notifications] POS creado no notificado:', err.message);
    return { ok: false, error: err.message };
  }
}

async function safeNotifyOrderStatusChanged(orderId, previousStatus) {
  try {
    return await notifyOrderStatusChanged(orderId, previousStatus);
  } catch (err) {
    console.warn('[PWA Notifications] Cambio de estado POS no notificado:', err.message);
    return { ok: false, error: err.message };
  }
}


export async function listOrders(options = {}) {
  const safeLimit = Math.min(Math.max(Number(options.limit || 0), 0), 500);
  const limitSql = safeLimit ? `LIMIT ${safeLimit}` : "";
  const orders = await query(`
    SELECT 
      o.*,
      c.name AS customer_name,
      c.id AS customer_id,
      c.street AS customer_street,
      c.address_line AS customer_address_line,
      c.postal_code AS customer_postal_code,
      c.phone AS customer_phone,
      c.email AS customer_email,
      sm.name AS shipping_method_name,
      sm.provider_type AS shipping_provider_type,
      sm.default_cost AS shipping_default_cost,
      pa.name AS payment_account_name,
      pa.account_holder AS payment_account_holder,
      pa.bank_name AS payment_bank_name,
      pa.account_number AS payment_account_number,
      pa.clabe AS payment_clabe,
      pa.account_reference AS payment_account_reference,
      pa.logo_url AS payment_logo_url,
      pa.render_image_url AS payment_render_image_url,
      pa.card_brand AS payment_card_brand,
      pa.card_last4 AS payment_card_last4,
      b.name AS branch_name,
      b.description AS branch_description,
      b.location_text AS branch_location_text,
      d.driver_name,
      d.bus_name,
      d.truck_box AS bus_box,
      d.phone AS driver_phone
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN drivers d ON d.id = o.driver_id
    LEFT JOIN shipping_methods sm ON sm.id = o.shipping_method_id
    LEFT JOIN payment_accounts pa ON pa.id = o.payment_account_id
    LEFT JOIN branches b ON b.id = o.branch_id
    ORDER BY o.id DESC
    ${limitSql}
  `);

  const orderIds = orders.map(order => Number(order.id)).filter(Boolean);
  if (!orderIds.length) return orders;

  const placeholders = orderIds.map(() => "?").join(",");
  const [items, steps, paymentProofs] = await Promise.all([
    query(`
      SELECT 
        oi.*, 
        pv.sku, 
        pv.color_name, 
        pv.size_name, 
        pv.sub_size_name,
        p.id AS product_id,
        p.name AS product_name,
        sc.name AS subcategory_name,
        (
          SELECT pi.image_url
          FROM product_images pi
          WHERE pi.product_id = p.id
          ORDER BY pi.sort_order, pi.id
          LIMIT 1
        ) AS thumbnail
      FROM order_items oi
      LEFT JOIN product_variations pv ON pv.id = oi.variation_id
      LEFT JOIN products p ON p.id = pv.product_id
      LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
      WHERE oi.order_id IN (${placeholders})
      ORDER BY oi.order_id, oi.id
    `, orderIds),
    query(`
      SELECT * FROM order_steps
      WHERE order_id IN (${placeholders})
      ORDER BY order_id, color_name, step_order, id
    `, orderIds),
    query(`
      SELECT order_id, id, proof_url, original_name, created_at
      FROM order_payment_proofs
      WHERE order_id IN (${placeholders})
      ORDER BY order_id, id DESC
    `, orderIds)
  ]);

  const groupByOrderId = (rows = []) => rows.reduce((acc, row) => {
    const key = Number(row.order_id);
    if (!acc.has(key)) acc.set(key, []);
    acc.get(key).push(row);
    return acc;
  }, new Map());

  const itemsByOrder = groupByOrderId(items);
  const stepsByOrder = groupByOrderId(steps);
  const proofsByOrder = groupByOrderId(paymentProofs);

  for (const order of orders) {
    const orderId = Number(order.id);
    order.items = itemsByOrder.get(orderId) || [];
    order.steps = stepsByOrder.get(orderId) || [];
    order.payment_proofs = proofsByOrder.get(orderId) || [];

    if (order.payment_proof_url && !order.payment_proofs.some(p => p.proof_url === order.payment_proof_url)) {
      order.payment_proofs.unshift({ id: null, proof_url: order.payment_proof_url, original_name: 'Comprobante principal', created_at: order.updated_at || order.created_at });
    }
  }

  return orders;
}

export async function createOrder(payload) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const items = normalizeItems(payload.items);
    const steps = normalizeSteps(payload.steps);
    if (!items.length) throw new Error("El pedido necesita al menos un producto.");
    let resolvedDriverId = payload.driver_id || null;
    if (!resolvedDriverId && payload.customer_id) {
      const [custRows] = await connection.execute(`SELECT driver_id FROM customers WHERE id = ? LIMIT 1`, [payload.customer_id]);
      resolvedDriverId = custRows[0]?.driver_id || null;
    }

    const branchId = payload.branch_id || payload.sucursal_id || null;
    const isBranchOrder = Boolean(branchId);
    if (isBranchOrder) {
      const [branchRows] = await connection.execute(`SELECT id, name FROM branches WHERE id = ? AND is_active = 1 LIMIT 1`, [branchId]);
      if (!branchRows.length) throw new Error("Sucursal no encontrada o inactiva.");
    }

    const normalizedStatus = isBranchOrder ? "SUCURSAL" : (payload.status || "PENDIENTE");
    const normalizedOrderType = isBranchOrder ? "SUCURSAL" : (payload.order_type || "EXTERNAL");
    const orderShippingCost = isBranchOrder ? 0 : Number(payload.shipping_cost || 0);
    const orderSubtotal = isBranchOrder ? 0 : Number(payload.subtotal || 0);
    const orderDiscount = isBranchOrder ? 0 : Number(payload.discount_amount || 0);
    const orderTotal = isBranchOrder ? 0 : Number(payload.total || 0);
    const orderPaidTotal = isBranchOrder ? 0 : Number(payload.paid_total ?? 0);

    const [orderResult] = await connection.execute(`
      INSERT INTO orders
      (order_type, customer_id, driver_id, shipping_method_id, payment_account_id, branch_id, shipping_cost, subtotal, discount_amount, total, paid_total, status, notes, master_override, branch_inventory_synced, payment_proof_url, account_reference)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      normalizedOrderType,
      payload.customer_id || null,
      resolvedDriverId,
      payload.shipping_method_id || null,
      payload.payment_account_id || null,
      branchId,
      orderShippingCost,
      orderSubtotal,
      orderDiscount,
      orderTotal,
      orderPaidTotal,
      normalizedStatus,
      payload.notes || null,
      payload.master_override ? 1 : 0,
      isBranchOrder ? 1 : 0,
      payload.payment_proof_url || null,
      payload.account_reference || null
    ]);
    const orderId = orderResult.insertId;

    for (const item of items) {
      const [rows] = await connection.execute(`
        SELECT id, sku, qty, price
        FROM product_variations
        WHERE id = ?
        FOR UPDATE
      `, [item.variation_id]);

      if (!rows.length) throw new Error(`Variación ${item.variation_id} no encontrada.`);
      const variation = rows[0];
      const requestedQty = Number(item.qty || 0);
      if (requestedQty <= 0) throw new Error("Cantidad inválida en items.");

      const shouldDiscountStock = ["PENDIENTE","CONFIRMADO","PROCESANDO","SHOPIFY","EN_CAMINO","ENTREGADO","SUCURSAL","INCIDENCIA"].includes(String(normalizedStatus || "PENDIENTE").toUpperCase());
      const itemMasterOverride = Boolean(item.master_override || item.force_master || item.no_stock_discount);
      const shouldDiscountItemStock = shouldDiscountStock && !itemMasterOverride;
      const stockEnough = Number(variation.qty) >= requestedQty;

      if (shouldDiscountItemStock && !stockEnough) {
        throw new Error(`Stock insuficiente para ${variation.sku}. Disponible: ${variation.qty}`);
      }

      if (shouldDiscountItemStock) {
        await connection.execute(`
          UPDATE product_variations
          SET qty = qty - ?
          WHERE id = ?
        `, [requestedQty, item.variation_id]);
      }

      await connection.execute(`
        INSERT INTO order_items
        (order_id, variation_id, sku, qty, unit_price, total_price, stock_snapshot, stock_discounted, forced_with_master_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        orderId,
        item.variation_id,
        variation.sku,
        requestedQty,
        isBranchOrder ? 0 : Number(item.unit_price || variation.price || 0),
        isBranchOrder ? 0 : Number(item.total_price || (requestedQty * Number(item.unit_price || variation.price || 0))),
        Number(variation.qty),
        shouldDiscountItemStock ? 1 : 0,
        itemMasterOverride ? 1 : 0
      ]);

      if (isBranchOrder && !itemMasterOverride) {
        await connection.execute(`
          INSERT INTO branch_inventory (branch_id, variation_id, qty, last_order_id)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            qty = qty + VALUES(qty),
            last_order_id = VALUES(last_order_id),
            updated_at = CURRENT_TIMESTAMP
        `, [branchId, item.variation_id, requestedQty, orderId]);
      }
    }

    for (const step of steps) {
      await connection.execute(`
        INSERT INTO order_steps
        (order_id, color_name, step_order, step_type, description, eva_name, thread_name)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        orderId,
        step.color_name || null,
        Number(step.step_order || 1),
        step.step_type || "GENERAL",
        step.description || null,
        step.eva_name || null,
        step.thread_name || null
      ]);
    }

    await connection.commit();
    await logMovement({ movement_type: "PEDIDO", action: "Pedido creado", entity_table: "orders", entity_id: orderId, detail: `Total: ${orderTotal}` });
    const notification = await safeNotifyOrderCreated(orderId);
    return { orderId, notification };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateOrderStatus({ orderId, status, payment_account_id = null, payment_proof_url = null, account_reference = null, payment_proofs = [] }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orderRows] = await connection.execute(`SELECT * FROM orders WHERE id = ? FOR UPDATE`, [orderId]);
    if (!orderRows.length) throw new Error("Pedido no encontrado.");
    const order = orderRows[0];

    const normalizedStatus = String(status || "").trim().toUpperCase().replace(/\s+/g, "_");
    const allowedStatuses = ["PENDIENTE","CONFIRMADO","PROCESANDO","SHOPIFY","EN_CAMINO","ENTREGADO","DEVUELTO","CANCELADO","SUCURSAL","INCIDENCIA"];
    if (!normalizedStatus) throw new Error("status es requerido.");
    if (!allowedStatuses.includes(normalizedStatus)) throw new Error(`Estado inválido: ${status}`);

    const previousStatus = String(order.status || "").trim().toUpperCase().replace(/\s+/g, "_");

    if (["DEVUELTO","CANCELADO"].includes(normalizedStatus) && !["DEVUELTO","CANCELADO"].includes(previousStatus)) {
      const [items] = await connection.execute(`SELECT * FROM order_items WHERE order_id = ? FOR UPDATE`, [orderId]);
      for (const item of items) {
        if (Number(item.stock_discounted || 0) === 1) {
          await connection.execute(`
            UPDATE product_variations SET qty = qty + ? WHERE id = ?
          `, [Number(item.qty || 0), item.variation_id]);
          await connection.execute(`UPDATE order_items SET stock_discounted = 0 WHERE id = ?`, [item.id]);
        }
        if (Number(order.branch_id || 0) && Number(order.branch_inventory_synced || 0) === 1) {
          await connection.execute(`
            UPDATE branch_inventory
            SET qty = GREATEST(0, qty - ?), updated_at = CURRENT_TIMESTAMP
            WHERE branch_id = ? AND variation_id = ?
          `, [Number(item.qty || 0), order.branch_id, item.variation_id]);
        }
      }
      if (Number(order.branch_id || 0) && Number(order.branch_inventory_synced || 0) === 1) {
        await connection.execute(`UPDATE orders SET branch_inventory_synced = 0 WHERE id = ?`, [orderId]);
      }
    }

    const [updateResult] = await connection.execute(`
      UPDATE orders
      SET status = ?, payment_account_id = COALESCE(?, payment_account_id), payment_proof_url = COALESCE(?, payment_proof_url), account_reference = COALESCE(?, account_reference), updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [normalizedStatus, payment_account_id, payment_proof_url, account_reference, orderId]);

    for (const proof of Array.isArray(payment_proofs) ? payment_proofs : []) {
      if (!proof?.url) continue;
      await connection.execute(`
        INSERT INTO order_payment_proofs (order_id, proof_url, original_name)
        VALUES (?, ?, ?)
      `, [orderId, proof.url, proof.original_name || null]);
    }

    if (!Number(updateResult?.affectedRows || 0)) throw new Error("No se pudo guardar el nuevo estado del pedido.");

    const [freshRows] = await connection.execute(`SELECT id, status, updated_at FROM orders WHERE id = ? LIMIT 1`, [orderId]);
    const freshStatus = String(freshRows[0]?.status || normalizedStatus).trim().toUpperCase().replace(/\s+/g, "_");

    await connection.commit();
    await logMovement({ movement_type: "PEDIDO", action: "Estado de pedido actualizado", entity_table: "orders", entity_id: orderId, detail: `${previousStatus || 'SIN_ESTADO'} → ${freshStatus}` });
    const notification = previousStatus !== freshStatus ? await safeNotifyOrderStatusChanged(orderId, previousStatus) : { skipped: true };
    return { orderId, status: freshStatus, previousStatus, updated_at: freshRows[0]?.updated_at || null, notification };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}



function recalcDiscountForEditedOrder(order, subtotal) {
  const notes = String(order.notes || "");
  const percentMatch = notes.match(/Descuento\s+percent\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (percentMatch) {
    const pct = Math.max(0, Number(percentMatch[1] || 0));
    return Math.min(Number(subtotal || 0), Number(subtotal || 0) * (pct / 100));
  }
  return Math.min(Number(subtotal || 0), Number(order.discount_amount || 0));
}

export async function addItemsToExistingOrder({ orderId, items = [] }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orderRows] = await connection.execute(`SELECT * FROM orders WHERE id = ? FOR UPDATE`, [orderId]);
    if (!orderRows.length) throw new Error("Pedido no encontrado.");
    const order = orderRows[0];
    const normalizedStatus = String(order.status || "PENDIENTE").toUpperCase();
    if (["DEVUELTO", "CANCELADO"].includes(normalizedStatus)) {
      throw new Error("No puedes agregar productos a un pedido devuelto o cancelado.");
    }

    const normalizedItems = normalizeItems(items)
      .map(item => ({
        variation_id: Number(item.variation_id || 0),
        qty: Number(item.qty || 0),
        unit_price: Number(item.unit_price || 0),
        master_override: Boolean(item.master_override || item.force_master || item.no_stock_discount)
      }))
      .filter(item => item.variation_id && item.qty > 0 && item.unit_price >= 0);

    if (!normalizedItems.length) throw new Error("No se recibieron productos para agregar.");

    const shouldDiscountOrderStock = ["PENDIENTE", "CONFIRMADO", "PROCESANDO", "SHOPIFY", "EN_CAMINO", "ENTREGADO", "INCIDENCIA"].includes(normalizedStatus);
    let usedMasterKey = Number(order.master_override || 0) === 1;

    for (const item of normalizedItems) {
      const [rows] = await connection.execute(`
        SELECT id, sku, qty, price
        FROM product_variations
        WHERE id = ?
        FOR UPDATE
      `, [item.variation_id]);
      if (!rows.length) throw new Error(`Variación ${item.variation_id} no encontrada.`);
      const variation = rows[0];
      const shouldDiscountItemStock = shouldDiscountOrderStock && !item.master_override;
      const requestedQty = Number(item.qty || 0);
      const unitPrice = Number(item.unit_price || variation.price || 0);

      if (shouldDiscountItemStock && Number(variation.qty || 0) < requestedQty) {
        throw new Error(`Stock insuficiente para ${variation.sku}. Disponible: ${variation.qty}`);
      }

      if (shouldDiscountItemStock) {
        await connection.execute(`UPDATE product_variations SET qty = qty - ? WHERE id = ?`, [requestedQty, item.variation_id]);
      } else if (item.master_override) {
        usedMasterKey = true;
      }

      const [existingRows] = await connection.execute(`
        SELECT * FROM order_items
        WHERE order_id = ? AND variation_id = ? AND forced_with_master_key = ?
        ORDER BY id
        LIMIT 1
        FOR UPDATE
      `, [orderId, item.variation_id, item.master_override ? 1 : 0]);

      if (existingRows.length) {
        const existing = existingRows[0];
        const newQty = Number(existing.qty || 0) + requestedQty;
        await connection.execute(`
          UPDATE order_items
          SET qty = ?, unit_price = ?, total_price = ?, stock_discounted = ?, forced_with_master_key = ?
          WHERE id = ?
        `, [
          newQty,
          unitPrice,
          newQty * unitPrice,
          shouldDiscountItemStock ? 1 : Number(existing.stock_discounted || 0),
          item.master_override ? 1 : 0,
          existing.id
        ]);
      } else {
        await connection.execute(`
          INSERT INTO order_items
          (order_id, variation_id, sku, qty, unit_price, total_price, stock_snapshot, stock_discounted, forced_with_master_key)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          orderId,
          item.variation_id,
          variation.sku,
          requestedQty,
          unitPrice,
          requestedQty * unitPrice,
          Number(variation.qty || 0),
          shouldDiscountItemStock ? 1 : 0,
          item.master_override ? 1 : 0
        ]);
      }
    }

    const [sumRows] = await connection.execute(`SELECT COALESCE(SUM(total_price),0) AS subtotal FROM order_items WHERE order_id = ?`, [orderId]);
    const subtotal = Number(sumRows[0]?.subtotal || 0);
    const finalDiscount = recalcDiscountForEditedOrder(order, subtotal);
    const shippingCost = Number(order.shipping_cost || 0);
    const total = Math.max(0, subtotal - finalDiscount + shippingCost);
    const previousTotal = Number(order.total || 0);
    const previousPaid = Number(order.paid_total || 0);
    const paidTotal = Math.abs(previousPaid - previousTotal) < 0.01 ? total : previousPaid;

    await connection.execute(`
      UPDATE orders
      SET subtotal = ?,
          discount_amount = ?,
          total = ?,
          paid_total = ?,
          master_override = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [subtotal, finalDiscount, total, paidTotal, usedMasterKey ? 1 : 0, orderId]);

    await connection.commit();
    await logMovement({ movement_type: "PEDIDO", action: "Productos agregados al pedido", entity_table: "orders", entity_id: orderId, detail: `Subtotal: ${subtotal}, Descuento: ${finalDiscount}, Total: ${total}` });
    return { orderId, subtotal, discount_amount: finalDiscount, total, paid_total: paidTotal, master_override: usedMasterKey ? 1 : 0 };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateOrderDetails({ orderId, status, payment_account_id = null, customer_id = undefined, shipping_method_id = undefined, payment_proof_url = null, account_reference = null, paid_total = null, discount_amount = null, items = [], payment_proofs = [] }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orderRows] = await connection.execute(`SELECT * FROM orders WHERE id = ? FOR UPDATE`, [orderId]);
    if (!orderRows.length) throw new Error("Pedido no encontrado.");
    const order = orderRows[0];

    const normalizedStatus = String(status || order.status || "PENDIENTE").toUpperCase();

    if (["DEVUELTO","CANCELADO"].includes(normalizedStatus) && !["DEVUELTO","CANCELADO"].includes(String(order.status || "").toUpperCase())) {
      const [returnItems] = await connection.execute(`SELECT * FROM order_items WHERE order_id = ? FOR UPDATE`, [orderId]);
      for (const item of returnItems) {
        if (Number(item.stock_discounted || 0) === 1) {
          await connection.execute(`UPDATE product_variations SET qty = qty + ? WHERE id = ?`, [Number(item.qty || 0), item.variation_id]);
          await connection.execute(`UPDATE order_items SET stock_discounted = 0 WHERE id = ?`, [item.id]);
        }
      }
    }

    const normalizedItems = normalizeItems(items)
      .map(item => ({
        id: Number(item.id || 0),
        variation_id: Number(item.variation_id || 0),
        qty: Number(item.qty || 0),
        unit_price: Number(item.unit_price || 0)
      }))
      .filter(item => item.id && item.qty > 0 && item.unit_price >= 0);

    // Reemplazo real: si viene el mismo modelo/variación más de una vez,
    // se conserva una sola línea y la cantidad enviada sustituye la anterior.
    const byVariation = new Map();
    for (const item of normalizedItems) {
      const key = item.variation_id || `item_${item.id}`;
      byVariation.set(key, item); // el último valor capturado reemplaza, no se suma
    }

    for (const desired of byVariation.values()) {
      const [itemRows] = await connection.execute(
        `SELECT * FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE`,
        [desired.id, orderId]
      );
      if (!itemRows.length) continue;

      let current = itemRows[0];

      if (desired.variation_id) {
        const [duplicateRows] = await connection.execute(
          `SELECT * FROM order_items WHERE order_id = ? AND variation_id = ? ORDER BY id FOR UPDATE`,
          [orderId, desired.variation_id]
        );

        const keep = duplicateRows[0] || current;
        const duplicates = duplicateRows.slice(1);

        // Si había más de una línea del mismo modelo, se eliminan las repetidas
        // y se regresa su stock descontado para que la cantidad final sea exacta.
        for (const dup of duplicates) {
          if (Number(dup.stock_discounted || 0) === 1) {
            await connection.execute(
              `UPDATE product_variations SET qty = qty + ? WHERE id = ?`,
              [Number(dup.qty || 0), dup.variation_id]
            );
          }
          await connection.execute(`DELETE FROM order_items WHERE id = ?`, [dup.id]);
        }

        current = keep;
        desired.id = keep.id;
      }

      const previousQty = Number(current.qty || 0);
      const finalQty = Number(desired.qty || 0);
      const finalPrice = Number(desired.unit_price || 0);
      const qtyDiff = finalQty - previousQty;

      if (Number(current.stock_discounted || 0) === 1 && qtyDiff !== 0) {
        const [varRows] = await connection.execute(
          `SELECT qty, sku FROM product_variations WHERE id = ? FOR UPDATE`,
          [current.variation_id]
        );
        if (!varRows.length) throw new Error("Variación del pedido no encontrada.");

        if (qtyDiff > 0 && Number(varRows[0].qty) < qtyDiff && !Number(current.forced_with_master_key || 0)) {
          throw new Error(`Stock insuficiente para ${varRows[0].sku}. Disponible extra: ${varRows[0].qty}`);
        }

        // Si sube cantidad descuenta solo la diferencia; si baja, regresa la diferencia.
        // El pedido SIEMPRE queda con finalQty, no previousQty + finalQty.
        await connection.execute(
          `UPDATE product_variations SET qty = qty - ? WHERE id = ?`,
          [qtyDiff, current.variation_id]
        );
      }

      await connection.execute(`
        UPDATE order_items
        SET qty = ?, unit_price = ?, total_price = ?
        WHERE id = ? AND order_id = ?
      `, [finalQty, finalPrice, finalQty * finalPrice, desired.id, orderId]);
    }

    const [sumRows] = await connection.execute(`SELECT COALESCE(SUM(total_price),0) AS subtotal FROM order_items WHERE order_id = ?`, [orderId]);
    const subtotal = Number(sumRows[0]?.subtotal || 0);
    const finalDiscount = discount_amount === null || discount_amount === undefined || discount_amount === '' ? Number(order.discount_amount || 0) : Number(discount_amount || 0);

    let nextCustomerId = order.customer_id;
    let nextDriverId = order.driver_id;
    if (customer_id !== undefined) {
      const normalizedCustomerId = customer_id === null || customer_id === '' ? null : Number(customer_id || 0);
      nextCustomerId = normalizedCustomerId || null;
      if (nextCustomerId) {
        const [custRows] = await connection.execute(`SELECT id, driver_id FROM customers WHERE id = ? LIMIT 1`, [nextCustomerId]);
        if (!custRows.length) throw new Error('Cliente no encontrado.');
        nextDriverId = custRows[0].driver_id || nextDriverId || null;
      }
    }

    let nextShippingMethodId = order.shipping_method_id;
    let shippingCost = Number(order.shipping_cost || 0);
    if (shipping_method_id !== undefined) {
      const normalizedShipping = shipping_method_id === null || shipping_method_id === '' ? null : Number(shipping_method_id || 0);
      nextShippingMethodId = normalizedShipping || null;
      if (nextShippingMethodId) {
        const [shipRows] = await connection.execute(`SELECT id, default_cost FROM shipping_methods WHERE id = ? LIMIT 1`, [nextShippingMethodId]);
        if (!shipRows.length) throw new Error('Método de envío no encontrado.');
        shippingCost = Number(shipRows[0].default_cost || 0);
      } else {
        shippingCost = 0;
      }
    }

    const total = Math.max(0, subtotal - finalDiscount + shippingCost);
    const finalPaid = paid_total === null || paid_total === undefined || paid_total === "" ? Number(order.paid_total || 0) : Number(paid_total || 0);

    await connection.execute(`
      UPDATE orders
      SET status = ?,
          customer_id = ?,
          driver_id = ?,
          payment_account_id = COALESCE(?, payment_account_id),
          shipping_method_id = ?,
          shipping_cost = ?,
          payment_proof_url = COALESCE(?, payment_proof_url),
          account_reference = COALESCE(?, account_reference),
          subtotal = ?,
          discount_amount = ?,
          total = ?,
          paid_total = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [normalizedStatus, nextCustomerId, nextDriverId, payment_account_id, nextShippingMethodId, shippingCost, payment_proof_url, account_reference, subtotal, finalDiscount, total, finalPaid, orderId]);

    for (const proof of Array.isArray(payment_proofs) ? payment_proofs : []) {
      if (!proof?.url) continue;
      await connection.execute(`
        INSERT INTO order_payment_proofs (order_id, proof_url, original_name)
        VALUES (?, ?, ?)
      `, [orderId, proof.url, proof.original_name || null]);
    }

    await connection.commit();
    await logMovement({ movement_type: "PEDIDO", action: "Pedido editado", entity_table: "orders", entity_id: orderId, detail: `Subtotal: ${subtotal}, Descuento: ${finalDiscount}, Total: ${total}, Pagado: ${finalPaid}` });
    const previousStatus = String(order.status || "").trim().toUpperCase().replace(/\s+/g, "_");
    const freshStatus = String(normalizedStatus || "").trim().toUpperCase().replace(/\s+/g, "_");
    const notification = previousStatus !== freshStatus ? await safeNotifyOrderStatusChanged(orderId, previousStatus) : { skipped: true };
    return { orderId, status: normalizedStatus, subtotal, discount_amount: finalDiscount, total, paid_total: finalPaid, notification };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function registerOrderFinanceIncome({ orderId, description = "", payment_date = null }) {
  const rows = await query(`
    SELECT
      o.id,
      o.payment_account_id,
      o.total,
      o.paid_total,
      c.name AS customer_name,
      pa.id AS account_id
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN payment_accounts pa ON pa.id = o.payment_account_id
    WHERE o.id = :orderId
    LIMIT 1
  `, { orderId: Number(orderId) });

  if (!rows.length) throw new Error("Pedido no encontrado.");
  const order = rows[0];
  const total = Number(order.total || 0);
  const paid = Number(order.paid_total || 0);

  if (!order.payment_account_id || !order.account_id) {
    throw new Error("El pedido necesita una payment account valida para registrar el ingreso.");
  }

  if (total <= 0 || Math.abs(total - paid) > 0.01) {
    throw new Error("El total a pagar y el total pagado deben coincidir.");
  }

  const customerName = String(order.customer_name || "Cliente ambulante").trim();
  const name = `Ingreso pedido #${order.id} - ${customerName}`;

  const existing = await query(`
    SELECT id, payment_account_id, name, amount, payment_date
    FROM payment_account_payments
    WHERE payment_account_id = :payment_account_id
      AND name LIKE :namePrefix
      AND ABS(amount - :amount) < 0.01
    ORDER BY id DESC
    LIMIT 1
  `, {
    payment_account_id: Number(order.payment_account_id),
    namePrefix: `Ingreso pedido #${order.id}%`,
    amount: paid
  });

  if (existing.length) {
    return { already_registered: true, payment: existing[0], order_id: Number(order.id) };
  }

  const payment = await createPayment({
    payment_account_id: Number(order.payment_account_id),
    name,
    amount: paid,
    description: String(description || "").trim() || null,
    payment_method: "transferencia",
    payment_date,
    payment_kind: "ordinary"
  });

  await logMovement({
    movement_type: "PAGO",
    action: "Ingreso POS registrado en finanzas",
    entity_table: "payment_account_payments",
    entity_id: payment.id,
    detail: `Pedido #${order.id}. Cliente: ${customerName}. Monto: ${paid}`
  });

  return { already_registered: false, payment, order_id: Number(order.id) };
}

export async function deleteOrderItem({ orderId, itemId }) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orderRows] = await connection.execute(`SELECT * FROM orders WHERE id = ? FOR UPDATE`, [orderId]);
    if (!orderRows.length) throw new Error("Pedido no encontrado.");
    const order = orderRows[0];

    const [itemRows] = await connection.execute(
      `SELECT * FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE`,
      [itemId, orderId]
    );
    if (!itemRows.length) throw new Error("Producto del pedido no encontrado.");
    const item = itemRows[0];

    if (Number(item.stock_discounted || 0) === 1) {
      await connection.execute(
        `UPDATE product_variations SET qty = qty + ? WHERE id = ?`,
        [Number(item.qty || 0), item.variation_id]
      );
    }

    if (Number(order.branch_id || 0) && Number(order.branch_inventory_synced || 0) === 1) {
      await connection.execute(`
        UPDATE branch_inventory
        SET qty = GREATEST(0, qty - ?), updated_at = CURRENT_TIMESTAMP
        WHERE branch_id = ? AND variation_id = ?
      `, [Number(item.qty || 0), order.branch_id, item.variation_id]);
    }

    await connection.execute(`DELETE FROM order_items WHERE id = ? AND order_id = ?`, [itemId, orderId]);

    const [sumRows] = await connection.execute(`SELECT COALESCE(SUM(total_price),0) AS subtotal FROM order_items WHERE order_id = ?`, [orderId]);
    const subtotal = Number(sumRows[0]?.subtotal || 0);
    const finalDiscount = Math.min(subtotal, Number(order.discount_amount || 0));
    const shippingCost = Number(order.shipping_cost || 0);
    const total = Math.max(0, subtotal - finalDiscount + shippingCost);
    const previousTotal = Number(order.total || 0);
    const previousPaid = Number(order.paid_total || 0);
    const paidTotal = Math.abs(previousPaid - previousTotal) < 0.01 ? total : Math.min(previousPaid, total);

    await connection.execute(`
      UPDATE orders
      SET subtotal = ?,
          discount_amount = ?,
          total = ?,
          paid_total = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [subtotal, finalDiscount, total, paidTotal, orderId]);

    await connection.commit();
    await logMovement({
      movement_type: "PEDIDO",
      action: "Producto eliminado del pedido",
      entity_table: "orders",
      entity_id: orderId,
      detail: `Item ${itemId} eliminado. Variación ${item.variation_id}. Cantidad regresada: ${Number(item.stock_discounted || 0) === 1 ? Number(item.qty || 0) : 0}. Total: ${total}`
    });

    return { orderId, itemId, variation_id: item.variation_id, returned_qty: Number(item.stock_discounted || 0) === 1 ? Number(item.qty || 0) : 0, subtotal, discount_amount: finalDiscount, total, paid_total: paidTotal };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function bulkUpdateOrderStatuses({ order_ids = [], status }) {
  const ids = [...new Set((Array.isArray(order_ids) ? order_ids : []).map(id => Number(id)).filter(Boolean))];
  if (!ids.length) throw new Error("Selecciona al menos un pedido.");
  const normalizedStatus = String(status || "").trim().toUpperCase().replace(/\s+/g, "_");
  if (!normalizedStatus) throw new Error("Selecciona el nuevo estado.");

  const results = [];
  for (const orderId of ids) {
    try {
      const result = await updateOrderStatus({ orderId, status: normalizedStatus });
      results.push({ orderId, ok: true, status: result.status, previousStatus: result.previousStatus });
    } catch (error) {
      results.push({ orderId, ok: false, error: error.message });
    }
  }

  const updated = results.filter(r => r.ok).length;
  const failed = results.length - updated;
  await logMovement({
    movement_type: "PEDIDO",
    action: "Cambio masivo de estatus",
    entity_table: "orders",
    entity_id: null,
    detail: `${updated} pedido(s) movidos a ${normalizedStatus}. Fallidos: ${failed}. IDs: ${ids.join(', ')}`
  });
  return { requested: ids.length, updated, failed, status: normalizedStatus, results };
}

export async function bulkReturnInventoryAndForce({ order_ids = [] }) {
  const ids = [...new Set((Array.isArray(order_ids) ? order_ids : []).map(id => Number(id)).filter(Boolean))];
  if (!ids.length) throw new Error("Selecciona al menos un pedido.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const results = [];
    let totalReturned = 0;
    let totalForced = 0;

    for (const orderId of ids) {
      const [orderRows] = await connection.execute(`SELECT * FROM orders WHERE id = ? FOR UPDATE`, [orderId]);
      if (!orderRows.length) {
        results.push({ orderId, ok: false, error: "Pedido no encontrado." });
        continue;
      }
      const order = orderRows[0];
      const [items] = await connection.execute(`SELECT * FROM order_items WHERE order_id = ? FOR UPDATE`, [orderId]);
      let returned = 0;
      let forced = 0;

      for (const item of items) {
        const qty = Number(item.qty || 0);
        if (Number(item.stock_discounted || 0) === 1 && qty > 0) {
          await connection.execute(`UPDATE product_variations SET qty = qty + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [qty, item.variation_id]);
          await connection.execute(`UPDATE order_items SET stock_discounted = 0 WHERE id = ?`, [item.id]);
          returned += qty;
          totalReturned += qty;
        }

        if (Number(order.branch_id || 0) && Number(order.branch_inventory_synced || 0) === 1 && qty > 0) {
          await connection.execute(`
            UPDATE branch_inventory
            SET qty = GREATEST(0, qty - ?), updated_at = CURRENT_TIMESTAMP
            WHERE branch_id = ? AND variation_id = ?
          `, [qty, order.branch_id, item.variation_id]);
        }

        if (Number(item.forced_with_master_key || 0) !== 1) {
          await connection.execute(`UPDATE order_items SET forced_with_master_key = 1 WHERE id = ?`, [item.id]);
          forced += qty;
          totalForced += qty;
        }
      }

      if (Number(order.branch_id || 0) && Number(order.branch_inventory_synced || 0) === 1) {
        await connection.execute(`UPDATE orders SET branch_inventory_synced = 0 WHERE id = ?`, [orderId]);
      }

      await connection.execute(`UPDATE orders SET master_override = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [orderId]);
      results.push({ orderId, ok: true, returned_qty: returned, forced_qty: forced, items: items.length });
    }

    await connection.commit();
    await logMovement({
      movement_type: "PEDIDO",
      action: "Inventario regresado y productos forzados masivamente",
      entity_table: "orders",
      entity_id: null,
      detail: `Pedidos: ${ids.join(', ')}. Piezas regresadas: ${totalReturned}. Piezas marcadas forzadas: ${totalForced}.`
    });

    return { requested: ids.length, processed: results.filter(r => r.ok).length, returned_qty: totalReturned, forced_qty: totalForced, results };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function scanSkuPayload({ text, qty }) {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("Texto de SKU/QR vacío.");

  const qtyOverride = Number(qty || 0);
  const match = trimmed.match(/^(.*)-(\d+)$/);
  let variationSku = trimmed;
  let addedQty = qtyOverride > 0 ? qtyOverride : 0;

  if (qtyOverride > 0) {
    variationSku = match ? match[1] : trimmed;
  } else if (match) {
    variationSku = match[1];
    addedQty = Number(match[2]);
  } else {
    await query(`INSERT INTO scan_errors (scanned_text, reason) VALUES (:text, 'Formato inválido')`, { text: trimmed });
    throw new Error("Formato inválido. Debe terminar en -cantidad o activar cantidad manual.");
  }

  if (!variationSku || !addedQty || addedQty <= 0) {
    await query(`INSERT INTO scan_errors (scanned_text, reason) VALUES (:text, 'Cantidad inválida')`, { text: trimmed });
    throw new Error("Cantidad inválida para subir inventario.");
  }

  const rows = await query(`
    SELECT 
      pv.id,
      p.id AS product_id,
      pv.sku,
      pv.qty,
      pv.color_name,
      pv.size_name,
      pv.sub_size_name,
      p.name,
      (
        SELECT image_url FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.sort_order, pi.id
        LIMIT 1
      ) AS thumbnail
    FROM product_variations pv
    INNER JOIN products p ON p.id = pv.product_id
    WHERE pv.sku = :sku
    LIMIT 1
  `, { sku: variationSku });

  if (!rows.length) {
    await query(`INSERT INTO scan_errors (scanned_text, reason) VALUES (:text, 'SKU no encontrado')`, { text: trimmed });
    throw new Error("El QR no coincide con ninguna variación.");
  }

  const item = rows[0];
  const beforeQty = Number(item.qty);
  await query(`
    UPDATE product_variations
    SET qty = qty + :addedQty,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = :id
  `, { addedQty, id: item.id });

  const after = beforeQty + addedQty;

  await query(`
    INSERT INTO inventory_scans (variation_id, scanned_text, qty_before, qty_added, qty_after)
    VALUES (:variation_id, :scanned_text, :qty_before, :qty_added, :qty_after)
  `, {
    variation_id: item.id,
    scanned_text: trimmed,
    qty_before: beforeQty,
    qty_added: addedQty,
    qty_after: after
  });

  await logMovement({ movement_type: "INVENTARIO", action: "Stock agregado por lector SKU/QR", entity_table: "product_variations", entity_id: item.id, detail: `:  +  = ` });

  return {
    product_id: item.product_id,
    thumbnail: item.thumbnail,
    name: item.name,
    sku: item.sku,
    qty_before: beforeQty,
    qty_added: addedQty,
    qty_after: after
  };
}
