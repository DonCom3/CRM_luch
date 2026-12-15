'use strict';
/* Тесты веб-пушей: шифрование по тестовому вектору RFC 8291, VAPID JWT,
   получатели событий, удаление мёртвых подписок и сквозной сценарий через
   HTTP API с mock-транспортом (PUSH_MOCK_LOG вместо реальной отправки).
   Реальную доставку на устройство локально проверить нельзя. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createPush, encryptPayload, generateVapidKeys, vapidJwt, recipients, fromB64url } = require('../push');

function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* --- 1. Тестовый вектор RFC 8291 §5: байт-в-байт --- */
{
  const body = encryptPayload(Buffer.from('When I grow up, I want to be a watermelon'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg',
    { salt: 'DGv6ra1nlYgDCS1FRnbzlw', senderPrivateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' });
  const expected = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVB' +
    'St2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
  assert(body.toString('base64url') === expected, 'шифрование aes128gcm совпало с вектором RFC 8291 байт-в-байт');
}

/* --- 2. VAPID JWT: подпись ES256 проверяется публичным ключом --- */
{
  const keys = generateVapidKeys();
  assert(fromB64url(keys.publicKey).length === 65, 'публичный VAPID-ключ — точка 65 байт');
  const jwt = vapidJwt(keys.privateJwk, 'https://push.example.net', 'mailto:kvv@luchsg.ru');
  const [h, p, s] = jwt.split('.');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: keys.privateJwk.x, y: keys.privateJwk.y }, format: 'jwk' });
  assert(crypto.verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, fromB64url(s)),
    'VAPID JWT подписан ES256 и проверяется');
  const payload = JSON.parse(fromB64url(p).toString());
  assert(payload.aud === 'https://push.example.net' && payload.exp > Date.now() / 1000, 'в JWT aud и exp в будущем');
}

/* --- 3. Получатели: участники + создатель + admin, без автора и дублей --- */
{
  const to = recipients({ participants: ['Vilkov2026', 'KVV123'], creator: 'Bsds', admins: ['KVV123'] }, 'Bsds');
  assert(JSON.stringify(to.sort()) === JSON.stringify(['KVV123', 'Vilkov2026']), 'получатели без автора и дублей');
  assert(recipients({ admins: ['KVV123'] }, 'KVV123').length === 0, 'admin создал сам — пуш никому');
}

