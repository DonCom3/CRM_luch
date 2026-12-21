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
assert.ok(Math.abs(result.margin_percent - 57.5) < 1e-9);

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
