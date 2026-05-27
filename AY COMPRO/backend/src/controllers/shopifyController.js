import { ok, fail } from "../utils/respond.js";
import { listShopifySchedules, saveShopifySchedule, registerShopifySyncRun, listShopifyRuns, registerShopifyOrderImport, testShopifyConnection, startShopifySyncJob, getShopifySyncJobStatus, listShopifyFilterOptions, countShopifyProductsForOptions, cancelShopifySyncJob, cancelActiveShopifySyncJob, getShopifySchedulerStatus, updateShopifyProductsStatus, syncShopifyOrdersNow } from "../services/shopifyService.js";
export async function getSchedules(_req, res) { try { return ok(res, "Programaciones Shopify cargadas.", await listShopifySchedules()); } catch (e) { return fail(res, e.message, 500); } }
export async function postSchedule(req, res) { try { return ok(res, "Programación guardada.", await saveShopifySchedule(req.body), 201); } catch (e) { return fail(res, e.message, 500); } }
export async function runNow(req, res) { try { return ok(res, "Sincronización Shopify iniciada.", await startShopifySyncJob(req.body || {}, "MANUAL")); } catch (e) { return fail(res, e.message, 500); } }
export async function startSyncJob(req, res) { try { return ok(res, "Sincronización Shopify iniciada.", await startShopifySyncJob(req.body || {}, "MANUAL"), 202); } catch (e) { return fail(res, e.message, 500); } }
export async function getSyncJobStatus(req, res) { try { return ok(res, "Estado Shopify cargado.", await getShopifySyncJobStatus(req.params.id)); } catch (e) { return fail(res, e.message, 500); } }
export async function cancelSyncJob(req, res) { try { return ok(res, "Sincronización Shopify detenida.", await cancelShopifySyncJob(req.params.id)); } catch (e) { return fail(res, e.message, 500); } }
export async function cancelActiveSyncJob(_req, res) { try { return ok(res, "Sincronización Shopify activa detenida.", await cancelActiveShopifySyncJob()); } catch (e) { return fail(res, e.message, 500); } }
export async function getRuns(_req, res) { try { return ok(res, "Historial Shopify cargado.", await listShopifyRuns()); } catch (e) { return fail(res, e.message, 500); } }
export async function importOrderPreview(req, res) { try { return ok(res, "Pedido Shopify registrado para mapeo.", await registerShopifyOrderImport(req.body || {}), 201); } catch (e) { return fail(res, e.message, 500); } }
export async function testConnection(_req, res) { try { return ok(res, "Conexión Shopify correcta.", await testShopifyConnection()); } catch (e) { return fail(res, e.message, 500); } }

export async function getFilterOptions(_req, res) { try { return ok(res, "Filtros Shopify cargados.", await listShopifyFilterOptions()); } catch (e) { return fail(res, e.message, 500); } }
export async function postFilterCount(req, res) { try { return ok(res, "Conteo Shopify cargado.", await countShopifyProductsForOptions(req.body || {})); } catch (e) { return fail(res, e.message, 500); } }

export async function getSchedulerStatus(_req, res) { try { return ok(res, "Programador automático Shopify activo.", await getShopifySchedulerStatus()); } catch (e) { return fail(res, e.message, 500); } }

export async function updateProductsStatus(req, res) { try { return ok(res, "Estado Shopify actualizado.", await updateShopifyProductsStatus(req.body || {})); } catch (e) { return fail(res, e.message, 500); } }

export async function syncOrdersNow(req, res) { try { return ok(res, "Pedidos Shopify sincronizados.", await syncShopifyOrdersNow(req.body || {})); } catch (e) { return fail(res, e.message, 500, e.details || {}); } }
