import { query, execute } from "../db.js";

function num(v) { return Number(v || 0); }
function toSqlDate(v) { return v ? String(v).slice(0, 10) : null; }
function toSqlDateTime(v) { return v ? String(v).replace('T', ' ').slice(0, 19) : null; }
function bool(v) { return v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true' ? 1 : 0; }
function nowSql(){ return new Date().toISOString().replace('T',' ').slice(0,19); }
function clamp(n, min, max){ return Math.max(min, Math.min(max, Number(n || min))); }
function pad(n){ return String(n).padStart(2,'0'); }
function ymd(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function startDt(d){ return `${d} 00:00:00`; }
function endDt(d){ return `${d} 23:59:59`; }
function addDays(date, days){ const d = new Date(date.getFullYear(), date.getMonth(), date.getDate()); d.setDate(d.getDate()+Number(days||0)); return d; }
function daysInMonth(y,m){ return new Date(y, m+1, 0).getDate(); }
function dateForDay(y,m,day){ return new Date(y, m, Math.min(clamp(day,1,31), daysInMonth(y,m))); }
function parseDate(v){
  if(!v) return null;
  if(v instanceof Date && !Number.isNaN(v.getTime())) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const s = String(v).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y,m,d] = s.split('-').map(Number);
  return new Date(y, (m||1)-1, d||1);
}
function dateKey(v){
  const d = parseDate(v);
  return d ? ymd(d) : '';
}
function todayDate(){ const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); }
function asPercent(v){ const n = Number(v || 0); return n > 1 ? n / 100 : n; }

function normalizeAccountFields(input = {}) {
  const cutoffFromPeriod = input.current_period_end ? Number(String(input.current_period_end).slice(8,10)) : null;
  const fields = {
    name: String(input.name || '').trim(),
    account_holder: input.account_holder || null,
    is_active: input.is_active == null ? 1 : bool(input.is_active),
    bank_name: input.bank_name || null,
    logo_url: input.logo_url || null,
    render_image_url: input.render_image_url || null,
    card_image_url: input.card_image_url || null,
    card_brand: input.card_brand || null,
    card_last4: input.card_last4 || null,
    account_number: input.account_number || null,
    clabe: input.clabe || null,
    account_reference: input.account_reference || null,
    is_credit: bool(input.is_credit),
    credit_limit: num(input.credit_limit),
    current_period_start: toSqlDate(input.current_period_start),
    current_period_end: toSqlDate(input.current_period_end),
    payment_due_date: toSqlDate(input.payment_due_date),
    cutoff_day: input.cutoff_day ? clamp(input.cutoff_day,1,31) : (cutoffFromPeriod || 15),
    payment_grace_days: input.payment_grace_days ? clamp(input.payment_grace_days,1,60) : 20,
    minimum_payment_rate: input.minimum_payment_rate != null && input.minimum_payment_rate !== '' ? num(input.minimum_payment_rate) : 5,
    minimum_payment_fixed: input.minimum_payment_fixed != null && input.minimum_payment_fixed !== '' ? num(input.minimum_payment_fixed) : 0,
    finance_notes: input.finance_notes || null,
    billing_profile_id: input.billing_profile_id ? Number(input.billing_profile_id) : null
  };
  if (!fields.name) throw new Error('El nombre de la cuenta es obligatorio.');
  if (!fields.is_credit) {
    fields.credit_limit = 0;
    fields.payment_due_date = null;
    fields.cutoff_day = null;
    fields.payment_grace_days = null;
    fields.minimum_payment_rate = 0;
    fields.minimum_payment_fixed = 0;
  }
  return fields;
}

function accountCycleConfig(account = {}) {
  let cutoffDay = account.cutoff_day ? Number(account.cutoff_day) : null;
  if (!cutoffDay && account.current_period_end) cutoffDay = Number(String(account.current_period_end).slice(8,10));
  if (!cutoffDay) cutoffDay = 15;
  let graceDays = account.payment_grace_days ? Number(account.payment_grace_days) : null;
  if (!graceDays && account.current_period_end && account.payment_due_date) {
    const a = parseDate(account.current_period_end);
    const b = parseDate(account.payment_due_date);
    if (a && b) graceDays = Math.max(1, Math.round((b - a) / 86400000));
  }
  if (!graceDays) graceDays = 20;
  return {
    cutoffDay: clamp(cutoffDay,1,31),
    graceDays: clamp(graceDays,1,60),
    minimumRate: asPercent(account.minimum_payment_rate || 5),
    minimumFixed: num(account.minimum_payment_fixed || 0)
  };
}

