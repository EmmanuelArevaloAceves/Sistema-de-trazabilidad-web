import { apiGet, apiPatch, apiPost } from "./api.js";
import { applyPlatformConfig, platformAsset } from "./platform-config.js";
import { applyTheme } from "./theme.js";

const $ = s => document.querySelector(s);
let activeSettings = {};
let variablesUnlocked = false;

const THEME_GROUPS = [
  {
    title: "Marca general",
    items: [
      ["primary", "Primario"],
      ["secondary", "Secundario"],
      ["accent", "Acento"]
    ]
  },
  {
    title: "Titulos y subtitulos",
    items: [
      ["titleText", "Titulo base"],
      ["brandTitleText", "Titulo de marca"],
      ["pageTitleText", "Titulo de pantalla"],
      ["cardTitleText", "Titulo de tarjetas"],
      ["subtitleText", "Subtitulo claro"],
      ["text", "Texto claro"],
      ["muted", "Texto secundario"]
    ]
  },
  {
    title: "Botoneras",
    items: [
      ["buttonBg", "Fondo de botones"],
      ["buttonText", "Texto base de botones"],
      ["buttonTitleText", "Titulo / label de botones"]
    ]
  },
  {
    title: "Topbars",
    items: [
      ["topbarBg", "Fondo topbar"],
      ["topbarText", "Texto topbar"]
    ]
  },
  {
    title: "Sidebars",
    items: [
      ["sidebarBg", "Fondo sidebar"],
      ["sidebarText", "Texto sidebar"],
      ["sidebarActiveBg", "Activo sidebar"],
      ["sidebarActiveText", "Texto activo sidebar"]
    ]
  },
  {
    title: "Fondos y modo noche",
    items: [
      ["background", "Fondo claro"],
      ["surface", "Superficie clara"],
      ["darkBackground", "Fondo oscuro"],
      ["darkSurface", "Superficie oscura"],
      ["darkText", "Texto oscuro"],
      ["darkMuted", "Subtitulo oscuro"]
    ]
  }
];

const ASSET_FIELDS = [
  ["logoSquareUrl", "Logo cuadrado", "Recomendado 512 x 512 px. Se usa en sidebar, loaders y marca principal."],
  ["logoWideUrl", "Logo horizontal", "Opcional 1200 x 400 px. Se guarda para marcas horizontales futuras."],
  ["faviconUrl", "Favicon", "Recomendado 32 x 32 px o 64 x 64 px."],
  ["appIcon120Url", "Icono app 120", "120 x 120 px para accesos moviles."],
  ["appIcon152Url", "Icono app 152", "152 x 152 px para iPad."],
  ["appIcon167Url", "Icono app 167", "167 x 167 px para iPad Pro."],
  ["appIcon180Url", "Icono app 180", "180 x 180 px para iPhone."]
];

