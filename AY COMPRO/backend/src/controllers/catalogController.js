import { getCatalogs, getCategorySizeRules, saveCategorySizeRule, deleteCategorySizeRule, getCategoryAutoRules, saveCategoryAutoRule, deleteCategoryAutoRule } from "../services/catalogService.js";
import { ok, fail } from "../utils/respond.js";
import { query } from "../db.js";

export async function listCatalogs(_req, res) {
  try {
    const data = await getCatalogs();
    return ok(res, "Catálogos cargados exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function createCatalogRow(req, res) {
  try {
    const { table, fields } = req.body;
    const allowed = new Set(["category_size_rules","category_auto_rules","categories","subcategories","subsubcategories","subsubsubcategories","subsubsubsubcategories","colors","size_tags","sizes","sub_sizes","shipping_methods","payment_accounts","account_logo_library","finance_card_library","shipping_logo_library","customers","drivers","billing_profiles","brands"]);
    if (!allowed.has(table)) return fail(res, "Tabla no permitida.");
    if (!fields || typeof fields !== "object") return fail(res, "fields es requerido.");
    const keys = Object.keys(fields);
    if (!keys.length) return fail(res, "No hay datos para guardar.");
    const cols = keys.map(k => `\`${k}\``).join(", ");
    const vals = keys.map(k => `:${k}`).join(", ");
    const sql = `INSERT INTO ${table} (${cols}) VALUES (${vals})`;
    const result = await query(sql, fields);
    const row = await query(`SELECT * FROM ${table} WHERE id = :id`, { id: result.insertId });
    return ok(res, "Registro creado exitosamente.", row[0], 201);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}
export async function listCategorySizeRules(_req, res) {
  try { return ok(res, "Reglas categoría/talla cargadas exitosamente.", await getCategorySizeRules()); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function createCategorySizeRule(req, res) {
  try { return ok(res, "Regla categoría/talla guardada exitosamente.", await saveCategorySizeRule(req.body), 201); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function removeCategorySizeRule(req, res) {
  try { await deleteCategorySizeRule(req.params.id); return ok(res, "Regla categoría/talla eliminada exitosamente."); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function listCategoryAutoRules(_req, res) {
  try { return ok(res, "Reglas categoría/auto cargadas exitosamente.", await getCategoryAutoRules()); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function createCategoryAutoRule(req, res) {
  try { return ok(res, "Regla categoría/auto guardada exitosamente.", await saveCategoryAutoRule(req.body), 201); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function removeCategoryAutoRule(req, res) {
  try { await deleteCategoryAutoRule(req.params.id); return ok(res, "Regla categoría/auto eliminada exitosamente."); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function updateCatalogRow(req, res) {
  try {
    const { table, fields } = req.body;
    const allowed = new Set(["categories","subcategories","subsubcategories","subsubsubcategories","subsubsubsubcategories","colors","size_tags","sizes","sub_sizes","shipping_methods","payment_accounts","account_logo_library","finance_card_library","shipping_logo_library","customers","drivers","billing_profiles","brands"]);
    if (!allowed.has(table)) return fail(res, "Tabla no permitida.");
    if (!fields || typeof fields !== "object") return fail(res, "fields es requerido.");
    const keys = Object.keys(fields);
    if (!keys.length) return fail(res, "No hay datos para actualizar.");
    const set = keys.map(k => "`" + k + "` = :" + k).join(", ");
    await query(`UPDATE ${table} SET ${set} WHERE id = :id`, { ...fields, id: Number(req.params.id) });
    const row = await query(`SELECT * FROM ${table} WHERE id = :id`, { id: Number(req.params.id) });
    return ok(res, "Registro actualizado exitosamente.", row[0]);
  } catch (error) { return fail(res, error.message, 500); }
}

export async function deleteCatalogRow(req, res) {
  try {
    const { table } = req.body;
    const allowed = new Set(["categories","subcategories","subsubcategories","subsubsubcategories","subsubsubsubcategories","colors","size_tags","sizes","sub_sizes","shipping_methods","payment_accounts","account_logo_library","finance_card_library","shipping_logo_library","customers","drivers","billing_profiles","brands"]);
    if (!allowed.has(table)) return fail(res, "Tabla no permitida.");
    await query(`DELETE FROM ${table} WHERE id = :id`, { id: Number(req.params.id) });
    return ok(res, "Registro eliminado exitosamente.");
  } catch (error) { return fail(res, error.message, 500); }
}