/* --- 4. Ключи переживают пересоздание (хранятся в БД), мёртвая подписка удаляется --- */
async function unitDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, login TEXT UNIQUE, role TEXT, disabled INTEGER DEFAULT 0);
    INSERT INTO users(login,role) VALUES('KVV123','admin'),('Vilkov2026','manager');`);
  const gone = { status: 410 };
  const push1 = createPush(db, { fetchImpl: async () => gone });
  const push2 = createPush(db, { fetchImpl: async () => gone });
  assert(push1.publicKey === push2.publicKey, 'VAPID-ключи одни и те же после «рестарта» (из БД)');
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const sub = { endpoint: 'https://push.example.net/send/dead',
    keys: { p256dh: ecdh.getPublicKey(null, 'uncompressed').toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url') } };
  assert(push1.subscribe('Vilkov2026', sub, 'test').ok, 'подписка сохраняется');
  assert(push1.subscribe('Vilkov2026', { endpoint: 'http://insecure.example/x', keys: sub.keys }).error,
    'http-endpoint отклоняется');
  const r = await push1.notify(['Vilkov2026'], { title: 't', body: 'b', url: '/' });
  assert(r.sent === 0 && r.failed === 1, '410 от push-сервиса — доставка не засчитана');
  assert(push1.subscriptionsFor(['Vilkov2026']).length === 0, 'мёртвая подписка (410) удалена');
  const r2 = await push1.notify(['Vilkov2026'], { title: 't', body: 'b', url: '/' });
  assert(r2.subscriptions === 0 && r2.sent === 0, 'без подписок notify не падает');
}

/* --- 5. Сквозной сценарий через HTTP API, доставка в mock-лог --- */
async function e2e() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-push-test-'));
  const mockLog = path.join(tmp, 'push.log');
  const PORT = 3108;
  const initPw = () => 'Tmp-' + crypto.randomBytes(9).toString('hex');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmp, COOKIE_SECURE: '0',
    PUSH_MOCK_LOG: mockLog,
    INITIAL_PASSWORD_KVV123: initPw(), INITIAL_PASSWORD_VILKOV123: initPw(), INITIAL_PASSWORD_LYUTYY123: initPw() };
  const base = `http://127.0.0.1:${PORT}`;
  const jars = {};
  async function req(login, p, opts = {}) {
    const r = await fetch(base + p, { method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', Cookie: jars[login] || '' },
      body: opts.body ? JSON.stringify(opts.body) : undefined });
    const set = r.headers.get('set-cookie');
    if (set) jars[login] = set.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }
  async function loginUser(login, initial) {
    let r = await req(login, '/api/login', { method: 'POST', body: { login, password: initial } });
    assert(r.status === 200, `вход ${login}`);
    r = await req(login, '/api/change-password',
      { method: 'POST', body: { current: initial, next: 'New-' + crypto.randomBytes(9).toString('hex') } });
    assert(r.status === 200, `смена пароля ${login}`);
  }
  const fakeSub = name => {
    const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
    return { endpoint: `https://push.example.net/send/${name}`,
      keys: { p256dh: ecdh.getPublicKey(null, 'uncompressed').toString('base64url'),
        auth: crypto.randomBytes(16).toString('base64url') } };
  };
  const deliveries = () => fs.existsSync(mockLog)
    ? fs.readFileSync(mockLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  async function waitDeliveries(n, msg) {
    for (let i = 0; i < 40; i++) { if (deliveries().length >= n) break; await sleep(100); }
    assert(deliveries().length >= n, msg);
    return deliveries();
  }

  const srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'pipe' });
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(base + '/api/health'); if (r.ok) break; } catch {}
      await sleep(200);
    }
    let r = await fetch(base + '/api/push/public-key');
    const pk = await r.json();
    assert(r.status === 200 && fromB64url(pk.public_key).length === 65, 'public-key отдаётся без входа, 65 байт');
    r = await fetch(base + '/sw.js');
    assert(r.status === 200 && (await r.text()).includes('showNotification'), 'service worker отдаётся с /sw.js');

    await loginUser('KVV123', env.INITIAL_PASSWORD_KVV123);
    await loginUser('Vilkov123', env.INITIAL_PASSWORD_VILKOV123);
    await loginUser('Lyutyy123', env.INITIAL_PASSWORD_LYUTYY123);

    r = await req('KVV123', '/api/push/test', { method: 'POST' });
    assert(r.status === 200 && r.data.subscriptions === 0 && r.data.sent === 0, 'тестовый пуш без подписок не падает');

    for (const login of ['KVV123', 'Vilkov123', 'Lyutyy123']) {
      r = await req(login, '/api/push/subscribe', { method: 'POST', body: { subscription: fakeSub(login) } });
      assert(r.status === 201, `подписка ${login} сохранена`);
    }
    r = await req('KVV123', '/api/push/test', { method: 'POST' });
    assert(r.data.sent === 1, 'тестовый пуш себе отправлен');
    let log = await waitDeliveries(1, 'доставка тестового пуша в mock-лог');
    assert(log[0].login === 'KVV123', 'тестовый пуш ушёл только себе');

    /* новый клиент от менеджера -> admin */
    r = await req('Vilkov123', '/api/clients', { method: 'POST',
      body: { name: 'ООО Пуш', phone: '+7(985)000-00-00' } });
    assert(r.status === 201, 'менеджер создал клиента'); const clientId = r.data.id;
    log = await waitDeliveries(2, 'пуш о новом клиенте');
    assert(log[1].login === 'KVV123' && log[1].payload.title === 'Новый клиент', 'новый клиент: пуш только admin');

    /* новый клиент от admin -> никому */
    await req('KVV123', '/api/clients', { method: 'POST', body: { name: 'ООО Сам', email: 'a@b.ru' } });
    await sleep(400);
    assert(deliveries().length === 2, 'admin создал клиента сам — пушей нет');

    /* новый объект от менеджера -> admin */
    r = await req('Vilkov123', '/api/deals', { method: 'POST',
      body: { title: 'Объект Пуш', client_id: clientId, stage: 'new', service: 'Монтаж' } });
    assert(r.status === 201, 'менеджер создал объект'); const dealId = r.data.id;
    log = await waitDeliveries(3, 'пуш о новом объекте');
    assert(log[2].login === 'KVV123' && log[2].payload.title === 'Новый объект' &&
      log[2].payload.url === `/?deal=${dealId}`, 'новый объект: пуш admin со ссылкой на сделку');

    /* сообщение admin в чате -> создатель Vilkov, посторонний Lyutyy — нет */
    r = await req('KVV123', `/api/deals/${dealId}/messages`, { method: 'POST', body: { text: 'Проверь смету' } });
    assert(r.status === 201, 'admin написал в чат');
    log = await waitDeliveries(4, 'пуш о сообщении в чате');
    assert(log[3].login === 'Vilkov123' && log[3].payload.body.includes('Проверь смету'),
      'сообщение: пуш создателю сделки, не постороннему');

    /* смена стадии менеджером -> admin */
    r = await req('Vilkov123', `/api/deals/${dealId}`, { method: 'PUT', body: { stage: 'survey' } });
    assert(r.status === 200, 'менеджер сменил стадию');
    log = await waitDeliveries(5, 'пуш о смене стадии');
    assert(log[4].login === 'KVV123' && log[4].payload.body.includes('Новая заявка → Обследование'),
      'стадия: пуш admin с переходом');

    /* смена стадии admin -> создатель */
    r = await req('KVV123', `/api/deals/${dealId}`, { method: 'PUT', body: { stage: 'proposal' } });
    assert(r.status === 200, 'admin сменил стадию');
    log = await waitDeliveries(6, 'пуш создателю о смене стадии');
    assert(log[5].login === 'Vilkov123' && log[5].payload.body.includes('Обследование → КП и смета'),
      'стадия от admin: пуш создателю');

    /* участник подключён -> получает пуши чата; после отписки устройства — нет */
    r = await req('KVV123', `/api/deals/${dealId}/participants`, { method: 'POST', body: { login: 'Lyutyy123' } });
    assert(r.status === 201, 'Lyutyy подключён к объекту');
    await req('KVV123', `/api/deals/${dealId}/messages`, { method: 'POST', body: { text: 'Все на объект' } });
    log = await waitDeliveries(8, 'пуш участникам чата');
    const last2 = log.slice(6).map(x => x.login).sort();
    assert(JSON.stringify(last2) === JSON.stringify(['Lyutyy123', 'Vilkov123']),
      'сообщение: пуши создателю и участнику, не автору');

    r = await req('Vilkov123', '/api/push/unsubscribe', { method: 'POST',
      body: { endpoint: 'https://push.example.net/send/Vilkov123' } });
    assert(r.status === 200 && r.data.removed === 1, 'отписка устройства работает');
    await req('KVV123', `/api/deals/${dealId}/messages`, { method: 'POST', body: { text: 'Ещё одно' } });
    log = await waitDeliveries(9, 'пуш после отписки одного устройства');
    await sleep(400);
    assert(deliveries().length === 9 && deliveries()[8].login === 'Lyutyy123',
      'отписавшееся устройство пушей больше не получает');

    /* presence: онлайн видит только admin */
    r = await req('KVV123', '/api/presence', { method: 'POST' });
    assert(r.status === 200 && Array.isArray(r.data.presence), 'heartbeat admin возвращает presence');
    r = await req('KVV123', '/api/state');
    const pres = Object.fromEntries((r.data.presence || []).map(u => [u.login, u]));
    assert(pres.KVV123.online && pres.Vilkov123.online && pres.Lyutyy123.online,
      'после входа все трое онлайн в state admin');
    r = await req('Vilkov123', '/api/state');
    assert(!('presence' in r.data), 'менеджер чужие статусы онлайна не видит');
    r = await req('Vilkov123', '/api/presence', { method: 'POST' });
    assert(r.status === 200 && !('presence' in r.data), 'heartbeat менеджера без чужих статусов');
    r = await req('KVV123', '/api/users');
    assert(r.data.users.every(u => 'online' in u && 'last_seen_at' in u),
      'вкладка Пользователи: online и last_seen у каждого');
    /* состарим last_seen одного пользователя прямо в базе: должен стать офлайн */
    const db2 = new DatabaseSync(path.join(tmp, 'crm.db'));
    db2.prepare("UPDATE users SET last_seen_at=? WHERE login='Lyutyy123'")
      .run(new Date(Date.now() - 10 * 60000).toISOString());
    db2.close();
    r = await req('KVV123', '/api/state');
    const pres2 = Object.fromEntries(r.data.presence.map(u => [u.login, u]));
    assert(pres2.Lyutyy123.online === false && pres2.KVV123.online === true,
      'нет heartbeat 10 минут — офлайн, остальные онлайн');

    /* услуга обязательна при создании и редактировании */
    r = await req('Vilkov123', '/api/deals', { method: 'POST', body: { title: 'Без услуги', stage: 'new' } });
    assert(r.status === 400 && /услуг/i.test(r.data.error), 'объект без услуги создать нельзя');
    r = await req('Vilkov123', '/api/deals', { method: 'POST',
      body: { title: 'Левая услуга', stage: 'new', service: 'Что-то' } });
    assert(r.status === 400, 'объект с неизвестной услугой создать нельзя');
    /* старая сделка без услуги (как «Мезонин»): редактируется только с выбором услуги */
    const db3 = new DatabaseSync(path.join(tmp, 'crm.db'));
    const legacy = db3.prepare(`INSERT INTO deals(title,stage,service,created_by,updated_by,created_at,updated_at)
      VALUES('Мезонин легаси','contract','', 'KVV123','KVV123',?,?)`).run(new Date().toISOString(), new Date().toISOString());
    db3.close();
    const legacyId = Number(legacy.lastInsertRowid);
    r = await req('KVV123', `/api/deals/${legacyId}`, { method: 'PUT', body: { title: 'Мезонин легаси 2' } });
    assert(r.status === 400 && /услуг/i.test(r.data.error), 'старую сделку без услуги сохранить нельзя');
    r = await req('KVV123', `/api/deals/${legacyId}`, { method: 'PUT', body: { service: 'Монтаж' } });
    assert(r.status === 200, 'с выбранной услугой старая сделка сохраняется');
    r = await req('KVV123', '/api/state');
    assert(r.data.deals.find(d => d.id === legacyId).service === 'Монтаж', 'услуга записалась в сделку');

    /* смена услуги в любой момент + запись в историю */
    r = await req('KVV123', `/api/deals/${legacyId}`, { method: 'PUT', body: { service: 'Расчёт рисков и категорий' } });
    assert(r.status === 200, 'услугу можно сменить в любой момент');
    r = await req('KVV123', `/api/deals/${legacyId}`);
    assert(r.data.deal.service === 'Расчёт рисков и категорий' &&
      r.data.events.some(e => e.text.includes('Услуга изменена: Монтаж → Расчёт рисков и категорий')),
      'смена услуги видна в истории сделки');
    r = await req('KVV123', '/api/audit');
    assert(r.data.rows.some(x => x.summary.includes('service:')), 'смена услуги есть в аудите');
    /* вторая услуга тому же клиенту — отдельная сделка, обе живут одновременно */
    r = await req('KVV123', '/api/deals', { method: 'POST',
      body: { title: 'Мезонин — проектирование', client_id: clientId, stage: 'new', service: 'Проектирование' } });
    assert(r.status === 201, 'вторая услуга клиенту создана отдельной сделкой');
    const secondId = r.data.id;
    r = await req('KVV123', '/api/deals', { method: 'POST',
      body: { title: 'Мезонин — расчёт рисков', client_id: clientId, stage: 'contract', service: 'Расчёт рисков и категорий' } });
    assert(r.status === 201, 'третья услуга тому же клиенту создана');
    r = await req('KVV123', '/api/state');
    const clientDeals = r.data.deals.filter(d => d.client_id === clientId);
    const services = clientDeals.map(d => d.service);
    assert(services.includes('Проектирование') && services.includes('Расчёт рисков и категорий') &&
      services.includes('Монтаж'), 'у клиента несколько услуг одновременно, каждая своя сделка');

    console.log('\nPUSH TEST PASSED');
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

(async () => { await unitDb(); await e2e(); })()
  .catch(e => { console.error(e.message); process.exit(1); });
