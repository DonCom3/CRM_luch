'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const start = server.indexOf('function validateLead(');
const end = server.indexOf('\nfunction diffSummary(', start);
assert.notEqual(start, -1, 'валидация лида вынесена в отдельную функцию');
assert.notEqual(end, -1, 'граница функции валидации найдена');
const source = server.slice(start, end);
const sandbox = {
  str: (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '',
  num: value => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : 0; },
  SALES_STAGES: ['first_contact','contacted','needs','meeting','proposal','negotiation','won','lost'],
  SERVICES: ['Проектирование','Монтаж','ТО','Аудит','Расчёт рисков и категорий','СОУЭ','Документация для МЧС'],
  SOURCES: ['Сайт','Звонок','Рекомендация','Другое']
};
vm.runInNewContext(source + '\nglobalThis.validateLead = validateLead;', sandbox);
const validate = sandbox.validateLead;

const valid = validate({
  client_id: '14', title: 'Монтаж АПС', service: 'Монтаж',
  stage: 'first_contact', source: 'Сайт', estimated_amount: '1250000',
  address: 'Москва', area: '640', next_step: 'Позвонить заказчику'
});
assert.equal(valid.error, undefined);
assert.equal(valid.lead.client_id, 14);
assert.equal(valid.lead.stage, 'first_contact');
assert.equal(valid.lead.estimated_amount, 1250000);
assert.equal(valid.lead.area, 640);

assert.match(validate({title:'Без клиента',service:'Монтаж'}).error, /Выберите клиента/);
assert.match(validate({client_id:14,title:'Продажа',service:'Неизвестно'}).error, /Выберите услугу/);
assert.match(validate({client_id:14,title:'Продажа',service:'Монтаж',stage:'won'}).error, /отдельной командой/);
assert.match(validate({client_id:14,title:'Продажа',service:'Монтаж',stage:'lost'}).error, /причину отказа/);
const lost = validate({client_id:14,title:'Продажа',service:'Монтаж',stage:'lost',lost_reason:'Не устроила цена'});
assert.equal(lost.lead.stage, 'lost');

assert.match(server, /CREATE TABLE IF NOT EXISTS leads\([\s\S]{0,800}converted_deal_id INTEGER REFERENCES deals\(id\)/,
  'воронка продаж хранится отдельно от исполнения объектов');
assert.match(server, /const kind = \['call','meeting','comment'\]\.includes\(b\.kind\)/);
assert.match(server, /Опишите результат контакта/);
assert.match(server, /CREATE TABLE IF NOT EXISTS lead_events/,
  'переходы по этапам продаж сохраняют историю');
assert.match(server, /const leads = user\.role === 'admin' \? allLeads : allLeads\.filter\(l => l\.created_by === user\.login\)/,
  'менеджер получает только свои продажи, администратор — все');
assert.match(server, /if \(lead\.stage !== 'negotiation'\)[\s\S]{0,180}Передача в объекты доступна после подписания договора/,
  'продажа не может попасть в исполнение до этапа переговоров и подписания договора');
assert.match(server, /const OBJECT_STAGES = \['contract','work','done','refusal'\]/,
  'основная воронка объектов содержит только договорные и исполнительные стадии');
assert.match(server, /if \(lead\.converted_deal_id\) return send\(res,409/,
  'повторная конвертация одной продажи в объект запрещена');
assert.match(server, /VALUES\(\?,\?,'contract'/,
  'после подписания договор создаёт объект на стадии «Договор»');
assert.match(server, /Объект создан из воронки продаж №/,
  'связь продажи и объекта отражается в истории объекта');

console.log('SALES PIPELINE REGRESSION TEST PASSED');
