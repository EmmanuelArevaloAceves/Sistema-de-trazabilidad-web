import { ok, fail } from "../utils/respond.js";
import { askAyAgent } from "../services/ayAgentService.js";

export async function chatWithAy(req, res) {
  try {
    const data = await askAyAgent(req.body?.message || "", req.body?.context || {});
    return ok(res, "Ay respondio la consulta.", data);
  } catch (error) {
    return fail(res, error.message || "Ay no pudo responder.");
  }
}