const TEXT_GROUPS = [
  {
    key: "general",
    title: "General",
    note: "Marca principal, textos superiores y botones globales.",
    fields: [
      ["brandName", "Nombre de plataforma"],
      ["homeSubtitle", "Subtitulo home"],
      ["moduleBadge", "Badge home"],
      ["texts.homeButton", "Boton home superior"],
      ["texts.developerMode", "Boton modo desarrollador"],
      ["developerUrlPrimary", "Desarrollador: link A"],
      ["developerUrlSecondary", "Desarrollador: link B"]
    ]
  },
  {
    key: "home",
    title: "Home / apartados",
    note: "Titulo y subtitulo del bloque principal de modulos.",
    fields: [
      ["texts.homeHeroTitle", "Titulo Home"],
      ["texts.homeHeroSubtitle", "Subtitulo Home"]
    ]
  },
  {
    key: "pos",
    titlePath: "texts.cardPosTitle",
    fallback: "POS",
    note: "Tarjeta y entrada del modulo POS.",
    fields: [
      ["texts.cardPosTitle", "Titulo del apartado"],
      ["texts.cardPosText", "Subtitulo del apartado"],
      ["texts.cardPosButton", "Texto de boton"]
    ]
  },
  {
    key: "factory",
    titlePath: "texts.cardFactoryTitle",
    fallback: "Fabrica",
    note: "Tarjeta y entrada del modulo de fabrica.",
    fields: [
      ["texts.cardFactoryTitle", "Titulo del apartado"],
      ["texts.cardFactoryText", "Subtitulo del apartado"],
      ["texts.cardFactoryButton", "Texto de boton"]
    ]
  },
  {
    key: "phone",
    titlePath: "texts.cardPhoneTitle",
    fallback: "Movil",
    note: "Tarjeta y entrada del modulo movil.",
    fields: [
      ["texts.cardPhoneTitle", "Titulo del apartado"],
      ["texts.cardPhoneText", "Subtitulo del apartado"],
      ["texts.cardPhoneButton", "Texto de boton"]
    ]
  },
  {
    key: "admin",
    titlePath: "texts.cardAdminTitle",
    fallback: "Administrador de usuarios",
    note: "Tarjeta y entrada del administrador de usuarios.",
    fields: [
      ["texts.cardAdminTitle", "Titulo del apartado"],
      ["texts.cardAdminText", "Subtitulo del apartado"],
      ["texts.cardAdminButton", "Texto de boton"]
    ]
  },
  {
    key: "stats",
    titlePath: "texts.cardStatsTitle",
    fallback: "Estadisticas",
    note: "Tarjeta y entrada del modulo de estadisticas.",
    fields: [
      ["texts.cardStatsTitle", "Titulo del apartado"],
      ["texts.cardStatsText", "Subtitulo del apartado"],
      ["texts.cardStatsButton", "Texto de boton"]
    ]
  },
  {
    key: "finance",
    titlePath: "texts.cardFinanceTitle",
    fallback: "Finanzas",
    note: "Tarjeta y entrada del modulo de finanzas.",
    fields: [
      ["texts.cardFinanceTitle", "Titulo del apartado"],
      ["texts.cardFinanceText", "Subtitulo del apartado"],
      ["texts.cardFinanceButton", "Texto de boton"]
    ]
  },
  {
    key: "posSidebar",
    titlePath: "texts.posName",
    fallback: "Sidebar POS",
    note: "Nombre del modulo POS y apartados internos del sidebar.",
    fields: [
      ["texts.posName", "Nombre en sidebar POS"],
      ["texts.posSubtitle", "Subtitulo en sidebar POS"],
      ["texts.posDashboardPill", "Dashboard POS: etiqueta superior"],
      ["texts.posDashboardTitle", "Dashboard POS: titulo principal"],
      ["texts.posDashboardSubtitle", "Dashboard POS: subtitulo"],
      ["texts.dashboard", "Dashboard"],
      ["texts.posPedidos", "POS / pedidos"],
      ["texts.pointOfSale", "Punto de venta"],
      ["texts.orders", "Pedidos"],
      ["texts.clients", "Clientes"],
      ["texts.drivers", "Choferes"],
      ["texts.bankAccounts", "Cuentas bancarias"],
      ["texts.shipping", "Envios"],
      ["texts.boxes", "Cajas"],
      ["texts.branches", "Sucursales"],
      ["texts.rfcBilling", "RFC / Facturacion"],
      ["texts.movements", "Movimientos"],
      ["texts.products", "Productos"],
      ["texts.productList", "Listado de productos"],
      ["texts.addProduct", "Agregar producto"],
      ["texts.categories", "Categorias"],
      ["texts.categoryAuto", "Categoria / Auto"],
      ["texts.brands", "Marcas"],
      ["texts.bulkActions", "Acciones masivas"],
      ["texts.skuReader", "Lectura SKU / QR"],
      ["texts.importExcel", "Importar Excel"],
      ["texts.massImages", "Imagenes masivas"],
      ["texts.shopifySync", "Sincronizacion Shopify"]
    ]
  }
];

