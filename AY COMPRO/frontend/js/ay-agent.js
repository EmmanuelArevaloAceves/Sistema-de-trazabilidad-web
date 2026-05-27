import { apiPost, getUploadUrl } from "./api.js";

let mounted = false;
let openState = false;
let messagesBox = null;
let inputEl = null;
let ayHistory = [];
let ayPendingAction = null;

function esc(v = "") {
  return String(v ?? "").replace(/[&<>"']/g, s => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[s]));
}

function hasSession() {
  return Boolean(localStorage.getItem("AY_AUTH_TOKEN"));
}

function isPhonePage() {
  return document.body.classList.contains("phone-body") || /^phone-/i.test(location.pathname.split("/").pop() || "");
}

function ensureRoot() {
  let root = document.querySelector("#ayAgentRoot");
  if (root) return root;

  root = document.createElement("div");
  root.id = "ayAgentRoot";
  root.className = "ay-agent-root";
  root.innerHTML = `
    <button type="button" class="ay-agent-fab" id="ayAgentFab" title="Preguntarle a Ay" aria-label="Abrir Ay">
      <img src="assets/logo.png" alt="Ay">
    </button>
    <section class="ay-agent-panel" id="ayAgentPanel" aria-live="polite">
      <header class="ay-agent-head">
        <div class="ay-agent-avatar"><img src="assets/logo.png" alt="Ay"></div>
        <div><b>Ay</b><small>Asistente de consultas de AY COMPRO</small></div>
        <button type="button" id="ayAgentClose" aria-label="Cerrar">x</button>
      </header>
      <div class="ay-agent-messages" id="ayAgentMessages"></div>
      <form class="ay-agent-form" id="ayAgentForm">
        <input id="ayAgentInput" autocomplete="off" placeholder="Pregunta por pedidos, pagos, productos...">
        <button type="submit">Enviar</button>
      </form>
    </section>`;
  document.body.appendChild(root);

  messagesBox = root.querySelector("#ayAgentMessages");
  inputEl = root.querySelector("#ayAgentInput");
  root.querySelector("#ayAgentFab")?.addEventListener("click", () => openAy());
  root.querySelector("#ayAgentClose")?.addEventListener("click", () => closeAy());
  root.querySelector("#ayAgentForm")?.addEventListener("submit", sendMessage);

  if (isPhonePage()) root.classList.add("phone-trigger-only");
  addBotMessage("Hola, soy Ay. Puedo consultar pedidos, productos, clientes, payment accounts, pagos, gastos, saldos y preparar acciones con confirmacion.", [], ["Pedido #367", "Resumen de dinero", "Buscar producto por SKU"]);
  return root;
}

function openAy() {
  const root = ensureRoot();
  root.classList.add("open");
  openState = true;
  setTimeout(() => inputEl?.focus(), 80);
}

function closeAy() {
  document.querySelector("#ayAgentRoot")?.classList.remove("open");
  openState = false;
}

function addUserMessage(text) {
  const div = document.createElement("div");
  div.className = "ay-agent-msg ay-agent-msg-user";
  div.innerHTML = `<div class="ay-agent-bubble">${esc(text)}</div>`;
  messagesBox?.appendChild(div);
  rememberMessage("user", text);
  scrollMessages();
}

function addBotMessage(text, cards = [], suggestions = []) {
  const div = document.createElement("div");
  div.className = "ay-agent-msg ay-agent-msg-bot";
  const cardHtml = Array.isArray(cards) && cards.length
    ? `<div class="ay-agent-cards">${cards.map(renderCard).join("")}</div>`
    : "";
  const suggestionHtml = Array.isArray(suggestions) && suggestions.length
    ? `<div class="ay-agent-suggestions">${suggestions.slice(0, 3).map(s => `<button type="button" data-ay-suggest="${esc(s)}">${esc(s)}</button>`).join("")}</div>`
    : "";
  div.innerHTML = `<div class="ay-agent-bubble">${esc(text).replace(/\n/g, "<br>")}${cardHtml}${suggestionHtml}</div>`;
  messagesBox?.appendChild(div);
  rememberMessage("assistant", text);
  div.querySelectorAll("[data-ay-suggest]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!inputEl) return;
      inputEl.value = btn.dataset.aySuggest || "";
      inputEl.focus();
    });
  });
  div.querySelectorAll("[data-ay-open-order]").forEach(link => {
    link.addEventListener("click", event => {
      const id = link.dataset.ayOpenOrder;
      if (!id) return;
      localStorage.setItem("AY_OPEN_ORDER_ID", id);
      if ((location.pathname.split("/").pop() || "").toLowerCase() === "pos.html") {
        event.preventDefault();
        location.hash = "orders";
        setTimeout(() => location.reload(), 30);
      }
    });
  });
  div.querySelectorAll("[data-ay-cart-customer]").forEach(link => {
    link.addEventListener("click", event => {
      const id = link.dataset.ayCartCustomer;
      if (!id) return;
      localStorage.setItem("AY_OPEN_CART_CUSTOMER_ID", id);
      if ((location.pathname.split("/").pop() || "").toLowerCase() === "pos.html") {
        event.preventDefault();
        location.hash = "pos";
        setTimeout(() => location.reload(), 30);
      }
    });
  });
  div.querySelectorAll("[data-ay-product-search]").forEach(link => {
    link.addEventListener("click", event => {
      const search = link.dataset.ayProductSearch || "";
      if (!search) return;
      localStorage.setItem("AY_OPEN_PRODUCT_SEARCH", search);
      if ((location.pathname.split("/").pop() || "").toLowerCase() === "pos.html") {
        event.preventDefault();
        location.hash = "products";
        setTimeout(() => location.reload(), 30);
      }
    });
  });
  scrollMessages();
}

