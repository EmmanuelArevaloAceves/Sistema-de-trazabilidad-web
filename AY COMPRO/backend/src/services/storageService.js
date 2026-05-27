import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { config } from "../config.js";

function clean(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim().replace(/^['"]|['"]$/g, "");
}

export function storageDriver() {
  return clean(process.env.STORAGE_DRIVER || "local").toLowerCase();
}

export function isS3Storage() {
  return storageDriver() === "s3";
}

export function safeOriginalName(original = "archivo") {
  const parsed = path.parse(original);
  const base = (parsed.name || "archivo")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, " ")
    .trim() || "archivo";

  const ext = (parsed.ext || "")
    .toLowerCase()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "");

  return `${base}${ext}`;
}

function contentTypeFromName(filename = "") {
  const ext = path.extname(filename).toLowerCase();
  const map = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".dst": "application/octet-stream",
    ".dgt": "application/octet-stream",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".csv": "text/csv"
  };
  return map[ext] || "application/octet-stream";
}

function s3Client() {
  return new S3Client({
    region: clean(process.env.S3_REGION) || "auto",
    endpoint: clean(process.env.S3_ENDPOINT),
    forcePathStyle: clean(process.env.S3_FORCE_PATH_STYLE).toLowerCase() === "true",
    credentials: {
      accessKeyId: clean(process.env.S3_ACCESS_KEY_ID),
      secretAccessKey: clean(process.env.S3_SECRET_ACCESS_KEY)
    }
  });
}

function requireS3Config() {
  const missing = [];
  if (!clean(process.env.S3_ENDPOINT)) missing.push("S3_ENDPOINT");
  if (!clean(process.env.S3_BUCKET)) missing.push("S3_BUCKET");
  if (!clean(process.env.S3_ACCESS_KEY_ID)) missing.push("S3_ACCESS_KEY_ID");
  if (!clean(process.env.S3_SECRET_ACCESS_KEY)) missing.push("S3_SECRET_ACCESS_KEY");
  if (missing.length) throw new Error(`Faltan variables S3: ${missing.join(", ")}`);
}

export function storagePublicUrl(keyOrUrl = "") {
  const value = String(keyOrUrl || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/api/storage/")) return value;
  if (value.startsWith("/uploads/")) return value;
  return `/api/storage/${value.replace(/^\/+/, "")}`;
}

export function uploadedFileUrl(file, folder = "files") {
  if (!file) return null;
  if (file.location) return file.location;
  if (file.url) return file.url;
  if (file.key) return storagePublicUrl(file.key);
  if (file.filename) return `/uploads/${folder}/${file.filename}`;
  return null;
}

export async function uploadBufferToStorage({ buffer, folder = "files", originalname = "archivo", filenameOverride = null, mimetype }) {
  if (!isS3Storage()) {
    const target = path.resolve(config.uploadDir || "uploads", folder);
    fs.mkdirSync(target, { recursive: true });
    const filename = filenameOverride
      ? safeOriginalName(filenameOverride)
      : `${Date.now()}-${Math.random().toString(16).slice(2)}-${safeOriginalName(originalname)}`;
    fs.writeFileSync(path.join(target, filename), buffer);
    return {
      key: `${folder}/${filename}`,
      filename,
      location: `/uploads/${folder}/${filename}`,
      contentType: mimetype || contentTypeFromName(filename)
    };
  }

  requireS3Config();

  const cleanName = filenameOverride ? safeOriginalName(filenameOverride) : safeOriginalName(originalname);
  const filename = filenameOverride
    ? cleanName
    : `${Date.now()}-${Math.random().toString(16).slice(2)}-${cleanName}`;
  const key = `${folder}/${filename}`;
  const contentType = mimetype || contentTypeFromName(filename);

  await s3Client().send(new PutObjectCommand({
    Bucket: clean(process.env.S3_BUCKET),
    Key: key,
    Body: buffer,
    ContentType: contentType
  }));

  return {
    key,
    filename,
    location: storagePublicUrl(key),
    contentType
  };
}

export async function deleteStorageByUrl(url = "") {
  const value = String(url || "").trim();
  if (!value) return false;

  if (value.startsWith("/uploads/")) {
    const relative = value.replace(/^\/uploads\//, "");
    const filePath = path.resolve(config.uploadDir || "uploads", relative);
    if (fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch (_) {}
    }
    return true;
  }

  if (!isS3Storage()) return false;

  const prefix = "/api/storage/";
  const key = value.startsWith(prefix)
    ? decodeURIComponent(value.slice(prefix.length))
    : value.replace(/^\/+/, "");

  if (!key || /^https?:\/\//i.test(key)) return false;

  try {
    await s3Client().send(new DeleteObjectCommand({
      Bucket: clean(process.env.S3_BUCKET),
      Key: key
    }));
    return true;
  } catch (_) {
    return false;
  }
}

export async function streamStorageObject(req, res) {
  if (!isS3Storage()) {
    return res.status(404).send("Storage S3 no configurado.");
  }

  requireS3Config();

  const key = decodeURIComponent(String(req.params[0] || "").replace(/^\/+/, ""));
  if (!key) return res.status(400).send("Archivo requerido.");

  try {
    const object = await s3Client().send(new GetObjectCommand({
      Bucket: clean(process.env.S3_BUCKET),
      Key: key
    }));

    res.setHeader("Content-Type", object.ContentType || contentTypeFromName(key));
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

    if (object.ContentLength) res.setHeader("Content-Length", String(object.ContentLength));

    if (object.Body instanceof Readable) {
      object.Body.pipe(res);
    } else if (object.Body?.transformToByteArray) {
      const bytes = await object.Body.transformToByteArray();
      res.end(Buffer.from(bytes));
    } else {
      res.status(500).send("No se pudo leer el archivo.");
    }
  } catch (error) {
    res.status(404).send("Archivo no encontrado.");
  }
}