function cycleForCutoff(account, cutoffDate) {
  const cfg = accountCycleConfig(account);
  const prevCutoff = dateForDay(cutoffDate.getFullYear(), cutoffDate.getMonth()-1, cfg.cutoffDay);
  const cycleStart = addDays(prevCutoff, 1);
  const cycleEnd = dateForDay(cutoffDate.getFullYear(), cutoffDate.getMonth(), cfg.cutoffDay);
  const dueDate = addDays(cycleEnd, cfg.graceDays);
  return { cycle_start: ymd(cycleStart), cycle_end: ymd(cycleEnd), cutoff_date: ymd(cycleEnd), payment_due_date: ymd(dueDate) };
}

function buildCycles(account, monthsBack = 12, monthsForward = 2) {
  if (!Number(account.is_credit)) return [];
  const cfg = accountCycleConfig(account);
  const base = todayDate();
  const cycles = [];
  for (let i = -monthsBack; i <= monthsForward; i++) {
    const cutoff = dateForDay(base.getFullYear(), base.getMonth()+i, cfg.cutoffDay);
    cycles.push(cycleForCutoff(account, cutoff));
  }
  return cycles.sort((a,b)=>a.cycle_start.localeCompare(b.cycle_start));
}

async function sumExpenses(accountId, start, end) {
  const rows = await query(`SELECT COALESCE(SUM(amount),0) total FROM payment_account_expenses WHERE payment_account_id=:accountId AND expense_date BETWEEN :start AND :end`, { accountId, start: startDt(start), end: endDt(end) });
  return num(rows?.[0]?.total);
}

async function sumPayments(accountId, start, end) {
  const rows = await query(`SELECT COALESCE(SUM(amount),0) total FROM payment_account_payments WHERE payment_account_id=:accountId AND payment_date BETWEEN :start AND :end`, { accountId, start: startDt(start), end: endDt(end) });
  return num(rows?.[0]?.total);
}

async function getFixedExpenses(accountId) {
  return await query(`SELECT * FROM payment_account_fixed_expenses WHERE payment_account_id=:accountId AND active=1 ORDER BY day_of_month IS NULL, day_of_month, name`, { accountId });
}

function fixedExpenseBelongsToCycle(fixedExpense, cycle) {
  if (!fixedExpense?.active) return false;
  const day = fixedExpense.day_of_month ? Number(fixedExpense.day_of_month) : 1;
  const start = parseDate(cycle.cycle_start);
  const end = parseDate(cycle.cycle_end);
  if (!start || !end) return true;
  const charge = dateForDay(end.getFullYear(), end.getMonth(), day);
  return charge >= start && charge <= end;
}

function fixedTotalForCycle(fixedExpenses, cycle) {
  return fixedExpenses.filter(f => fixedExpenseBelongsToCycle(f, cycle)).reduce((s,f)=>s+num(f.amount),0);
}

async function getCycleAdjustments(accountId) {
  return await query(`SELECT *, DATE_FORMAT(cycle_cutoff_date, '%Y-%m-%d') AS cycle_cutoff_date, DATE_FORMAT(adjustment_date, '%Y-%m-%d %H:%i:%s') AS adjustment_date FROM payment_account_cycle_adjustments WHERE payment_account_id=:accountId ORDER BY cycle_cutoff_date DESC, id DESC`, { accountId });
}

function adjustmentsForCycle(adjustments = [], cycle = {}) {
  const cycleKey = dateKey(cycle.cutoff_date);
  return adjustments.filter(a => dateKey(a.cycle_cutoff_date) === cycleKey);
}

function adjustmentStatementTotal(adjustments = [], cycle = {}) {
  return adjustmentsForCycle(adjustments, cycle)
    .filter(a => Number(a.affects_statement_balance) === 1)
    .reduce((s,a)=>s+num(a.amount),0);
}

function adjustmentCurrentTotal(adjustments = [], cycle = {}) {
  return adjustmentsForCycle(adjustments, cycle)
    .filter(a => Number(a.affects_current_balance) === 1)
    .reduce((s,a)=>s+num(a.amount),0);
}

function normalizeAdjustmentFields(input = {}) {
  const fields = {
    payment_account_id: Number(input.payment_account_id),
    cycle_cutoff_date: toSqlDate(input.cycle_cutoff_date),
    adjustment_date: toSqlDateTime(input.adjustment_date) || nowSql(),
    name: String(input.name || 'Ajuste de corte').trim(),
    description: input.description || null,
    amount: num(input.amount),
    affects_statement_balance: input.affects_statement_balance == null ? 1 : bool(input.affects_statement_balance),
    affects_current_balance: input.affects_current_balance == null ? 0 : bool(input.affects_current_balance),
    adjustment_type: input.adjustment_type || 'statement_only'
  };
  if (!fields.payment_account_id) throw new Error('payment_account_id requerido.');
  if (!fields.cycle_cutoff_date) throw new Error('La fecha de corte del ajuste es obligatoria.');
  if (!fields.name) throw new Error('Nombre del ajuste requerido.');
  if (!Number.isFinite(fields.amount) || fields.amount === 0) throw new Error('El monto del ajuste debe ser diferente de cero.');
  return fields;
}


