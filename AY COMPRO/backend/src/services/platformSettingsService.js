import { config } from "../config.js";
import { query } from "../db.js";

const META_KEY = "platform_settings";

function clean(value = "") {
  return String(value ?? "").trim();
}

function bool(value) {
  return value === true || value === 1 || value === "1" || String(value).toLowerCase() === "true";
}

function variable(key, label, category, value = "", secret = false) {
  return { key, label, category, value: clean(value), secret: Boolean(secret) };
}

function defaultTexts() {
  return {
    posName: "Ay Compro POS",
    posSubtitle: "Ventas, pedidos e inventario",
    posDashboardPill: "CENTRO DE OPERACION",
    posDashboardTitle: "POS unificado",
    posDashboardSubtitle: "Panel central de ventas e inventario.",
    homeButton: "Home general",
    developerMode: "Modo desarrollador",
    homeHeroTitle: "Acceso rapido a operacion",
    homeHeroSubtitle: "Accede rapido a POS, fabrica, movil y usuarios.",
    dashboard: "Dashboard",
    posPedidos: "POS / pedidos",
    pointOfSale: "Punto de venta",
    orders: "Pedidos",
    clients: "Clientes",
    drivers: "Choferes",
    bankAccounts: "Cuentas bancarias",
    shipping: "Envios",
    boxes: "Cajas",
    branches: "Sucursales",
    rfcBilling: "RFC / Facturacion",
    movements: "Movimientos",
    products: "Productos",
    productList: "Listado de productos",
    addProduct: "Agregar producto",
    categories: "Categorias",
    categoryAuto: "Categoria / Auto",
    brands: "Marcas",
    bulkActions: "Acciones masivas",
    skuReader: "Lectura SKU / QR",
    importExcel: "Importar Excel",
    massImages: "Imagenes masivas",
    shopifySync: "Sincronizacion Shopify",
    cardPosTitle: "Dashboard POS",
    cardPosText: "Ventas, pedidos, inventario y metricas.",
    cardPosButton: "Entrar al POS",
    cardFactoryTitle: "Dash fabrica",
    cardFactoryText: "Produccion, pedidos e inventario de fabrica.",
    cardFactoryButton: "Entrar a fabrica",
    cardPhoneTitle: "Version telefono",
    cardPhoneText: "Operacion movil para ventas, fabrica y scanner.",
    cardPhoneButton: "Abrir telefono",
    cardAdminTitle: "Administrador de usuarios",
    cardAdminText: "Usuarios, permisos, correos y sesiones del sistema.",
    cardAdminButton: "Administrar usuarios",
    cardStatsTitle: "Estadisticas generales",
    cardStatsText: "Auditoria unificada de POS y fabrica, finanzas, clientes, paqueterias y produccion.",
    cardStatsButton: "Abrir estadisticas",
    cardFinanceTitle: "Finanzas",
    cardFinanceText: "Tarjetas, payment accounts, gastos variables, gastos fijos y credito disponible.",
    cardFinanceButton: "Abrir finanzas"
  };
}

