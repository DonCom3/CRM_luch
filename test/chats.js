'use strict';
/* E2E вкладки «Чаты»: список только доступных чатов, последнее сообщение и
   непрочитанные, сообщение/файл из вкладки = тот же чат сделки, файл в
   документах стадии, сортировка непрочитанные первыми. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-chats-test-'));
const PORT = 3121;
const initPw = () => 'Tmp-' + crypto.randomBytes(9).toString('hex');
const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmp, COOKIE_SECURE: '0',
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

    let r = await req('mgr', '/api/clients', { method: 'POST',
      body: { name: 'ООО ГТЛС Тест', phone: '+7 900 000-00-00' } });
    const clientId = r.data.id;
    r = await req('mgr', '/api/deals', { method: 'POST', body: { title: 'Мезонин тест',
      client_id: clientId, service: 'Монтаж', stage: 'work', amount: 1000000 } });
    assert(r.status === 201, 'объект создан менеджером');
    const dealId = r.data.id;
    r = await req('admin', '/api/deals', { method: 'POST', body: { title: 'Чужой объект',
      client_id: clientId, service: 'Проектирование', stage: 'new', amount: 500000 } });
    const otherId = r.data.id;

    /* список чатов: менеджер видит только свой объект, admin — оба, посторонний — ни одного из этих */
    r = await req('mgr', '/api/chats');
    assert(r.status === 200 && r.data.chats.length === 1 && r.data.chats[0].deal_id === dealId,
      'менеджер видит в «Чатах» только свой объект');
    assert(r.data.chats[0].client_name === 'ООО ГТЛС Тест' && r.data.chats[0].service === 'Монтаж'
      && r.data.chats[0].stage === 'work' && r.data.chats[0].last_message === null
      && r.data.chats[0].unread === 0, 'карточка чата: клиент, услуга, стадия, пустая история');
    r = await req('outsider', '/api/chats');
    assert(r.data.chats.length === 0, 'посторонний менеджер не видит чужих чатов');
    r = await req('admin', '/api/chats');
    assert(r.data.chats.length === 2, 'admin видит все чаты');

    /* admin пишет в чат менеджера (как из вкладки «Чаты» — тот же API сообщений) */
    r = await req('admin', `/api/deals/${dealId}/messages`,
      { method: 'POST', body: { text: 'Проверь аванс по договору' } });
    assert(r.status === 201, 'сообщение admin отправлено');
    r = await req('mgr', '/api/chats');
    assert(r.data.chats[0].unread === 1 && r.data.total_unread === 1, 'непрочитанные у менеджера = 1');
    assert(r.data.chats[0].pending_reply === 1 && r.data.total_pending_reply === 1,
      'сообщение, требующее ответа, учитывается отдельно от непрочитанного');
    r = await req('mgr', `/api/deals/${dealId}/messages?after=0`);
    assert(r.status === 200 && r.data.messages.length === 1, 'получатель загрузил входящее сообщение — подтверждена доставка');
    r = await req('admin', `/api/deals/${dealId}/messages?after=0`);
    assert(r.data.receipt_updates[0].delivered_count === 1 &&
      r.data.receipt_updates[0].read_count === 0 &&
      r.data.receipt_updates[0].recipient_count === 1,
      'отправитель видит «доставлено», но ещё не «прочитано»');
    r = await req('mgr', `/api/deals/${dealId}/read`, { method: 'POST',
      body: { last_read_message_id: r.data.messages[0]?.id || 1 } });
    assert(r.status === 200, 'прочтение сообщения зафиксировано на сервере');
    r = await req('admin', `/api/deals/${dealId}/messages?after=0`);
    assert(r.data.receipt_updates[0].read_count === 1,
      'после открытия чата отправитель получает статус «прочитано»');
    r = await req('mgr', '/api/chats');
    assert(r.data.chats[0].unread === 0 && r.data.chats[0].pending_reply === 1,
      'прочтение снимает непрочитанное, но не убирает необходимость ответа');
    assert(r.data.chats[0].last_message.login === 'KVV123'
      && r.data.chats[0].last_message.text.includes('аванс'), 'последнее сообщение в списке верное');

    /* менеджер отвечает из вкладки «Чаты» — сообщение видно в чате карточки (тот же GET) */
    r = await req('mgr', `/api/deals/${dealId}/messages`,
      { method: 'POST', body: { text: 'Аванс 30%, проверил' } });
    assert(r.status === 201, 'ответ менеджера из «Чатов» отправлен');
    r = await req('admin', `/api/deals/${dealId}/messages`);
    assert(r.data.messages.length === 2 && r.data.messages[1].text.includes('Аванс 30%'),
      'сообщение из вкладки «Чаты» видно в чате карточки объекта');
    r = await req('mgr', '/api/chats');
    assert(r.data.chats[0].unread === 0, 'своё сообщение сбросило непрочитанные менеджера');
    assert(r.data.chats[0].pending_reply === 0 && r.data.total_pending_reply === 0,
      'ответ менеджера сбрасывает только его счётчик ожидающих ответа сообщений');
    r = await req('admin', '/api/chats');
    assert(r.data.chats[0].deal_id === dealId && r.data.chats[0].unread === 1,
      'сортировка: чат с непрочитанным первым у admin');
    assert(r.data.chats[0].pending_reply === 1 && r.data.total_pending_reply === 1,
      'у admin ответ менеджера отображается как требующий ответа');

    /* файл из «Чатов» ложится в документы текущей стадии */
    const photo = Buffer.from('fake-jpeg-bytes').toString('base64');
    r = await req('mgr', `/api/deals/${dealId}/messages`, { method: 'POST',
      body: { text: 'Фото объекта', file: { filename: 'image.jpg', mime: 'image/jpeg', data_base64: photo } } });
    assert(r.status === 201 && r.data.file_id, 'фото из «Чатов» отправлено');
    r = await req('mgr', '/api/state');
    const f = r.data.files.find(x => x.deal_id === dealId && x.filename === 'image.jpg');
    assert(f && f.stage === 'work', 'файл из чатов лёг в документы стадии «Работы»');
    r = await req('mgr', '/api/chats');
    assert(r.data.chats[0].last_message.file_name === 'image.jpg', 'последнее сообщение с файлом в списке');

    /* прочтение из карточки синхронизируется со списком чатов */
    r = await req('admin', `/api/deals/${dealId}/read`, { method: 'POST', body: {} });
    assert(r.data.unread === 0, 'read сбросил непрочитанные admin');
    r = await req('admin', '/api/chats');
    const mine = r.data.chats.find(c => c.deal_id === dealId);
    assert(mine.unread === 0 && r.data.total_unread === 0, 'список чатов синхронизирован с прочтением');

    /* доступ не ослаблен: посторонний не читает и не пишет */
    r = await req('outsider', `/api/deals/${dealId}/messages`);
    assert(r.status === 403, 'постороннему чат закрыт (403)');
    r = await req('outsider', `/api/deals/${otherId}/messages`, { method: 'POST', body: { text: 'x' } });
    assert(r.status === 403, 'посторонний не пишет в чужой чат (403)');

    /* подключённый участник появляется в списке чатов */
    r = await req('admin', `/api/deals/${dealId}/participants`,
      { method: 'POST', body: { login: 'Lyutyy123' } });
    assert(r.status === 201, 'участник подключён');
    r = await req('outsider', '/api/chats');
    assert(r.data.chats.length === 1 && r.data.chats[0].participants.includes('Lyutyy123'),
      'подключённый видит чат в списке с участниками');

    /* UI regression: mobile list/dialog classes must match the JS state. */
    const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    assert(css.includes('.chats-layout.has-active .chats-list{display:none}') &&
      css.includes('.chats-layout.has-active .chats-dialog{display:flex}'),
      'мобильная вкладка «Чаты»: диалог открывается по классу has-active');
    assert(!css.includes('.chats-layout.chat-open') && app.includes('function navIcon(key)') &&
      app.includes('<svg viewBox="0 0 24 24"'),
      'навигация использует единые SVG-иконки, устаревшие CSS-селекторы чата отсутствуют');
    assert(css.includes('grid-template-columns:minmax(0,1fr)') &&
      css.includes('font-size:16px'),
      'мобильные формы используют адаптивные колонки и корректный размер полей ввода');
    assert(app.includes('chatReceiptMarkup') && app.includes('data-message-receipt=') &&
      css.includes('.chat-receipt.read') && css.includes('.chat-reply-badge'),
      'интерфейс содержит отметки доставки/прочтения и отдельный счётчик ответа');

    console.log('CHATS TEST PASSED');
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exit(1); });
