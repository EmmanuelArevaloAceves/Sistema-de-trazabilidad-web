import dotenv from "dotenv";
dotenv.config();

function clean(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim().replace(/^['"]|['"]$/g, "");
}

export const config = {
  port: Number(clean(process.env.PORT) || 3000),

  db: {
    host:
      clean(process.env.DB_HOST) ||
      clean(process.env.MYSQLHOST) ||
      clean(process.env.RAILWAY_PRIVATE_DOMAIN) ||
      "127.0.0.1",

    port: Number(
      clean(process.env.DB_PORT) ||
      clean(process.env.MYSQLPORT) ||
      3306
    ),

    user:
      clean(process.env.DB_USER) ||
      clean(process.env.MYSQLUSER) ||
      "root",

    password:
      clean(process.env.DB_PASSWORD) ||
      clean(process.env.MYSQLPASSWORD) ||
      clean(process.env.MYSQL_ROOT_PASSWORD) ||
      "",

    database:
      clean(process.env.DB_NAME) ||
      clean(process.env.MYSQLDATABASE) ||
      clean(process.env.MYSQL_DATABASE) ||
      "factory_pos",
  },

  masterKey: clean(process.env.MASTER_KEY) || "PLANTA-2026",

  uploadDir: clean(process.env.UPLOAD_DIR) || "uploads",

  uploadBaseUrl:
    clean(process.env.UPLOAD_BASE_URL) ||
    clean(process.env.APP_URL) ||
    clean(process.env.PUBLIC_URL) ||
    clean(process.env.RAILWAY_PUBLIC_DOMAIN) ||
    clean(process.env.RAILWAY_STATIC_URL) ||
    "http://localhost:3000",

  shopify: {
    storeDomain: clean(process.env.SHOPIFY_STORE_DOMAIN),
    clientId: clean(process.env.SHOPIFY_CLIENT_ID),
    clientSecret: clean(process.env.SHOPIFY_CLIENT_SECRET),
    adminAccessToken: clean(process.env.SHOPIFY_ADMIN_ACCESS_TOKEN),
    apiVersion: clean(process.env.SHOPIFY_API_VERSION) || "2026-04",
    syncEnabled: clean(process.env.SHOPIFY_SYNC_ENABLED) || "false",
    syncMode: clean(process.env.SHOPIFY_SYNC_MODE) || "test",
  },

  envia: {
    enabled: clean(process.env.ENVIA_ENABLED) === "true",
    env: clean(process.env.ENVIA_ENV) || "sandbox",
    apiToken: clean(process.env.ENVIA_API_TOKEN),
    shippingBaseUrl:
      clean(process.env.ENVIA_SHIPPING_BASE_URL) ||
      (clean(process.env.ENVIA_ENV) === "production" ? "https://api.envia.com" : "https://api-test.envia.com"),
    queriesBaseUrl:
      clean(process.env.ENVIA_QUERIES_BASE_URL) ||
      (clean(process.env.ENVIA_ENV) === "production" ? "https://queries.envia.com" : "https://queries-test.envia.com"),
    geocodesBaseUrl:
      clean(process.env.ENVIA_GEOCODES_BASE_URL) || "https://geocodes.envia.com",
    defaultOriginId: clean(process.env.ENVIA_DEFAULT_ORIGIN_ID),
  },

  mail: {
    enabled: clean(process.env.MAIL_ENABLED) === "true",
    host: clean(process.env.SMTP_HOST),
    port: Number(clean(process.env.SMTP_PORT) || 587),
    secure: clean(process.env.SMTP_SECURE) === "true",
    user: clean(process.env.SMTP_USER),
    pass: clean(process.env.SMTP_PASS),
    fromEmail: clean(process.env.SMTP_FROM) || clean(process.env.SMTP_USER),
    fromName: clean(process.env.SMTP_FROM_NAME) || "Ay Compro POS",
    appPublicUrl:
      clean(process.env.APP_PUBLIC_URL) ||
      clean(process.env.PUBLIC_URL) ||
      clean(process.env.RAILWAY_PUBLIC_DOMAIN) ||
      clean(process.env.RAILWAY_STATIC_URL) ||
      clean(process.env.UPLOAD_BASE_URL) ||
      "http://localhost:3000",
    resetExpiresMinutes: Number(clean(process.env.PASSWORD_RESET_EXPIRES_MINUTES) || 60),
    exposeResetUrl:
      clean(process.env.ALLOW_PASSWORD_RESET_URL_RESPONSE) === "true" ||
      clean(process.env.NODE_ENV) !== "production",
  },
};