function defaults() {
  return {
    brandName: "Ay Compro",
    homeSubtitle: "Home general",
    moduleBadge: "Home de modulos",
    developerUrlPrimary: "https://aycompro-pos-web-production.up.railway.app/home.html",
    developerUrlSecondary: "https://sistema.aycompro.com.mx/home.html",
    logoUrl: "assets/logo.png",
    logoSquareUrl: "assets/logo.png",
    logoWideUrl: "",
    faviconUrl: "assets/favicon.png?v=370",
    appIcon120Url: "assets/app-icon-128.png?v=370",
    appIcon152Url: "assets/app-icon-152.png?v=370",
    appIcon167Url: "assets/app-icon-167.png?v=370",
    appIcon180Url: "assets/app-icon-180.png?v=370",
    defaultTheme: "light",
    maintenance: {
      enabled: false,
      message: "La plataforma esta en mantenimiento temporal. Intenta de nuevo mas tarde."
    },
    theme: {
      primary: "#0b5cff",
      secondary: "#08216f",
      accent: "#2f6df6",
      background: "#eaf2ff",
      surface: "#ffffff",
      text: "#06133c",
      muted: "#5d6b89",
      titleText: "#06133c",
      brandTitleText: "#ffffff",
      pageTitleText: "#06133c",
      cardTitleText: "#06133c",
      subtitleText: "#5d6b89",
      buttonBg: "#0b5cff",
      buttonText: "#ffffff",
      buttonTitleText: "#ffffff",
      topbarBg: "#08216f",
      topbarText: "#ffffff",
      sidebarBg: "#ffffff",
      sidebarText: "#07133a",
      sidebarActiveBg: "#e8f0ff",
      sidebarActiveText: "#0757ff",
      darkBackground: "#0b1220",
      darkSurface: "#111a2b",
      darkText: "#e5eefc",
      darkMuted: "#9fb0ca"
    },
    texts: defaultTexts(),
    variables: [
      variable("SHOPIFY_STORE_DOMAIN", "Dominio de tienda Shopify", "shopify", config.shopify.storeDomain),
      variable("SHOPIFY_ADMIN_ACCESS_TOKEN", "Token Admin Shopify", "shopify", config.shopify.adminAccessToken, true),
      variable("SHOPIFY_API_VERSION", "Version API Shopify", "shopify", config.shopify.apiVersion),
      variable("SHOPIFY_SYNC_ENABLED", "Sincronizacion Shopify activa", "shopify", config.shopify.syncEnabled),
      variable("SHOPIFY_SYNC_MODE", "Modo de sincronizacion Shopify", "shopify", config.shopify.syncMode),
      variable("ENVIA_ENABLED", "Envia.com activo", "envia", config.envia.enabled ? "true" : "false"),
      variable("ENVIA_ENV", "Ambiente Envia.com", "envia", config.envia.env),
      variable("ENVIA_API_TOKEN", "Token Envia.com", "envia", config.envia.apiToken, true),
      variable("ENVIA_SHIPPING_BASE_URL", "URL envios Envia.com", "envia", config.envia.shippingBaseUrl),
      variable("ENVIA_QUERIES_BASE_URL", "URL consultas Envia.com", "envia", config.envia.queriesBaseUrl),
      variable("ENVIA_DEFAULT_ORIGIN_ID", "Origen default Envia.com", "envia", config.envia.defaultOriginId),
      variable("UPLOAD_BASE_URL", "URL publica de uploads", "sistema", config.uploadBaseUrl),
      variable("MAIL_ENABLED", "Correo activo", "correo", config.mail.enabled ? "true" : "false"),
      variable("SMTP_HOST", "Servidor SMTP", "correo", config.mail.host),
      variable("SMTP_USER", "Usuario SMTP", "correo", config.mail.user),
      variable("SMTP_PASS", "Password SMTP", "correo", config.mail.pass, true),
      variable("SMTP_FROM", "Correo remitente", "correo", config.mail.fromEmail),
      variable("SMTP_FROM_NAME", "Nombre remitente", "correo", config.mail.fromName)
    ]
  };
}

function normalizeTheme(theme = {}) {
  const base = defaults().theme;
  return Object.fromEntries(Object.entries(base).map(([key, fallback]) => [key, clean(theme[key]) || fallback]));
}

function normalizeTexts(texts = {}) {
  const base = defaults().texts;
  return Object.fromEntries(Object.entries(base).map(([key, fallback]) => [key, clean(texts[key]) || fallback]));
}

function normalizeVariables(list = []) {
  const rows = Array.isArray(list) ? list : [];
  return rows
    .map(item => ({
      key: clean(item.key).toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
      label: clean(item.label) || clean(item.key),
      category: clean(item.category) || "general",
      value: clean(item.value),
      secret: bool(item.secret)
    }))
    .filter(item => item.key);
}

function mergeSettings(input = {}) {
  const base = defaults();
  const incomingVariables = Array.isArray(input.variables) ? normalizeVariables(input.variables) : [];
  return {
    ...base,
    ...input,
    brandName: clean(input.brandName) || base.brandName,
    homeSubtitle: clean(input.homeSubtitle) || base.homeSubtitle,
    moduleBadge: clean(input.moduleBadge) || base.moduleBadge,
    developerUrlPrimary: clean(input.developerUrlPrimary) || base.developerUrlPrimary,
    developerUrlSecondary: clean(input.developerUrlSecondary) || base.developerUrlSecondary,
    logoUrl: clean(input.logoUrl) || base.logoUrl,
    logoSquareUrl: clean(input.logoSquareUrl) || clean(input.logoUrl) || base.logoSquareUrl,
    logoWideUrl: clean(input.logoWideUrl),
    faviconUrl: clean(input.faviconUrl) || base.faviconUrl,
    appIcon120Url: clean(input.appIcon120Url) || base.appIcon120Url,
    appIcon152Url: clean(input.appIcon152Url) || base.appIcon152Url,
    appIcon167Url: clean(input.appIcon167Url) || base.appIcon167Url,
    appIcon180Url: clean(input.appIcon180Url) || base.appIcon180Url,
    defaultTheme: input.defaultTheme === "dark" ? "dark" : "light",
    maintenance: {
      enabled: bool(input.maintenance?.enabled),
      message: clean(input.maintenance?.message) || base.maintenance.message
    },
    theme: normalizeTheme(input.theme || {}),
    texts: normalizeTexts(input.texts || {}),
    variables: incomingVariables.length ? incomingVariables : base.variables
  };
}

