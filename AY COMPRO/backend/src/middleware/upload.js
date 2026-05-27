import multer from "multer";
import fs from "fs";
import path from "path";
import { config } from "../config.js";
import { isS3Storage, safeOriginalName, uploadBufferToStorage } from "../services/storageService.js";

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function uniqueOriginalFilename(dir, original) {
  const clean = safeOriginalName(original);
  const parsed = path.parse(clean);
  let candidate = clean;
  let n = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${parsed.name} (${n})${parsed.ext}`;
    n += 1;
  }
  return candidate;
}

function safeBaseName(value = "producto") {
  const clean = safeOriginalName(`${value || "producto"}.tmp`);
  return (path.parse(clean).name || "producto").trim() || "producto";
}

function extensionFromOriginal(original = "imagen.jpg") {
  const clean = safeOriginalName(original || "imagen.jpg");
  const ext = path.extname(clean).toLowerCase();
  return ext || ".jpg";
}

/**
 * Para la creación de productos desde "Nuevo producto":
 * - imagen 1: Nombre del producto.ext
 * - imagen 2: Nombre del producto 2.ext
 * - imagen 3: Nombre del producto 3.ext
 *
 * Importante: req.body.payload existe porque el frontend agrega "payload" al FormData
 * antes de agregar los archivos.
 */
function productCreateImageName(req, file) {
  try {
    const payload = req.body?.payload ? JSON.parse(req.body.payload) : null;
    const productName = payload?.name;
    if (!productName) return null;

    req._productCreateImageIndex = (req._productCreateImageIndex || 0) + 1;
    const index = req._productCreateImageIndex;
    const base = safeBaseName(productName);
    const ext = extensionFromOriginal(file.originalname);

    return `${base}${index > 1 ? ` ${index}` : ""}${ext}`;
  } catch (_) {
    return null;
  }
}

class S3MulterStorage {
  constructor(folder, options = {}) {
    this.folder = folder;
    this.filenameBuilder = options.filenameBuilder || null;
  }

  _handleFile(req, file, cb) {
    const chunks = [];
    let size = 0;

    file.stream.on("data", chunk => {
      chunks.push(chunk);
      size += chunk.length;
    });

    file.stream.on("error", cb);

    file.stream.on("end", async () => {
      try {
        const desiredFilename = this.filenameBuilder?.(req, file) || null;
        const buffer = Buffer.concat(chunks);
        const saved = await uploadBufferToStorage({
          buffer,
          folder: this.folder,
          originalname: file.originalname || "archivo",
          filenameOverride: desiredFilename,
          mimetype: file.mimetype
        });

        cb(null, {
          size,
          filename: saved.filename,
          key: saved.key,
          location: saved.location,
          url: saved.location,
          contentType: saved.contentType
        });
      } catch (error) {
        cb(error);
      }
    });
  }

  _removeFile(_req, _file, cb) {
    cb(null);
  }
}

function makeUploader(folder, options = {}) {
  if (isS3Storage()) {
    return multer({ storage: new S3MulterStorage(folder, options) });
  }

  const target = path.resolve(config.uploadDir || "uploads", folder);
  ensureDir(target);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, target),
    filename: (req, file, cb) => {
      const desiredFilename = options.filenameBuilder?.(req, file) || null;
      // Para "Nuevo producto" respetamos exactamente el nombre solicitado.
      // Para otros módulos conservamos el comportamiento anterior.
      cb(null, desiredFilename ? safeOriginalName(desiredFilename) : uniqueOriginalFilename(target, file.originalname || "archivo"));
    }
  });

  return multer({ storage });
}

function keepOriginalFilename(_req, file) {
  return file.originalname || "archivo";
}

export const productGalleryUpload = makeUploader("products", { filenameBuilder: productCreateImageName });
export const paymentProofUpload = makeUploader("payments");
export const orderPhotoUpload = makeUploader("orders", { filenameBuilder: keepOriginalFilename });
export const excelUpload = multer({ storage: multer.memoryStorage() });
export const productExcelImportUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const target = path.resolve(config.uploadDir || "uploads", "products");
      ensureDir(target);
      cb(null, target);
    },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${safeOriginalName(file.originalname || "archivo")}`)
  })
});


export const assetMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
});
