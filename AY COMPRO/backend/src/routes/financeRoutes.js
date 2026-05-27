import { Router } from "express";
import { listAccounts, readAccount, readSimulation, refreshCycles, createAccount, updateAccount, removeAccount, addExpense, editExpense, removeExpense, addFixedExpense, editFixedExpense, removeFixedExpense, addPayment, editPayment, removePayment, addCycleAdjustment, editCycleAdjustment, removeCycleAdjustment } from "../controllers/financeController.js";
import { requireAnyPermission } from "../middleware/permissions.js";

const router = Router();
router.use(requireAnyPermission(['finanzas', 'finance', 'finance_accounts', 'finanzas_movil', 'finance_mobile']));

router.get('/accounts', listAccounts);
router.get('/accounts/:id', readAccount);
router.get('/accounts/:id/simulation', readSimulation);
router.post('/accounts/:id/refresh-cycles', refreshCycles);
router.post('/accounts', createAccount);
router.patch('/accounts/:id', updateAccount);
router.delete('/accounts/:id', removeAccount);

router.post('/expenses', addExpense);
router.patch('/expenses/:id', editExpense);
router.delete('/expenses/:id', removeExpense);

router.post('/fixed-expenses', addFixedExpense);
router.patch('/fixed-expenses/:id', editFixedExpense);
router.delete('/fixed-expenses/:id', removeFixedExpense);

router.post('/payments', addPayment);
router.patch('/payments/:id', editPayment);
router.delete('/payments/:id', removePayment);

router.post('/cycle-adjustments', addCycleAdjustment);
router.patch('/cycle-adjustments/:id', editCycleAdjustment);
router.delete('/cycle-adjustments/:id', removeCycleAdjustment);

export default router;
