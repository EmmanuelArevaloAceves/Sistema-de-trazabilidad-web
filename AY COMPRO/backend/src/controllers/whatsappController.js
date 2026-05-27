import { ok, fail } from "../utils/respond.js";
import { sendOrderWhatsappAuto } from "../services/whatsappService.js";

export async function sendOrderWhatsapp(req, res) {
  try {
    const payload = req.body || {};
    const result = await sendOrderWhatsappAuto({
      orderId: req.params.orderId,
      phone: payload.phone,
      message: payload.message,
      attachments: payload.attachments || []
    });
    return ok(res, "WhatsApp enviado correctamente.", result);
  } catch (error) {
    return fail(res, error.message || "No se pudo enviar WhatsApp.", 500);
  }
}