function renderCard(c = {}) {
  const url = c.url || "#";
  const type = String(c.type || "").toLowerCase();
  const orderAttr = type.includes("order") && c.id ? ` data-ay-open-order="${esc(c.id)}"` : "";
  const cartAttr = type.includes("cart") && (c.customer_id || c.id) ? ` data-ay-cart-customer="${esc(c.customer_id || c.id)}"` : "";
  const productSearchAttr = type.includes("product-list") && c.search ? ` data-ay-product-search="${esc(c.search)}"` : "";
  const img = c.image_url ? `<img class="ay-agent-card-img" src="${esc(getUploadUrl(c.image_url))}" alt="${esc(c.title || "Imagen")}" loading="lazy" decoding="async" onerror="this.remove()">` : `<span>${iconFor(c.type)}</span>`;
  return `<a class="ay-agent-card" href="${esc(url)}"${orderAttr}${cartAttr}${productSearchAttr}>
    ${img}
    <div><b>${esc(c.title || "Abrir")}</b><small>${esc(c.subtitle || "Ir a la plataforma")}</small></div>
  </a>`;
}

function iconFor(type = "") {
  const t = String(type || "").toLowerCase();
  if (t.includes("order")) return "#";
  if (t.includes("product")) return "SKU";
  if (t.includes("customer")) return "@";
  if (t.includes("account") || t.includes("finance")) return "$";
  return "AY";
}

function addTyping() {
  const div = document.createElement("div");
  div.className = "ay-agent-msg ay-agent-msg-bot ay-agent-typing-row";
  div.id = "ayAgentTyping";
  div.innerHTML = `<div class="ay-agent-bubble ay-agent-typing"><span></span><span></span><span></span></div><img class="ay-agent-typing-logo" src="assets/logo.png" alt="Ay">`;
  messagesBox?.appendChild(div);
  scrollMessages();
}

function removeTyping() {
  document.querySelector("#ayAgentTyping")?.remove();
}

function scrollMessages() {
  if (!messagesBox) return;
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

function rememberMessage(role, content) {
  ayHistory.push({ role, content: String(content || "").slice(0, 700) });
  ayHistory = ayHistory.slice(-10);
}

function contextPayload() {
  return {
    page: location.pathname.split("/").pop() || "home.html",
    hash: location.hash || "",
    title: document.title || "",
    history: ayHistory.slice(-8),
    pending_action: ayPendingAction
  };
}

async function sendMessage(event) {
  event.preventDefault();
  const text = inputEl?.value.trim();
  if (!text) return;
  inputEl.value = "";
  addUserMessage(text);
  addTyping();
  try {
    const res = await apiPost("/ay-agent/chat", { message: text, context: contextPayload() }, false, {
      showLoader: false,
      background: true,
      skipShopifyGuard: true
    });
    const data = res.data || {};
    removeTyping();
    if (data.clear_pending) ayPendingAction = null;
    else if (data.pending_action) ayPendingAction = data.pending_action;
    addBotMessage(data.answer || "No encontre una respuesta clara.", data.cards || [], data.suggestions || []);
  } catch (error) {
    removeTyping();
    addBotMessage(error.message || "Ay no pudo responder en este momento.", [], ["Resumen de plataforma", "Pedidos pendientes"]);
  }
}

function bindPhoneLogoTrigger() {
  document.addEventListener("click", event => {
    if (!isPhonePage()) return;
    const target = event.target?.closest?.(".phone-brand img,.phone-brand-profile");
    if (!target) return;
    event.preventDefault();
    openAy();
  }, true);
}

export function initAyAgent() {
  if (mounted || !hasSession()) return;
  mounted = true;
  ensureRoot();
  bindPhoneLogoTrigger();
}

window.AyAgent = {
  open: openAy,
  close: closeAy,
  get isOpen() { return openState; }
};