function esc(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function getPath(obj, path, fallback = "") {
  return path.split(".").reduce((acc, key) => acc?.[key], obj) ?? fallback;
}

function setPath(obj, path, value) {
  const parts = path.split(".");
  let target = obj;
  for (const part of parts.slice(0, -1)) {
    if (!target[part]) target[part] = {};
    target = target[part];
  }
  target[parts[parts.length - 1]] = value;
}

function isAdmin() {
  try {
    const user = JSON.parse(localStorage.getItem("AY_AUTH_USER") || "{}");
    const role = String(user.role || "").toLowerCase();
    return role.includes("administrador") || role.includes("admin");
  } catch {
    return false;
  }
}

function injectStyle() {
  if ($("#homePlatformSettingsStyle")) return;
  const style = document.createElement("style");
  style.id = "homePlatformSettingsStyle";
  style.textContent = `
    .home-settings-btn{position:fixed;top:96px;right:18px;z-index:61;width:54px;height:54px;border:1px solid #cfe0ff;border-radius:18px;background:#fff;color:#08216f;font-weight:1000;box-shadow:0 14px 38px rgba(15,23,42,.18);cursor:pointer;font-size:22px;display:grid;place-items:center}
    .home-settings-btn:hover{transform:translateY(-1px)}
    .platform-settings-overlay{position:fixed;inset:0;z-index:1000;background:rgba(4,10,28,.62);display:none;align-items:center;justify-content:center;padding:20px}
    .platform-settings-overlay.open{display:flex}
    .platform-settings-card{width:min(1220px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:28px;border:1px solid #d8e6ff;box-shadow:0 35px 100px rgba(0,0,0,.32);padding:24px;color:#07133a}
    .platform-settings-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;border-bottom:1px solid #dbe6fb;padding-bottom:16px;margin-bottom:16px}
    .platform-settings-head h2{margin:0;font-size:28px;letter-spacing:-.04em}
    .platform-settings-head p{margin:5px 0 0;color:#5d6b89;font-weight:800}
    .platform-tabs{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}
    .platform-tab{border:1px solid #cfe0ff;border-radius:999px;background:#eef5ff;color:#08216f;padding:11px 16px;font-weight:1000;cursor:pointer}
    .platform-tab.active{background:var(--ay-button-bg,#0b5cff);color:var(--ay-button-text,#fff);border-color:transparent}
    .platform-tab-panel{display:none}
    .platform-tab-panel.active{display:block}
    .platform-text-layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start}
    .platform-text-menu{display:grid;gap:8px;position:sticky;top:0}
    .platform-text-tab{border:1px solid #d8e6ff;border-radius:14px;background:#fff;color:#07133a;text-align:left;padding:11px 12px;font-weight:1000;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .platform-text-tab.active{background:var(--ay-button-bg,#0b5cff);color:var(--ay-button-title,#fff);border-color:transparent}
    .platform-text-panel{display:none}
    .platform-text-panel.active{display:block}
    .platform-settings-grid{display:grid;grid-template-columns:minmax(240px,.76fr) minmax(0,1.24fr);gap:16px}
    .platform-section-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
    .platform-settings-section{border:1px solid #d8e6ff;border-radius:20px;padding:16px;background:#f8fbff}
    .platform-settings-section h3{margin:0 0 12px}
    .platform-section-note{margin:-5px 0 12px;color:#64748b;font-size:13px;font-weight:800;line-height:1.35}
    .platform-field{display:grid;gap:6px;margin-bottom:12px}
    .platform-field label{font-weight:900;color:#41516d}
    .platform-field small{color:#64748b;font-weight:800;line-height:1.35}
    .platform-field input,.platform-field select,.platform-field textarea{width:100%;border:1px solid #bdd4ff;border-radius:14px;padding:11px 12px;font:inherit;font-weight:800;background:#fff;color:#07133a;box-sizing:border-box}
    .platform-color-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .platform-color-grid .platform-field input{height:46px;padding:4px}
    .platform-logo-preview{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid #d8e6ff;border-radius:16px;padding:12px;margin-top:10px}
    .platform-logo-preview img{width:76px;height:76px;object-fit:contain;border-radius:16px;background:#eef4ff}
    .platform-asset-row{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end}
    .platform-asset-row button{white-space:nowrap}
    .platform-variable-row{display:grid;grid-template-columns:1fr 1fr 1.4fr .6fr auto;gap:8px;align-items:center;margin-bottom:8px}
    .platform-variable-row input{border:1px solid #bdd4ff;border-radius:12px;padding:9px;font-weight:800;min-width:0}
    .platform-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px;position:sticky;bottom:0;background:linear-gradient(180deg,rgba(255,255,255,0),#fff 22%);padding-top:18px}
    .platform-actions button,.platform-settings-card button{border:0;border-radius:14px;padding:11px 14px;font-weight:1000;cursor:pointer}
    .platform-primary{background:#0b5cff;color:#fff}
    .platform-soft{background:#eaf2ff;color:#08216f}
    .platform-danger{background:#fee2e2;color:#991b1b}
    .platform-check{display:flex;align-items:center;gap:10px;font-weight:1000}
    .platform-check input{width:20px;height:20px}
    .platform-lock{border:1px dashed #9db8e8;background:#f4f8ff;border-radius:18px;padding:18px;display:grid;gap:10px}
    @media(max-width:900px){.home-settings-btn{top:92px;right:12px}.platform-settings-grid,.platform-section-grid,.platform-text-layout{grid-template-columns:1fr}.platform-text-menu{position:static;grid-template-columns:repeat(2,minmax(0,1fr))}.platform-variable-row{grid-template-columns:1fr}.platform-settings-card{padding:16px;border-radius:22px}.platform-asset-row{grid-template-columns:1fr}}
    html[data-theme="dark"] .platform-settings-card{background:#111a2b;color:#e5eefc;border-color:#243247}
    html[data-theme="dark"] .platform-settings-section,html[data-theme="dark"] .platform-lock{background:#0b1220;border-color:#243247}
    html[data-theme="dark"] .platform-field input,html[data-theme="dark"] .platform-field select,html[data-theme="dark"] .platform-field textarea,html[data-theme="dark"] .platform-variable-row input{background:#0f172a;color:#e5eefc;border-color:#334155}
    html[data-theme="dark"] .platform-actions{background:linear-gradient(180deg,rgba(17,26,43,0),#111a2b 22%)}
  `;
  document.head.appendChild(style);
}

function ensureButton() {
  if (!isAdmin()) return null;
  injectStyle();
  let btn = $("#homePlatformSettingsBtn");
  if (btn) return btn;
  btn = document.createElement("button");
  btn.id = "homePlatformSettingsBtn";
  btn.className = "home-settings-btn";
  btn.type = "button";
  btn.title = "Configuracion de plataforma";
  btn.textContent = "\u2699";
  document.body.appendChild(btn);
  btn.addEventListener("click", openModal);
  return btn;
}

function colorField(key, label, value) {
  return `<div class="platform-field"><label>${esc(label)}</label><input data-theme-key="${esc(key)}" type="color" value="${esc(value || "#0b5cff")}"></div>`;
}

function renderColorGroups(theme = {}) {
  return THEME_GROUPS.map(group => `<section class="platform-settings-section">
    <h3>${esc(group.title)}</h3>
    <div class="platform-color-grid">${group.items.map(([key, label]) => colorField(key, label, theme[key])).join("")}</div>
  </section>`).join("");
}

function renderAssetField(key, label, hint, settings) {
  const value = settings[key] || "";
  return `<div class="platform-field">
    <label>${esc(label)}</label>
    <small>${esc(hint)}</small>
    <div class="platform-asset-row">
      <input id="platform_${esc(key)}" data-asset-field="${esc(key)}" value="${esc(value)}" placeholder="/api/storage/platform/...">
      <button class="platform-soft" type="button" data-upload-target="${esc(key)}">Subir</button>
    </div>
    <input id="platformFile_${esc(key)}" data-upload-file="${esc(key)}" type="file" accept="image/*" hidden>
  </div>`;
}

function textGroupTitle(group, settings = {}) {
  return group.title || getPath(settings, group.titlePath || "", group.fallback || group.key) || group.fallback || group.key;
}

function renderTextFields(fields = [], settings = {}) {
  return fields.map(([path, label]) => `<div class="platform-field">
    <label>${esc(label)}</label>
    <input data-text-path="${esc(path)}" value="${esc(getPath(settings, path, ""))}">
  </div>`).join("");
}

function renderTextGroups(settings = {}) {
  const menu = TEXT_GROUPS.map((group, index) => `<button class="platform-text-tab ${index === 0 ? "active" : ""}" type="button" data-text-group="${esc(group.key)}" ${group.titlePath ? `data-text-label-source="${esc(group.titlePath)}"` : ""}>${esc(textGroupTitle(group, settings))}</button>`).join("");
  const panels = TEXT_GROUPS.map((group, index) => `<div class="platform-text-panel ${index === 0 ? "active" : ""}" data-text-panel="${esc(group.key)}">
    <h3 data-text-panel-title="${esc(group.key)}">${esc(textGroupTitle(group, settings))}</h3>
    <p class="platform-section-note">${esc(group.note || "")}</p>
    <div class="platform-section-grid">${renderTextFields(group.fields, settings)}</div>
  </div>`).join("");
  return `<div class="platform-text-layout"><div class="platform-text-menu">${menu}</div><div>${panels}</div></div>`;
}

function variableRow(item = {}) {
  return `<div class="platform-variable-row" data-variable-row>
    <input data-var-key placeholder="VARIABLE_KEY" value="${esc(item.key || "")}">
    <input data-var-label placeholder="Etiqueta" value="${esc(item.label || "")}">
    <input data-var-value placeholder="Valor" value="${esc(item.value || "")}">
    <input data-var-category placeholder="Tipo" value="${esc(item.category || "general")}">
    <button class="platform-danger" type="button" data-remove-variable>Quitar</button>
  </div>`;
}

function collectVariables() {
  return [...document.querySelectorAll("[data-variable-row]")].map(row => ({
    key: row.querySelector("[data-var-key]")?.value || "",
    label: row.querySelector("[data-var-label]")?.value || "",
    value: row.querySelector("[data-var-value]")?.value || "",
    category: row.querySelector("[data-var-category]")?.value || "general",
    secret: /TOKEN|SECRET|PASS|PASSWORD|KEY/i.test(row.querySelector("[data-var-key]")?.value || "")
  })).filter(v => v.key.trim());
}

function readForm() {
  const theme = {};
  document.querySelectorAll("[data-theme-key]").forEach(input => { theme[input.dataset.themeKey] = input.value; });
  const payload = {
    brandName: $("#platformBrandName")?.value || "Ay Compro",
    homeSubtitle: $("#platformHomeSubtitle")?.value || "Home general",
    moduleBadge: $("#platformModuleBadge")?.value || "Home de modulos",
    logoUrl: $("#platform_logoSquareUrl")?.value || $("#platformLogoUrl")?.value || "assets/logo.png",
    defaultTheme: $("#platformDefaultTheme")?.value || "light",
    maintenance: {
      enabled: Boolean($("#platformMaintenanceEnabled")?.checked),
      message: $("#platformMaintenanceMessage")?.value || ""
    },
    theme,
    texts: {},
    variables: variablesUnlocked ? collectVariables() : (activeSettings.variables || [])
  };
  ASSET_FIELDS.forEach(([key]) => { payload[key] = $(`#platform_${key}`)?.value || ""; });
  document.querySelectorAll("[data-text-path]").forEach(input => setPath(payload, input.dataset.textPath, input.value));
  payload.logoUrl = payload.logoSquareUrl || payload.logoUrl;
  return payload;
}

function switchTab(tab) {
  document.querySelectorAll("[data-platform-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.platformTab === tab));
  document.querySelectorAll("[data-platform-panel]").forEach(panel => panel.classList.toggle("active", panel.dataset.platformPanel === tab));
}

function switchTextGroup(group) {
  document.querySelectorAll("[data-text-group]").forEach(btn => btn.classList.toggle("active", btn.dataset.textGroup === group));
  document.querySelectorAll("[data-text-panel]").forEach(panel => panel.classList.toggle("active", panel.dataset.textPanel === group));
}

function refreshTextGroupLabels() {
  const values = {};
  document.querySelectorAll("[data-text-path]").forEach(input => { values[input.dataset.textPath] = input.value; });
  document.querySelectorAll("[data-text-label-source]").forEach(btn => {
    const label = values[btn.dataset.textLabelSource] || btn.textContent || "Apartado";
    btn.textContent = label;
    const title = document.querySelector(`[data-text-panel-title="${btn.dataset.textGroup}"]`);
    if (title) title.textContent = label;
  });
}

function renderVariablesUnlocked() {
  variablesUnlocked = true;
  const box = $("#platformVariablesLock");
  if (!box) return;
  box.innerHTML = `<p class="platform-section-note">Contexto delicado: Shopify, Envia.com, correo, uploads y variables adicionales. Se precargan desde el despliegue actual.</p>
    <div id="platformVariables">${(activeSettings.variables || []).map(variableRow).join("")}</div>
    <button class="platform-soft" id="platformAddVariable" type="button">+ Nueva variable</button>`;
  $("#platformAddVariable")?.addEventListener("click", () => {
    $("#platformVariables").insertAdjacentHTML("beforeend", variableRow({ category: "general" }));
    bindVariableRemove();
  });
  bindVariableRemove();
}

function bindModal(settings) {
  $("#platformCloseBtn")?.addEventListener("click", () => $("#platformSettingsModal")?.classList.remove("open"));
  document.querySelectorAll("[data-platform-tab]").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.platformTab)));
  document.querySelectorAll("[data-text-group]").forEach(btn => btn.addEventListener("click", () => switchTextGroup(btn.dataset.textGroup)));
  document.querySelectorAll("[data-text-path]").forEach(input => input.addEventListener("input", refreshTextGroupLabels));
  document.querySelectorAll("[data-upload-target]").forEach(btn => {
    btn.addEventListener("click", () => $(`#platformFile_${btn.dataset.uploadTarget}`)?.click());
  });
  document.querySelectorAll("[data-upload-file]").forEach(input => {
    input.addEventListener("change", () => uploadAsset(input.dataset.uploadFile));
  });
  $("#platformPreviewLight")?.addEventListener("click", () => { applyPlatformConfig(readForm(), { checkMaintenance: false }); applyTheme("light"); });
  $("#platformPreviewDark")?.addEventListener("click", () => { applyPlatformConfig(readForm(), { checkMaintenance: false }); applyTheme("dark"); });
  $("#platformSaveBtn")?.addEventListener("click", saveSettings);
  $("#platformResetPreview")?.addEventListener("click", () => applyPlatformConfig(settings, { checkMaintenance: false }));
  $("#platformUnlockVariables")?.addEventListener("click", unlockVariables);
  $("#platformVariablesKey")?.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      unlockVariables();
    }
  });
}

