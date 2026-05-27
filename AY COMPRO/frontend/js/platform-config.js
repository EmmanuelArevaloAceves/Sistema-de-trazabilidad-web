const STORAGE_KEY = "AY_PLATFORM_CONFIG";
const DEFAULT_LOGO = "assets/logo.png";
const DEFAULT_FAVICON = "assets/favicon.png?v=370";

function safeJson(value, fallback = null) {
  try { return JSON.parse(value || ""); } catch { return fallback; }
}

function localSettings() {
  return safeJson(localStorage.getItem(STORAGE_KEY), null);
}

function isAbsolute(url = "") {
  return /^https?:\/\//i.test(String(url));
}

export function platformAsset(url = "") {
  const raw = String(url || "").trim();
  if (!raw) return DEFAULT_LOGO;
  if (isAbsolute(raw) || raw.startsWith("data:")) return raw;
  return raw;
}

function isAdminUser(user = null) {
  const role = String(user?.role || "").toLowerCase();
  return role.includes("administrador") || role.includes("admin");
}

function currentUser() {
  return safeJson(localStorage.getItem("AY_AUTH_USER"), null) || safeJson(localStorage.getItem("AY_SESSION_USER"), null) || {};
}

function setRootVar(name, value) {
  if (value) document.documentElement.style.setProperty(name, String(value));
}

