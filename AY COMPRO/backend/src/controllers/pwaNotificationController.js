import { ok, fail } from '../utils/respond.js';
import { getPwaNotificationConfig, savePushSubscription, removePushSubscription, getNotificationSnapshot, runNotificationScan, getPwaNotificationDiagnostics, sendTestPushNotification, updateFactoryWeeklyGoal } from '../services/pwaNotificationService.js';

export async function config(req, res) {
  try { return ok(res, 'Configuración de notificaciones PWA', getPwaNotificationConfig()); }
  catch (error) { return fail(res, error.message || 'No se pudo cargar configuración', 500); }
}

export async function subscribe(req, res) {
  try {
    const result = await savePushSubscription({
      userId: req.user?.id || req.auth?.user?.id || null,
      subscription: req.body.subscription || req.body,
      userAgent: req.headers['user-agent'] || '',
      platform: req.body.platform || ''
    });
    return ok(res, 'Dispositivo registrado para notificaciones.', result);
  } catch (error) { return fail(res, error.message || 'No se pudo registrar dispositivo', 500); }
}

export async function unsubscribe(req, res) {
  try { return ok(res, 'Dispositivo desactivado.', await removePushSubscription(req.body.endpoint || '')); }
  catch (error) { return fail(res, error.message || 'No se pudo desactivar dispositivo', 500); }
}

export async function snapshot(req, res) {
  try { return ok(res, 'Snapshot de notificaciones móviles', await getNotificationSnapshot()); }
  catch (error) { return fail(res, error.message || 'No se pudo generar snapshot', 500); }
}

export async function scanNow(req, res) {
  try { return ok(res, 'Escaneo de notificaciones ejecutado.', await runNotificationScan({ force: Boolean(req.body?.force) })); }
  catch (error) { return fail(res, error.message || 'No se pudo ejecutar escaneo', 500); }
}


export async function diagnostics(req, res) {
  try { return ok(res, 'Diagnóstico de notificaciones PWA', await getPwaNotificationDiagnostics()); }
  catch (error) { return fail(res, error.message || 'No se pudo generar diagnóstico', 500); }
}


export async function testPush(req, res) {
  try { return ok(res, 'Prueba push real ejecutada.', await sendTestPushNotification()); }
  catch (error) { return fail(res, error.message || 'No se pudo mandar prueba push', 500); }
}


export async function setFactoryWeeklyGoal(req, res) {
  try { return ok(res, 'Meta semanal de fábrica guardada.', await updateFactoryWeeklyGoal(req.body?.goal)); }
  catch (error) { return fail(res, error.message || 'No se pudo guardar meta semanal', 500); }
}
