import { ok, fail } from "../utils/respond.js";
import { receiveFullBranchExport, listOfflineBranchSyncLogs, ensureOfflineBranchSyncTables } from "../services/offlineSyncService.js";

export async function receiveBranchExport(req, res) {
  try { return ok(res, "Exportación de sucursal recibida y reemplazada solo para esa sucursal.", await receiveFullBranchExport(req.body || {}), 201); }
  catch (e) { return fail(res, e.message, 500); }
}

export async function syncLogs(req, res) {
  try { return ok(res, "Historial de sincronización cargado.", await listOfflineBranchSyncLogs(req.query || {})); }
  catch (e) { return fail(res, e.message, 500); }
}

export async function prepareOfflineTables(_req, res) {
  try { await ensureOfflineBranchSyncTables(); return ok(res, "Tablas de sucursal/offline verificadas.", { ready: true }); }
  catch (e) { return fail(res, e.message, 500); }
}