function ensurePlatformStyle() {
  if (document.getElementById("platformConfigStyle")) return;
  const style = document.createElement("style");
  style.id = "platformConfigStyle";
  style.textContent = `
    :root{
      --ay-primary: var(--platform-primary, #0b5cff);
      --ay-secondary: var(--platform-secondary, #08216f);
      --ay-accent: var(--platform-accent, #2f6df6);
      --ay-bg: var(--platform-background, #eaf2ff);
      --ay-surface: var(--platform-surface, #ffffff);
      --ay-text: var(--platform-text, #06133c);
      --ay-muted: var(--platform-muted, #5d6b89);
      --ay-title: var(--platform-title-text, #06133c);
      --ay-brand-title: var(--platform-brand-title-text, #ffffff);
      --ay-page-title: var(--platform-page-title-text, #06133c);
      --ay-card-title: var(--platform-card-title-text, #06133c);
      --ay-subtitle: var(--platform-subtitle-text, #5d6b89);
      --ay-button-bg: var(--platform-button-bg, var(--ay-primary));
      --ay-button-text: var(--platform-button-text, #ffffff);
      --ay-button-title: var(--platform-button-title-text, var(--ay-button-text));
      --ay-topbar-bg: var(--platform-topbar-bg, var(--ay-secondary));
      --ay-topbar-text: var(--platform-topbar-text, #ffffff);
      --ay-sidebar-bg: var(--platform-sidebar-bg, #ffffff);
      --ay-sidebar-text: var(--platform-sidebar-text, #07133a);
      --ay-sidebar-active-bg: var(--platform-sidebar-active-bg, #e8f0ff);
      --ay-sidebar-active-text: var(--platform-sidebar-active-text, var(--ay-primary));
    }
    html[data-theme="dark"]{
      --ay-bg: var(--platform-dark-background, #0b1220);
      --ay-surface: var(--platform-dark-surface, #111a2b);
      --ay-text: var(--platform-dark-text, #e5eefc);
      --ay-muted: var(--platform-dark-muted, #9fb0ca);
      --ay-title: var(--platform-dark-text, #e5eefc);
      --ay-brand-title: var(--platform-dark-text, #e5eefc);
      --ay-page-title: var(--platform-dark-text, #e5eefc);
      --ay-card-title: var(--platform-dark-text, #e5eefc);
      --ay-subtitle: var(--platform-dark-muted, #9fb0ca);
    }
    body.prehome{background:linear-gradient(135deg,var(--ay-secondary) 0%,var(--ay-primary) 42%,var(--ay-bg) 42%,#f7fbff 100%)!important}
    body:not(.prehome),.app{background:var(--ay-bg)!important;color:var(--ay-text)}
    .topbar,.phone-topbar,.mobile-header,.finance-topbar{background:var(--ay-topbar-bg)!important;color:var(--ay-topbar-text)!important}
    .topbar *,.phone-topbar *,.mobile-header *,.finance-topbar *{border-color:color-mix(in srgb,var(--ay-topbar-text) 24%,transparent)}
    .sidebar{background:var(--ay-sidebar-bg)!important;color:var(--ay-sidebar-text)!important}
    .sidebar .brand h1,.sidebar h1,.sidebar .nav-text,.sidebar a,.sidebar button{color:var(--ay-sidebar-text)!important}
    .sidebar .brand p,.sidebar .muted{color:color-mix(in srgb,var(--ay-sidebar-text) 68%,transparent)!important}
    .sidebar .nav-btn.active,.sidebar .nav-btn:hover,.sidebar .iconized:hover,.sidebar .iconized.active{background:var(--ay-sidebar-active-bg)!important;color:var(--ay-sidebar-active-text)!important}
    .sidebar .nav-btn.active .nav-text,.sidebar .nav-btn:hover .nav-text,.sidebar .iconized:hover .nav-text,.sidebar .iconized.active .nav-text{color:var(--ay-sidebar-active-text)!important}
    .btn,.primary,.topbtn,.home-theme-btn,.home-settings-btn,.finance-tab.active,.platform-primary{--local-blue:var(--ay-button-bg)}
    .btn:not(.dark):not(.red):not(.danger):not(.soft),.primary,.topbtn,.finance-tab.active,.platform-primary{background:var(--ay-button-bg)!important;color:var(--ay-button-title)!important}
    .btn:not(.dark):not(.red):not(.danger):not(.soft) *, .primary *, .topbtn *{color:var(--ay-button-title)!important}
    .pre-brand h1{color:var(--ay-brand-title)!important}
    .brand h1,.pre-hero h2,.hero h2{color:var(--ay-page-title)!important}
    .dash-card h3,.card h3{color:var(--ay-card-title)!important}
    .pre-panel,.card,.dash-card,.finance-modal-card,.pos-modal,.modal-card{background:var(--ay-surface)!important;color:var(--ay-text)}
    .pre-brand p,.pre-hero p,.dash-card p,.muted,.hero p,.card p{color:var(--ay-subtitle)!important}
    .pre-badge,.pre-pill{background:color-mix(in srgb,var(--ay-primary) 12%,#fff)!important;color:var(--ay-primary)!important}
    .dash-card strong{color:var(--ay-primary)!important}
    .platform-maintenance-lock{position:fixed;inset:0;z-index:999999;background:rgba(7,16,32,.92);display:flex;align-items:center;justify-content:center;padding:24px;color:#fff}
    .platform-maintenance-card{width:min(520px,100%);background:#fff;color:#07133a;border-radius:28px;padding:28px;text-align:center;box-shadow:0 30px 90px rgba(0,0,0,.35)}
    .platform-maintenance-card img{width:86px;height:86px;object-fit:contain;margin-bottom:12px}
    .platform-maintenance-card h1{margin:0 0 8px;font-size:28px}
    .platform-maintenance-card p{margin:0;color:#5d6b89;font-weight:800;line-height:1.45}
  `;
  document.head.appendChild(style);
}

function setIconLink(selector, attrs, href) {
  if (!href) return;
  let link = document.head.querySelector(selector);
  if (!link) {
    link = document.createElement("link");
    Object.entries(attrs).forEach(([key, value]) => link.setAttribute(key, value));
    document.head.appendChild(link);
  }
  link.href = platformAsset(href);
}

function applyIcons(cfg = {}) {
  const favicon = cfg.faviconUrl || cfg.logoSquareUrl || cfg.logoUrl || DEFAULT_FAVICON;
  const brandName = cfg.brandName || "Plataforma";
  setIconLink('link[rel="icon"]', { rel: "icon", type: "image/png" }, favicon);
  setIconLink('link[rel="shortcut icon"]', { rel: "shortcut icon", type: "image/png" }, favicon);
  setIconLink('link[rel="apple-touch-icon"][sizes="120x120"]', { rel: "apple-touch-icon", sizes: "120x120" }, cfg.appIcon120Url || cfg.logoSquareUrl || cfg.logoUrl);
  setIconLink('link[rel="apple-touch-icon"][sizes="152x152"]', { rel: "apple-touch-icon", sizes: "152x152" }, cfg.appIcon152Url || cfg.logoSquareUrl || cfg.logoUrl);
  setIconLink('link[rel="apple-touch-icon"][sizes="167x167"]', { rel: "apple-touch-icon", sizes: "167x167" }, cfg.appIcon167Url || cfg.logoSquareUrl || cfg.logoUrl);
  setIconLink('link[rel="apple-touch-icon"][sizes="180x180"]', { rel: "apple-touch-icon", sizes: "180x180" }, cfg.appIcon180Url || cfg.logoSquareUrl || cfg.logoUrl);
  document.querySelectorAll('meta[name="application-name"],meta[name="apple-mobile-web-app-title"]').forEach(meta => {
    meta.content = brandName;
  });
  if (/ay\s*compro/i.test(document.title)) document.title = document.title.replace(/Ay\s*Compro/ig, brandName);
}

