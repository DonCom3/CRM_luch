'use strict';
/* Командная CRM «ЛучСтрой Групп». Node.js без фреймворков, SQLite (node:sqlite). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const SESSION_DAYS = 14;

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'crm.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','manager')),
  must_change INTEGER NOT NULL DEFAULT 1, disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clients(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT DEFAULT '',
  phone TEXT DEFAULT '', email TEXT DEFAULT '', note TEXT DEFAULT '',
  created_by TEXT, updated_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS deals(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, client_id INTEGER REFERENCES clients(id),
  stage TEXT NOT NULL DEFAULT 'new', service TEXT DEFAULT '', address TEXT DEFAULT '',
  area REAL, amount REAL DEFAULT 0, contract_amount REAL DEFAULT 0,
  advance REAL DEFAULT 0, paid REAL DEFAULT 0, next_payment_date TEXT DEFAULT '',
  source TEXT DEFAULT '', refusal_reason TEXT DEFAULT '',
  prescription_deadline TEXT DEFAULT '', prescription_note TEXT DEFAULT '',
  next_step TEXT DEFAULT '', next_step_date TEXT DEFAULT '',
  contract_date TEXT DEFAULT '', contract_end_date TEXT DEFAULT '', to_done_month TEXT DEFAULT '',
  created_by TEXT, updated_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS deal_events(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  kind TEXT NOT NULL DEFAULT 'comment', text TEXT NOT NULL,
  created_by TEXT, created_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS deal_docs(
  deal_id INTEGER NOT NULL REFERENCES deals(id), doc_key TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at TEXT,
  PRIMARY KEY(deal_id, doc_key));
CREATE TABLE IF NOT EXISTS deal_files(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  stage TEXT NOT NULL DEFAULT 'new', filename TEXT NOT NULL, mime TEXT DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0, data BLOB NOT NULL,
  uploaded_by TEXT, created_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, client_id INTEGER REFERENCES clients(id),
  deal_id INTEGER REFERENCES deals(id), due_date TEXT DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  created_by TEXT, updated_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY, login TEXT, action TEXT NOT NULL, entity TEXT NOT NULL,
  entity_id INTEGER, summary TEXT DEFAULT '', created_at TEXT NOT NULL);
`);

/* Миграция для баз, созданных до появления отключения пользователей */
if (!db.prepare("SELECT name FROM pragma_table_info('users') WHERE name='disabled'").get())
  db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
for (const col of ['contract_date','contract_end_date','to_done_month'])
  if (!db.prepare(`SELECT name FROM pragma_table_info('deals') WHERE name='${col}'`).get())
    db.exec(`ALTER TABLE deals ADD COLUMN ${col} TEXT DEFAULT ''`);

const STAGES = ['new','survey','proposal','contract','work','done','refusal'];
const SERVICES = ['Проектирование','Монтаж','ТО','Аудит','Расчёт рисков и категорий','СОУЭ','Документация для МЧС'];
/* Монтаж и ТО — разные услуги: старые записи «Монтаж и ТО» считаем монтажом, ТО заводится отдельной сделкой */
db.exec("UPDATE deals SET service='Монтаж' WHERE service='Монтаж и ТО'");
const SOURCES = ['Сайт','Звонок','Рекомендация','Другое'];
const DOCS = ['plan','photo','proposal','contract','acts'];
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0,10);

/* ---------- пароли и пользователи ---------- */
function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
function setPassword(userId, password, mustChange = 0) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE users SET pass_hash=?, salt=?, must_change=? WHERE id=?')
    .run(hashPassword(password, salt), salt, mustChange, userId);
}
/* Временный пароль для нового пользователя / сброса: генерируется на сервере,
   показывается admin один раз в интерфейсе и нигде не сохраняется в открытом виде. */
