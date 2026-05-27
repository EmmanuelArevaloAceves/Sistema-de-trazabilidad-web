import { Router } from "express";
import { listCatalogs, createCatalogRow, listCategorySizeRules, createCategorySizeRule, removeCategorySizeRule, listCategoryAutoRules, createCategoryAutoRule, removeCategoryAutoRule, updateCatalogRow, deleteCatalogRow } from "../controllers/catalogController.js";

const router = Router();
router.get("/category-sizes", listCategorySizeRules);
router.post("/category-sizes", createCategorySizeRule);
router.delete("/category-sizes/:id", removeCategorySizeRule);
router.get("/category-auto", listCategoryAutoRules);
router.post("/category-auto", createCategoryAutoRule);
router.delete("/category-auto/:id", removeCategoryAutoRule);
router.get("/", listCatalogs);
router.post("/", createCatalogRow);
router.patch("/:id", updateCatalogRow);
router.delete("/:id", deleteCatalogRow);

export default router;