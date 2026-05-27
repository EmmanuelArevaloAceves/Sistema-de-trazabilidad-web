import { ok, fail } from "../utils/respond.js";
import { config } from "../config.js";
import { query } from "../db.js";
import { getPlatformSettings, isPlatformAdmin, savePlatformSettings } from "../services/platformSettingsService.js";

export async function health(_req, res) {
  try {
    const now = await query("SELECT NOW() AS now");
    return ok(res, "Backend funcionando exitosamente.", { dbTime: now[0].now });
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function verifyMasterKey(req, res) {
  const { key } = req.body;
  if (String(key || "") !== String(config.masterKey || "")) {
    return fail(res, "Clave maestra incorrecta.", 403);
  }
  return ok(res, "Clave maestra validada exitosamente.", { masterOverride: true });
}

export async function getPublicPlatformConfig(_req, res) {
  try {
    return ok(res, "Configuracion de plataforma.", await getPlatformSettings({ includePrivate: false }));
  } catch (error) {
    return fail(res, error.message || "No se pudo cargar la configuracion.", 500);
  }
}

export async function getAdminPlatformConfig(req, res) {
  try {
    if (!isPlatformAdmin(req.user)) return fail(res, "Solo el administrador puede editar la plataforma.", 403);
    return ok(res, "Configuracion de plataforma.", await getPlatformSettings({ includePrivate: true }));
  } catch (error) {
    return fail(res, error.message || "No se pudo cargar la configuracion.", 500);
  }
}

export async function patchAdminPlatformConfig(req, res) {
  try {
    if (!isPlatformAdmin(req.user)) return fail(res, "Solo el administrador puede editar la plataforma.", 403);
    return ok(res, "Configuracion guardada.", await savePlatformSettings(req.body || {}));
  } catch (error) {
    return fail(res, error.message || "No se pudo guardar la configuracion.", 500);
  }
}