function tempPassword() {
  return crypto.randomBytes(12).toString('base64url'); // 16 символов
}
function checkPassword(user, password) {
  const a = Buffer.from(hashPassword(password, user.salt), 'hex');
  const b = Buffer.from(user.pass_hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/* Пользователи создаются при первом запуске только из переменных окружения.
   Никаких паролей по умолчанию в коде нет. */
const SEED_USERS = [
  { login: 'KVV123', role: 'admin' },
  { login: 'Vilkov123', role: 'manager' },
  { login: 'Lyutyy123', role: 'manager' },
];
for (const u of SEED_USERS) {
  const exists = db.prepare('SELECT id FROM users WHERE login=?').get(u.login);
  if (exists) continue;
  const pw = process.env['INITIAL_PASSWORD_' + u.login.toUpperCase()];
  if (!pw) { console.warn(`[seed] ${u.login}: нет INITIAL_PASSWORD_${u.login.toUpperCase()} — пользователь не создан`); continue; }
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users(login,pass_hash,salt,role,must_change,created_at) VALUES(?,?,?,?,1,?)')
    .run(u.login, hashPassword(pw, salt), salt, u.role, now());
  console.log(`[seed] создан пользователь ${u.login} (${u.role}), при входе потребуется смена пароля`);
}

function audit(login, action, entity, entityId, summary) {
  db.prepare('INSERT INTO audit_log(login,action,entity,entity_id,summary,created_at) VALUES(?,?,?,?,?,?)')
    .run(login, action, entity, entityId ?? null, summary || '', now());
}

/* ---------- HTTP-утилиты ---------- */
function send(res, code, body, type = 'application/json; charset=utf-8') {
  const data = type.startsWith('application/json') ? JSON.stringify(body) : body;
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  res.end(data);
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) reject(new Error('too large')); chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
      catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i > 0) out[part.slice(0,i).trim()] = decodeURIComponent(part.slice(i+1).trim());
  }
  return out;
}
function sessionUser(req) {
  const token = cookies(req).crm_session;
  if (!token) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0`).get(hash, Date.now());
  return row || null;
}
function setSessionCookie(res, token) {
  const attrs = [`crm_session=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
    `Max-Age=${SESSION_DAYS*86400}`];
  if (COOKIE_SECURE) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

/* Защита от перебора паролей: 10 неудачных попыток за 15 минут на IP+логин */
const loginAttempts = new Map();
function loginBlocked(key) {
  const rec = loginAttempts.get(key);
  if (!rec) return false;
  if (Date.now() - rec.first > 15*60*1000) { loginAttempts.delete(key); return false; }
  return rec.count >= 10;
}
function loginFailed(key) {
  const rec = loginAttempts.get(key);
  if (!rec || Date.now() - rec.first > 15*60*1000) loginAttempts.set(key, { count: 1, first: Date.now() });
  else rec.count++;
}

