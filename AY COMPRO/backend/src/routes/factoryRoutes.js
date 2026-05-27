import { Router } from 'express';
import {
  dashboard, search, seedDemo, lists, catalogs, inventory, inventoryMove, processInventory, processInventorySave, productSearch, designInfo, advancedMetrics, productionMove, posScanTrigger,
  saveColor, saveEva, saveCap, saveThread,
  createOrder, updateOrder, finishOrder, resendOrder, deleteOrder
} from '../controllers/factoryController.js';
import { orderPhotoUpload } from '../middleware/upload.js';

const router = Router();

const orderUpload = orderPhotoUpload.any();

router.get('/dashboard', dashboard);
router.get('/orders/lists', lists);
router.get('/orders', lists);
router.get('/catalogs', catalogs);
router.get('/inventory', inventory);
router.get('/inventory/processes', processInventory);
router.post('/inventory/processes/save', processInventorySave);
router.get('/products/search', productSearch);
router.get('/design-info', designInfo);
router.get('/metrics/advanced', advancedMetrics);
router.post('/production/move', productionMove);
router.post('/pos-scan-trigger', posScanTrigger);
router.post('/inventory/move', inventoryMove);
router.get('/search', search);
router.post('/seed-demo', seedDemo);

router.post('/colors', saveColor);
router.put('/colors/:id', (req, _res, next) => { req.body.id = req.params.id; next(); }, saveColor);
router.post('/evas', saveEva);
router.post('/threads', saveThread);
router.put('/evas/:id', (req, _res, next) => { req.body.id = req.params.id; next(); }, saveEva);
router.post('/caps', orderPhotoUpload.single('photo'), saveCap);
router.put('/caps/:id', orderPhotoUpload.single('photo'), (req, _res, next) => { req.body.id = req.params.id; next(); }, saveCap);

router.post('/orders', orderUpload, createOrder);
router.patch('/orders/:id', orderUpload, updateOrder);
router.delete('/orders/:id', deleteOrder);
router.post('/orders/:id/finish', orderPhotoUpload.single('finish_photo'), finishOrder);
router.post('/orders/:id/resend', resendOrder);
router.post('/orders/:id/reenviar', resendOrder);
router.post('/orders/:id/reopen', resendOrder);

export default router;
