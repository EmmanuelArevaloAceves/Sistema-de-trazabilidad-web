import { Router } from 'express';
import { config, subscribe, unsubscribe, snapshot, scanNow, diagnostics, testPush, setFactoryWeeklyGoal } from '../controllers/pwaNotificationController.js';

const router = Router();
router.get('/config', config);
router.post('/subscribe', subscribe);
router.post('/unsubscribe', unsubscribe);
router.get('/snapshot', snapshot);
router.post('/scan-now', scanNow);
router.get('/diagnostics', diagnostics);
router.post('/test', testPush);
router.post('/factory-weekly-goal', setFactoryWeeklyGoal);

export default router;