async function computeCreditSimulation(account) {
  if (!Number(account.is_credit)) {
    const start = account.current_period_start ? String(account.current_period_start).slice(0,10) : null;
    const end = account.current_period_end ? String(account.current_period_end).slice(0,10) : null;

    const expenseFilters = ['payment_account_id = :accountId'];
    const expenseParams = { accountId: account.id };
    if (start) { expenseFilters.push('expense_date >= :start'); expenseParams.start = startDt(start); }
    if (end) { expenseFilters.push('expense_date <= :end'); expenseParams.end = endDt(end); }

    const paymentFilters = ['payment_account_id = :accountId'];
    const paymentParams = { accountId: account.id };
    if (start) { paymentFilters.push('payment_date >= :start'); paymentParams.start = startDt(start); }
    if (end) { paymentFilters.push('payment_date <= :end'); paymentParams.end = endDt(end); }

    const variableRows = await query(`SELECT COALESCE(SUM(amount),0) total FROM payment_account_expenses WHERE ${expenseFilters.join(' AND ')}`, expenseParams);
    const fixedRows = await query(`SELECT COALESCE(SUM(amount),0) total FROM payment_account_fixed_expenses WHERE payment_account_id=:accountId AND active=1`, { accountId: account.id });
    const paymentRows = await query(`SELECT COALESCE(SUM(amount),0) total FROM payment_account_payments WHERE ${paymentFilters.join(' AND ')}`, paymentParams);

    const variable_total = num(variableRows?.[0]?.total);
    const fixed_total = num(fixedRows?.[0]?.total);
    const payments_total = num(paymentRows?.[0]?.total);
    const total_spent = variable_total + fixed_total;
    const debit_balance = Number((payments_total - total_spent).toFixed(2));

    return {
      cycles: [],
      current_cycle: null,
      last_statement_cycle: null,
      next_cycle: null,
      variable_total,
      fixed_total,
      payments_total,
      total_spent,
      debit_balance,
      current_balance: debit_balance,
      current_debt: debit_balance,
      statement_balance: 0,
      minimum_payment: 0,
      no_interest_payment: 0,
      no_interest_remaining: 0,
      unbilled_purchases: 0,
      available_credit: debit_balance,
      debit_status: debit_balance >= 0 ? 'positive' : 'negative'
    };
  }

  const today = todayDate();
  const todaySql = ymd(today);
  const cycles = buildCycles(account, 12, 2);
  const fixedExpenses = await getFixedExpenses(account.id);
  const cycleAdjustments = await getCycleAdjustments(account.id);
  let previousCarry = 0;
  const computed = [];
  for (const cycle of cycles) {
    const purchases = await sumExpenses(account.id, cycle.cycle_start, cycle.cycle_end);
    const fixed = fixedTotalForCycle(fixedExpenses, cycle);
    const paymentsBeforeCutoff = await sumPayments(account.id, cycle.cycle_start, cycle.cycle_end);
    const statementAdjustment = adjustmentStatementTotal(cycleAdjustments, cycle);
    const currentAdjustment = adjustmentCurrentTotal(cycleAdjustments, cycle);
    const rawStatement = previousCarry + purchases + fixed + statementAdjustment - paymentsBeforeCutoff;
    const statementBalance = Math.max(0, rawStatement);
    const paymentsAfterCutoff = await sumPayments(account.id, ymd(addDays(parseDate(cycle.cycle_end), 1)), cycle.payment_due_date);
    const paidTotal = paymentsBeforeCutoff + paymentsAfterCutoff;
    const noInterestRemaining = Math.max(0, statementBalance - paymentsAfterCutoff);
    const minimumPayment = Math.min(statementBalance, Math.max(num(account.minimum_payment_fixed || 0), statementBalance * asPercent(account.minimum_payment_rate || 5)));
    let status = 'open';
    if (cycle.cycle_end < todaySql) status = noInterestRemaining <= 0 ? 'paid' : (cycle.payment_due_date < todaySql ? 'overdue' : 'cut');
    previousCarry = noInterestRemaining;
    computed.push({
      ...cycle,
      previous_balance: Number((rawStatement - purchases - fixed + paymentsBeforeCutoff).toFixed(2)),
      purchases_total: Number(purchases.toFixed(2)),
      fixed_expenses_total: Number(fixed.toFixed(2)),
      payments_before_cutoff: Number(paymentsBeforeCutoff.toFixed(2)),
      payments_after_cutoff: Number(paymentsAfterCutoff.toFixed(2)),
      payments_total: Number(paidTotal.toFixed(2)),
      statement_adjustments_total: Number(statementAdjustment.toFixed(2)),
      current_adjustments_total: Number(currentAdjustment.toFixed(2)),
      statement_balance: Number(statementBalance.toFixed(2)),
      minimum_payment: Number(minimumPayment.toFixed(2)),
      no_interest_payment: Number(statementBalance.toFixed(2)),
      no_interest_remaining: Number(noInterestRemaining.toFixed(2)),
      status
    });
  }
  const currentCycle = computed.find(c => c.cycle_start <= todaySql && c.cycle_end >= todaySql) || computed.find(c => c.cycle_end >= todaySql) || computed[computed.length-1];
  const lastStatementCycle = [...computed].reverse().find(c => c.cycle_end < todaySql) || null;
  const nextCycle = computed.find(c => c.cycle_start > todaySql) || null;
  const statementRemaining = lastStatementCycle ? num(lastStatementCycle.no_interest_remaining) : 0;
  const unbilledPurchases = currentCycle ? num(currentCycle.purchases_total) + num(currentCycle.fixed_expenses_total) - num(currentCycle.payments_before_cutoff) : 0;

  // V428:
  // El saldo actual de una tarjeta de crédito debe salir del libro completo de movimientos:
  // gastos/fijos acumulados hasta hoy - pagos acumulados hasta hoy.
  // Antes se calculaba como último corte pendiente + compras no facturadas del ciclo actual.
  // Eso podía dejar fuera importaciones directas de meses anteriores cuando el historial sí existía,
  // pero el arrastre de ciclos no se reflejaba en la tarjeta visible.
  const ledgerCycles = computed.filter(c => c.cycle_start <= todaySql);
  const ledgerRawDebt = ledgerCycles.reduce((sum, c) => {
    return sum + num(c.purchases_total) + num(c.fixed_expenses_total) + num(c.current_adjustments_total) - num(c.payments_before_cutoff);
  }, 0);
  const ledgerBalance = Number(Math.max(0, ledgerRawDebt).toFixed(2));
  const projectedCycleDebt = Math.max(0, statementRemaining + unbilledPurchases);
  const currentDebt = ledgerBalance;
  const available = Math.max(0, num(account.credit_limit) - currentDebt);
  return {
    cycles: computed,
    current_cycle: currentCycle,
    last_statement_cycle: lastStatementCycle,
    next_cycle: nextCycle,
    variable_total: currentCycle ? num(currentCycle.purchases_total) : 0,
    fixed_total: currentCycle ? num(currentCycle.fixed_expenses_total) : 0,
    payments_total: currentCycle ? num(currentCycle.payments_total) : 0,
    total_spent: currentCycle ? num(currentCycle.purchases_total) + num(currentCycle.fixed_expenses_total) : 0,
    statement_balance: lastStatementCycle ? num(lastStatementCycle.statement_balance) : 0,
    minimum_payment: lastStatementCycle ? num(lastStatementCycle.minimum_payment) : 0,
    no_interest_payment: lastStatementCycle ? num(lastStatementCycle.no_interest_payment) : 0,
    no_interest_remaining: statementRemaining,
    unbilled_purchases: Math.max(0, unbilledPurchases),
    current_debt: Number(currentDebt.toFixed(2)),
    current_balance: Number(currentDebt.toFixed(2)),
    ledger_balance: Number(ledgerBalance.toFixed(2)),
    projected_cycle_debt: Number(projectedCycleDebt.toFixed(2)),
    available_credit: Number(available.toFixed(2)),
    next_cutoff_date: currentCycle?.cutoff_date || null,
    last_cutoff_date: lastStatementCycle?.cutoff_date || null,
    last_statement_cutoff_date: lastStatementCycle?.cutoff_date || null,
    payment_due_date_real: lastStatementCycle?.payment_due_date || currentCycle?.payment_due_date || null,
    statement_adjustments_total: lastStatementCycle ? num(lastStatementCycle.statement_adjustments_total) : 0,
    current_adjustments_total: ledgerCycles.reduce((s,c)=>s+num(c.current_adjustments_total),0),
    credit_status: lastStatementCycle?.status || 'open'
  };
}

