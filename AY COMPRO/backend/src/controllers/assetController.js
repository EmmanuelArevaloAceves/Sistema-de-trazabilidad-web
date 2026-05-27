import { uploadBufferToStorage, safeOriginalName } from "../services/storageService.js";
import { ok, fail } from "../utils/respond.js";

function cleanFolder(value = "generated") {
  return String(value || "generated").trim().replace(/[^a-zA-Z0-9/_-]/g, "") || "generated";
}

export async function uploadAsset(req, res) {
  try {
    if (!req.file?.buffer) return fail(res, "Archivo requerido.", 400);
    const folder = cleanFolder(req.body.folder || "generated");
    const requestedName = safeOriginalName(req.body.filename || req.file.originalname || "archivo");
    const saved = await uploadBufferToStorage({
      buffer: req.file.buffer,
      folder,
      originalname: req.file.originalname || requestedName,
      filenameOverride: requestedName,
      mimetype: req.file.mimetype
    });
    return ok(res, "Archivo subido.", { url: saved.location, filename: saved.filename, key: saved.key, folder });
  } catch (error) {
    return fail(res, error.message || "No se pudo subir el archivo.", 500);
  }
}
