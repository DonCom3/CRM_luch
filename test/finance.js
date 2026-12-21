'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const start = server.indexOf('function calculateDealProfit(');
assert.notEqual(start, -1, 'расчёт прибыли вынесен в отдельную чистую функцию');
const end = server.indexOf('\nfunction dealFinancials(', start);
assert.notEqual(end, -1, 'функция расчёта имеет явную границу');
const source = server.slice(start, end);
const sandbox = {};
vm.runInNewContext(source + '\nglobalThis.calculateDealProfit = calculateDealProfit;', sandbox);
const calc = sandbox.calculateDealProfit;

const supplyStart = server.indexOf('function calculateSupplyCost(');
assert.notEqual(supplyStart, -1, 'расчёт снабжения вынесен в чистую функцию');
const supplyEnd = server.indexOf('\nfunction dealFinancials(', supplyStart);
assert.notEqual(supplyEnd, -1, 'расчёт снабжения имеет явную границу');
const supplySandbox = {};
vm.runInNewContext(server.slice(supplyStart, supplyEnd)
  + '\nglobalThis.calculateSupplyCost = calculateSupplyCost;', supplySandbox);
const supplyCalc = supplySandbox.calculateSupplyCost;
const supplyResult = supplyCalc({
  budgetItems: [
    { id: 1, qty: 10, limit_price: 100 },
    { id: 2, qty: 5, limit_price: 30 }
  ],
  requests: [
    { id: 10, status: 'invoice_pending', selected_offer_id: 7,
      items: [
        { id: 101, budget_item_id: 1, qty: 10, limit_price: 100 },
        { id: 102, qty: 2, limit_price: 50 }
      ],
      selected_offer: { id: 7, delivery_cost: 50, items: [
        { request_item_id: 101, qty: 10, price: 80 }
      ] } },
    { id: 11, status: 'pending', items: [
      { id: 103, budget_item_id: null, qty: 2, limit_price: 200 }
    ] },
    { id: 12, status: 'draft', items: [
      { id: 104, qty: 100, limit_price: 999 }
    ] },
    { id: 13, status: 'rejected', items: [
      { id: 105, qty: 100, limit_price: 999 }
    ] }
  ]
});
assert.equal(supplyResult.selected_offers, 850,
  'выбранный счёт учитывается ещё на этапе invoice_pending вместе с доставкой');
assert.equal(supplyResult.request_estimates, 500,
  'активные заявки без выбранного поставщика учитываются по сметной цене');
assert.equal(supplyResult.unrequested_budget, 150,
  'позиции сметы без активной заявки включаются в план');
assert.equal(supplyResult.total, 1500,
  'снабжение считает выбранные счета и сметные остатки без дублей');
assert.match(server, /status IN \(\$\{activeStatuses\.map\(\(\) => '\?'\)\.join\(','\)\}\)/,
  'финансовый расчёт загружает активные статусы снабжения');
assert.match(server, /supplyCost: supply\.total/,
  'снабжение передаётся в расчёт планируемой прибыли');


/* Regression: a request created from a manually entered budget may have lost
   budget_item_id in older records. Exact name+unit matching must prevent
   adding the same budget line once as a request and again as leftover budget. */
const noIdDuplicate = supplyCalc({
  budgetItems: [{ id: 501, name: 'Кабель огнестойкий КПСнг(А)-FRLS', qty: 1000, unit: 'м', limit_price: 811.97183 }],
  requests: [{ id: 502, status: 'pending', items: [
    { id: 503, budget_item_id: null, name: 'Кабель огнестойкий КПСнг(А)-FRLS', qty: 1000, unit: 'м', limit_price: 811.97183 }
  ] }]
});
assert.equal(noIdDuplicate.total, 811971.83,
  'сметная позиция и её заявка не суммируются повторно при отсутствующем budget_item_id');

const selectedOfferNoIdDuplicate = supplyCalc({
  budgetItems: [{ id: 601, name: 'Кабель огнестойкий КПСнг(А)-FRLS', qty: 1000, unit: 'м', limit_price: 811.97183 }],
  requests: [{ id: 602, status: 'invoice_pending', selected_offer_id: 603, items: [
    { id: 604, budget_item_id: null, name: 'Кабель огнестойкий КПСнг(А)-FRLS', qty: 1000, unit: 'м', limit_price: 811.97183 }
  ], selected_offer: { id: 603, delivery_cost: 0, items: [
    { request_item_id: 604, name: 'Кабель огнестойкий КПСнг(А)-FRLS', qty: 1000, unit: 'м', price: 428.02817 }
  ] } }]
});
assert.equal(selectedOfferNoIdDuplicate.total, 428028.17,
  'выбранное предложение заменяет сметную цену той же позиции, а не прибавляется к ней');

const result = calc({
  contractAmount: 1000000, contractDate: '2026-12-01', stage: 'work', supplyCost: 200000,
  costItems: [
    { category: 'installation', status: 'approved', planned_amount: 150000 },
    { category: 'commissioning', status: 'approved', planned_amount: 50000 },
    { category: 'cash_out', status: 'approved', planned_amount: 20000 },
    { category: 'cash_out', status: 'pending', planned_amount: 10000 },
    { category: 'cash_out', status: 'rejected', planned_amount: 9000 },
    { category: 'other', status: 'approved', planned_amount: 5000 }
  ]
});
assert.equal(result.ready, true);
assert.equal(result.equipment, 200000);
assert.equal(result.installation, 150000);
assert.equal(result.commissioning, 50000);
assert.equal(result.cash_out, 20000);
assert.equal(result.other, 5000);
assert.equal(result.pending_cash_out, 10000);
assert.equal(result.total_expenses, 425000);
assert.equal(result.planned_profit, 575000);
assert.equal(result.forecast_profit, 575000);
assert.ok(Math.abs(result.margin_percent - 57.5) < 1e-9);
assert.ok(Math.abs(result.planned_margin_percent - 57.5) < 1e-9);


const planVsForecast = calc({
  contractAmount: 1150000, contractDate: '2026-12-01', stage: 'work',
  budgetCost: 811971.83, supplyCost: 620000, costItems: []
});
assert.ok(Math.abs(planVsForecast.planned_profit - 338028.17) < 1e-7,
  'плановая прибыль рассчитывается от ручного бюджета объекта');
assert.equal(planVsForecast.forecast_profit, 530000,
  'прогнозная прибыль рассчитывается от текущей стоимости снабжения');
assert.ok(Math.abs(planVsForecast.planned_margin_percent - 29.393753913043476) < 1e-8);
assert.ok(Math.abs(planVsForecast.forecast_margin_percent - 46.0869565217) < 1e-8);
assert.equal(planVsForecast.planned_total_expenses, 811971.83);
assert.equal(planVsForecast.forecast_total_expenses, 620000);

const incomplete = calc({ contractAmount: 1000000, contractDate: '', stage: 'work', supplyCost: 0, costItems: [] });
assert.equal(incomplete.ready, false);
assert.equal(incomplete.planned_profit, null);
assert.ok(incomplete.missing.includes('дата заключения договора'));

const preContract = calc({ contractAmount: 1000000, contractDate: '2026-12-01', stage: 'proposal', supplyCost: 0, costItems: [] });
assert.equal(preContract.ready, false);
assert.equal(preContract.planned_profit, null);

assert.match(server, /function canSeeAttentionDeal\(user, deal\)[\s\S]{0,100}return canAccessDeal\(user, deal\)/,
  'сигналы доступны создателю и назначенным участникам, admin видит все');
assert.match(server, /\.filter\(d => canSeeAttentionDeal\(user, d\)\)/,
  'сигналы и аналитика ограничены владельцем объекта');
assert.match(server, /if \(user\.role !== 'admin'\) return send\(res, 403, \{ error: 'Согласовать кэш-аут может только администратор' \}\)/,
  'кэш-аут может согласовать только администратор');
assert.match(server, /category === 'cash_out' && user\.role !== 'admin' \? 'pending' : 'approved'/,
  'кэш-аут менеджера попадает в расчёт только после согласования');
assert.match(server, /kind:'cash_out_pending'[\s\S]{0,180}deal_id: deal\.id/,
  'ожидающий кэш-аут попадает в персональные сигналы внимания');

const app = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
assert.match(app, /data-signal-deal=/, 'сигнал содержит идентификатор объекта для перехода');
assert.match(app, /document\.querySelectorAll\('\[data-signal-deal\]'\)[\s\S]{0,250}dealCard\(Number\(el\.dataset\.signalDeal\)\)/,
  'клик по сигналу открывает связанную карточку объекта');

console.log('FINANCE REGRESSION TEST PASSED');

assert.match(server, /CREATE TABLE IF NOT EXISTS deal_profit_snapshots/);
assert.match(server, /payment_status='paid'/);
assert.match(server, /r\.status='paid' OR \(r\.status IN \('delivery','received'\) AND r\.paid_at IS NOT NULL\)/);
assert.match(server, /if \(cur\.stage !== 'done' && d\.stage === 'done'\)[\s\S]{0,300}Нельзя закрыть объект/);
assert.match(server, /function createActualProfitSnapshot/);
assert.match(server, /deal_profit_snapshot_history/);
assert.match(server, /Корректировать фактическую прибыль может только администратор/);
assert.match(server, /Нельзя добавлять задачи к закрытому объекту/);

assert.match(server, /r\.status='paid' OR \(r\.status IN \('delivery','received'\) AND r\.paid_at IS NOT NULL\)/, 'в факт не попадают статусы доставки без даты оплаты');
assert.match(server, /SELECT previous_adjustment,new_adjustment,reason,changed_by,changed_at FROM deal_profit_snapshot_history/);
assert.match(app, /financials\.actual_snapshot\.history/);