/* ---------- доменная логика ---------- */
function isStalled(d) {
  if (d.stage === 'done' || d.stage === 'refusal') return false;
  if (!d.next_step || !d.next_step_date) return true;
  if (d.next_step_date < today()) return true;
  return (Date.now() - new Date(d.updated_at).getTime()) > 7*86400*1000;
}
function dealRow(d) {
  const docs = {};
  for (const r of db.prepare('SELECT doc_key,done FROM deal_docs WHERE deal_id=?').all(d.id)) docs[r.doc_key] = !!r.done;
  for (const k of DOCS) if (!(k in docs)) docs[k] = false;
  /* Деньги: долг — только по заключённому договору и только после наступления срока.
     Воронка (amount) долгом не является. ТО — ежемесячная услуга со своей логикой. */
  const isTO = d.service === 'ТО';
  const concluded = (d.contract_amount || 0) > 0 && ['contract','work','done'].includes(d.stage);
  const unpaid = concluded ? Math.max(0, d.contract_amount - (d.paid || 0)) : 0;
  const curMonth = today().slice(0,7);
  const prevMonth = new Date(new Date().getFullYear(), new Date().getMonth()-1, 1).toISOString().slice(0,7);
  const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth()+1, 0).toISOString().slice(0,10);
  let debt = 0;
  if (concluded && !isTO && unpaid > 0 && (d.stage === 'done' || (d.contract_end_date && d.contract_end_date < today()))) debt = unpaid;
  if (concluded && isTO && unpaid > 0 && d.to_done_month && d.to_done_month <= prevMonth) debt = unpaid;
  const daysLeft = d.contract_end_date ? Math.round((new Date(d.contract_end_date) - new Date(today())) / 864e5) : null;
  const deadline_alert = (!isTO && concluded && d.stage !== 'done')
    ? (daysLeft === null ? 'no_date' : daysLeft < 0 ? 'overdue' : daysLeft <= 14 ? 'soon' : '') : '';
  const to_pending = isTO && concluded && d.stage !== 'done' && d.to_done_month !== curMonth;
  return { ...d, docs, debt, unpaid, is_to: isTO, days_left: daysLeft, deadline_alert,
    to_pending, to_month_end: monthEnd, cur_month: curMonth, stalled: isStalled(d) };
}
function state() {
  return {
    clients: db.prepare('SELECT * FROM clients WHERE deleted_at IS NULL ORDER BY name').all(),
    deals: db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL ORDER BY updated_at DESC').all().map(dealRow),
    tasks: db.prepare('SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY done, due_date').all(),
    files: db.prepare('SELECT id,deal_id,stage,filename,mime,size,uploaded_by,created_at FROM deal_files WHERE deleted_at IS NULL ORDER BY created_at').all(),
    meta: { stages: STAGES, services: SERVICES, sources: SOURCES, docs: DOCS },
  };
}
const str = (v, max=500) => typeof v === 'string' ? v.trim().slice(0,max) : '';
const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
function validateDeal(b, existing = {}) {
  const d = { ...existing };
  if (b.title !== undefined) d.title = str(b.title, 200);
  if (!d.title) return { error: 'Нужно название объекта' };
  if (b.client_id !== undefined) d.client_id = b.client_id ? Number(b.client_id) : null;
  if (b.stage !== undefined) { if (!STAGES.includes(b.stage)) return { error: 'Неизвестная стадия' }; d.stage = b.stage; }
  if (b.service !== undefined) d.service = SERVICES.includes(b.service) ? b.service : '';
  for (const f of ['address','next_payment_date','prescription_deadline','prescription_note','next_step','next_step_date','refusal_reason','contract_date','contract_end_date'])
    if (b[f] !== undefined) d[f] = str(b[f]);
  if (b.source !== undefined) d.source = SOURCES.includes(b.source) ? b.source : '';
  if (b.area !== undefined) d.area = b.area === '' || b.area === null ? null : num(b.area);
  for (const f of ['amount','contract_amount','advance','paid']) if (b[f] !== undefined) d[f] = num(b[f]);
  if (d.stage === 'refusal' && !d.refusal_reason) return { error: 'При стадии «Отказ» причина обязательна' };
  return { deal: d };
}
function diffSummary(before, after, fields) {
  const parts = [];
  for (const f of fields) if (String(before[f] ?? '') !== String(after[f] ?? ''))
    parts.push(`${f}: «${before[f] ?? ''}» → «${after[f] ?? ''}»`);
  return parts.join('; ');
}

/* Валидация клиента: телефон только в формате +7(XXX)XXX-XX-XX (мобильный или рабочий),
   email только с @ и доменом, ограничения длины полей. */
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  let d = digits;
  if (d.length === 10) d = '7' + d;
  if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  if (d.length !== 11 || d[0] !== '7') return null;
  const code = d.slice(1,4);
  if (!/^[3-9]\d\d$/.test(code)) return null; // мобильные 9xx, городские 3xx/4xx/8xx
  return `+7(${code})${d.slice(4,7)}-${d.slice(7,9)}-${d.slice(9,11)}`;
}
function validateClient(b, existing = {}) {
  const c = { ...existing };
  if (b.name !== undefined) c.name = str(b.name, 200);
  if (!c.name || c.name.length < 2) return { error: 'Название клиента — от 2 до 200 символов' };
  if (b.contact !== undefined) c.contact = str(b.contact, 100);
  if (b.note !== undefined) c.note = str(b.note, 500);
  if (b.phone !== undefined) {
    const p = normalizePhone(b.phone);
    if (p === null) return { error: 'Телефон должен быть в формате +7(XXX)XXX-XX-XX, например +7(985)000-00-00 или +7(495)000-00-00' };
    c.phone = p;
  }
  if (b.email !== undefined) {
    const e = str(b.email, 100).toLowerCase();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e))
      return { error: 'Email должен быть в формате name@company.ru (с символом @ и доменом)' };
    c.email = e;
  }
  if (!c.phone && !c.email) return { error: 'Укажите телефон или email клиента' };
  return { client: c };
}