function mergeSummary(account, simulation) {
  const safeCycles = simulation.cycles || [];
  return {
    ...account,
    variable_total: simulation.variable_total,
    fixed_total: simulation.fixed_total,
    payments_total: simulation.payments_total,
    total_spent: simulation.total_spent,
    current_debt: simulation.current_debt,
    current_balance: simulation.current_balance ?? simulation.current_debt,
    debit_balance: simulation.debit_balance ?? null,
    ledger_balance: simulation.ledger_balance ?? null,
    projected_cycle_debt: simulation.projected_cycle_debt ?? null,
    available_credit: simulation.available_credit,
    statement_balance: simulation.statement_balance || 0,
    minimum_payment: simulation.minimum_payment || 0,
    no_interest_payment: simulation.no_interest_payment || 0,
    no_interest_remaining: simulation.no_interest_remaining || 0,
    unbilled_purchases: simulation.unbilled_purchases || 0,
    next_cutoff_date: simulation.next_cutoff_date || null,
    payment_due_date_real: simulation.payment_due_date_real || null,
    credit_status: simulation.credit_status || null,
    debit_status: simulation.debit_status || null,
    current_cycle_start: simulation.current_cycle?.cycle_start || account.current_period_start,
    current_cycle_end: simulation.current_cycle?.cycle_end || account.current_period_end,
    current_cycle_due_date: simulation.current_cycle?.payment_due_date || account.payment_due_date,
    last_cycle_status: simulation.last_statement_cycle?.status || null,
    statement_adjustments_total: simulation.statement_adjustments_total || 0,
    current_adjustments_total: simulation.current_adjustments_total || 0,
    cycles_preview: safeCycles.slice(-5)
  };
}

