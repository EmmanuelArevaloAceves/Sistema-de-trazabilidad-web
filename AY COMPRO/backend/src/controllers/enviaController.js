import { ok, fail } from "../utils/respond.js";
import { quoteGuide, createGuide, cancelGuide, listShippingBoxes, createShippingBox, updateShippingBox, deleteShippingBox, lookupPostalCode } from "../services/enviaService.js";

export async function quoteOrderGuide(req, res) {
  try {
    const data = await quoteGuide(Number(req.params.id), req.body || {});
    return ok(res, "Cotización Envia generada.", data);
  } catch (error) {
    return fail(res, error.message, 500, error.details || {});
  }
}

export async function createOrderGuide(req, res) {
  try {
    const data = await createGuide(Number(req.params.id), req.body || {});
    return ok(res, "Guía Envia generada.", data);
  } catch (error) {
    return fail(res, error.message, 500, error.details || {});
  }
}



export async function cancelOrderGuide(req, res) {
  try {
    const data = await cancelGuide(Number(req.params.id), req.body || {});
    return ok(res, "Guía Envia cancelada.", data);
  } catch (error) {
    return fail(res, error.message, 500, error.details || {});
  }
}

export async function listBoxes(req, res) {
  try {
    return ok(res, "Cajas de embalaje", await listShippingBoxes({ includeInactive: req.query.includeInactive === '1' }));
  } catch (error) {
    return fail(res, error.message || "No se pudieron obtener las cajas.", 500);
  }
}

export async function createBox(req, res) {
  try {
    return ok(res, "Caja creada", await createShippingBox(req.body || {}));
  } catch (error) {
    return fail(res, error.message || "No se pudo crear la caja.", 400);
  }
}

export async function updateBox(req, res) {
  try {
    return ok(res, "Caja actualizada", await updateShippingBox(req.params.id, req.body || {}));
  } catch (error) {
    return fail(res, error.message || "No se pudo actualizar la caja.", 400);
  }
}

export async function deleteBox(req, res) {
  try {
    return ok(res, "Caja eliminada", await deleteShippingBox(req.params.id));
  } catch (error) {
    return fail(res, error.message || "No se pudo eliminar la caja.", 400);
  }
}

export async function lookupPostal(req, res) {
  try {
    return ok(res, "Datos de código postal", await lookupPostalCode(req.params.postalCode, req.query.country || 'MX'));
  } catch (error) {
    return fail(res, error.message || "No se pudo consultar el código postal.", 400);
  }
}
