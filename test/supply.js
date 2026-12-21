'use strict';
/* E2E снабжения: временная база, mock-пуши в файл, полный цикл
   бюджет → заявка → согласование → предложения → конкурентный лист →
   выбор поставщика → счёт с перерасходом → оплата → доставка → приёмка. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-supply-test-'));
const mockLog = path.join(tmp, 'push-mock.log');
const PORT = 3119;
const initPw = () => 'Tmp-' + crypto.randomBytes(9).toString('hex');
const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmp, COOKIE_SECURE: '0',
  PUSH_MOCK_LOG: mockLog,
  INITIAL_PASSWORD_KVV123: initPw(), INITIAL_PASSWORD_VILKOV123: initPw(),
  INITIAL_PASSWORD_LYUTYY123: initPw() };
const base = `http://127.0.0.1:${PORT}`;
const jars = {};
async function req(who, p, opts = {}) {
  const r = await fetch(base + p, { method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', Cookie: jars[who] || '' },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const set = r.headers.get('set-cookie');
  if (set) jars[who] = set.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); }
async function login(who, loginName, initialPw) {
  let r = await req(who, '/api/login', { method: 'POST', body: { login: loginName, password: initialPw } });
  assert(r.status === 200, `вход ${loginName}`);
  const pw = 'New-' + crypto.randomBytes(9).toString('hex');
  r = await req(who, '/api/change-password', { method: 'POST', body: { current: initialPw, next: pw } });
  assert(r.status === 200, `пароль ${loginName} сменён`);
}
const pushLog = () => fs.existsSync(mockLog)
  ? fs.readFileSync(mockLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
      .map(x => ({ to: [x.login], body: (x.payload && x.payload.body) || '' })) : [];
async function subscribePush(who, name) {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const r = await req(who, '/api/push/subscribe', { method: 'POST', body: { subscription: {
    endpoint: `https://push.example.net/send/${name}`,
    keys: { p256dh: ecdh.getPublicKey(null, 'uncompressed').toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url') } } } });
  assert(r.status === 201, `пуш-подписка ${name}`);
}

(async () => {
  const srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'pipe' });
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(base + '/api/health'); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    await login('admin', 'KVV123', env.INITIAL_PASSWORD_KVV123);
    await login('mgr', 'Vilkov123', env.INITIAL_PASSWORD_VILKOV123);
    await login('outsider', 'Lyutyy123', env.INITIAL_PASSWORD_LYUTYY123);
    await subscribePush('admin', 'admin');
    await subscribePush('mgr', 'mgr');
    await subscribePush('outsider', 'outsider');

    let r = await req('mgr', '/api/clients', { method: 'POST',
      body: { name: 'ООО ГТЛС Тест', phone: '+7 900 000-00-00' } });
    const clientId = r.data.id;
    r = await req('mgr', '/api/deals', { method: 'POST', body: { title: 'Мезонин тест',
      client_id: clientId, service: 'Монтаж', stage: 'work', amount: 1000000 } });
    console.log('DEBUG manager deal create', r.status, JSON.stringify(r.data));
    assert(r.status === 201, 'объект создан менеджером');
    const dealId = r.data.id;

    /* поставщики: валидация как у клиентов */
    r = await req('mgr', '/api/suppliers', { method: 'POST', body: { name: 'Плохой', email: 'bezsobaki' } });
    assert(r.status === 400, 'email поставщика без @ отклонён');
    r = await req('mgr', '/api/suppliers', { method: 'POST',
      body: { name: 'Поставщик А', phone: '8 (495) 111-22-33', email: 'a@supplier.ru' } });
    assert(r.status === 201, 'поставщик А создан менеджером');
    const supA = r.data.id;
    r = await req('mgr', '/api/suppliers', { method: 'POST',
      body: { name: 'Поставщик Б', email: 'b@supplier.ru' } });
    const supB = r.data.id;
    r = await req('mgr', `/api/suppliers/${supB}`, { method: 'DELETE' });
    assert(r.status === 403, 'менеджер не удаляет поставщиков');

    /* бюджет и позиции сметы */
    r = await req('outsider', `/api/deals/${dealId}/supply`);
    assert(r.status === 403, 'посторонний менеджер не видит снабжение объекта');
    r = await req('mgr', `/api/deals/${dealId}/supply`);
    assert(r.status === 200 && r.data.budget === 1000000 && r.data.budget_is_default,
      'бюджет по умолчанию — сумма сделки');
    r = await req('mgr', `/api/deals/${dealId}/supply/budget-items`, { method: 'POST', body: { items: [
      { name: 'Труба стальная Ду50', qty: 100, unit: 'м', limit_price: 1000 },
      { name: 'Клапан пожарный', qty: 10, unit: 'шт', limit_price: 5000 },
    ] } });
    assert(r.status === 201 && r.data.budget_items.length === 2, 'позиции бюджета заведены');
    r = await req('mgr', `/api/deals/${dealId}/supply/budget-items`, { method: 'POST',
      body: { items: [], replace: true } });
    assert(r.status === 201 && r.data.budget_items.length === 0, 'полная очистка позиций сметы разрешена при replace=true');
    r = await req('mgr', `/api/deals/${dealId}/supply/budget-items`, { method: 'POST', body: { items: [
      { name: 'Труба стальная Ду50', qty: 100, unit: 'м', limit_price: 1000 },
      { name: 'Клапан пожарный', qty: 10, unit: 'шт', limit_price: 5000 },
    ] } });
    assert(r.status === 201 && r.data.budget_items.length === 2, 'позиции сметы восстановлены после проверки очистки');
    const budgetItemId = r.data.budget_items[0].id;

    /* заявка менеджером → на согласование, сам согласовать не может */
    r = await req('mgr', `/api/deals/${dealId}/supply/requests`, { method: 'POST', body: {
      title: 'Трубы и клапаны', submit: true, items: [
        { name: 'Труба стальная Ду50', qty: 100, unit: 'м', budget_item_id: budgetItemId },
        { name: 'Клапан пожарный', qty: 10, unit: 'шт', limit_price: 5000 },
      ] } });
    assert(r.status === 201, 'заявка создана и отправлена на согласование');
    const reqId = r.data.id;
    assert(r.data.requests[0].status === 'pending' && r.data.requests[0].limit_total === 150000,
      'лимит заявки подтянулся из сметы: 150 000 ₽');
    await new Promise(res => setTimeout(res, 300));
    assert(pushLog().some(x => x.to.includes('KVV123') && x.body.includes('ждёт согласования')),
      'пуш admin о заявке на согласовании');
    r = await req('mgr', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'approve' } });
    assert(r.status === 403, 'менеджер не согласовывает заявку сам себе');
    r = await req('outsider', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'approve' } });
    assert(r.status === 403, 'посторонний менеджер не имеет доступа к заявке');
    r = await req('admin', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'approve' } });
    assert(r.status === 200 && r.data.requests[0].status === 'approved', 'admin согласовал заявку');
    await new Promise(res => setTimeout(res, 300));
    assert(pushLog().some(x => x.to.includes('Vilkov123') && x.body.includes('согласована')),
      'пуш автору о согласовании заявки');

    /* два предложения, конкурентный лист считает итоги */
    r = await req('mgr', `/api/deals/${dealId}/supply`);
    const itemIds = r.data.requests[0].items.map(x => x.id);
    r = await req('mgr', `/api/supply/requests/${reqId}/offers`, { method: 'POST', body: {
      supplier_id: supA, delivery_cost: 10000, delivery_days: 5, payment_terms: 'предоплата 50%',
      items: [
        { name: 'Труба Ду50 стальная', qty: 100, unit: 'м', price: 900, request_item_id: itemIds[0] },
        { name: 'Клапан пожарный Ду50', qty: 10, unit: 'шт', price: 6000, request_item_id: itemIds[1] },
      ],
      file: { filename: 'Счёт А.pdf', mime: 'application/pdf',
        data_base64: Buffer.from('%PDF-test').toString('base64') } } });
    assert(r.status === 201, 'предложение А добавлено со счётом');
    const offerA = r.data.id;
    assert(r.data.requests[0].status === 'competitive', 'заявка перешла в конкурентный лист');
    assert(r.data.requests[0].offers[0].goods === 150000 && r.data.requests[0].offers[0].total === 160000,
      'итог А: товары 150 000 + доставка 10 000');
    assert(r.data.requests[0].offers[0].file_id > 0, 'счёт поставщика прикреплён к документам сделки');
    r = await req('mgr', `/api/supply/requests/${reqId}/offers`, { method: 'POST', body: {
      supplier_id: supB, delivery_cost: 0, delivery_days: 10, payment_terms: 'отсрочка 14 дней',
      items: [
        { name: 'Труба стальная Ду50', qty: 100, unit: 'м', price: 1100, request_item_id: itemIds[0] },
        { name: 'Клапан пожарный', qty: 10, unit: 'шт', price: 4500, request_item_id: itemIds[1] },
      ] } });
    assert(r.status === 201 && r.data.requests[0].offers.length === 2, 'предложение Б добавлено');
    const offerB = r.data.id;
    assert(r.data.requests[0].offers.find(o => o.id === offerB).total === 155000, 'итог Б: 155 000 ₽');

    /* выбор дорогого по товарам А: перерасход против сметы нет (150=150),
       но бюджет объекта режем до 100 000 — перерасход бюджета */
    r = await req('admin', `/api/deals/${dealId}/supply/budget`, { method: 'PUT', body: { budget_amount: 100000 } });
    assert(r.status === 200 && r.data.budget === 100000, 'admin изменил бюджет объекта');
    r = await req('mgr', `/api/supply/requests/${reqId}/action`,
      { method: 'POST', body: { action: 'select_offer', offer_id: offerA } });
    assert(r.status === 200 && r.data.requests[0].status === 'invoice_pending', 'поставщик выбран, счёт на согласовании');
    await new Promise(res => setTimeout(res, 300));
    assert(pushLog().some(x => x.to.includes('KVV123') && x.body.includes('Счёт по заявке')),
      'пуш admin о счёте на согласовании');
    r = await req('mgr', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'approve_invoice' } });
    assert(r.status === 403, 'менеджер не согласовывает счёт');
    r = await req('admin', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'approve_invoice' } });
    assert(r.status === 400 && r.data.error.includes('Перерасход') && r.data.overrun === 60000,
      'счёт выше бюджета на 60 000 ₽ — нужно отдельное подтверждение перерасхода');
    const moscowToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
    const tomorrow = new Date(Date.parse(moscowToday + 'T00:00:00.000Z') + 864e5).toISOString().slice(0, 10);
    r = await req('admin', `/api/supply/requests/${reqId}/action`, { method: 'POST',
      body: { action: 'approve_invoice', confirm_overrun: true,
        payment_date: '2999-01-01', delivery_date: tomorrow } });
    assert(r.status === 200 && r.data.requests[0].status === 'to_pay', 'счёт согласован с подтверждением перерасхода');
    assert(r.data.spent === 160000 && r.data.overrun === 60000 && r.data.savings === 0,
      'закуплено 160 000, перерасход бюджета 60 000, экономия против сметы 0');
    await new Promise(res => setTimeout(res, 300));
    assert(pushLog().some(x => x.body.includes('Доставка по заявке') && x.body.includes('завтра')),
      'пуш участникам: доставка завтра');
    assert(pushLog().some(x => x.body.includes('Счёт по заявке') && x.body.includes('согласован')),
      'пуш участникам: счёт согласован');

    /* оплата → доставка → приёмка */
    r = await req('mgr', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'mark_paid' } });
    assert(r.status === 200 && r.data.requests[0].status === 'paid' && r.data.requests[0].paid_at, 'оплата отмечена');
    r = await req('mgr', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'mark_delivery' } });
    assert(r.status === 200 && r.data.requests[0].status === 'delivery', 'доставка отмечена');
    r = await req('mgr', `/api/supply/requests/${reqId}/action`, { method: 'POST', body: { action: 'mark_received' } });
    assert(r.status === 200 && r.data.requests[0].status === 'received' && r.data.requests[0].received_at,
      'приёмка на объекте отмечена');

    /* реестр, сигналы, аналитика, история, аудит */
    r = await req('outsider', '/api/supply');
    assert(r.status === 200 && r.data.requests.length === 0, 'реестр постороннего менеджера пуст');
    r = await req('admin', '/api/supply');
    assert(r.data.requests.length === 1 && r.data.summary.spent === 160000, 'реестр admin видит заявку и закупки');
    r = await req('admin', '/api/state');
    assert((r.data.supply_signals || []).some(x => x.kind === 'supply_overrun'),
      'сигнал перерасхода бюджета в state для баннера');
    r = await req('admin', '/api/analytics');
    assert(r.data.supply && r.data.supply.spent === 160000 && r.data.supply.by_status.received === 1,
      'мини-аналитика снабжения в аналитике');
    r = await req('admin', '/api/deals/' + dealId);
    assert(r.data.events.some(e => e.text.includes('Снабжение: заявка')),
      'события снабжения в истории сделки');
    r = await req('admin', '/api/audit');
    assert(r.data.rows.some(x => x.entity === 'supply_request')
      && r.data.rows.some(x => x.entity === 'supplier')
      && r.data.rows.some(x => x.entity === 'supply_offer'), 'снабжение пишется в аудит');

    /* отклонение с причиной */
    r = await req('mgr', `/api/deals/${dealId}/supply/requests`, { method: 'POST', body: {
      title: 'Лишнее', submit: true, items: [{ name: 'Что-то', qty: 1, unit: 'шт', limit_price: 100 }] } });
    const req2 = r.data.id;
    r = await req('admin', `/api/supply/requests/${req2}/action`, { method: 'POST', body: { action: 'reject' } });
    assert(r.status === 400, 'отклонение без причины запрещено');
    r = await req('admin', `/api/supply/requests/${req2}/action`,
      { method: 'POST', body: { action: 'reject', reason: 'не в смете' } });
    assert(r.status === 200 && r.data.requests.find(x => x.id === req2).status === 'rejected',
      'заявка отклонена с причиной');

    console.log('\nSUPPLY TEST PASSED');
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
