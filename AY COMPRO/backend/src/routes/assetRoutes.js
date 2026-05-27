import { Router } from "express";
import { uploadAsset } from "../controllers/assetController.js";
import { assetMemoryUpload } from "../middleware/upload.js";
import { fail } from "../utils/respond.js";

const router = Router();

router.get('/upload', (_req, res) => fail(res, 'Este endpoint es POST.', 405));
router.post('/upload', (req, res, next) => {
  assetMemoryUpload.single('file')(req, res, error => {
    if (error) return fail(res, error.message || 'No se pudo subir el archivo.', 500);
    next();
  });
}, uploadAsset);

export default router;
