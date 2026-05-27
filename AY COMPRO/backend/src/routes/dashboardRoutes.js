import { Router } from 'express';
import { analytics } from '../controllers/dashboardController.js';

const router = Router();

router.get('/analytics', analytics);

export default router;