export async function listFinanceAccounts() {
  const accounts = await query(`SELECT * FROM payment_accounts ORDER BY name`);
  const out = [];
  for (const account of accounts) {
    const simulation = await computeCreditSimulation(account);
    out.push(mergeSummary(account, simulation));
  }
  return out;
}

export async function getFinanceAccount(id) {
  const rows = await query(`SELECT * FROM payment_accounts WHERE id=:id`, { id: Number(id) });
  if (!rows[0]) throw new Error('Cuenta no encontrada.');
  const expenses = await query(`
    SELECT e.*, dest.name AS transfer_to_account_name, dest.card_last4 AS transfer_to_account_last4
    FROM payment_account_expenses e
    LEFT JOIN payment_accounts dest ON dest.id = e.transfer_to_payment_account_id
    WHERE e.payment_account_id=:id
    ORDER BY e.expense_date DESC, e.id DESC
  `, { id: Number(id) });
  const fixedExpenses = await query(`SELECT * FROM payment_account_fixed_expenses WHERE payment_account_id=:id ORDER BY active DESC, day_of_month IS NULL, day_of_month, name`, { id: Number(id) });
  const payments = await query(`
    SELECT p.*, src.name AS transfer_from_account_name, src.card_last4 AS transfer_from_account_last4
    FROM payment_account_payments p
    LEFT JOIN payment_account_transfers t ON t.payment_id = p.id
    LEFT JOIN payment_accounts src ON src.id = t.from_payment_account_id
    WHERE p.payment_account_id=:id
    ORDER BY p.payment_date DESC, p.id DESC
  `, { id: Number(id) });
  const adjustments = await query(`SELECT *, DATE_FORMAT(cycle_cutoff_date, '%Y-%m-%d') AS cycle_cutoff_date, DATE_FORMAT(adjustment_date, '%Y-%m-%d %H:%i:%s') AS adjustment_date FROM payment_account_cycle_adjustments WHERE payment_account_id=:id ORDER BY cycle_cutoff_date DESC, id DESC`, { id: Number(id) });
  const simulation = await computeCreditSimulation(rows[0]);
  const account = mergeSummary(rows[0], simulation);
  return { account, expenses, fixedExpenses, payments, adjustments, cycles: simulation.cycles, simulation };
}

export async function getAccountSimulation(id) {
  const rows = await query(`SELECT * FROM payment_accounts WHERE id=:id`, { id: Number(id) });
  if (!rows[0]) throw new Error('Cuenta no encontrada.');
  return await computeCreditSimulation(rows[0]);
}

