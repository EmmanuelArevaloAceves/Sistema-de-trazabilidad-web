import { ok, fail } from "../utils/respond.js";
import { listFinanceAccounts, getFinanceAccount, getAccountSimulation, persistBillingCycles, saveFinanceAccount, deleteFinanceAccount, createExpense, updateExpense, deleteExpense, createFixedExpense, updateFixedExpense, deleteFixedExpense, createPayment, updatePayment, deletePayment, createCycleAdjustment, updateCycleAdjustment, deleteCycleAdjustment } from "../services/financeService.js";

export async function listAccounts(_req, res) { try { return ok(res, 'Cuentas financieras.', await listFinanceAccounts()); } catch (e) { return fail(res, e.message); } }
export async function readAccount(req, res) { try { return ok(res, 'Cuenta financiera.', await getFinanceAccount(req.params.id)); } catch (e) { return fail(res, e.message); } }
export async function readSimulation(req, res) { try { return ok(res, 'Simulación real de tarjeta.', await getAccountSimulation(req.params.id)); } catch (e) { return fail(res, e.message); } }
export async function refreshCycles(req, res) { try { return ok(res, 'Ciclos de tarjeta recalculados.', await persistBillingCycles(req.params.id)); } catch (e) { return fail(res, e.message); } }
export async function createAccount(req, res) { try { return ok(res, 'Payment account creada.', await saveFinanceAccount(req.body)); } catch (e) { return fail(res, e.message); } }
export async function updateAccount(req, res) { try { return ok(res, 'Payment account actualizada.', await saveFinanceAccount(req.body, req.params.id)); } catch (e) { return fail(res, e.message); } }
export async function removeAccount(req, res) { try { await deleteFinanceAccount(req.params.id); return ok(res, 'Payment account eliminada.', true); } catch (e) { return fail(res, e.message); } }

export async function addExpense(req, res) { try { return ok(res, 'Gasto registrado.', await createExpense(req.body)); } catch (e) { return fail(res, e.message); } }
export async function editExpense(req, res) { try { return ok(res, 'Gasto actualizado.', await updateExpense(req.params.id, req.body)); } catch (e) { return fail(res, e.message); } }
export async function removeExpense(req, res) { try { await deleteExpense(req.params.id); return ok(res, 'Gasto eliminado.', true); } catch (e) { return fail(res, e.message); } }

export async function addFixedExpense(req, res) { try { return ok(res, 'Gasto fijo registrado.', await createFixedExpense(req.body)); } catch (e) { return fail(res, e.message); } }
export async function editFixedExpense(req, res) { try { return ok(res, 'Gasto fijo actualizado.', await updateFixedExpense(req.params.id, req.body)); } catch (e) { return fail(res, e.message); } }
export async function removeFixedExpense(req, res) { try { await deleteFixedExpense(req.params.id); return ok(res, 'Gasto fijo eliminado.', true); } catch (e) { return fail(res, e.message); } }

export async function addPayment(req, res) { try { return ok(res, 'Pago registrado.', await createPayment(req.body)); } catch (e) { return fail(res, e.message); } }
export async function editPayment(req, res) { try { return ok(res, 'Pago actualizado.', await updatePayment(req.params.id, req.body)); } catch (e) { return fail(res, e.message); } }
export async function removePayment(req, res) { try { await deletePayment(req.params.id); return ok(res, 'Pago eliminado.', true); } catch (e) { return fail(res, e.message); } }

export async function addCycleAdjustment(req, res) { try { return ok(res, 'Ajuste de corte registrado.', await createCycleAdjustment(req.body)); } catch (e) { return fail(res, e.message); } }
export async function editCycleAdjustment(req, res) { try { return ok(res, 'Ajuste de corte actualizado.', await updateCycleAdjustment(req.params.id, req.body)); } catch (e) { return fail(res, e.message); } }
export async function removeCycleAdjustment(req, res) { try { await deleteCycleAdjustment(req.params.id); return ok(res, 'Ajuste de corte eliminado.', true); } catch (e) { return fail(res, e.message); } }
