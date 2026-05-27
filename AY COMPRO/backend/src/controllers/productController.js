import { ok, fail } from "../utils/respond.js";
import { listProducts, getProductsSummary, createProductWithVariations, addVariationsToProduct, bulkStockAction, bulkPriceAction, bulkWholesalePriceAction, bulkClearStockByCategory, getProductDetail, updateProductDetail, masterSearch, addImagesToProduct, removeProductImage, updateProductVariation, importProductsExcel, bulkAssignProductImages, listProductImagesForExport, exportProductImagesZip, bulkUpdateProductCategories, listProductVisualIndex, upsertProductVisualIndex, markProductVisualIndexDirty } from "../services/productService.js";

export async function getProducts(req, res) {
  try {
    const result = await listProducts(req.query);
    return res.json({ success: true, message: "Productos cargados exitosamente.", data: result.rows, meta: result.meta });
  } catch (error) { return fail(res, error.message, 500); }
}
export async function getProductsSummaryController(req, res) {
  try { return ok(res, "Resumen de productos cargado exitosamente.", await getProductsSummary(req.query)); }
  catch (error) { return fail(res, error.message, 500); }
}
export async function getProduct(req, res) { try { return ok(res, "Producto cargado exitosamente.", await getProductDetail(req.params.id)); } catch (error) { return fail(res, error.message, 500); } }
export async function updateProduct(req, res) { try { return ok(res, "Producto actualizado exitosamente.", await updateProductDetail(req.params.id, req.body)); } catch (error) { return fail(res, error.message, 500); } }
export async function globalSearch(req, res) { try { return ok(res, "Búsqueda realizada exitosamente.", await masterSearch(req.query.q || "")); } catch (error) { return fail(res, error.message, 500); } }
export async function createProduct(req, res) { try { const payload = JSON.parse(req.body.payload); return ok(res, "Producto creado exitosamente.", await createProductWithVariations(payload, req.files || []), 201); } catch (error) { return fail(res, error.message, 500); } }
export async function createProductVariations(req, res) { try { return ok(res, "Variaciones agregadas exitosamente.", await addVariationsToProduct(req.params.id, req.body.variations || []), 201); } catch (error) { return fail(res, error.message, 500); } }
export async function bulkStock(req, res) { try { await bulkStockAction(req.body); return ok(res, "Stock actualizado exitosamente."); } catch (error) { return fail(res, error.message, 500); } }
export async function bulkPrice(req, res) { try { await bulkPriceAction(req.body); return ok(res, "Precios actualizados exitosamente."); } catch (error) { return fail(res, error.message, 500); } }
export async function bulkWholesalePrice(req, res) { try { await bulkWholesalePriceAction(req.body); return ok(res, "Precios mayoristas actualizados exitosamente."); } catch (error) { return fail(res, error.message, 500); } }
export async function bulkClearStock(req, res) { try { await bulkClearStockByCategory(req.body); return ok(res, "Inventario borrado exitosamente."); } catch (error) { return fail(res, error.message, 500); } }
export async function bulkCategory(req, res) { try { return ok(res, "Categorías actualizadas exitosamente.", await bulkUpdateProductCategories(req.body)); } catch (error) { return fail(res, error.message, 500); } }
export async function addProductImages(req, res) { try { return ok(res, "Imágenes agregadas exitosamente.", await addImagesToProduct(req.params.id, req.files || []), 201); } catch (error) { return fail(res, error.message, 500); } }
export async function deleteProductImage(req, res) { try { return ok(res, "Imagen eliminada exitosamente.", await removeProductImage(req.params.id, req.params.imageId)); } catch (error) { return fail(res, error.message, 500); } }

export async function updateVariation(req, res) { try { return ok(res, "Variación actualizada exitosamente.", await updateProductVariation(req.params.id, req.params.variationId, req.body)); } catch (error) { return fail(res, error.message, 500); } }

export async function importExcel(req, res) {
  try {
    const excelFile = req.file || (req.files?.excel || [])[0];
    const photoFiles = req.files?.photos || [];
    return ok(res, "Excel procesado exitosamente.", await importProductsExcel(excelFile, photoFiles));
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function exportImagesList(req, res) {
  try {
    return ok(res, "Lista de imágenes generada exitosamente.", await listProductImagesForExport(req.body || {}));
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function exportImagesZip(req, res) {
  try {
    const result = await exportProductImagesZip(req.body || {});
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Images-Exported", String(result.total || 0));
    res.setHeader("X-Images-Skipped", String((result.skipped || []).length));
    return res.send(result.buffer);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}


export async function bulkImages(req, res) {
  try {
    return ok(res, "Imágenes masivas procesadas exitosamente.", await bulkAssignProductImages(req.files || []));
  } catch (error) {
    console.error("Error en imágenes masivas:", error);
    return fail(res, error.message, 500);
  }
}


export async function getVisualIndex(req, res) {
  try {
    return ok(res, "Índice visual cargado exitosamente.", await listProductVisualIndex(req.query || {}));
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function saveVisualIndex(req, res) {
  try {
    return ok(res, "Índice visual actualizado exitosamente.", await upsertProductVisualIndex(req.body?.items || []));
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function dirtyVisualIndex(req, res) {
  try {
    return ok(res, "Índice visual marcado para recalcular.", await markProductVisualIndexDirty(req.params.id));
  } catch (error) {
    return fail(res, error.message, 500);
  }
}
