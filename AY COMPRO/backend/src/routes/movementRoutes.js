import { Router } from 'express';
import { getMovements } from '../controllers/movementController.js';
const router=Router();
router.get('/', getMovements);
export default router;