function bindVariableRemove() {
  document.querySelectorAll("[data-remove-variable]").forEach(btn => {
    if (btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => btn.closest("[data-variable-row]")?.remove());
  });
}

async function unlockVariables() {
  const key = $("#platformVariablesKey")?.value || "";
  if (!key.trim()) return window.showAyToast?.("error", "Escribe tu llave maestra.");
  const btn = $("#platformUnlockVariables");
  if (btn) { btn.disabled = true; btn.textContent = "Validando..."; }
  try {
    await apiPost("/users/master-key/validate", { master_key: key });
    renderVariablesUnlocked();
    window.showAyToast?.("success", "Variables desbloqueadas.");
  } catch (error) {
    window.showAyToast?.("error", error.message || "Llave maestra invalida o no asignada.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Desbloquear variables"; }
  }
}

async function uploadAsset(fieldKey) {
  const file = $(`#platformFile_${fieldKey}`)?.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder", "platform");
  fd.append("filename", `platform-${fieldKey}-${Date.now()}.${(file.name.split(".").pop() || "png")}`);
  const res = await apiPost("/assets/upload", fd, true);
  const url = res.data?.url || "";
  const input = $(`#platform_${fieldKey}`);
  if (input) input.value = url;
  if (fieldKey === "logoSquareUrl") $("#platformLogoPreview").src = platformAsset(url);
  applyPlatformConfig(readForm(), { checkMaintenance: false });
}

