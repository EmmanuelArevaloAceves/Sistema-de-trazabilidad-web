import { ok, fail } from "../utils/respond.js";
import { getCashRegisterSummary, saveCashOpening, closeCashRegister, closeCashRegisterTotal, listCashClosures, listPaymentBreakdown, getCashRegisterReport, saveCashExpense, listCashExpenses, getCashClosureReport } from "../services/cashService.js";

export async function summary(_req,res){ try{return ok(res,'Caja cargada.', await getCashRegisterSummary());}catch(e){return fail(res,e.message,500);} }
export async function opening(req,res){ try{return ok(res,'Caja inicial guardada.', await saveCashOpening(req.body),201);}catch(e){return fail(res,e.message,500);} }
export async function close(req,res){ try{return ok(res,'Cierre temporal de caja guardado.', await closeCashRegister(req.body),201);}catch(e){return fail(res,e.message,500);} }
export async function closeTotal(req,res){ try{return ok(res,'Cierre total de caja guardado.', await closeCashRegisterTotal(req.body),201);}catch(e){return fail(res,e.message,500);} }
export async function history(req,res){ try{return ok(res,'Historial de cierres cargado.', await listCashClosures(req.query||{}));}catch(e){return fail(res,e.message,500);} }
export async function paymentBreakdown(_req,res){ try{return ok(res,'Desglose de pagos cargado.', await listPaymentBreakdown());}catch(e){return fail(res,e.message,500);} }
export async function createExpense(req,res){ try{return ok(res,'Gasto guardado.', await saveCashExpense(req.body),201);}catch(e){return fail(res,e.message,500);} }
export async function expenses(req,res){ try{return ok(res,'Gastos cargados.', await listCashExpenses(req.query||{}));}catch(e){return fail(res,e.message,500);} }

export async function report(req,res){ try{return ok(res,'Reporte de caja cargado.', await getCashRegisterReport(req.query||{}));}catch(e){return fail(res,e.message,500);} }

export async function closureReport(req,res){ try{return ok(res,'Reporte de cierre cargado.', await getCashClosureReport(req.params.id));}catch(e){return fail(res,e.message,500);} }