export async function persistBillingCycles(id) {
  const rows = await query(`SELECT * FROM payment_accounts WHERE id=:id`, { id: Number(id) });
  if (!rows[0]) throw new Error('Cuenta no encontrada.');
  const sim = await computeCreditSimulation(rows[0]);
  for (const c of sim.cycles || []) {
    await query(`
      INSERT INTO payment_account_billing_cycles
        (payment_account_id, cycle_start, cycle_end, cutoff_date, payment_due_date, previous_balance, purchases_total, fixed_expenses_total, payments_total, statement_balance, minimum_payment, no_interest_payment, current_balance, available_credit, status, generated_at)
      VALUES
        (:payment_account_id, :cycle_start, :cycle_end, :cutoff_date, :payment_due_date, :previous_balance, :purchases_total, :fixed_expenses_total, :payments_total, :statement_balance, :minimum_payment, :no_interest_payment, :current_balance, :available_credit, :status, CURRENT_TIMESTAMP)
      ON DUPLICATE KEY UPDATE
        previous_balance=VALUES(previous_balance), purchases_total=VALUES(purchases_total), fixed_expenses_total=VALUES(fixed_expenses_total), payments_total=VALUES(payments_total), statement_balance=VALUES(statement_balance), minimum_payment=VALUES(minimum_payment), no_interest_payment=VALUES(no_interest_payment), current_balance=VALUES(current_balance), available_credit=VALUES(available_credit), status=VALUES(status), generated_at=CURRENT_TIMESTAMP
    `, {
      payment_account_id: Number(id),
      ...c,
      current_balance: c.no_interest_remaining,
      available_credit: Math.max(0, num(rows[0].credit_limit) - num(c.no_interest_remaining))
    });
  }
  return sim.cycles;
}

export async function saveFinanceAccount(input = {}, id = null) {
  const fields = normalizeAccountFields(input);
  if (id) {
    const set = Object.keys(fields).map(k => `\`${k}\` = :${k}`).join(', ');
    await query(`UPDATE payment_accounts SET ${set} WHERE id=:id`, { ...fields, id: Number(id) });
    return (await query(`SELECT * FROM payment_accounts WHERE id=:id`, { id: Number(id) }))[0];
  }
  const cols = Object.keys(fields).map(k => `\`${k}\``).join(', ');
  const vals = Object.keys(fields).map(k => `:${k}`).join(', ');
  const result = await query(`INSERT INTO payment_accounts (${cols}) VALUES (${vals})`, fields);
  return (await query(`SELECT * FROM payment_accounts WHERE id=:id`, { id: result.insertId }))[0];
}

export async function deleteFinanceAccount(id) { await execute(`DELETE FROM payment_accounts WHERE id=?`, [Number(id)]); }

export async function createCycleAdjustment(input = {}) {
  const fields = normalizeAdjustmentFields(input);
  const account = await query(`SELECT id FROM payment_accounts WHERE id=:id`, { id: fields.payment_account_id });
  if (!account[0]) throw new Error('La payment account no existe.');
  const cols = Object.keys(fields).map(k => `\`${k}\``).join(', ');
  const vals = Object.keys(fields).map(k => `:${k}`).join(', ');
  const result = await query(`INSERT INTO payment_account_cycle_adjustments (${cols}) VALUES (${vals})`, fields);
  return (await query(`SELECT * FROM payment_account_cycle_adjustments WHERE id=:id`, { id: result.insertId }))[0];
}

export async function updateCycleAdjustment(id, input = {}) {
  const rows = await query(`SELECT * FROM payment_account_cycle_adjustments WHERE id=:id`, { id: Number(id) });
  if (!rows[0]) throw new Error('Ajuste de corte no encontrado.');
  const fields = normalizeAdjustmentFields({ ...rows[0], ...input, payment_account_id: input.payment_account_id || rows[0].payment_account_id });
  const set = Object.keys(fields).map(k => `\`${k}\` = :${k}`).join(', ');
  await query(`UPDATE payment_account_cycle_adjustments SET ${set} WHERE id=:id`, { ...fields, id: Number(id) });
  return (await query(`SELECT * FROM payment_account_cycle_adjustments WHERE id=:id`, { id: Number(id) }))[0];
}

export async function deleteCycleAdjustment(id) {
  await execute(`DELETE FROM payment_account_cycle_adjustments WHERE id=?`, [Number(id)]);
}

