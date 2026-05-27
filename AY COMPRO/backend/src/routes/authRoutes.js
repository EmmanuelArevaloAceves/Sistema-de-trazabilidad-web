import { Router } from 'express';
import { postLogin, postValidate, postRequestReset, postResetPassword } from '../controllers/authController.js';
const router=Router();
router.post('/login', postLogin);
router.post('/validate', postValidate);
router.post('/request-reset', postRequestReset);
router.post('/reset-password', postResetPassword);
export default router;