function publicSettings(settings = {}) {
  const full = mergeSettings(settings);
  return {
    brandName: full.brandName,
    homeSubtitle: full.homeSubtitle,
    moduleBadge: full.moduleBadge,
    developerUrlPrimary: full.developerUrlPrimary,
    developerUrlSecondary: full.developerUrlSecondary,
    logoUrl: full.logoUrl,
    logoSquareUrl: full.logoSquareUrl,
    logoWideUrl: full.logoWideUrl,
    faviconUrl: full.faviconUrl,
    appIcon120Url: full.appIcon120Url,
    appIcon152Url: full.appIcon152Url,
    appIcon167Url: full.appIcon167Url,
    appIcon180Url: full.appIcon180Url,
    defaultTheme: full.defaultTheme,
    maintenance: full.maintenance,
    theme: full.theme,
    texts: full.texts
  };
}

export function isPlatformAdmin(user = {}) {
  const role = clean(user.role).toLowerCase();
  return role.includes("administrador") || role.includes("admin");
}

export async function getPlatformSettings({ includePrivate = false } = {}) {
  const rows = await query("SELECT meta_value FROM app_meta WHERE meta_key=:key LIMIT 1", { key: META_KEY });
  let stored = {};
  if (rows.length && rows[0].meta_value) {
    try { stored = JSON.parse(rows[0].meta_value); } catch { stored = {}; }
  }
  const full = mergeSettings(stored);
  applyRuntimeVariables(full);
  return includePrivate ? full : publicSettings(full);
}

export async function savePlatformSettings(payload = {}) {
  const current = await getPlatformSettings({ includePrivate: true }).catch(() => defaults());
  const settings = mergeSettings({ ...current, ...payload });
  await query(`
    INSERT INTO app_meta (meta_key, meta_value)
    VALUES (:key, :value)
    ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value), updated_at=CURRENT_TIMESTAMP
  `, { key: META_KEY, value: JSON.stringify(settings) });
  applyRuntimeVariables(settings);
  return settings;
}

export function applyRuntimeVariables(settings = {}) {
  const vars = new Map((settings.variables || []).map(v => [v.key, v.value]));
  const set = (path, key, parser = v => v) => {
    if (!vars.has(key)) return;
    const value = parser(vars.get(key));
    if (!path || path.length < 2) return;
    let target = config;
    for (const part of path.slice(0, -1)) target = target?.[part];
    if (target) target[path[path.length - 1]] = value;
  };
  set(["shopify", "storeDomain"], "SHOPIFY_STORE_DOMAIN");
  set(["shopify", "adminAccessToken"], "SHOPIFY_ADMIN_ACCESS_TOKEN");
  set(["shopify", "apiVersion"], "SHOPIFY_API_VERSION");
  set(["shopify", "syncEnabled"], "SHOPIFY_SYNC_ENABLED");
  set(["shopify", "syncMode"], "SHOPIFY_SYNC_MODE");
  set(["envia", "enabled"], "ENVIA_ENABLED", v => clean(v).toLowerCase() === "true");
  set(["envia", "env"], "ENVIA_ENV");
  set(["envia", "apiToken"], "ENVIA_API_TOKEN");
  set(["envia", "shippingBaseUrl"], "ENVIA_SHIPPING_BASE_URL");
  set(["envia", "queriesBaseUrl"], "ENVIA_QUERIES_BASE_URL");
  set(["envia", "defaultOriginId"], "ENVIA_DEFAULT_ORIGIN_ID");
  set(["mail", "enabled"], "MAIL_ENABLED", v => clean(v).toLowerCase() === "true");
  set(["mail", "host"], "SMTP_HOST");
  set(["mail", "user"], "SMTP_USER");
  set(["mail", "pass"], "SMTP_PASS");
  set(["mail", "fromEmail"], "SMTP_FROM");
  set(["mail", "fromName"], "SMTP_FROM_NAME");
}