export async function createExpense(input = {}) {
  const transferTo = input.transfer_to_payment_account_id ? Number(input.transfer_to_payment_account_id) : null;
  const fields = {
    payment_account_id: Number(input.payment_account_id),
    name: String(input.name || '').trim(),
    description: input.description || null,
    amount: num(input.amount),
    is_invoiced: bool(input.is_invoiced),
    expense_date: toSqlDateTime(input.expense_date) || nowSql(),
    posted_date: toSqlDate(input.expense_date) || toSqlDate(new Date().toISOString()),
    billing_cycle_id: input.billing_cycle_id ? Number(input.billing_cycle_id) : null,
    expense_type: transferTo ? 'internal_transfer_out' : (input.expense_type || 'purchase'),
    transfer_to_payment_account_id: transferTo,
    transfer_payment_id: null,
    is_internal_transfer: transferTo ? 1 : 0
  };
  if (!fields.payment_account_id) throw new Error('payment_account_id requerido.');
  if (transferTo && transferTo === fields.payment_account_id) throw new Error('La cuenta destino debe ser diferente a la cuenta origen.');
  if (!fields.name) throw new Error('Nombre del gasto requerido.');
  if (fields.amount <= 0) throw new Error('El monto del gasto debe ser mayor a cero.');
  if (transferTo) {
    const destination = await query(`SELECT id FROM payment_accounts WHERE id=:id`, { id: transferTo });
    if (!destination[0]) throw new Error('La payment account destino no existe.');
  }
  const result = await query(`
    INSERT INTO payment_account_expenses
      (payment_account_id,name,description,amount,is_invoiced,expense_date,posted_date,billing_cycle_id,expense_type,transfer_to_payment_account_id,transfer_payment_id,is_internal_transfer)
    VALUES
      (:payment_account_id,:name,:description,:amount,:is_invoiced,:expense_date,:posted_date,:billing_cycle_id,:expense_type,:transfer_to_payment_account_id,:transfer_payment_id,:is_internal_transfer)
  `, fields);
  let expense = (await query(`SELECT * FROM payment_account_expenses WHERE id=:id`, { id: result.insertId }))[0];
  if (transferTo) {
    const paymentFields = {
      payment_account_id: transferTo,
      billing_cycle_id: null,
      name: `Transferencia desde cuenta #${fields.payment_account_id}: ${fields.name}`,
      description: fields.description || `Entrada interna generada desde gasto #${result.insertId}`,
      amount: fields.amount,
      payment_date: fields.expense_date,
      payment_method: 'transferencia interna',
      payment_kind: 'internal_transfer_in'
    };
    const paymentResult = await query(`
      INSERT INTO payment_account_payments
        (payment_account_id,billing_cycle_id,name,description,amount,payment_date,payment_method,payment_kind)
      VALUES
        (:payment_account_id,:billing_cycle_id,:name,:description,:amount,:payment_date,:payment_method,:payment_kind)
    `, paymentFields);
    await query(`UPDATE payment_account_expenses SET transfer_payment_id=:paymentId WHERE id=:expenseId`, { paymentId: paymentResult.insertId, expenseId: result.insertId });
    await query(`
      INSERT INTO payment_account_transfers
        (from_payment_account_id,to_payment_account_id,expense_id,payment_id,amount,transfer_date,description)
      VALUES
        (:from_payment_account_id,:to_payment_account_id,:expense_id,:payment_id,:amount,:transfer_date,:description)
    `, {
      from_payment_account_id: fields.payment_account_id,
      to_payment_account_id: transferTo,
      expense_id: result.insertId,
      payment_id: paymentResult.insertId,
      amount: fields.amount,
      transfer_date: fields.expense_date,
      description: fields.description
    });
    expense = (await query(`SELECT * FROM payment_account_expenses WHERE id=:id`, { id: result.insertId }))[0];
  }
  return expense;
}

export async function updateExpense(id, input = {}) {
  const currentRows = await query(`SELECT * FROM payment_account_expenses WHERE id=:id`, { id: Number(id) });
  const current = currentRows[0];
  if (!current) throw new Error('Gasto no encontrado.');
  if (Number(current.is_internal_transfer)) throw new Error('Las transferencias internas se corrigen borrando y creando de nuevo el movimiento para mantener ambas cuentas cuadradas.');
  const fields = {
    name: String(input.name || '').trim(),
    description: input.description || null,
    amount: num(input.amount),
    is_invoiced: bool(input.is_invoiced),
    expense_date: toSqlDateTime(input.expense_date) || nowSql(),
    posted_date: toSqlDate(input.expense_date) || toSqlDate(new Date().toISOString()),
    expense_type: input.expense_type || 'purchase'
  };
  if (!fields.name) throw new Error('Nombre del gasto requerido.');
  await query(`UPDATE payment_account_expenses SET name=:name, description=:description, amount=:amount, is_invoiced=:is_invoiced, expense_date=:expense_date, posted_date=:posted_date, expense_type=:expense_type WHERE id=:id`, { ...fields, id: Number(id) });
  return (await query(`SELECT * FROM payment_account_expenses WHERE id=:id`, { id: Number(id) }))[0];
}

export async function deleteExpense(id) {
  const rows = await query(`SELECT transfer_payment_id FROM payment_account_expenses WHERE id=:id`, { id: Number(id) });
  const linkedPaymentId = rows?.[0]?.transfer_payment_id ? Number(rows[0].transfer_payment_id) : null;
  await execute(`DELETE FROM payment_account_transfers WHERE expense_id=?`, [Number(id)]);
  await execute(`DELETE FROM payment_account_expenses WHERE id=?`, [Number(id)]);
  if (linkedPaymentId) await execute(`DELETE FROM payment_account_payments WHERE id=?`, [linkedPaymentId]);
}

