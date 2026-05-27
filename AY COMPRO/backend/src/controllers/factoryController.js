import {
  getFactoryDashboard, searchFactory, seedFactoryDemo,
  upsertFactoryColor, upsertFactoryEva, upsertFactoryCap, upsertFactoryThread,
  createFactoryOrder, updateFactoryOrder, finishFactoryOrder, resendFactoryOrder, deleteFactoryOrder,
  getFactoryOrderLists, getFactoryCatalogs, getFactoryInventory, addFactoryInventoryMovement, getFactoryProcessInventory, updateFactoryAreaStock, searchSourceProducts, getDesignInfo, getFactoryAdvancedMetrics, addProductionProcess, processPosScanTrigger
} from '../services/factoryService.js';
import { ok, fail } from '../utils/respond.js';
import { notifyFactoryOrderCreated } from '../services/pwaNotificationService.js';

export async function dashboard(req, res) {
  try { ok(res, 'Dashboard de fábrica', await getFactoryDashboard()); }
  catch (error) { console.error('factory.dashboard', error); fail(res, error.message || 'No se pudo cargar fábrica', 500); }
}
export async function search(req, res) {
  try { ok(res, 'Búsqueda fábrica', await searchFactory(req.query.q || '')); }
  catch (error) { console.error('factory.search', error); fail(res, error.message || 'No se pudo buscar', 500); }
}
export async function seedDemo(req, res) {
  try { ok(res, 'Demo de fábrica creado', await seedFactoryDemo()); }
  catch (error) { console.error('factory.seedDemo', error); fail(res, error.message || 'No se pudo crear demo', 500); }
}
export async function saveColor(req, res) {
  try { ok(res, 'Color guardado', await upsertFactoryColor(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo guardar color', 500); }
}
export async function saveEva(req, res) {
  try { ok(res, 'EVA guardada', await upsertFactoryEva(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo guardar EVA', 500); }
}
export async function saveCap(req, res) {
  try { ok(res, 'Gorra guardada', await upsertFactoryCap(req.body, req.file)); }
  catch (error) { fail(res, error.message || 'No se pudo guardar gorra', 500); }
}
export async function createOrder(req, res) {
  try {
    const created = await createFactoryOrder(req.body, req.files || {});

    // Notificación inmediata para que no dependa solo del escaneo programado.
    // Si no hay VAPID/subscripción lista, no bloquea la creación del pedido.
    try {
      created.notification = await notifyFactoryOrderCreated(created.id);
    } catch (notifyError) {
      console.warn('factory.createOrder.notification', notifyError.message);
      created.notification = { ok: false, error: notifyError.message };
    }

    ok(res, 'Pedido de fábrica creado', created);
  }
  catch (error) { console.error('factory.createOrder', error); fail(res, error.message || 'No se pudo crear pedido', 500); }
}
export async function updateOrder(req, res) {
  try { ok(res, 'Pedido de fábrica actualizado', await updateFactoryOrder(req.params.id, req.body, req.files || {})); }
  catch (error) { console.error('factory.updateOrder', error); fail(res, error.message || 'No se pudo actualizar pedido', 500); }
}
export async function finishOrder(req, res) {
  try { ok(res, 'Pedido terminado', await finishFactoryOrder(req.params.id, req.body, req.file)); }
  catch (error) { console.error('factory.finishOrder', error); fail(res, error.message || 'No se pudo terminar pedido', 500); }
}
export async function resendOrder(req, res) {
  try { ok(res, 'Pedido reenviado', await resendFactoryOrder(req.params.id)); }
  catch (error) { console.error('factory.resendOrder', error); fail(res, error.message || 'No se pudo reenviar pedido', 500); }
}

export async function deleteOrder(req, res) {
  try { ok(res, 'Pedido eliminado y materiales regresados a fábrica', await deleteFactoryOrder(req.params.id)); }
  catch (error) { console.error('factory.deleteOrder', error); fail(res, error.message || 'No se pudo eliminar pedido', 500); }
}


export async function lists(req, res) {
  try { ok(res, 'Listas de pedidos fábrica', await getFactoryOrderLists(req.query || {})); }
  catch (error) { fail(res, error.message || 'No se pudieron cargar pedidos', 500); }
}
export async function catalogs(req, res) {
  try { ok(res, 'Catálogos fábrica', await getFactoryCatalogs()); }
  catch (error) { fail(res, error.message || 'No se pudieron cargar catálogos', 500); }
}
export async function saveThread(req, res) {
  try { ok(res, 'Hilo guardado', await upsertFactoryThread(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo guardar hilo', 500); }
}
export async function inventory(req, res) {
  try { ok(res, 'Inventario fábrica', await getFactoryInventory()); }
  catch (error) { fail(res, error.message || 'No se pudo cargar inventario', 500); }
}
export async function inventoryMove(req, res) {
  try { ok(res, 'Movimiento registrado', await addFactoryInventoryMovement(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo registrar movimiento', 500); }
}


export async function productSearch(req, res) {
  try { ok(res, 'Productos POS', await searchSourceProducts(req.query.q || '')); }
  catch (error) { fail(res, error.message || 'No se pudieron buscar productos', 500); }
}
export async function designInfo(req, res) {
  try { ok(res, 'Información de diseño', await getDesignInfo(req.query.sku || req.params.sku || '')); }
  catch (error) { fail(res, error.message || 'No se pudo cargar diseño', 500); }
}
export async function advancedMetrics(req, res) {
  try { ok(res, 'Métricas avanzadas fábrica', await getFactoryAdvancedMetrics()); }
  catch (error) { fail(res, error.message || 'No se pudieron cargar métricas', 500); }
}
export async function productionMove(req, res) {
  try { ok(res, 'Proceso registrado', await addProductionProcess(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo registrar proceso', 500); }
}
export async function posScanTrigger(req, res) {
  try { ok(res, 'Disparador POS procesado', await processPosScanTrigger(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo procesar disparador', 500); }
}


export async function processInventory(req, res) {
  try { ok(res, 'Procesos de inventario', await getFactoryProcessInventory()); }
  catch (error) { fail(res, error.message || 'No se pudo cargar procesos de inventario', 500); }
}
export async function processInventorySave(req, res) {
  try { ok(res, 'Stock por proceso actualizado', await updateFactoryAreaStock(req.body)); }
  catch (error) { fail(res, error.message || 'No se pudo actualizar stock por proceso', 500); }
}
