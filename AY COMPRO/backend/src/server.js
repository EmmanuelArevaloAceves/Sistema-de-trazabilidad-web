import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import systemRoutes from "./routes/systemRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import movementRoutes from "./routes/movementRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import factoryRoutes from "./routes/factoryRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import shopifyRoutes from "./routes/shopifyRoutes.js";
import storageRoutes from "./routes/storageRoutes.js";
import assetRoutes from "./routes/assetRoutes.js";
import branchRoutes from "./routes/branchRoutes.js";
import whatsappRoutes from "./routes/whatsappRoutes.js";
import enviaRoutes from "./routes/enviaRoutes.js";
import pwaNotificationRoutes from "./routes/pwaNotificationRoutes.js";
import cashRoutes from "./routes/cashRoutes.js";
import offlineSyncRoutes from "./routes/offlineSyncRoutes.js";
import financeRoutes from "./routes/financeRoutes.js";
import ayAgentRoutes from "./routes/ayAgentRoutes.js";
import { requireAuth } from "./middleware/auth.js";
import { config } from "./config.js";
import { ensureV13Tables } from "./services/setupService.js";
import { startShopifyScheduler, startShopifyOrderScheduler } from "./services/shopifyService.js";
import { startPwaNotificationScheduler } from "./services/pwaNotificationService.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const securityHeaders = (req, res, next) => {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.RAILWAY_ENVIRONMENT);

  if (isHttps || isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "accelerometer=(), autoplay=(), camera=(self), encrypted-media=(), fullscreen=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=()"
  );
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'self'",
      "form-action 'self'",
      "img-src 'self' data: blob: https:",
      "script-src 'self' 'unsafe-inline' blob:",
      "style-src 'self' 'unsafe-inline' https:",
      "font-src 'self' data: https:",
      "connect-src 'self' https: wss:",
      "media-src 'self' data: blob: https:",
      "worker-src 'self' blob:",
      "upgrade-insecure-requests"
    ].join("; ")
  );

  next();
};

const allowedOrigins = String(process.env.CORS_ALLOWED_ORIGINS || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origen no permitido por CORS"));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendPath = path.resolve(__dirname, "../../frontend");

app.use(securityHeaders);
app.use(cors(corsOptions));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use("/uploads", express.static(path.resolve(config.uploadDir || "uploads")));
app.get(/^\/uploads\/.*\.(png|jpg|jpeg|webp|gif|svg)$/i, (_req, res) => {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.status(200).send(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" rx="26" fill="#eef4ff"/><text x="150" y="164" font-size="64" text-anchor="middle">📦</text></svg>`);
});
app.use(express.static(frontendPath));
app.use("/api/auth", authRoutes);
app.use("/api/storage", storageRoutes);
app.use("/api", systemRoutes);
app.use("/api/assets", requireAuth, assetRoutes);
app.use("/api/branches", requireAuth, branchRoutes);
app.use("/api/catalogs", requireAuth, catalogRoutes);
app.use("/api/products", requireAuth, productRoutes);
app.use("/api/orders", requireAuth, orderRoutes);
app.use("/api/movements", requireAuth, movementRoutes);
app.use("/api/users", requireAuth, userRoutes);
app.use("/api/dashboard", requireAuth, dashboardRoutes);
app.use("/api/factory", requireAuth, factoryRoutes);
app.use("/api/shopify", requireAuth, shopifyRoutes);
app.use("/api/whatsapp", requireAuth, whatsappRoutes);
app.use("/api/envia", requireAuth, enviaRoutes);
app.use("/api/pwa-notifications", requireAuth, pwaNotificationRoutes);
app.use("/api/cash", requireAuth, cashRoutes);
app.use("/api/offline", requireAuth, offlineSyncRoutes);
app.use("/api/finance", requireAuth, financeRoutes);
app.use("/api/ay-agent", requireAuth, ayAgentRoutes);
app.get("/", (req, res) => {
  res.sendFile(path.join(frontendPath, "index.html"));
});

app.get(/^\/(?!api|uploads).*/, (req, res) => {
  res.sendFile(path.join(frontendPath, "index.html"));
});

const PORT = Number(process.env.PORT || config.port || 8080);

ensureV13Tables()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      startShopifyScheduler();
      startShopifyOrderScheduler();
      startPwaNotificationScheduler();
      console.log(`Backend listo en puerto ${PORT}`);
    });
  })
  .catch(error => {
    console.error("No se pudieron preparar tablas V13:", error);
    process.exit(1);
  });