function setText(selector, value) {
  if (!value) return;
  document.querySelectorAll(selector).forEach(el => { el.textContent = value; });
}

function setCardText(cardSelector, title, text, button) {
  const card = document.querySelector(cardSelector);
  if (!card) return;
  if (title) card.querySelector("h3") && (card.querySelector("h3").textContent = title);
  if (text) card.querySelector("p") && (card.querySelector("p").textContent = text);
  if (button) card.querySelector("strong") && (card.querySelector("strong").textContent = `${button} ->`);
}

function normalizeText(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function applyNavTexts(texts = {}) {
  const map = new Map([
    ["dashboard", texts.dashboard],
    ["pos / pedidos", texts.posPedidos],
    ["punto de venta", texts.pointOfSale],
    ["pedidos", texts.orders],
    ["clientes", texts.clients],
    ["choferes", texts.drivers],
    ["cuentas bancarias", texts.bankAccounts],
    ["envios", texts.shipping],
    ["cajas", texts.boxes],
    ["sucursales", texts.branches],
    ["rfc / facturacion", texts.rfcBilling],
    ["movimientos", texts.movements],
    ["productos", texts.products],
    ["listado de productos", texts.productList],
    ["agregar producto", texts.addProduct],
    ["categorias", texts.categories],
    ["categoria / auto", texts.categoryAuto],
    ["marcas", texts.brands],
    ["acciones masivas", texts.bulkActions],
    ["lectura sku / qr", texts.skuReader],
    ["importar excel", texts.importExcel],
    ["imagenes masivas", texts.massImages],
    ["sincronizacion shopify", texts.shopifySync]
  ]);
  document.querySelectorAll(".nav-text").forEach(el => {
    const next = map.get(normalizeText(el.textContent));
    if (next) el.textContent = next;
  });
  document.querySelectorAll(".nav-btn[title],.iconized[title]").forEach(el => {
    const next = map.get(normalizeText(el.getAttribute("title")));
    if (next) el.setAttribute("title", next);
  });
}

function applyTexts(cfg = {}) {
  const texts = cfg.texts || {};
  setText("[data-platform-brand], .pre-brand h1", cfg.brandName || "Ay Compro");
  setText("[data-platform-subtitle], .pre-brand p", cfg.homeSubtitle || "Home general");
  setText("[data-platform-badge], .pre-badge", cfg.moduleBadge || "Home de modulos");
  setText(".pre-hero h2", texts.homeHeroTitle);
  setText(".pre-hero p", texts.homeHeroSubtitle);
  setText(".topbtn.home-general", texts.homeButton);
  setText(".prehome .home-dev-btn, .prehome .developer-mode, .dev-mode-chip, .developer-mode-btn", texts.developerMode);
  setText(".sidebar .brand h1", texts.posName);
  setText(".sidebar .brand p", texts.posSubtitle);
  setText("#dashboard .hero .pill", texts.posDashboardPill);
  setText("#dashboard .hero h2", texts.posDashboardTitle);
  setText("#dashboard .hero p", texts.posDashboardSubtitle);
  setCardText(".dash-card.pos", texts.cardPosTitle, texts.cardPosText, texts.cardPosButton);
  setCardText(".dash-card.factory", texts.cardFactoryTitle, texts.cardFactoryText, texts.cardFactoryButton);
  setCardText(".dash-card.phone", texts.cardPhoneTitle, texts.cardPhoneText, texts.cardPhoneButton);
  setCardText(".dash-card.admin", texts.cardAdminTitle, texts.cardAdminText, texts.cardAdminButton);
  setCardText(".dash-card.stats", texts.cardStatsTitle, texts.cardStatsText, texts.cardStatsButton);
  setCardText(".dash-card.finance", texts.cardFinanceTitle, texts.cardFinanceText, texts.cardFinanceButton);
  applyNavTexts(texts);
}

export function applyPlatformConfig(settings = null, options = {}) {
  const cfg = settings || localSettings() || {};
  ensurePlatformStyle();
  const theme = cfg.theme || {};
  Object.entries({
    "--platform-primary": theme.primary,
    "--platform-secondary": theme.secondary,
    "--platform-accent": theme.accent,
    "--platform-background": theme.background,
    "--platform-surface": theme.surface,
    "--platform-text": theme.text,
    "--platform-muted": theme.muted,
    "--platform-title-text": theme.titleText,
    "--platform-brand-title-text": theme.brandTitleText,
    "--platform-page-title-text": theme.pageTitleText,
    "--platform-card-title-text": theme.cardTitleText,
    "--platform-subtitle-text": theme.subtitleText,
    "--platform-button-bg": theme.buttonBg || theme.primary,
    "--platform-button-text": theme.buttonText,
    "--platform-button-title-text": theme.buttonTitleText || theme.buttonText,
    "--platform-topbar-bg": theme.topbarBg || theme.secondary,
    "--platform-topbar-text": theme.topbarText,
    "--platform-sidebar-bg": theme.sidebarBg,
    "--platform-sidebar-text": theme.sidebarText,
    "--platform-sidebar-active-bg": theme.sidebarActiveBg,
    "--platform-sidebar-active-text": theme.sidebarActiveText || theme.primary,
    "--platform-dark-background": theme.darkBackground,
    "--platform-dark-surface": theme.darkSurface,
    "--platform-dark-text": theme.darkText,
    "--platform-dark-muted": theme.darkMuted
  }).forEach(([key, value]) => setRootVar(key, value));

  const logo = platformAsset(cfg.logoSquareUrl || cfg.logoUrl || DEFAULT_LOGO);
  document.querySelectorAll('img[src*="assets/logo"], img[src*="app-icon"], .brand-logo-img, .ticket-logo, .mass-loading-logo, .pre-brand img').forEach(img => {
    if (img.dataset.platformLogoLocked === "1") return;
    img.src = logo;
    img.alt = cfg.brandName || "Plataforma";
    img.onerror = () => { img.src = DEFAULT_LOGO; };
  });
  applyIcons(cfg);
  applyTexts(cfg);

  if (options.checkMaintenance !== false) enforceMaintenance(cfg);
  return cfg;
}

export function enforceMaintenance(settings = null, user = currentUser()) {
  const cfg = settings || localSettings() || {};
  if (!cfg.maintenance?.enabled || isAdminUser(user)) {
    document.getElementById("platformMaintenanceLock")?.remove();
    return false;
  }
  if (document.getElementById("platformMaintenanceLock")) return true;
  const lock = document.createElement("div");
  lock.id = "platformMaintenanceLock";
  lock.className = "platform-maintenance-lock";
  lock.innerHTML = `<div class="platform-maintenance-card"><img src="${platformAsset(cfg.logoSquareUrl || cfg.logoUrl || DEFAULT_LOGO)}" alt=""><h1>${cfg.brandName || "Plataforma"} en mantenimiento</h1><p>${cfg.maintenance.message || "La plataforma esta bloqueada temporalmente."}</p></div>`;
  document.body.innerHTML = "";
  document.body.appendChild(lock);
  return true;
}

export async function loadPlatformConfig({ force = false } = {}) {
  const cached = localSettings();
  if (cached && !force) applyPlatformConfig(cached, { checkMaintenance: false });
  try {
    const response = await fetch("/api/platform-config", { headers: { Accept: "application/json" } });
    const json = await response.json().catch(() => ({}));
    const data = json.data || json;
    if (json.success === false) throw new Error(json.message || "No se pudo cargar configuracion");
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return applyPlatformConfig(data);
  } catch {
    if (cached) return applyPlatformConfig(cached);
    return applyPlatformConfig({});
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => applyPlatformConfig(localSettings() || {}, { checkMaintenance: false }), { once: true });
} else {
  applyPlatformConfig(localSettings() || {}, { checkMaintenance: false });
}
