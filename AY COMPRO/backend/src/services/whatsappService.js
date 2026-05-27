function clean(value = "") {
  return String(value ?? "").trim().replace(/^['"]|['"]$/g, "");
}

function digitsOnly(value = "") {
  return String(value || "").replace(/\D/g, "");
}

function normalizeWhatsappPhone(value = "") {
  let phone = digitsOnly(value);
  if (!phone) return "";
  if (phone.length === 10) return `52${phone}`;
  if (phone.length === 11 && phone.startsWith("1")) return `52${phone.slice(1)}`;
  return phone;
}

function whatsappConfig() {
  const enabled = clean(process.env.WHATSAPP_ENABLED || "false").toLowerCase() === "true";
  const accessToken = clean(process.env.WHATSAPP_ACCESS_TOKEN);
  const phoneNumberId = clean(process.env.WHATSAPP_PHONE_NUMBER_ID);
  const apiVersion = clean(process.env.WHATSAPP_API_VERSION || "v22.0");
  const publicBaseUrl = clean(process.env.PUBLIC_BASE_URL || process.env.APP_URL || process.env.RAILWAY_PUBLIC_DOMAIN || "");
  return { enabled, accessToken, phoneNumberId, apiVersion, publicBaseUrl };
}

export function absolutePublicUrl(url = "") {
  const value = clean(url);
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const { publicBaseUrl } = whatsappConfig();
  if (!publicBaseUrl) return "";
  const base = /^https?:\/\//i.test(publicBaseUrl) ? publicBaseUrl : `https://${publicBaseUrl}`;
  return `${base.replace(/\/+$/, "")}/${value.replace(/^\/+/, "")}`;
}

async function callWhatsappApi(payload = {}) {
  const cfg = whatsappConfig();
  if (!cfg.enabled) throw new Error("WhatsApp API no está habilitada. Activa WHATSAPP_ENABLED=true.");
  if (!cfg.accessToken) throw new Error("Falta WHATSAPP_ACCESS_TOKEN en Railway.");
  if (!cfg.phoneNumberId) throw new Error("Falta WHATSAPP_PHONE_NUMBER_ID en Railway.");

  const url = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...payload
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || data?.error?.error_data?.details || "Error enviando WhatsApp.";
    throw new Error(message);
  }
  return data;
}

export async function sendWhatsappText(to, body = "") {
  const phone = normalizeWhatsappPhone(to);
  if (!phone) throw new Error("Teléfono de WhatsApp inválido.");
  const text = String(body || "").trim();
  if (!text) throw new Error("El mensaje de WhatsApp está vacío.");
  return callWhatsappApi({
    to: phone,
    type: "text",
    text: {
      preview_url: false,
      body: text
    }
  });
}

export async function sendWhatsappDocument(to, link, filename = "factura.pdf") {
  const phone = normalizeWhatsappPhone(to);
  const publicLink = absolutePublicUrl(link);
  if (!phone) throw new Error("Teléfono de WhatsApp inválido.");
  if (!publicLink) throw new Error("El documento no tiene URL pública. Configura PUBLIC_BASE_URL.");
  return callWhatsappApi({
    to: phone,
    type: "document",
    document: {
      link: publicLink,
      filename: filename || "documento.pdf"
    }
  });
}

export async function sendWhatsappImage(to, link, caption = "") {
  const phone = normalizeWhatsappPhone(to);
  const publicLink = absolutePublicUrl(link);
  if (!phone) throw new Error("Teléfono de WhatsApp inválido.");
  if (!publicLink) throw new Error("La imagen no tiene URL pública. Configura PUBLIC_BASE_URL.");
  return callWhatsappApi({
    to: phone,
    type: "image",
    image: {
      link: publicLink,
      caption: caption || undefined
    }
  });
}

export async function sendOrderWhatsappAuto(payload = {}) {
  const phone = payload.phone;
  const message = payload.message || "";
  const attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const sent = [];

  const textResult = await sendWhatsappText(phone, message);
  sent.push({ type: "text", result: textResult });

  for (const item of attachments) {
    if (!item?.enabled) continue;
    if (item.type === "document" || item.kind === "factura") {
      const result = await sendWhatsappDocument(phone, item.url, item.filename || "factura.pdf");
      sent.push({ type: "document", filename: item.filename || "factura.pdf", result });
    } else if (item.type === "image" || item.kind === "cuenta") {
      const result = await sendWhatsappImage(phone, item.url, item.caption || "");
      sent.push({ type: "image", filename: item.filename || "cuenta.jpg", result });
    }
  }

  return {
    ok: true,
    sent_count: sent.length,
    sent
  };
}
