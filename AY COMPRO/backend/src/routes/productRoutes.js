import { Router } from "express";
import { createProduct, createProductVariations, getProducts, getProductsSummaryController, bulkPrice, bulkWholesalePrice, bulkStock, bulkClearStock, getProduct, updateProduct, globalSearch, addProductImages, deleteProductImage, updateVariation, getVisualIndex, saveVisualIndex, dirtyVisualIndex, importExcel, bulkImages, exportImagesList, exportImagesZip, bulkCategory } from "../controllers/productController.js";
import { productGalleryUpload, excelUpload, productExcelImportUpload } from "../middleware/upload.js";
import { fail } from "../utils/respond.js";

const router = Router();

function handleUpload(middleware) {
  return (req, res, next) => {
    middleware(req, res, (error) => {
      if (error) {
        console.error("Error subiendo archivo:", error);
        return fail(res, error.message || "No se pudo subir el archivo.", 500);
      }
      return next();
    });
  };
}

router.get("/search/all", globalSearch);
router.get("/visual-index", getVisualIndex);
router.post("/visual-index", saveVisualIndex);
router.post("/:id/visual-index/dirty", dirtyVisualIndex);
router.get("/summary", getProductsSummaryController);
router.get("/bulk-images", (_req, res) => fail(res, "Este endpoint es POST y requiere sesión/token. Sube las imágenes desde el formulario, no abriendo esta URL directa.", 405));
router.post("/bulk-images", handleUpload(productGalleryUpload.array("photos", 500)), bulkImages);
router.post("/import-excel", productExcelImportUpload.fields([{ name: "excel", maxCount: 1 }, { name: "photos", maxCount: 100 }]), importExcel);
router.post("/bulk-stock", bulkStock);
router.post("/bulk-price", bulkPrice);
router.post("/bulk-wholesale-price", bulkWholesalePrice);
router.post("/bulk-clear-stock", bulkClearStock);
router.post("/bulk-category", bulkCategory);
router.post("/export-images-list", exportImagesList);
router.post("/export-images-zip", exportImagesZip);
router.get("/", getProducts);
router.post("/", handleUpload(productGalleryUpload.array("gallery", 8)), createProduct);
router.get("/:id", getProduct);
router.patch("/:id", updateProduct);
router.post("/:id/images", handleUpload(productGalleryUpload.array("gallery", 12)), addProductImages);
router.delete("/:id/images/:imageId", deleteProductImage);
router.post("/:id/variations", createProductVariations);
router.patch("/:id/variations/:variationId", updateVariation);

export default router;
