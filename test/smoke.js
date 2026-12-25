'use strict';
/* Smoke-тест: поднимает сервер на временном каталоге со случайными временными
   паролями (только в env процесса) и проверяет основной сценарий. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-test-'));
const vendorDir = path.join(__dirname, '..', 'public', 'vendor');
const vendorProbe = path.join(vendorDir, 'mime-probe.mjs');
fs.mkdirSync(vendorDir, { recursive: true });
fs.writeFileSync(vendorProbe, 'export const pdfjsMimeProbe = true;');
const PORT = 3107;
const initPw = () => 'Tmp-' + crypto.randomBytes(9).toString('hex');
const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmp, COOKIE_SECURE: '0',
  INITIAL_PASSWORD_KVV123: initPw(), INITIAL_PASSWORD_VILKOV123: initPw(), INITIAL_PASSWORD_LYUTYY123: initPw() };
const base = `http://127.0.0.1:${PORT}`;
let cookie = '';
async function req(p, opts = {}) {
  const r = await fetch(base + p, { method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', Cookie: cookie },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); }

(async () => {
  const srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'pipe' });
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(base + '/api/health'); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
    assert(pdfjs.version === '6.5.438' && typeof pdfjs.getDocument === 'function',
      'PDF.js обновлён до исправленной версии 6.5.438');
    const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    assert(appSource.includes("isEvalSupported: false") && appSource.includes("import('/vendor/pdf.mjs')"),
      'PDF viewer отключает eval и использует локальный ES-модуль');
        const mjsResponse = await fetch(base + '/vendor/mime-probe.mjs');
    assert(mjsResponse.status === 200 && (mjsResponse.headers.get('content-type') || '').startsWith('text/javascript'),
      'сервер отдаёт PDF.js ES-модули с корректным JavaScript MIME type');
        const publicHtml = await fetch(base + '/', { redirect: 'manual' });
    const mainCsp = publicHtml.headers.get('content-security-policy') || '';
    const mainHtml = await publicHtml.text();
    const cspNonce = (mainCsp.match(/'nonce-([^']+)'/) || [])[1];
    assert(publicHtml.status === 200 && mainCsp.includes('frame-ancestors \'none\'')
      && !/script-src[^;]*'unsafe-inline'/.test(mainCsp)
      && publicHtml.headers.get('x-frame-options') === 'DENY',
      'главная HTML-страница отдаёт строгий CSP и защитные заголовки');
    assert(cspNonce && mainHtml.includes(`name="csp-nonce" content="${cspNonce}"`),
      'nonce CSP совпадает с nonce в HTML для изолированного предпросмотра');
    const publicKp = await fetch(base + '/kp-generator.html', { redirect: 'manual' });
    assert(publicKp.status === 302 && publicKp.headers.get('location') === '/',
      'генератор КП перенаправляет на вход без сессии');
    const publicBackup = await fetch(base + '/api/backup', { redirect: 'manual' });
    assert(publicBackup.status === 302 && publicBackup.headers.get('location') === '/',
      'резервная копия недоступна без авторизации');
    let r = await req('/api/login', { method: 'POST', body: { login: 'KVV123', password: 'wrong' } });
    assert(r.status === 401, 'неверный пароль отклонён');
    r = await req('/api/login', { method: 'POST', body: { login: 'KVV123', password: env.INITIAL_PASSWORD_KVV123 } });
    assert(r.status === 200 && r.data.must_change === true && r.data.role === 'admin', 'логин admin, требуется смена пароля');
    r = await req('/api/state');
    assert(r.status === 403, 'до смены пароля CRM закрыта');
    const newPw = 'New-' + crypto.randomBytes(9).toString('hex');
    r = await req('/api/change-password', { method: 'POST', body: { current: env.INITIAL_PASSWORD_KVV123, next: 'short' } });
    assert(r.status === 400, 'короткий пароль отклонён');
    r = await req('/api/change-password', { method: 'POST', body: { current: env.INITIAL_PASSWORD_KVV123, next: newPw } });
    assert(r.status === 200, 'пароль сменён');
    const backup = await fetch(base + '/api/backup', { headers: { Cookie: cookie } });
    const backupBytes = Buffer.from(await backup.arrayBuffer());
    assert(backup.status === 200 && backup.headers.get('content-type') === 'application/octet-stream'
      && (backup.headers.get('cache-control') || '').includes('no-store')
      && backup.headers.get('x-content-type-options') === 'nosniff'
      && backupBytes.subarray(0, 16).toString() === 'SQLite format 3\0' && backupBytes.length > 1000
      && !fs.existsSync(path.join(tmp, 'backup-download.db')),
      'администратор скачивает полноценную резервную копию SQLite');
    r = await req('/api/me', { method: 'PUT', body: {
      full_name: 'Иван Ответственный', phone: '+7 (495) 123-45-67', email: 'manager@luchsg.ru' } });
    assert(r.status === 200 && r.data.full_name === 'Иван Ответственный'
      && r.data.phone === '+7 (495) 123-45-67' && r.data.email === 'manager@luchsg.ru',
      'профиль сохраняет контактные данные ответственного для КП');
    r = await req('/api/me');
    assert(r.status === 200 && r.data.full_name === 'Иван Ответственный',
      'контактные данные профиля доступны после повторного чтения');
    r = await req('/api/me', { method: 'PUT', body: { email: 'invalid' } });
    assert(r.status === 400, 'некорректный email профиля отклонён');
    r = await req('/api/clients', { method: 'POST', body: { name: 'ООО Тест', contact: 'Иван', phone: '+7 900 000-00-00' } });
    assert(r.status === 201, 'клиент создан'); const clientId = r.data.id;
    // Сквозной приёмочный сценарий: клиент → продажа → подписанный договор → объект → сдача.
    r = await req('/api/clients', { method: 'POST', body: {
      name: 'ООО Сквозной тест жизненного цикла', contact: 'Тестовый заказчик',
      phone: '+7 900 111-22-33', email: 'lifecycle@example.test'
    } });
    assert(r.status === 201, 'E2E: создан отдельный тестовый клиент'); const lifecycleClientId = r.data.id;
    r = await req('/api/leads', { method: 'POST', body: {
      client_id: lifecycleClientId, title: 'Монтаж АПС — сквозной тест',
      service: 'Монтаж', stage: 'first_contact', source: 'E2E тест',
      estimated_amount: 875000, address: 'Москва, тестовый объект, 1', area: 640,
      next_step: 'Связаться с заказчиком'
    } });
    assert(r.status === 201, 'E2E: из карточки клиента создан лид в стадии «Первое касание»');
    const lifecycleLeadId = r.data.id;
    r = await req(`/api/leads/${lifecycleLeadId}/convert`, { method: 'POST', body: { contract_amount: 875000 } });
    assert(r.status === 409, 'E2E: нельзя передать лид в объекты до подписания договора');
    const salesStages = ['contacted','needs','meeting','proposal','negotiation'];
    for (const stage of salesStages) {
      r = await req(`/api/leads/${lifecycleLeadId}`, { method: 'PUT', body: { stage } });
      assert(r.status === 200, `E2E: этап продаж «${stage}» сохранён`);
    }
    r = await req(`/api/leads/${lifecycleLeadId}/events`, { method: 'POST', body: {
      kind: 'meeting', text: 'Проведено обследование, согласованы объём и условия работ'
    } });
    assert(r.status === 201, 'E2E: история контакта/обследования сохранена');
    r = await req(`/api/leads/${lifecycleLeadId}/convert`, { method: 'POST', body: { contract_amount: 875000 } });
    assert(r.status === 201 && r.data.deal_id, 'E2E: подписанный договор передан из продаж в объекты');
    const lifecycleDealId = r.data.deal_id;
    r = await req(`/api/leads/${lifecycleLeadId}`);
    assert(r.status === 200 && r.data.lead.stage === 'won'
      && r.data.lead.converted_deal_id === lifecycleDealId,
      'E2E: продажа закрыта как выигранная и связана с созданным объектом');
    r = await req(`/api/leads/${lifecycleLeadId}/convert`, { method: 'POST', body: { contract_amount: 875000 } });
    assert(r.status === 409, 'E2E: повторная передача одной продажи блокируется');
    r = await req(`/api/deals/${lifecycleDealId}`);
    assert(r.status === 200 && r.data.deal.stage === 'contract'
      && r.data.deal.client_id === lifecycleClientId
      && r.data.deal.contract_amount === 875000
      && r.data.deal.service === 'Монтаж',
      'E2E: объект создан на стадии «Договор» с переносом клиента, услуги и суммы');
    r = await req(`/api/deals/${lifecycleDealId}`, { method: 'PUT', body: { stage: 'work' } });
    assert(r.status === 200, 'E2E: объект переведён в стадию «Работы»');
    r = await req('/api/tasks', { method: 'POST', body: {
      title: 'Выполнить монтаж и подготовить сдачу', deal_id: lifecycleDealId
    } });
    assert(r.status === 201, 'E2E: к объекту создана обязательная задача исполнения');
    const lifecycleTaskId = r.data.id;
    r = await req(`/api/deals/${lifecycleDealId}`, { method: 'PUT', body: { stage: 'done' } });
    assert(r.status === 409, 'E2E: сдача блокируется, пока задача объекта не завершена');
    r = await req(`/api/tasks/${lifecycleTaskId}`, { method: 'PUT', body: { done: true } });
    assert(r.status === 200, 'E2E: задача исполнения отмечена выполненной');
    r = await req(`/api/deals/${lifecycleDealId}`, { method: 'PUT', body: { stage: 'done' } });
    assert(r.status === 200, 'E2E: объект успешно переведён в статус «Сдан заказчику»');
    r = await req(`/api/deals/${lifecycleDealId}`);
    assert(r.status === 200 && r.data.deal.stage === 'done'
      && r.data.deal.financials?.actual_snapshot,
      'E2E: после сдачи доступна карточка закрытого объекта и зафиксирован финансовый снимок');
    r = await req(`/api/deals/${lifecycleDealId}`, { method: 'PUT', body: { stage: 'work' } });
    assert(r.status === 409, 'E2E: сданный объект нельзя повторно открыть');

    r = await req('/api/clients', { method: 'POST', body: { name: 'Плохой телефон', phone: '12345' } });
    assert(r.status === 400, 'телефон не в формате +7(XXX)XXX-XX-XX отклонён');
    r = await req('/api/clients', { method: 'POST', body: { name: 'Плохая почта', email: 'bezsobaki.ru' } });
    assert(r.status === 400, 'email без @ отклонён');
    r = await req('/api/clients', { method: 'POST', body: { name: 'Городской', phone: '8 (495) 678-90-12' } });
    assert(r.status === 201, 'городской телефон нормализуется в +7(495)678-90-12');
    r = await req('/api/deals', { method: 'POST', body: { title: 'Склад Тест', client_id: clientId,
      service: 'Аудит', address: 'Москва, ул. Тестовая, 1', area: 1200, amount: 150000, source: 'Сайт',
      next_step: 'Позвонить', next_step_date: '2999-01-01', stage: 'work', contract_amount: 150000, paid: 50000,
      contract_date: '2020-01-01', contract_end_date: '2020-02-01' } });
    assert(r.status === 201, 'объект создан'); const dealId = r.data.id;
    r = await req('/api/state');
    const initialFinance = r.data.deals.find(d => d.id === dealId).financials;
    assert(initialFinance.ready && initialFinance.planned_profit === 150000,
      'плановая прибыль доступна при заполненных сумме и дате договора');
    r = await req(`/api/deals/${dealId}/financials`, { method: 'POST', body: {
      category: 'installation', name: 'Монтаж', planned_amount: 25000 } });
    assert(r.status === 201, 'администратор добавляет затраты на монтаж');
    r = await req(`/api/deals/${dealId}/financials`, { method: 'POST', body: {
      category: 'commissioning', name: 'ПНР', planned_amount: 10000 } });
    assert(r.status === 201, 'администратор добавляет затраты на ПНР');
    r = await req('/api/deals/' + dealId);
    assert(r.data.deal.financials.total_expenses === 35000
      && r.data.deal.financials.planned_profit === 115000,
      'прибыль пересчитывается после добавления монтажа и ПНР');
    r = await req('/api/deals', { method: 'POST', body: { title: 'Мезонин на складе', client_id: clientId,
      service: 'Монтаж', stage: 'contract', amount: 1150000, advance: 690000, paid: 460000 } });
    assert(r.status === 201, 'договор с авансом и оплатой создан');
    const mezzanine = r.data;
    r = await req('/api/state');
    const mezzanineState = r.data.deals.find(d => d.id === mezzanine.id);
    assert(mezzanineState.contract_amount === 1150000 && mezzanineState.unpaid === 0 && mezzanineState.debt === 0,
      'сумма договора подставлена, аванс и оплата вместе уменьшают остаток до нуля');
    const moscowParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow',
      year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const moscowValues = Object.fromEntries(moscowParts.map(x => [x.type, x.value]));
    const moscowYear = Number(moscowValues.year), moscowMonth = Number(moscowValues.month);
    const expectedMonth = `${moscowYear}-${String(moscowMonth).padStart(2, '0')}`;
    const expectedMonthEnd = new Date(Date.UTC(moscowYear, moscowMonth, 0)).toISOString().slice(0, 10);
    assert(mezzanineState.cur_month === expectedMonth && mezzanineState.to_month_end === expectedMonthEnd,
      'месяц и конец месяца рассчитываются по календарю Москвы без сдвига UTC');
    r = await req('/api/clients', { method: 'POST', body: { name: 'Клиент участник теста', phone: '+7 900 000-00-01' } });
    assert(r.status === 201, 'создан клиент для теста участника'); const collabClientId = r.data.id;
    r = await req('/api/deals', { method: 'POST', body: { title: 'Сделка с участником',
      client_id: collabClientId, service: 'Монтаж', amount: 50000, stage: 'work' } });
    assert(r.status === 201, 'создана сделка для проверки прав участника'); const collabDealId = r.data.id;
    r = await req(`/api/deals/${collabDealId}/participants`, { method: 'POST', body: { login: 'Vilkov123' } });
    assert(r.status === 201 && Array.isArray(r.data.participants) && r.data.participants.some(x => x.login === 'Vilkov123'), 'менеджер добавлен участником сделки');
    r = await req(`/api/deals/${collabDealId}/supply/requests`, { method: 'POST', body: {
      title: 'Проблема на чужом объекте', submit: true,
      items: [{ name: 'Тестовое оборудование', qty: 1, unit: 'шт', limit_price: 1000 }] } });
    assert(r.status === 201, 'администратор создал ожидающую согласования заявку на объекте участника');
    r = await req('/api/deals', { method: 'POST', body: { title: 'Автосумма договора',
      service: 'Монтаж', amount: 30000, stage: 'proposal' } });
    assert(r.status === 201, 'сделка для проверки автосуммы создана'); const autoContractId = r.data.id;
    r = await req('/api/deals/' + autoContractId, { method: 'PUT', body: { stage: 'contract' } });
    assert(r.status === 200, 'переход на стадию договора сохранён');
    r = await req('/api/state');
    const autoContract = r.data.deals.find(d => d.id === autoContractId);
    assert(autoContract.contract_amount === 30000 && autoContract.deadline_alert === 'no_date',
      'при переходе в договор сумма сделки подставляется в договор и появляется предупреждение о сроке');
    r = await req(`/api/deals/${dealId}/files`, { method: 'POST', body: {
      filename: 'test-upload.html', mime: 'text/html', stage: 'work',
      data_base64: Buffer.from('<script>document.body.innerHTML="xss"</script>').toString('base64') } });
    assert(r.status === 201, 'HTML-документ прикреплён к своей сделке'); const fileId = r.data.id;
    const htmlView = await fetch(base + `/api/files/${fileId}/view`, { headers: { Cookie: cookie } });
    const htmlCsp = htmlView.headers.get('content-security-policy') || '';
    assert(htmlView.status === 200 && htmlCsp.includes('sandbox') && !htmlCsp.includes('allow-scripts'),
      'HTML-документ открывается только в CSP sandbox без выполнения скриптов');
    r = await req('/api/deals/' + dealId, { method: 'PUT', body: { stage: 'refusal' } });
    assert(r.status === 400, 'отказ без причины отклонён');
    r = await req(`/api/deals/${dealId}/events`, { method: 'POST', body: { kind: 'call', text: 'Обсудили обследование' } });
    assert(r.status === 201, 'запись истории добавлена');
    r = await req(`/api/deals/${dealId}/docs`, { method: 'PUT', body: { doc_key: 'plan', done: true } });
    assert(r.status === 200, 'документ отмечен');
    r = await req('/api/tasks', { method: 'POST', body: { title: 'Подготовить КП', client_id: clientId, due_date: '2999-01-02' } });
    assert(r.status === 201, 'задача создана'); const taskId = r.data.id;
    r = await req('/api/state');
    assert(r.data.deals[0].debt === 100000 && r.data.deals[0].deadline_alert === 'overdue' && r.data.deals[0].docs.plan === true,
      'долг только после срока договора, просрочка срока сигнализируется');
    r = await req('/api/analytics');
    assert(r.data.sources['Сайт'] === 1 && r.data.debts.some(d => d.id === dealId)
      && r.data.deadlines.some(d => d.id === dealId), 'аналитика показывает источник, долг и срок тестового объекта');
    r = await req('/api/deals', { method: 'POST', body: { title: 'ТО Тест', client_id: clientId, service: 'ТО',
      stage: 'work', contract_amount: 20000, paid: 0, contract_date: '2020-01-01' } });
    const toId = r.data.id;
    r = await req('/api/state');
    assert(r.data.deals.find(d => d.id === toId).to_pending === true, 'ТО за месяц не выполнено — сигнал менеджеру');
    r = await req(`/api/deals/${toId}/to-done`, { method: 'POST' });
    assert(r.status === 200, 'ТО отмечено выполненным');
    r = await req('/api/state');
    assert(r.data.deals.find(d => d.id === toId).to_pending === false, 'после отметки ТО сигнал снят');
    r = await req('/api/tasks/' + taskId, { method: 'DELETE' });
    assert(r.status === 200, 'задача мягко удалена');
    r = await req('/api/deals', { method: 'POST', body: { title: 'Объект — полный цикл сдачи',
      client_id: clientId, service: 'Монтаж', stage: 'work', amount: 75000, contract_amount: 75000 } });
    assert(r.status === 201, 'объект полного цикла создан'); const closeDealId = r.data.id;
    r = await req('/api/tasks', { method: 'POST', body: { title: 'Завершить монтаж перед сдачей', deal_id: closeDealId } });
    assert(r.status === 201, 'к объекту полного цикла добавлена задача'); const closeTaskId = r.data.id;
    r = await req('/api/deals/' + closeDealId, { method: 'PUT', body: { stage: 'done' } });
    assert(r.status === 409, 'сдача объекта с незавершёнными задачами запрещена');
    r = await req('/api/tasks/' + closeTaskId, { method: 'PUT', body: { done: true } });
    assert(r.status === 200, 'менеджер завершил задачу перед сдачей объекта');
    r = await req('/api/deals/' + closeDealId, { method: 'PUT', body: { stage: 'done' } });
    assert(r.status === 200, 'объект передан в завершённую стадию');
    r = await req('/api/state');
    const closedDeal = r.data.deals.find(d => d.id === closeDealId);
    assert(closedDeal && closedDeal.stage === 'done' && closedDeal.financials?.actual_snapshot,
      'при сдаче объекта зафиксирован снимок фактической прибыли');
    r = await req('/api/deals/' + closeDealId, { method: 'PUT', body: { stage: 'work' } });
    assert(r.status === 409, 'закрытый объект нельзя повторно открыть');
    r = await req('/api/tasks/' + closeTaskId, { method: 'PUT', body: { title: 'Изменение после сдачи' } });
    assert(r.status === 409, 'задачи закрытого объекта нельзя изменять после фиксации прибыли');
    r = await req('/api/audit');
    assert(r.data.scope === 'all' && r.data.rows.some(x => x.action === 'delete' && x.entity === 'task')
      && r.data.deleted.some(x => x.entity === 'task'), 'аудит admin видит удаление и удалённые записи');
    // управление пользователями (admin)
    r = await req('/api/users', { method: 'POST', body: { login: 'TestUser1', role: 'manager' } });
    assert(r.status === 201 && r.data.temp_password && r.data.temp_password.length >= 12,
      'admin создал пользователя, временный пароль выдан один раз');
    const createdId = r.data.id; let tmpPw = r.data.temp_password;
    r = await req(`/api/users/${createdId}/reset-password`, { method: 'POST' });
    assert(r.status === 200 && r.data.temp_password && r.data.temp_password !== tmpPw, 'сброс пароля выдаёт новый временный');
    tmpPw = r.data.temp_password;
    const adminCookie = cookie; cookie = '';
    r = await req('/api/login', { method: 'POST', body: { login: 'TestUser1', password: tmpPw } });
    assert(r.status === 200 && r.data.must_change === true, 'вход по временному паролю требует смены');
    cookie = adminCookie;
    r = await req('/api/users/' + createdId, { method: 'PUT', body: { disabled: true } });
    assert(r.status === 200, 'пользователь отключён');
    cookie = '';
    r = await req('/api/login', { method: 'POST', body: { login: 'TestUser1', password: tmpPw } });
    assert(r.status === 401, 'отключённый пользователь не может войти');
    cookie = adminCookie;
    r = await req('/api/users/' + createdId, { method: 'PUT', body: { disabled: false } });
    assert(r.status === 200, 'пользователь включён обратно');
    r = await req('/api/audit');
    assert(r.data.rows.some(x => x.action === 'user_create') && r.data.rows.some(x => x.action === 'password_reset')
      && r.data.rows.some(x => x.action === 'user_disable'), 'действия с пользователями в аудите (без паролей)');
    assert(!JSON.stringify(r.data).includes(tmpPw), 'временный пароль не попал в аудит');
    r = await req('/api/tasks', { method: 'POST', body: { title: 'Контрольная задача доступа', client_id: clientId } });
    assert(r.status === 201, 'администратор создал контрольную задачу'); const guardTaskId = r.data.id;
    // менеджер: свой журнал, чужих действий не видно
    cookie = '';
    r = await req('/api/login', { method: 'POST', body: { login: 'Vilkov123', password: env.INITIAL_PASSWORD_VILKOV123 } });
    assert(r.status === 200 && r.data.role === 'manager', 'логин manager');
    const mgrPw = 'Mgr-' + crypto.randomBytes(9).toString('hex');
    await req('/api/change-password', { method: 'POST', body: { current: env.INITIAL_PASSWORD_VILKOV123, next: mgrPw } });
    const managerCookie = cookie;
    r = await req('/api/deals', { method: 'POST', body: { title: 'Объект менеджера — финансы',
      service: 'Монтаж', stage: 'work', amount: 100000, contract_amount: 100000,
      contract_date: '2026-12-01', contract_end_date: '2027-01-01' } });
    assert(r.status === 201, 'менеджер создаёт собственный объект для проверки финансов'); const managerDealId = r.data.id;
    r = await req(`/api/deals/${managerDealId}/financials`, { method: 'POST', body: {
      category: 'installation', name: 'Монтаж', planned_amount: 20000 } });
    assert(r.status === 201, 'менеджер добавляет плановые затраты на монтаж своего объекта');
    r = await req(`/api/deals/${managerDealId}/financials`, { method: 'POST', body: {
      category: 'cash_out', name: 'Кэш-аут бригады', planned_amount: 5000 } });
    assert(r.status === 201, 'заявка менеджера на кэш-аут сохранена');
    const cashOutId = r.data.id;
    r = await req('/api/state');
    const managerFinance = r.data.deals.find(d => d.id === managerDealId).financials;
    assert(managerFinance.planned_profit === 80000 && managerFinance.pending_cash_out === 5000
      && r.data.supply_signals.some(s => s.kind === 'cash_out_pending' && s.deal_id === managerDealId),
      'не согласованный кэш-аут виден как сигнал, но не уменьшает прибыль');
    r = await req(`/api/deal-costs/${cashOutId}/action`, { method: 'POST', body: { action: 'approve' } });
    assert(r.status === 403, 'менеджер не может сам согласовать кэш-аут');
    r = await req(`/api/deals/${collabDealId}/financials`, { method: 'POST', body: {
      category: 'installation', name: 'Затраты назначенного участника', planned_amount: 1000 } });
    assert(r.status === 201, 'назначенный участник добавляет плановые расходы к своему объекту');
    cookie = adminCookie;
    r = await req(`/api/deal-costs/${cashOutId}/action`, { method: 'POST', body: { action: 'approve' } });
    assert(r.status === 200, 'администратор согласует кэш-аут менеджера');
    r = await req(`/api/deals/${managerDealId}`);
    assert(r.status === 200 && r.data.deal.financials.planned_profit === 75000
      && r.data.deal.financials.cash_out === 5000,
      'согласованный кэш-аут включается в расходы и уменьшает прибыль');
    cookie = managerCookie;
    r = await req('/api/state');
    assert(!r.data.supply_signals.some(s => s.kind === 'cash_out_pending' && s.deal_id === managerDealId),
      'после согласования сигнал ожидания кэш-аута исчезает');
    r = await req('/api/state');
    assert(!r.data.deals.some(d => d.id === dealId) && !r.data.clients.some(c => c.id === clientId)
      && !r.data.files.some(f => f.id === fileId), 'state manager не раскрывает чужие сделки, клиентов и файлы');
    assert(r.data.supply_signals.some(s => s.deal_id === collabDealId),
      'менеджер видит сигналы по объекту, в который он добавлен участником');
    assert(r.data.deals.find(d => d.id === collabDealId).attention_visible === true
      && r.data.deals.find(d => d.id === managerDealId).attention_visible === true,
      'создатель и назначенный участник видят сигналы своих объектов');
    assert(!r.data.deals.some(d => d.id === dealId)
      && !r.data.supply_signals.some(s => s.deal_id === dealId),
      'менеджер не видит чужие объекты и сигналы по ним');
    r = await req('/api/analytics');
    assert(r.status === 200 && r.data.debts.every(d => d.id !== dealId)
      && r.data.deadlines.every(d => d.id !== dealId), 'аналитика manager не раскрывает чужие суммы и сроки');
    r = await req('/api/deals', { method: 'POST', body: { title: 'Попытка привязки чужого клиента',
      client_id: clientId, service: 'Аудит', stage: 'new' } });
    assert(r.status === 403, 'manager не создаёт сделку на чужого клиента');
    r = await req('/api/tasks', { method: 'POST', body: { title: 'Чужой клиент', client_id: clientId } });
    assert(r.status === 403, 'manager не создаёт задачу на чужого клиента');
    r = await req('/api/tasks', { method: 'POST', body: { title: 'Чужой объект', deal_id: dealId } });
    assert(r.status === 403, 'manager не создаёт задачу на чужой объект');
    r = await req('/api/tasks/' + guardTaskId, { method: 'PUT', body: { title: 'подмена' } });
    assert(r.status === 403, 'manager не изменяет чужую задачу');
    r = await req('/api/tasks/' + guardTaskId, { method: 'DELETE' });
    assert(r.status === 403, 'manager не удаляет чужую задачу');
    r = await req('/api/deals/' + collabDealId);
    assert(r.status === 200, 'участник может читать карточку сделки');
    r = await req(`/api/deals/${collabDealId}/supply`);
    assert(r.status === 200 && r.data.can_edit_budget === false,
      'участник видит снабжение, но получает can_edit_budget=false');
    r = await req(`/api/deals/${collabDealId}/supply/budget`, { method: 'PUT', body: { budget_amount: 500000 } });
    assert(r.status === 403, 'участник не меняет бюджет чужой сделки');
    r = await req(`/api/deals/${collabDealId}/supply/budget-items`, { method: 'POST', body: {
      items: [{ name: 'запрещённая позиция', qty: 1, unit: 'шт', limit_price: 1 }] } });
    assert(r.status === 403, 'участник не редактирует смету чужой сделки');
    r = await req('/api/deals/' + dealId);
    assert(r.status === 403, 'manager не читает карточку чужой сделки');
    r = await req('/api/deals/' + dealId, { method: 'PUT', body: { title: 'Несанкционированное изменение' } });
    assert(r.status === 403, 'manager не изменяет чужую сделку');
    r = await req('/api/deals/' + dealId, { method: 'DELETE' });
    assert(r.status === 403, 'manager не удаляет чужую сделку');
    r = await req(`/api/deals/${dealId}/files`, { method: 'POST', body: {
      filename: 'forbidden.txt', mime: 'text/plain', data_base64: Buffer.from('x').toString('base64') } });
    assert(r.status === 403, 'manager не загружает файлы в чужую сделку');
    r = await req('/api/files/' + fileId);
    assert(r.status === 403, 'manager не скачивает чужие файлы');
    r = await req('/api/files/' + fileId, { method: 'DELETE' });
    assert(r.status === 403, 'manager не удаляет чужие файлы');
    r = await req('/api/clients/' + clientId, { method: 'DELETE' });
    assert(r.status === 403, 'manager не удаляет чужого клиента');
    r = await req('/api/audit');
    assert(r.data.scope === 'own' && r.data.rows.every(x => x.login === 'Vilkov123'), 'manager видит только свои действия');
    r = await req('/api/users');
    assert(r.status === 403, 'manager не имеет доступа к управлению пользователями');
    console.log('\nSMOKE TEST PASSED');
  } finally {
    srv.kill();
    fs.rmSync(vendorProbe, { force: true });
    try { fs.rmdirSync(vendorDir); } catch {}
        fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exit(1); });