/* ---------- маршруты API ---------- */
async function api(req, res, url) {
  const p = url.pathname;
  const method = req.method;
  if (p === '/api/health') return send(res, 200, { ok: true });

  if (p === '/api/login' && method === 'POST') {
    const b = await readBody(req);
    const login = str(b.login, 64), password = typeof b.password === 'string' ? b.password : '';
    const key = (req.socket.remoteAddress || '') + '|' + login.toLowerCase();
    if (loginBlocked(key)) return send(res, 429, { error: 'Слишком много попыток. Подождите 15 минут.' });
    const user = db.prepare('SELECT * FROM users WHERE login=?').get(login);
    if (!user || user.disabled || !checkPassword(user, password)) {
      loginFailed(key);
      audit(login || '?', 'login_failed', 'auth', null, 'Неудачная попытка входа');
      return send(res, 401, { error: 'Неверный логин или пароль' });
    }
    loginAttempts.delete(key);
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
      .run(crypto.createHash('sha256').update(token).digest('hex'), user.id, Date.now() + SESSION_DAYS*86400*1000);
    setSessionCookie(res, token);
    audit(user.login, 'login', 'auth', user.id, 'Вход в CRM');
    return send(res, 200, { login: user.login, role: user.role, must_change: !!user.must_change });
  }

  const user = sessionUser(req);
  if (!user) {
    /* Прямая ссылка на бэкап без входа: отправить на экран входа, а не показывать JSON */
    if (p === '/api/backup' && method === 'GET') {
      res.writeHead(302, { Location: '/' }); return res.end();
    }
    return send(res, 401, { error: 'Нужен вход' });
  }

  if (p === '/api/logout' && method === 'POST') {
    const token = cookies(req).crm_session;
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?')
      .run(crypto.createHash('sha256').update(token).digest('hex'));
    res.setHeader('Set-Cookie', 'crm_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/me') return send(res, 200, { login: user.login, role: user.role, must_change: !!user.must_change });

  if (p === '/api/change-password' && method === 'POST') {
    const b = await readBody(req);
    const cur = typeof b.current === 'string' ? b.current : '';
    const next = typeof b.next === 'string' ? b.next : '';
    if (!checkPassword(user, cur)) return send(res, 400, { error: 'Текущий пароль неверный' });
    if (next.length < 10) return send(res, 400, { error: 'Новый пароль — минимум 10 символов' });
    if (next === cur) return send(res, 400, { error: 'Новый пароль должен отличаться от текущего' });
    setPassword(user.id, next);
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(user.id,
      crypto.createHash('sha256').update(cookies(req).crm_session || '').digest('hex'));
    audit(user.login, 'password_change', 'auth', user.id, 'Смена пароля');
    return send(res, 200, { ok: true });
  }

  if (user.must_change) return send(res, 403, { error: 'Сначала смените начальный пароль', must_change: true });
  if (method !== 'GET' && req.headers['x-requested-with'] !== 'fetch')
    return send(res, 403, { error: 'Запрос отклонён (CSRF-защита)' });

  if (p === '/api/state' && method === 'GET') return send(res, 200, state());

  /* Резервная копия базы — только admin. Файл можно развернуть на любом сервере:
     положить как crm.db в DATA_DIR нового экземпляра CRM. */
  if (p === '/api/backup' && method === 'GET') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Только для администратора' });
    const tmp = path.join(DATA_DIR, 'backup-download.db');
    try { fs.rmSync(tmp, { force: true }); } catch {}
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const data = fs.readFileSync(tmp);
    try { fs.rmSync(tmp, { force: true }); } catch {}
    audit(user.login, 'update', 'backup', null, 'Скачана резервная копия базы CRM');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="crm-backup-${today()}.db"`,
      'Content-Length': data.length });
    return res.end(data);
  }

  /* клиенты */
  if (p === '/api/clients' && method === 'POST') {
    const b = await readBody(req);
    const v = validateClient(b);
    if (v.error) return send(res, 400, { error: v.error });
    const c = v.client;
    const r = db.prepare(`INSERT INTO clients(name,contact,phone,email,note,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(c.name, c.contact || '', c.phone || '', c.email || '', c.note || '',
      user.login, user.login, now(), now());
    audit(user.login, 'create', 'client', Number(r.lastInsertRowid), `Создан клиент «${c.name}»`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  let m = p.match(/^\/api\/clients\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Клиент не найден' });
    if (method === 'DELETE') {
      db.prepare('UPDATE clients SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'client', id, `Удалён клиент «${cur.name}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    const v = validateClient(b, cur);
    if (v.error) return send(res, 400, { error: v.error });
    const next = { name: v.client.name, contact: v.client.contact || '', phone: v.client.phone || '',
      email: v.client.email || '', note: v.client.note || '' };
    db.prepare('UPDATE clients SET name=?,contact=?,phone=?,email=?,note=?,updated_by=?,updated_at=? WHERE id=?')
      .run(next.name, next.contact, next.phone, next.email, next.note, user.login, now(), id);
    audit(user.login, 'update', 'client', id, `Клиент «${cur.name}»: ` + diffSummary(cur, next, Object.keys(next)));
    return send(res, 200, { ok: true });
  }

  /* объекты / сделки */
  if (p === '/api/deals' && method === 'POST') {
    const b = await readBody(req);
    const v = validateDeal(b, { stage: 'new' });
    if (v.error) return send(res, 400, { error: v.error });
    const d = v.deal;
    const r = db.prepare(`INSERT INTO deals(title,client_id,stage,service,address,area,amount,contract_amount,
      advance,paid,next_payment_date,source,refusal_reason,prescription_deadline,prescription_note,
      next_step,next_step_date,contract_date,contract_end_date,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(d.title, d.client_id ?? null, d.stage, d.service || '',
      d.address || '', d.area ?? null, d.amount || 0, d.contract_amount || 0, d.advance || 0, d.paid || 0,
      d.next_payment_date || '', d.source || '', d.refusal_reason || '', d.prescription_deadline || '',
      d.prescription_note || '', d.next_step || '', d.next_step_date || '', d.contract_date || '', d.contract_end_date || '', user.login, user.login, now(), now());
    const id = Number(r.lastInsertRowid);
    audit(user.login, 'create', 'deal', id, `Создан объект «${d.title}»`);
    return send(res, 201, { id });
  }
  m = p.match(/^\/api\/deals\/(\d+)$/);
  if (m && method === 'GET') {
    const d = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!d) return send(res, 404, { error: 'Объект не найден' });
    const events = db.prepare('SELECT * FROM deal_events WHERE deal_id=? AND deleted_at IS NULL ORDER BY created_at DESC').all(d.id);
    return send(res, 200, { deal: dealRow(d), events });
  }
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Объект не найден' });
    if (method === 'DELETE') {
      db.prepare('UPDATE deals SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'deal', id, `Удалён объект «${cur.title}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    const v = validateDeal(b, cur);
    if (v.error) return send(res, 400, { error: v.error });
    const d = v.deal;
    db.prepare(`UPDATE deals SET title=?,client_id=?,stage=?,service=?,address=?,area=?,amount=?,
      contract_amount=?,advance=?,paid=?,next_payment_date=?,source=?,refusal_reason=?,
      prescription_deadline=?,prescription_note=?,next_step=?,next_step_date=?,contract_date=?,contract_end_date=?,updated_by=?,updated_at=? WHERE id=?`)
      .run(d.title, d.client_id ?? null, d.stage, d.service || '', d.address || '', d.area ?? null,
        d.amount || 0, d.contract_amount || 0, d.advance || 0, d.paid || 0, d.next_payment_date || '',
        d.source || '', d.refusal_reason || '', d.prescription_deadline || '', d.prescription_note || '',
        d.next_step || '', d.next_step_date || '', d.contract_date || '', d.contract_end_date || '', user.login, now(), id);
    const fields = ['title','stage','service','address','area','amount','contract_amount','advance','paid',
      'next_payment_date','source','refusal_reason','prescription_deadline','next_step','next_step_date','contract_date','contract_end_date'];
    audit(user.login, 'update', 'deal', id, `Объект «${cur.title}»: ` + (diffSummary(cur, d, fields) || 'без изменений полей'));
    return send(res, 200, { ok: true });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/events$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    const b = await readBody(req);
    const kind = ['call','meeting','comment'].includes(b.kind) ? b.kind : 'comment';
    const text = str(b.text, 2000);
    if (!text) return send(res, 400, { error: 'Пустая запись истории' });
    const r = db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(id, kind, text, user.login, now());
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
    audit(user.login, 'create', 'deal_event', Number(r.lastInsertRowid), `История объекта «${deal.title}» (${kind}): ${text.slice(0,120)}`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/events\/(\d+)$/);
  if (m && method === 'DELETE') {
    const ev = db.prepare('SELECT * FROM deal_events WHERE id=? AND deal_id=? AND deleted_at IS NULL').get(Number(m[2]), Number(m[1]));
    if (!ev) return send(res, 404, { error: 'Запись не найдена' });
    db.prepare('UPDATE deal_events SET deleted_at=? WHERE id=?').run(now(), ev.id);
    audit(user.login, 'delete', 'deal_event', ev.id, `Удалена запись истории: ${ev.text.slice(0,120)}`);
    return send(res, 200, { ok: true });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/docs$/);
  if (m && method === 'PUT') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    const b = await readBody(req);
    if (!DOCS.includes(b.doc_key)) return send(res, 400, { error: 'Неизвестный документ' });
    db.prepare(`INSERT INTO deal_docs(deal_id,doc_key,done,updated_by,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(deal_id,doc_key) DO UPDATE SET done=excluded.done, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
      .run(id, b.doc_key, b.done ? 1 : 0, user.login, now());
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
    audit(user.login, 'update', 'deal_doc', id, `Документ «${b.doc_key}» объекта «${deal.title}»: ${b.done ? 'готов' : 'не готов'}`);
    return send(res, 200, { ok: true });
  }

  m = p.match(/^\/api\/deals\/(\d+)\/to-done$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    const month = today().slice(0,7);
    db.prepare('UPDATE deals SET to_done_month=?, updated_by=?, updated_at=? WHERE id=?').run(month, user.login, now(), id);
    audit(user.login, 'update', 'deal', id, `ТО за ${month} выполнено по объекту «${deal.title}»`);
    return send(res, 200, { ok: true, month });
  }

  /* файлы документов по стадиям сделки: КП, договор, счёт, КС-2/КС-3, исполнительная и т.д. */
  m = p.match(/^\/api\/deals\/(\d+)\/files$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    const b = await readBody(req, 16e6);
    const stage = STAGES.includes(b.stage) ? b.stage : deal.stage;
    const filename = str(b.filename, 200).replace(/[\\/]/g, '_');
    if (!filename || !b.data_base64) return send(res, 400, { error: 'Не выбран файл' });
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const allowed = ['pdf','doc','docx','xls','xlsx','jpg','jpeg','png','zip','dwg','txt'];
    if (!allowed.includes(ext)) return send(res, 400, { error: 'Такой тип файла нельзя: разрешены PDF, Word, Excel, фото, ZIP, DWG' });
    const data = Buffer.from(String(b.data_base64), 'base64');
    if (!data.length) return send(res, 400, { error: 'Файл пустой' });
    if (data.length > 10 * 1024 * 1024) return send(res, 400, { error: 'Файл больше 10 МБ' });
    const r = db.prepare(`INSERT INTO deal_files(deal_id,stage,filename,mime,size,data,uploaded_by,created_at)
      VALUES(?,?,?,?,?,?,?,?)`).run(id, stage, filename, str(b.mime, 100), data.length, data, user.login, now());
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
    audit(user.login, 'create', 'deal_file', Number(r.lastInsertRowid),
      `К объекту «${deal.title}» прикреплён документ «${filename}» (стадия ${stage})`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/files\/(\d+)$/);
  if (m && method === 'GET') {
    const f = db.prepare('SELECT * FROM deal_files WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!f) return send(res, 404, { error: 'Файл не найден' });
    res.writeHead(200, { 'Content-Type': f.mime || 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      'X-Content-Type-Options': 'nosniff' });
    return res.end(f.data);
  }
  if (m && method === 'DELETE') {
    const f = db.prepare('SELECT * FROM deal_files WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!f) return send(res, 404, { error: 'Файл не найден' });
    db.prepare('UPDATE deal_files SET deleted_at=? WHERE id=?').run(now(), f.id);
    audit(user.login, 'delete', 'deal_file', f.id, `Удалён документ «${f.filename}»`);
    return send(res, 200, { ok: true });
  }

  /* задачи */
  if (p === '/api/tasks' && method === 'POST') {
    const b = await readBody(req); const title = str(b.title, 300);
    if (!title) return send(res, 400, { error: 'Нужно название задачи' });
    const r = db.prepare(`INSERT INTO tasks(title,client_id,deal_id,due_date,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?)`).run(title, b.client_id ? Number(b.client_id) : null,
      b.deal_id ? Number(b.deal_id) : null, str(b.due_date, 32), user.login, user.login, now(), now());
    audit(user.login, 'create', 'task', Number(r.lastInsertRowid), `Создана задача «${title}»`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/tasks\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM tasks WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Задача не найдена' });
    if (method === 'DELETE') {
      db.prepare('UPDATE tasks SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'task', id, `Удалена задача «${cur.title}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    const next = { title: str(b.title,300) || cur.title,
      due_date: b.due_date !== undefined ? str(b.due_date,32) : cur.due_date,
      done: b.done !== undefined ? (b.done ? 1 : 0) : cur.done };
    db.prepare('UPDATE tasks SET title=?,due_date=?,done=?,updated_by=?,updated_at=? WHERE id=?')
      .run(next.title, next.due_date, next.done, user.login, now(), id);
    audit(user.login, 'update', 'task', id, `Задача «${cur.title}»: ` + diffSummary(cur, next, ['title','due_date','done']));
    return send(res, 200, { ok: true });
  }

  /* аналитика */
  if (p === '/api/analytics' && method === 'GET') {
    const deals = db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL').all().map(dealRow);
    const countBy = (arr, f) => arr.reduce((acc, x) => { const k = f(x) || 'Не указан'; acc[k] = (acc[k]||0)+1; return acc; }, {});
    return send(res, 200, {
      sources: countBy(deals, d => d.source),
      services: SERVICES.map(sv => { const ds = deals.filter(d => d.service === sv);
        return { service: sv, count: ds.length, sum: ds.reduce((a,d) => a + (d.amount||0), 0),
          active: ds.filter(d => d.stage !== 'done' && d.stage !== 'refusal').length }; }),
      refusals: countBy(deals.filter(d => d.stage === 'refusal'), d => d.refusal_reason),
      debts: deals.filter(d => d.debt > 0)
        .map(d => ({ id: d.id, title: d.title, debt: d.debt, contract_end_date: d.contract_end_date, next_payment_date: d.next_payment_date })),
      deadlines: deals.filter(d => d.deadline_alert)
        .map(d => ({ id: d.id, title: d.title, alert: d.deadline_alert, days_left: d.days_left, contract_end_date: d.contract_end_date }))
        .sort((a,b) => (a.days_left ?? 999) - (b.days_left ?? 999)),
      to_pending: deals.filter(d => d.to_pending)
        .map(d => ({ id: d.id, title: d.title, to_month_end: d.to_month_end, to_done_month: d.to_done_month })),
      stalled: deals.filter(d => d.stalled).map(d => ({ id: d.id, title: d.title, stage: d.stage, next_step: d.next_step, next_step_date: d.next_step_date })),
      prescriptions: deals.filter(d => d.prescription_deadline && d.stage !== 'done' && d.stage !== 'refusal')
        .sort((a,b) => a.prescription_deadline.localeCompare(b.prescription_deadline))
        .map(d => ({ id: d.id, title: d.title, deadline: d.prescription_deadline, overdue: d.prescription_deadline < today() })),
    });
  }

  /* управление пользователями — только admin */
  if (p === '/api/users' || p.startsWith('/api/users/')) {
    if (user.role !== 'admin') return send(res, 403, { error: 'Только для администратора' });
    if (p === '/api/users' && method === 'GET') {
      return send(res, 200, { users: db.prepare(
        'SELECT id,login,role,must_change,disabled,created_at FROM users ORDER BY id').all() });
    }
    if (p === '/api/users' && method === 'POST') {
      const b = await readBody(req);
      const login = str(b.login, 64);
      const role = b.role === 'admin' ? 'admin' : 'manager';
      if (!/^[A-Za-z0-9_.-]{3,64}$/.test(login))
        return send(res, 400, { error: 'Логин: 3–64 символа, латиница, цифры, _ . -' });
      if (db.prepare('SELECT id FROM users WHERE login=?').get(login))
        return send(res, 400, { error: 'Пользователь с таким логином уже есть' });
      const tmp = tempPassword();
      const salt = crypto.randomBytes(16).toString('hex');
      const r = db.prepare('INSERT INTO users(login,pass_hash,salt,role,must_change,created_at) VALUES(?,?,?,?,1,?)')
        .run(login, hashPassword(tmp, salt), salt, role, now());
      audit(user.login, 'user_create', 'user', Number(r.lastInsertRowid),
        `Создан пользователь ${login} (${role}), выдан временный пароль`);
      return send(res, 201, { id: Number(r.lastInsertRowid), login, role, temp_password: tmp });
    }
    let um = p.match(/^\/api\/users\/(\d+)\/reset-password$/);
    if (um && method === 'POST') {
      const target = db.prepare('SELECT * FROM users WHERE id=?').get(Number(um[1]));
      if (!target) return send(res, 404, { error: 'Пользователь не найден' });
      const tmp = tempPassword();
      setPassword(target.id, tmp, 1);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
      audit(user.login, 'password_reset', 'user', target.id,
        `Сброшен пароль пользователя ${target.login}, выдан временный пароль`);
      return send(res, 200, { login: target.login, temp_password: tmp });
    }
    um = p.match(/^\/api\/users\/(\d+)$/);
    if (um && method === 'PUT') {
      const target = db.prepare('SELECT * FROM users WHERE id=?').get(Number(um[1]));
      if (!target) return send(res, 404, { error: 'Пользователь не найден' });
      const b = await readBody(req);
      if (b.disabled !== undefined) {
        if (target.id === user.id && b.disabled)
          return send(res, 400, { error: 'Нельзя отключить самого себя' });
        db.prepare('UPDATE users SET disabled=? WHERE id=?').run(b.disabled ? 1 : 0, target.id);
        if (b.disabled) db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
        audit(user.login, b.disabled ? 'user_disable' : 'user_enable', 'user', target.id,
          `${b.disabled ? 'Отключён' : 'Включён'} пользователь ${target.login}`);
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Не найдено' });
  }

  /* журнал: admin видит всё, manager — только свои действия */
  if (p === '/api/audit' && method === 'GET') {
    const rows = user.role === 'admin'
      ? db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 500').all()
      : db.prepare('SELECT * FROM audit_log WHERE login=? ORDER BY id DESC LIMIT 500').all(user.login);
    let deleted = [];
    if (user.role === 'admin') {
      deleted = [
        ...db.prepare("SELECT id,name AS title,deleted_at,updated_by FROM clients WHERE deleted_at IS NOT NULL").all().map(x => ({...x, entity:'client'})),
        ...db.prepare("SELECT id,title,deleted_at,updated_by FROM deals WHERE deleted_at IS NOT NULL").all().map(x => ({...x, entity:'deal'})),
        ...db.prepare("SELECT id,title,deleted_at,updated_by FROM tasks WHERE deleted_at IS NOT NULL").all().map(x => ({...x, entity:'task'})),
      ].sort((a,b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
    }
    return send(res, 200, { rows, deleted, scope: user.role === 'admin' ? 'all' : 'own' });
  }

  return send(res, 404, { error: 'Не найдено' });
}

/* ---------- статика ---------- */
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.normalize(path.join(PUBLIC_DIR, file));
    if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory())
      return send(res, 404, 'Не найдено', 'text/plain; charset=utf-8');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Внутренняя ошибка' });
  }
});
server.listen(PORT, () => console.log(`CRM «ЛучСтрой Групп» слушает порт ${PORT}, база: ${DATA_DIR}/crm.db`));