export async function createFixedExpense(input = {}) {
  const fields = {
    payment_account_id: Number(input.payment_account_id),
    name: String(input.name || '').trim(),
    description: input.description || null,
    amount: num(input.amount),
    is_invoiced: bool(input.is_invoiced),
    day_of_month: input.day_of_month ? clamp(input.day_of_month,1,31) : null,
    active: input.active == null ? 1 : bool(input.active),
    starts_on: toSqlDate(input.starts_on) || null,
    ends_on: toSqlDate(input.ends_on) || null
  };
  if (!fields.payment_account_id) throw new Error('payment_account_id requerido.');
  if (!fields.name) throw new Error('Nombre del gasto fijo requerido.');
  if (fields.amount <= 0) throw new Error('El monto del gasto fijo debe ser mayor a cero.');
  const result = await query(`INSERT INTO payment_account_fixed_expenses (payment_account_id,name,description,amount,is_invoiced,day_of_month,active,starts_on,ends_on) VALUES (:payment_account_id,:name,:description,:amount,:is_invoiced,:day_of_month,:active,:starts_on,:ends_on)`, fields);
  return (await query(`SELECT * FROM payment_account_fixed_expenses WHERE id=:id`, { id: result.insertId }))[0];
}

export async function updateFixedExpense(id, input = {}) {
  const fields = {
    name: String(input.name || '').trim(),
    description: input.description || null,
    amount: num(input.amount),
    is_invoiced: bool(input.is_invoiced),
    day_of_month: input.day_of_month ? clamp(input.day_of_month,1,31) : null,
    active: input.active == null ? 1 : bool(input.active),
    starts_on: toSqlDate(input.starts_on) || null,
    ends_on: toSqlDate(input.ends_on) || null
  };
  if (!fields.name) throw new Error('Nombre del gasto fijo requerido.');
  await query(`UPDATE payment_account_fixed_expenses SET name=:name,description=:description,amount=:amount,is_invoiced=:is_invoiced,day_of_month=:day_of_month,active=:active,starts_on=:starts_on,ends_on=:ends_on WHERE id=:id`, { ...fields, id: Number(id) });
  return (await query(`SELECT * FROM payment_account_fixed_expenses WHERE id=:id`, { id: Number(id) }))[0];
}

export async function deleteFixedExpense(id) { await execute(`DELETE FROM payment_account_fixed_expenses WHERE id=?`, [Number(id)]); }

export async function createPayment(input = {}) {
  const fields = {
    payment_account_id: Number(input.payment_account_id),
    billing_cycle_id: input.billing_cycle_id ? Number(input.billing_cycle_id) : null,
    name: String(input.name || 'Pago a tarjeta').trim(),
    description: input.description || null,
    amount: num(input.amount),
    payment_date: toSqlDateTime(input.payment_date) || nowSql(),
    payment_method: input.payment_method || null,
    payment_kind: input.payment_kind || 'ordinary'
  };
  if (!fields.payment_account_id) throw new Error('payment_account_id requerido.');
  if (fields.amount <= 0) throw new Error('Monto del pago requerido.');
  const result = await query(`INSERT INTO payment_account_payments (payment_account_id,billing_cycle_id,name,description,amount,payment_date,payment_method,payment_kind) VALUES (:payment_account_id,:billing_cycle_id,:name,:description,:amount,:payment_date,:payment_method,:payment_kind)`, fields);
  return (await query(`SELECT * FROM payment_account_payments WHERE id=:id`, { id: result.insertId }))[0];
}

export async function updatePayment(id, input = {}) {
  const fields = {
    name: String(input.name || 'Pago a tarjeta').trim(),
    description: input.description || null,
    amount: num(input.amount),
    payment_date: toSqlDateTime(input.payment_date) || nowSql(),
    payment_method: input.payment_method || null,
    payment_kind: input.payment_kind || 'ordinary'
  };
  if (fields.amount <= 0) throw new Error('Monto del pago requerido.');
  await query(`UPDATE payment_account_payments SET name=:name,description=:description,amount=:amount,payment_date=:payment_date,payment_method=:payment_method,payment_kind=:payment_kind WHERE id=:id`, { ...fields, id: Number(id) });
  return (await query(`SELECT * FROM payment_account_payments WHERE id=:id`, { id: Number(id) }))[0];
}

export async function deletePayment(id) { await execute(`DELETE FROM payment_account_transfers WHERE payment_id=?`, [Number(id)]); await execute(`DELETE FROM payment_account_payments WHERE id=?`, [Number(id)]); }