async function saveSettings() {
  const btn = $("#platformSaveBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Guardando..."; }
  try {
    const data = readForm();
    const res = await apiPatch("/platform-config/admin", data);
    activeSettings = res.data || data;
    localStorage.setItem("AY_PLATFORM_CONFIG", JSON.stringify(activeSettings));
    applyPlatformConfig(activeSettings, { checkMaintenance: false });
    window.showAyToast?.("success", "Configuracion de plataforma guardada.");
    $("#platformSettingsModal")?.classList.remove("open");
  } catch (error) {
    window.showAyToast?.("error", error.message || "No se pudo guardar.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Guardar configuracion"; }
  }
}

async function openModal() {
  injectStyle();
  variablesUnlocked = false;
  const res = await apiGet("/platform-config/admin");
  const s = res.data || {};
  activeSettings = s;
  let modal = $("#platformSettingsModal");
  if (modal) modal.remove();
  modal = document.createElement("div");
  modal.id = "platformSettingsModal";
  modal.className = "platform-settings-overlay open";
  modal.innerHTML = `<div class="platform-settings-card">
    <div class="platform-settings-head">
      <div><h2>Configuracion de plataforma</h2><p>Cascaron visual, textos, variables y bloqueo temporal.</p></div>
      <button class="platform-soft" id="platformCloseBtn" type="button">Cerrar</button>
    </div>
    <div class="platform-tabs">
      <button class="platform-tab active" type="button" data-platform-tab="styles">Estilos</button>
      <button class="platform-tab" type="button" data-platform-tab="texts">Textos</button>
      <button class="platform-tab" type="button" data-platform-tab="variables">Variables de entorno</button>
    </div>

    <div class="platform-tab-panel active" data-platform-panel="styles">
      <div class="platform-settings-grid">
        <section class="platform-settings-section">
          <h3>Identidad visual</h3>
          <div class="platform-field"><label>Tema predeterminado</label><select id="platformDefaultTheme"><option value="light" ${s.defaultTheme !== "dark" ? "selected" : ""}>Claro</option><option value="dark" ${s.defaultTheme === "dark" ? "selected" : ""}>Oscuro</option></select></div>
          ${ASSET_FIELDS.map(field => renderAssetField(field[0], field[1], field[2], s)).join("")}
          <div class="platform-logo-preview"><img id="platformLogoPreview" src="${esc(platformAsset(s.logoSquareUrl || s.logoUrl || "assets/logo.png"))}" alt=""><div><b>Preview de logo</b><p class="muted">Tambien actualiza favicon e iconos configurados.</p></div></div>
        </section>
        <div>
          <div class="platform-section-grid">${renderColorGroups(s.theme || {})}</div>
          <section class="platform-settings-section" style="margin-top:14px">
            <h3>Bloqueo temporal</h3>
            <label class="platform-check"><input id="platformMaintenanceEnabled" type="checkbox" ${s.maintenance?.enabled ? "checked" : ""}> Bloquear plataforma para todos excepto rol Administrador</label>
            <div class="platform-field"><label>Mensaje de bloqueo</label><textarea id="platformMaintenanceMessage" rows="3">${esc(s.maintenance?.message || "")}</textarea></div>
          </section>
        </div>
      </div>
      <div class="platform-actions"><button class="platform-soft" id="platformPreviewLight" type="button">Previsualizar claro</button><button class="platform-soft" id="platformPreviewDark" type="button">Previsualizar noche</button></div>
    </div>

    <div class="platform-tab-panel" data-platform-panel="texts">
      <section class="platform-settings-section">
        <h3>Textos configurables</h3>
        <p class="platform-section-note">Cambia nombres de marca, botoneras principales, apartados de Home y modulos internos. Las subpantallas toman el nombre actual configurado.</p>
        ${renderTextGroups(s)}
      </section>
    </div>

    <div class="platform-tab-panel" data-platform-panel="variables">
      <section class="platform-settings-section">
        <h3>Variables de entorno</h3>
        <div id="platformVariablesLock" class="platform-lock">
          <p class="platform-section-note">Este contexto puede exponer tokens de Shopify, Envia.com, correo y servicios. Solo abre con una llave maestra asignada a tu usuario.</p>
          <div class="platform-field"><label>Llave maestra</label><input id="platformVariablesKey" type="password" autocomplete="off" placeholder="Escribe la llave maestra"></div>
          <button class="platform-primary" id="platformUnlockVariables" type="button">Desbloquear variables</button>
        </div>
      </section>
    </div>

    <div class="platform-actions"><button class="platform-soft" id="platformResetPreview" type="button">Restaurar preview</button><button class="platform-primary" id="platformSaveBtn" type="button">Guardar configuracion</button></div>
  </div>`;
  document.body.appendChild(modal);
  modal.addEventListener("click", e => { if (e.target === modal) modal.classList.remove("open"); });
  bindModal(s);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensureButton, { once: true });
else ensureButton();
setTimeout(ensureButton, 350);
setTimeout(ensureButton, 1200);
