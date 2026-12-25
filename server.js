'use strict';
/* Командная CRM «ЛучСтрой Групп». Node.js без фреймворков, SQLite (node:sqlite). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createPush, recipients } = require('./push');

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
CREATE TABLE IF NOT EXISTS leads(
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
  title TEXT NOT NULL, service TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'first_contact',
  source TEXT DEFAULT '', estimated_amount REAL NOT NULL DEFAULT 0,
  address TEXT DEFAULT '', area REAL, next_step TEXT DEFAULT '', next_step_date TEXT DEFAULT '',
  notes TEXT DEFAULT '', lost_reason TEXT DEFAULT '', converted_deal_id INTEGER REFERENCES deals(id),
  created_by TEXT NOT NULL, updated_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  deleted_at TEXT);
CREATE INDEX IF NOT EXISTS idx_leads_client ON leads(client_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_leads_owner_stage ON leads(created_by, stage, deleted_at);
CREATE TABLE IF NOT EXISTS lead_events(
  id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES leads(id),
  kind TEXT NOT NULL DEFAULT 'comment', text TEXT NOT NULL,
  created_by TEXT NOT NULL, created_at TEXT NOT NULL);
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
CREATE TABLE IF NOT EXISTS deal_participants(
  deal_id INTEGER NOT NULL REFERENCES deals(id), login TEXT NOT NULL,
  added_by TEXT, created_at TEXT, PRIMARY KEY(deal_id, login));
CREATE TABLE IF NOT EXISTS deal_messages(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  login TEXT NOT NULL, text TEXT DEFAULT '', file_id INTEGER REFERENCES deal_files(id),
  created_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS deal_reads(
  deal_id INTEGER NOT NULL REFERENCES deals(id), login TEXT NOT NULL,
  last_read_message_id INTEGER NOT NULL DEFAULT 0, read_at TEXT,
  PRIMARY KEY(deal_id, login));
CREATE TABLE IF NOT EXISTS deal_deliveries(
  deal_id INTEGER NOT NULL REFERENCES deals(id), login TEXT NOT NULL,
  last_delivered_message_id INTEGER NOT NULL DEFAULT 0, delivered_at TEXT,
  PRIMARY KEY(deal_id, login));
CREATE TABLE IF NOT EXISTS task_participants(task_id INTEGER NOT NULL REFERENCES tasks(id), login TEXT NOT NULL, added_by TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(task_id,login));
CREATE TABLE IF NOT EXISTS chat_threads(id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('direct','task')), title TEXT NOT NULL DEFAULT '', task_id INTEGER REFERENCES tasks(id), direct_key TEXT UNIQUE, created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS chat_thread_members(thread_id INTEGER NOT NULL REFERENCES chat_threads(id), login TEXT NOT NULL, added_by TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(thread_id,login));
CREATE TABLE IF NOT EXISTS chat_thread_files(id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES chat_threads(id), filename TEXT NOT NULL, mime TEXT DEFAULT '', size INTEGER NOT NULL DEFAULT 0, data BLOB NOT NULL, uploaded_by TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS chat_thread_messages(id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES chat_threads(id), login TEXT NOT NULL, text TEXT DEFAULT '', file_id INTEGER REFERENCES chat_thread_files(id), created_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS chat_thread_reads(thread_id INTEGER NOT NULL REFERENCES chat_threads(id), login TEXT NOT NULL, last_read_message_id INTEGER NOT NULL DEFAULT 0, read_at TEXT, PRIMARY KEY(thread_id,login));
CREATE TABLE IF NOT EXISTS chat_thread_deliveries(thread_id INTEGER NOT NULL REFERENCES chat_threads(id), login TEXT NOT NULL, last_delivered_message_id INTEGER NOT NULL DEFAULT 0, delivered_at TEXT, PRIMARY KEY(thread_id,login));
CREATE INDEX IF NOT EXISTS idx_deal_messages_chat ON deal_messages(deal_id, id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_thread_messages_chat ON chat_thread_messages(thread_id,id,deleted_at);
CREATE INDEX IF NOT EXISTS idx_thread_members_login ON chat_thread_members(login,thread_id);
CREATE TABLE IF NOT EXISTS suppliers(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT DEFAULT '',
  phone TEXT DEFAULT '', email TEXT DEFAULT '', note TEXT DEFAULT '',
  created_by TEXT, updated_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS deal_budget_items(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  name TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, unit TEXT DEFAULT 'шт',
  limit_price REAL NOT NULL DEFAULT 0, created_by TEXT,
  created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS supply_requests(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  title TEXT NOT NULL DEFAULT 'Заявка на материалы', status TEXT NOT NULL DEFAULT 'draft',
  reject_reason TEXT DEFAULT '', approved_by TEXT, selected_offer_id INTEGER,
  payment_date TEXT DEFAULT '', delivery_date TEXT DEFAULT '',
  paid_at TEXT, received_at TEXT, overrun_confirmed INTEGER NOT NULL DEFAULT 0,
  created_by TEXT, updated_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS supply_request_items(
  id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES supply_requests(id),
  budget_item_id INTEGER, name TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1,
  unit TEXT DEFAULT 'шт', limit_price REAL NOT NULL DEFAULT 0,
  due_date TEXT DEFAULT '', comment TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS supply_offers(
  id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES supply_requests(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  delivery_cost REAL NOT NULL DEFAULT 0, delivery_days INTEGER,
  payment_terms TEXT DEFAULT '', file_id INTEGER REFERENCES deal_files(id),
  created_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS supply_offer_items(
  id INTEGER PRIMARY KEY, offer_id INTEGER NOT NULL REFERENCES supply_offers(id),
  request_item_id INTEGER, name TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1,
  unit TEXT DEFAULT 'шт', price REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS deal_cost_items(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL REFERENCES deals(id),
  category TEXT NOT NULL CHECK(category IN ('installation','commissioning','cash_out','other')),
  name TEXT NOT NULL, planned_amount REAL NOT NULL CHECK(planned_amount >= 0),
  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending','approved','rejected')),
  created_by TEXT NOT NULL, approved_by TEXT, approved_at TEXT,
  actual_amount REAL, payment_status TEXT NOT NULL DEFAULT 'unpaid',
  paid_by TEXT, paid_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);
CREATE INDEX IF NOT EXISTS idx_deal_cost_items_deal ON deal_cost_items(deal_id, deleted_at, status);
CREATE TABLE IF NOT EXISTS deal_profit_snapshots(
  id INTEGER PRIMARY KEY, deal_id INTEGER NOT NULL UNIQUE REFERENCES deals(id),
  contract_amount REAL NOT NULL, equipment_actual REAL NOT NULL,
  installation_actual REAL NOT NULL, commissioning_actual REAL NOT NULL,
  cash_out_actual REAL NOT NULL, other_actual REAL NOT NULL,
  actual_expenses REAL NOT NULL, base_actual_profit REAL NOT NULL,
  adjustment_amount REAL NOT NULL DEFAULT 0, actual_profit REAL NOT NULL,
  margin_percent REAL NOT NULL, task_count INTEGER NOT NULL DEFAULT 0,
  details_json TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  adjustment_reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS deal_profit_snapshot_history(
  id INTEGER PRIMARY KEY, snapshot_id INTEGER NOT NULL REFERENCES deal_profit_snapshots(id),
  previous_adjustment REAL NOT NULL, new_adjustment REAL NOT NULL,
  reason TEXT NOT NULL, changed_by TEXT NOT NULL, changed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY, login TEXT, action TEXT NOT NULL, entity TEXT NOT NULL,
  entity_id INTEGER, summary TEXT DEFAULT '', created_at TEXT NOT NULL);
`);

/* Общие клиенты, загруженные из реестра. */
if (!db.prepare("SELECT name FROM pragma_table_info('clients') WHERE name='shared'").get()) db.exec('ALTER TABLE clients ADD COLUMN shared INTEGER NOT NULL DEFAULT 0');

/* Миграция для баз, созданных до появления отключения пользователей */
if (!db.prepare("SELECT name FROM pragma_table_info('users') WHERE name='disabled'").get())
  db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
if (!db.prepare("SELECT name FROM pragma_table_info('users') WHERE name='last_seen_at'").get())
  db.exec('ALTER TABLE users ADD COLUMN last_seen_at TEXT');
for (const [col, def] of [['full_name', "TEXT NOT NULL DEFAULT ''"], ['phone', "TEXT NOT NULL DEFAULT ''"], ['email', "TEXT NOT NULL DEFAULT ''"]])
  if (!db.prepare(`SELECT name FROM pragma_table_info('users') WHERE name='${col}'`).get())
    db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
if (!db.prepare("SELECT name FROM pragma_table_info('deals') WHERE name='budget_amount'").get())
  db.exec('ALTER TABLE deals ADD COLUMN budget_amount REAL NOT NULL DEFAULT 0');
for (const [col, def] of [
  ['actual_amount', 'REAL'], ['payment_status', "TEXT NOT NULL DEFAULT 'unpaid'"],
  ['paid_by', 'TEXT'], ['paid_at', 'TEXT']
]) {
  if (!db.prepare("SELECT name FROM pragma_table_info('deal_cost_items') WHERE name=?").get(col))
    db.exec(`ALTER TABLE deal_cost_items ADD COLUMN ${col} ${def}`);
}
for (const col of ['contract_date','contract_end_date','to_done_month'])
  if (!db.prepare(`SELECT name FROM pragma_table_info('deals') WHERE name='${col}'`).get())
    db.exec(`ALTER TABLE deals ADD COLUMN ${col} TEXT DEFAULT ''`);

const STAGES = ['new','survey','proposal','contract','work','done','refusal'];
const OBJECT_STAGES = ['contract','work','done','refusal'];
const STAGE_LABELS = { new:'Новая заявка', survey:'Обследование', proposal:'КП и смета',
  contract:'Договор', work:'Работы', done:'Сдан заказчику', refusal:'Отказ' };
const SALES_STAGES = ['first_contact','contacted','needs','meeting','proposal','negotiation','won','lost'];
const SALES_STAGE_LABELS = {
  first_contact:'Первое касание', contacted:'Контакт установлен',
  needs:'Выявление потребности', meeting:'Встреча / обследование',
  proposal:'Подготовка КП', negotiation:'Переговоры',
  won:'Сделка заключена', lost:'Отказ'
};
/* Веб-пуши: VAPID-ключи генерируются один раз и живут в БД (settings),
   подписки не умирают при рестарте/деплое. */
const push = createPush(db);
const SERVICES = ['Проектирование','Монтаж','ТО','Аудит','Расчёт рисков и категорий','Документация для МЧС'];
/* СОУЭ — часть монтажа, а не самостоятельная услуга. Переносим старые сделки и продажи,
   сохраняя все суммы, стадии, связи, документы и историю событий. */
db.exec("UPDATE deals SET service='Монтаж' WHERE service='СОУЭ'");
db.exec("UPDATE leads SET service='Монтаж' WHERE service='СОУЭ'");
/* Монтаж и ТО — разные услуги: старые записи «Монтаж и ТО» считаем монтажом, ТО заводится отдельной сделкой */
db.exec("UPDATE deals SET service='Монтаж' WHERE service='Монтаж и ТО'");
const SOURCES = ['Сайт','Звонок','Рекомендация','Другое'];
const DOCS = ['plan','photo','proposal','contract','acts'];
const now = () => new Date().toISOString();
/* CRM ведёт договорные сроки по московскому календарю, независимо от UTC сервера. */
const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${v.year}-${v.month}-${v.day}`;
};
const addDateDays = (dateKey, days) =>
  new Date(Date.parse(`${dateKey}T00:00:00.000Z`) + days * 864e5).toISOString().slice(0,10);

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


/* Демонстрационные данные включаются ТОЛЬКО явным флагом CRM_DEMO_DATA=1.
   Используются только тестовые контакты/объекты; production по умолчанию не затрагивается. */
if (process.env.CRM_DEMO_DATA === '1') {
  const demoExists = db.prepare("SELECT id FROM clients WHERE name='ДЕМО · ООО СеверПожМонтаж' AND deleted_at IS NULL").get();
  if (!demoExists) {
    const stamp = now();
    const admin = db.prepare("SELECT login FROM users WHERE role='admin' AND disabled=0 ORDER BY id LIMIT 1").get()?.login;
    const managers = db.prepare("SELECT login FROM users WHERE role='manager' AND disabled=0 ORDER BY id LIMIT 2").all().map(x => x.login);
    if (admin && managers.length >= 2) {
      const [manager1, manager2] = managers;
      const addClient = db.prepare("INSERT INTO clients(name,contact,phone,email,note,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)");
      const addDeal = db.prepare("INSERT INTO deals(title,client_id,stage,service,address,area,amount,contract_amount,advance,paid,source,next_step,next_step_date,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      const addLead = db.prepare("INSERT INTO leads(client_id,title,service,stage,source,estimated_amount,address,area,next_step,next_step_date,notes,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      const clients = [
        addClient.run('ДЕМО · ООО СеверПожМонтаж','Иван Петров','+7 900 000-11-01','demo-sever@example.invalid','Демонстрационная запись. Не реальный заказчик.',manager1,manager1,stamp,stamp),
        addClient.run('ДЕМО · БЦ Речной','Мария Соколова','+7 900 000-11-02','demo-rechnoi@example.invalid','Демонстрационная запись. Не реальный заказчик.',manager1,manager1,stamp,stamp),
        addClient.run('ДЕМО · Складской комплекс Восток','Алексей Орлов','+7 900 000-11-03','demo-vostok@example.invalid','Демонстрационная запись. Не реальный заказчик.',manager2,manager2,stamp,stamp)
      ].map(x => Number(x.lastInsertRowid));
      const deals = [
        Number(addDeal.run('ДЕМО · Монтаж АПС и СОУЭ — склад №1',clients[0],'work','Монтаж','Москва, ул. Промышленная, 12',1800,2450000,2450000,735000,735000,'Сайт','Согласовать график монтажа','2026-12-28',manager1,manager1,stamp,stamp).lastInsertRowid),
        Number(addDeal.run('ДЕМО · ТО систем пожарной защиты — БЦ Речной',clients[1],'survey','ТО','Москва, Ленинградский проспект, 40',6200,480000,0,0,0,'Рекомендация','Назначить обследование','2026-12-26',manager1,manager1,stamp,stamp).lastInsertRowid),
        Number(addDeal.run('ДЕМО · Проектирование АПС — склад Восток',clients[2],'proposal','Проектирование','Московская область, г. Химки, 8',3400,890000,0,0,0,'Звонок','Подготовить КП','2026-12-27',manager2,manager2,stamp,stamp).lastInsertRowid)
      ];
      addLead.run(clients[1],'ДЕМО · Запрос на обслуживание второго корпуса','ТО','contacted','Сайт',210000,'Москва, Ленинградский проспект, 40',2100,'Уточнить состав систем','2026-12-29','Тестовая заявка для проверки воронки',manager1,manager1,stamp,stamp);
      addLead.run(clients[2],'ДЕМО · Расширение системы пожарной сигнализации','Монтаж','first_contact','Рекомендация',1250000,'Московская область, г. Химки, 8',3400,'Связаться с заказчиком','2026-12-30','Тестовая заявка для проверки воронки',manager2,manager2,stamp,stamp);
      const addTask = db.prepare("INSERT INTO tasks(title,client_id,deal_id,due_date,done,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,0,?,?,?,?)");
      const taskId = Number(addTask.run('ДЕМО · Подготовить план-график работ',clients[0],deals[0],'2026-12-28',manager1,manager1,stamp,stamp).lastInsertRowid);
      const addTaskMember = db.prepare("INSERT INTO task_participants(task_id,login,added_by,created_at) VALUES(?,?,?,?)");
      for (const login of [admin,manager1]) addTaskMember.run(taskId,login,admin,stamp);
      const addThread = db.prepare("INSERT INTO chat_threads(kind,title,task_id,direct_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)");
      const addMember = db.prepare("INSERT INTO chat_thread_members(thread_id,login,added_by,created_at) VALUES(?,?,?,?)");
      const addThreadMessage = db.prepare("INSERT INTO chat_thread_messages(thread_id,login,text,created_at) VALUES(?,?,?,?)");
      const createThread = (kind,title,task,logins,messages) => {
        const directKey = kind==='direct' ? [...logins].sort((a,b)=>a.localeCompare(b)).join('|') : null;
        const id = Number(addThread.run(kind,title,task,directKey,admin,stamp,stamp).lastInsertRowid);
        for (const login of logins) addMember.run(id,login,admin,stamp);
        for (const [login,text] of messages) addThreadMessage.run(id,login,text,stamp);
        return id;
      };
      createThread('task','ДЕМО · План-график работ',taskId,[admin,manager1],[
        [admin,'Подготовь, пожалуйста, план-график по монтажу на складе №1.'],
        [manager1,'Принял. Разобью работы по зонам и согласую доступ на объект.'],
        [admin,'Добавь отдельным пунктом проверку линий и исполнительную документацию.']
      ]);
      createThread('direct','',null,[admin,manager1],[
        [manager1,'Доброе утро. По объекту склада уточнил доступ на площадку.'],
        [admin,'Отлично. Напиши, когда заказчик подтвердит дату.']
      ]);
      const addDealMessage = db.prepare("INSERT INTO deal_messages(deal_id,login,text,created_at) VALUES(?,?,?,?)");
      const dealMessages = [
        [[admin,'Коллеги, подтвердите дату выхода монтажной бригады.'],[manager1,'Заказчик предварительно подтвердил понедельник.'],[admin,'Зафиксируй это в графике и сообщи снабжению.']],
        [[manager1,'Планирую обследование инженерных систем. Есть ли актуальные планы БТИ?'],[admin,'Запроси у заказчика планы и приложи в документы объекта.']],
        [[manager2,'Черновик КП подготовлен, проверяю состав оборудования.'],[admin,'Проверь, чтобы спецификация и смета совпадали по позициям.']]
      ];
      for (const [dealIndex,messages] of dealMessages.entries())
        for (const [login,text] of messages) addDealMessage.run(deals[dealIndex],login,text,stamp);
      const addParticipant = db.prepare("INSERT OR IGNORE INTO deal_participants(deal_id,login,added_by,created_at) VALUES(?,?,?,?)");
      addParticipant.run(deals[0],admin,manager1,stamp);
      addParticipant.run(deals[1],admin,manager1,stamp);
      addParticipant.run(deals[2],admin,manager2,stamp);
      console.log('[demo] создан комплект демонстрационных клиентов, объектов, заявок и чатов');
    } else {
      console.warn('[demo] демонстрационные данные не созданы: требуются admin и два manager');
    }
  }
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
function calculateDealProfit({ contractAmount, contractDate, stage, supplyCost, budgetCost = supplyCost, costItems }) {
  const contractReady = Number(contractAmount) > 0 && !!contractDate && ['contract','work','done'].includes(stage);
  const approved = (costItems || []).filter(x => x.status === 'approved');
  const byCategory = category => approved.filter(x => x.category === category)
    .reduce((sum, x) => sum + Number(x.planned_amount || 0), 0);
  const equipment = Math.max(0, Number(supplyCost) || 0);
  const budgetEquipment = Math.max(0, Number(budgetCost) || 0);
  const installation = byCategory('installation');
  const commissioning = byCategory('commissioning');
  const cashOut = byCategory('cash_out');
  const other = byCategory('other');
  const otherExpenses = installation + commissioning + cashOut + other;
  const plannedExpenses = budgetEquipment + otherExpenses;
  const forecastExpenses = equipment + otherExpenses;
  const pendingCashOut = (costItems || []).filter(x => x.category === 'cash_out' && x.status === 'pending')
    .reduce((sum, x) => sum + Number(x.planned_amount || 0), 0);
  const contract = Number(contractAmount) || 0;
  const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  const plannedProfit = contractReady ? roundMoney(contract - plannedExpenses) : null;
  const forecastProfit = contractReady ? roundMoney(contract - forecastExpenses) : null;
  return { ready: contractReady, missing: contractReady ? [] : [
      ...(!(contract > 0) ? ['сумма договора'] : []), ...(!contractDate ? ['дата заключения договора'] : []),
      ...(!['contract','work','done'].includes(stage) ? ['стадия «Договор» или «Работы»'] : [])],
    contract_amount: contract, budget_equipment: budgetEquipment, equipment,
    installation, commissioning, cash_out: cashOut, other,
    planned_total_expenses: plannedExpenses, planned_profit: plannedProfit,
    planned_margin_percent: contractReady && contract > 0 ? plannedProfit / contract * 100 : null,
    forecast_total_expenses: forecastExpenses, forecast_profit: forecastProfit,
    forecast_margin_percent: contractReady && contract > 0 ? forecastProfit / contract * 100 : null,
    /* Backward-compatible aliases: total_expenses/margin_percent describe the live forecast. */
    total_expenses: forecastExpenses, margin_percent: contractReady && contract > 0 ? forecastProfit / contract * 100 : null,
    pending_cash_out: pendingCashOut };
}

/* Снабжение для плановой прибыли:
   - выбранный поставщик учитывается уже на этапе invoice_pending (счёт выбран, ждёт admin);
   - до выбора поставщика берём сметную оценку активной заявки;
   - позиции бюджета, ещё не попавшие ни в одну активную заявку, тоже остаются в плане;
   - черновики/отклонённые заявки и невыбранные предложения не учитываются.
   Связанные строки предложения сопоставляются с позициями заявки, чтобы не удваивать смету. */
function calculateSupplyCost({ budgetItems = [], requests = [] } = {}) {
  const activeStatuses = new Set(['pending','approved','rfq','competitive',
    'invoice_pending','to_pay','paid','delivery','received']);
  const selectedStatuses = new Set(['invoice_pending','to_pay','paid','delivery','received']);
  const budgetById = new Map(budgetItems.map(x => [Number(x.id), x]));
  const normalize = value => String(value || '').toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim().replace(/[ ]+/g, ' ');
  const itemKey = item => { const name = normalize(item.name); return name ? name + '|' + normalize(item.unit || 'шт') : ''; };
  const budgetByKey = new Map();
  for (const budget of budgetItems) {
    const key = itemKey(budget);
    if (!key) continue;
    if (!budgetByKey.has(key)) budgetByKey.set(key, []);
    budgetByKey.get(key).push(budget);
  }

  const referencedBudgetIds = new Set();
  let selectedOffers = 0, requestEstimates = 0, unrequestedBudget = 0;

  for (const request of requests) {
    if (!activeStatuses.has(request.status)) continue;
    const items = request.items || [];
    const selected = selectedStatuses.has(request.status) && request.selected_offer
      && Number(request.selected_offer.id) === Number(request.selected_offer_id)
      ? request.selected_offer : null;

    /* Старые заявки могли потерять budget_item_id. Восстанавливаем связь
       только по точному нормализованному названию и единице измерения. */
    const requestBudgetLinks = new Map();
    for (const item of items) {
      let budgetItem = budgetById.get(Number(item.budget_item_id));
      if (!budgetItem) {
        const candidates = budgetByKey.get(itemKey(item)) || [];
        budgetItem = candidates.find(x => !referencedBudgetIds.has(Number(x.id)));
      }
      if (budgetItem) {
        requestBudgetLinks.set(Number(item.id), budgetItem);
        referencedBudgetIds.add(Number(budgetItem.id));
      }
    }

    if (selected) {
      const offerItems = selected.items || [];
      const matchedRequestItems = new Set();
      const requestItemsByKey = new Map();
      for (const item of items) {
        const key = itemKey(item);
        if (!requestItemsByKey.has(key)) requestItemsByKey.set(key, []);
        requestItemsByKey.get(key).push(item);
      }
      for (const offerItem of offerItems) {
        selectedOffers += Math.max(0, Number(offerItem.qty) || 0) * Math.max(0, Number(offerItem.price) || 0);
        let matchedId = Number(offerItem.request_item_id) || 0;
        if (!matchedId) {
          const candidates = requestItemsByKey.get(itemKey(offerItem)) || [];
          const candidate = candidates.find(x => !matchedRequestItems.has(Number(x.id)));
          if (candidate) matchedId = Number(candidate.id);
        }
        if (matchedId) matchedRequestItems.add(matchedId);
      }
      selectedOffers += Math.max(0, Number(selected.delivery_cost) || 0);
      /* Предложения старого формата без привязок и без точного совпадения
         считаются комплектом заявки, как и раньше. */
      const hasAnyRequestLinks = offerItems.some(x => Number(x.request_item_id) > 0);
      const hasNameMatches = offerItems.some(x => [...requestItemsByKey.values()].flat()
        .some(item => itemKey(item) === itemKey(x)));
      if (!hasAnyRequestLinks && !hasNameMatches) {
        for (const item of items) matchedRequestItems.add(Number(item.id));
      }
      for (const item of items) {
        if (matchedRequestItems.has(Number(item.id))) continue;
        const budgetItem = requestBudgetLinks.get(Number(item.id));
        const unitPrice = Number(item.limit_price) > 0 ? Number(item.limit_price)
          : Number(budgetItem && budgetItem.limit_price) || 0;
        requestEstimates += Math.max(0, Number(item.qty) || 0) * Math.max(0, unitPrice);
      }
    } else {
      for (const item of items) {
        const budgetItem = requestBudgetLinks.get(Number(item.id));
        const unitPrice = Number(item.limit_price) > 0 ? Number(item.limit_price)
          : Number(budgetItem && budgetItem.limit_price) || 0;
        requestEstimates += Math.max(0, Number(item.qty) || 0) * Math.max(0, unitPrice);
      }
    }
  }

  for (const item of budgetItems) {
    if (referencedBudgetIds.has(Number(item.id))) continue;
    unrequestedBudget += Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.limit_price) || 0);
  }
  return {
    total: selectedOffers + requestEstimates + unrequestedBudget,
    selected_offers: selectedOffers,
    request_estimates: requestEstimates,
    unrequested_budget: unrequestedBudget
  };
}
function dealFinancials(deal) {
  const contractAmount = (deal.contract_amount || 0) > 0 ? deal.contract_amount
    : (['contract','work','done'].includes(deal.stage) ? (deal.amount || 0) : 0);
  const budgetItems = db.prepare('SELECT * FROM deal_budget_items WHERE deal_id=? AND deleted_at IS NULL ORDER BY id').all(deal.id);
  const activeStatuses = ['pending','approved','rfq','competitive','invoice_pending','to_pay','paid','delivery','received'];
  const requests = db.prepare(`SELECT * FROM supply_requests WHERE deal_id=? AND deleted_at IS NULL
    AND status IN (${activeStatuses.map(() => '?').join(',')}) ORDER BY id`).all(deal.id, ...activeStatuses)
    .map(request => {
      const items = db.prepare('SELECT * FROM supply_request_items WHERE request_id=? ORDER BY id').all(request.id);
      let selected_offer = null;
      if (request.selected_offer_id) {
        const offer = db.prepare('SELECT * FROM supply_offers WHERE id=? AND request_id=? AND deleted_at IS NULL')
          .get(request.selected_offer_id, request.id);
        if (offer) selected_offer = { ...offer,
          items: db.prepare('SELECT * FROM supply_offer_items WHERE offer_id=? ORDER BY id').all(offer.id) };
      }
      return { ...request, items, selected_offer };
    });
  const supply = calculateSupplyCost({ budgetItems, requests });
  const budgetTotal = budgetItems.reduce((sum, item) =>
    sum + Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.limit_price) || 0), 0);
  const items = db.prepare('SELECT * FROM deal_cost_items WHERE deal_id=? AND deleted_at IS NULL ORDER BY id').all(deal.id);
  return { ...calculateDealProfit({ contractAmount, contractDate: deal.contract_date, stage: deal.stage,
      budgetCost: budgetTotal, supplyCost: supply.total, costItems: items }),
    equipment_breakdown: supply, cost_items: items,
    actual_snapshot: getActualProfitSnapshot(deal.id) };
}
const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
function getActualProfitSnapshot(dealId) {
  const row = db.prepare('SELECT * FROM deal_profit_snapshots WHERE deal_id=?').get(dealId);
  if (!row) return null;
  let details = {};
  try { details = JSON.parse(row.details_json || '{}'); } catch {}
  const history = db.prepare('SELECT previous_adjustment,new_adjustment,reason,changed_by,changed_at FROM deal_profit_snapshot_history WHERE snapshot_id=? ORDER BY id DESC')
    .all(row.id);
  return { ...row, details, history };
}
function createActualProfitSnapshot(dealId, actor) {
  const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(dealId);
  if (!deal || deal.stage !== 'done') return { created: false, reason: 'deal_not_closed' };
  const existing = getActualProfitSnapshot(dealId);
  if (existing) return { created: false, snapshot: existing };
  const tasks = db.prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN done=0 THEN 1 ELSE 0 END) AS pending FROM tasks WHERE deal_id=? AND deleted_at IS NULL').get(dealId);
  if (Number(tasks.pending || 0) > 0) return { created: false, reason: 'tasks_pending' };
  const contractAmount = Number(deal.contract_amount > 0 ? deal.contract_amount : deal.amount) || 0;
  if (!(contractAmount > 0)) return { created: false, reason: 'contract_amount_missing' };

  const paidRequests = db.prepare(`SELECT r.id, r.title, r.paid_at, o.id AS offer_id, o.delivery_cost
    FROM supply_requests r JOIN supply_offers o ON o.id=r.selected_offer_id AND o.request_id=r.id AND o.deleted_at IS NULL
    WHERE r.deal_id=? AND r.deleted_at IS NULL
      AND (r.status='paid' OR (r.status IN ('delivery','received') AND r.paid_at IS NOT NULL))
    ORDER BY r.id`).all(dealId);
  const paidSupply = paidRequests.map(r => {
    const goods = db.prepare('SELECT COALESCE(SUM(qty*price),0) AS total FROM supply_offer_items WHERE offer_id=?')
      .get(r.offer_id).total || 0;
    return { request_id: r.id, title: r.title, goods: roundMoney(goods),
      delivery: roundMoney(r.delivery_cost || 0), total: roundMoney(goods + (r.delivery_cost || 0)), paid_at: r.paid_at || null };
  });
  const equipmentActual = roundMoney(paidSupply.reduce((sum, x) => sum + x.total, 0));
  const paidCosts = db.prepare(`SELECT id, category, name, planned_amount, actual_amount, paid_at
    FROM deal_cost_items WHERE deal_id=? AND deleted_at IS NULL
      AND status='approved' AND payment_status='paid' ORDER BY id`).all(dealId);
  const categoryTotal = category => roundMoney(paidCosts.filter(x => x.category === category)
    .reduce((sum, x) => sum + Number(x.actual_amount == null ? x.planned_amount : x.actual_amount), 0));
  const installation = categoryTotal('installation');
  const commissioning = categoryTotal('commissioning');
  const cashOut = categoryTotal('cash_out');
  const other = categoryTotal('other');
  const actualExpenses = roundMoney(equipmentActual + installation + commissioning + cashOut + other);
  const baseActualProfit = roundMoney(contractAmount - actualExpenses);
  const margin = contractAmount > 0 ? roundMoney(baseActualProfit / contractAmount * 100) : 0;
  const details = { paid_supply: paidSupply, paid_costs: paidCosts.map(x => ({
    id: x.id, category: x.category, name: x.name,
    amount: roundMoney(x.actual_amount == null ? x.planned_amount : x.actual_amount), paid_at: x.paid_at || null
  })) };
  const stamp = now();
  const result = db.prepare(`INSERT OR IGNORE INTO deal_profit_snapshots(
    deal_id,contract_amount,equipment_actual,installation_actual,commissioning_actual,
    cash_out_actual,other_actual,actual_expenses,base_actual_profit,adjustment_amount,
    actual_profit,margin_percent,task_count,details_json,created_by,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)`).run(
      dealId, contractAmount, equipmentActual, installation, commissioning, cashOut, other,
      actualExpenses, baseActualProfit, baseActualProfit, margin, Number(tasks.total || 0),
      JSON.stringify(details), actor, stamp);
  const snapshot = getActualProfitSnapshot(dealId);
  if (result.changes) {
    audit(actor, 'create', 'deal_profit_snapshot', dealId,
      `Зафиксирована фактическая прибыль объекта «${deal.title}»: ${snapshot.actual_profit.toLocaleString('ru-RU')} ₽`);
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(dealId, 'comment', `Фактическая прибыль зафиксирована: ${snapshot.actual_profit.toLocaleString('ru-RU')} ₽. Учтены только оплаченные закупки и расходы.`, actor, stamp);
  }
  return { created: !!result.changes, snapshot };
}
function dealRow(d) {
  const docs = {};
  for (const r of db.prepare('SELECT doc_key,done FROM deal_docs WHERE deal_id=?').all(d.id)) docs[r.doc_key] = !!r.done;
  for (const k of DOCS) if (!(k in docs)) docs[k] = false;
  /* Деньги: долг — только по заключённому договору и только после наступления срока.
     Воронка (amount) долгом не является. ТО — ежемесячная услуга со своей логикой. */
  const isTO = d.service === 'ТО';
  /* Для старых договоров без contract_amount используем сумму сделки как договорную.
     Аванс и последующие оплаты — две части уже полученных денег, обе уменьшают остаток. */
  const contractAmount = (d.contract_amount || 0) > 0 ? d.contract_amount
    : (['contract','work','done'].includes(d.stage) ? (d.amount || 0) : 0);
  const concluded = contractAmount > 0 && ['contract','work','done'].includes(d.stage);
  const received = (d.advance || 0) + (d.paid || 0);
  const unpaid = concluded ? Math.max(0, contractAmount - received) : 0;
  const curMonth = today().slice(0,7);
  const [calendarYear, calendarMonth] = curMonth.split('-').map(Number);
  const prevMonth = new Date(Date.UTC(calendarYear, calendarMonth-2, 1)).toISOString().slice(0,7);
  const monthEnd = new Date(Date.UTC(calendarYear, calendarMonth, 0)).toISOString().slice(0,10);
  let debt = 0;
  if (concluded && !isTO && unpaid > 0 && (d.stage === 'done' || (d.contract_end_date && d.contract_end_date < today()))) debt = unpaid;
  if (concluded && isTO && unpaid > 0 && d.to_done_month && d.to_done_month <= prevMonth) debt = unpaid;
  const contractStage = !isTO && ['contract','work'].includes(d.stage);
  const daysLeft = d.contract_end_date
    ? Math.round((Date.parse(`${d.contract_end_date}T00:00:00.000Z`) - Date.parse(`${today()}T00:00:00.000Z`)) / 864e5)
    : null;
  const deadline_alert = contractStage
    ? (daysLeft === null ? 'no_date' : daysLeft < 0 ? 'overdue' : daysLeft <= 14 ? 'soon' : '') : '';
  const to_pending = isTO && concluded && d.stage !== 'done' && d.to_done_month !== curMonth;
  return { ...d, docs, debt, unpaid, is_to: isTO, financials: dealFinancials(d),
    contract_date_missing: contractStage && !d.contract_date,
    contract_amount_missing: contractStage && !(d.contract_amount > 0) && d.amount > 0,
    days_left: daysLeft, deadline_alert, to_pending, to_month_end: monthEnd, cur_month: curMonth, stalled: isStalled(d) };
}
/* ---------- чат сделки: участники, доступ, непрочитанные ---------- */
function participantsOf(dealId) {
  return db.prepare('SELECT login, added_by, created_at FROM deal_participants WHERE deal_id=? ORDER BY created_at').all(dealId);
}
function isParticipant(dealId, login) {
  return !!db.prepare('SELECT 1 FROM deal_participants WHERE deal_id=? AND login=?').get(dealId, login);
}
/* Чат и документы сделки: admin — все; manager — создатель сделки или подключённый участник */
function canAccessDeal(user, deal) {
  return user.role === 'admin' || deal.created_by === user.login || isParticipant(deal.id, user.login);
}
/* Сигналы внимания — персональные: только владелец объекта; admin видит все. */
function canSeeAttentionDeal(user, deal) {
  return canAccessDeal(user, deal); // владелец или менеджер, добавленный участником; admin — все
}
function canManageParticipants(user, deal) {
  return user.role === 'admin' || deal.created_by === user.login;
}
function unreadFor(user, dealId) {
  const r = db.prepare('SELECT last_read_message_id FROM deal_reads WHERE deal_id=? AND login=?').get(dealId, user.login);
  const last = r ? r.last_read_message_id : 0;
  return db.prepare(`SELECT COUNT(*) AS n FROM deal_messages
    WHERE deal_id=? AND deleted_at IS NULL AND id>? AND login<>?`).get(dealId, last, user.login).n;
}
/* Персональный счётчик сообщений, на которые пользователь ещё не ответил.
   Просмотр сообщения не сбрасывает этот счётчик — только собственное новое сообщение. */
function pendingReplyFor(user, dealId) {
  const lastOwn = db.prepare(`SELECT COALESCE(MAX(id),0) AS n FROM deal_messages
    WHERE deal_id=? AND deleted_at IS NULL AND login=?`).get(dealId, user.login).n;
  return db.prepare(`SELECT COUNT(*) AS n FROM deal_messages
    WHERE deal_id=? AND deleted_at IS NULL AND id>? AND login<>?`).get(dealId, lastOwn, user.login).n;
}
function chatRecipients(deal) {
  return db.prepare(`SELECT login FROM users WHERE disabled=0 AND
    (role='admin' OR login=? OR login IN
      (SELECT login FROM deal_participants WHERE deal_id=?)) ORDER BY id`)
    .all(deal.created_by, deal.id).map(x => x.login);
}
function messageReceiptSummaries(deal, messages, senderLogin) {
  const recipients = chatRecipients(deal).filter(login => login !== senderLogin);
  if (!recipients.length) return messages.map(() => ({
    delivered_count: 0, read_count: 0, recipient_count: 0
  }));
  const marks = recipients.map(() => '?').join(',');
  const deliveredRows = db.prepare(`SELECT login,last_delivered_message_id FROM deal_deliveries
    WHERE deal_id=? AND login IN (${marks})`).all(deal.id, ...recipients);
  const readRows = db.prepare(`SELECT login,last_read_message_id FROM deal_reads
    WHERE deal_id=? AND login IN (${marks})`).all(deal.id, ...recipients);
  return messages.map(message => ({
    delivered_count: deliveredRows.filter(x => x.last_delivered_message_id >= message.id).length,
    read_count: readRows.filter(x => x.last_read_message_id >= message.id).length,
    recipient_count: recipients.length
  }));
}
function messageReceiptSummary(deal, messageId, senderLogin) {
  return messageReceiptSummaries(deal, [{ id: messageId }], senderLogin)[0];
}
/* Вкладка «Чаты»: все доступные пользователю чаты объектов с последним
   сообщением и непрочитанными. Тот же доступ, что у чата сделки:
   admin — все, manager — свои/подключённые. Сортировка: сначала
   непрочитанные, затем по времени последнего сообщения. */
function chatsList(user) {
  const deals = db.prepare(`SELECT d.*, c.name AS client_name FROM deals d
    LEFT JOIN clients c ON c.id=d.client_id AND c.deleted_at IS NULL
    WHERE d.deleted_at IS NULL`).all().filter(d => canAccessDeal(user, d));
  const chats = deals.map(d => {
    const last = db.prepare(`SELECT msg.id, msg.login, msg.text, msg.created_at, msg.file_id,
        f.filename AS file_name
      FROM deal_messages msg LEFT JOIN deal_files f ON f.id=msg.file_id AND f.deleted_at IS NULL
      WHERE msg.deal_id=? AND msg.deleted_at IS NULL ORDER BY msg.id DESC LIMIT 1`).get(d.id);
    return { deal_id: d.id, title: d.title, client_id: d.client_id,
      client_name: d.client_name || '', service: d.service || '', stage: d.stage,
      created_by: d.created_by, updated_at: d.updated_at,
      participants: participantsOf(d.id).map(x => x.login),
      can_manage_participants: canManageParticipants(user, d),
      unread: unreadFor(user, d.id),
      pending_reply: pendingReplyFor(user, d.id),
      last_message: last ? { id: last.id, login: last.login,
        text: (last.text || '').slice(0, 200), file_id: last.file_id,
        file_name: last.file_name || '', created_at: last.created_at,
        ...(last.login === user.login ? messageReceiptSummary(d, last.id, user.login) : {}) } : null };
  });
  chats.sort((a, b) =>
    ((b.unread > 0) - (a.unread > 0)) ||
    String(b.last_message?.created_at || '').localeCompare(String(a.last_message?.created_at || '')) ||
    String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const extra=chatThreadsList(user).chats;
  chats.push(...extra);
  chats.sort((a,b)=>((b.unread>0)-(a.unread>0)) || String(b.last_message?.created_at||'').localeCompare(String(a.last_message?.created_at||'')) || String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
  return { chats, total_unread: chats.reduce((s, c) => s + c.unread, 0),
    total_pending_reply: chats.reduce((s, c) => s + c.pending_reply, 0) };
}

function threadMembers(threadId) {
  return db.prepare('SELECT m.login,m.added_by,m.created_at FROM chat_thread_members m JOIN users u ON u.login=m.login AND u.disabled=0 WHERE m.thread_id=? ORDER BY m.created_at,m.login').all(threadId);
}
function canAccessThread(user,threadId) {
  if(db.prepare('SELECT 1 FROM chat_thread_members WHERE thread_id=? AND login=?').get(threadId,user.login))return true;
  const thread=db.prepare('SELECT kind FROM chat_threads WHERE id=? AND deleted_at IS NULL').get(threadId);
  return user.role==='admin' && !!thread && thread.kind==='task';
}
function threadUnread(user,threadId) {
  const r=db.prepare('SELECT last_read_message_id FROM chat_thread_reads WHERE thread_id=? AND login=?').get(threadId,user.login);
  return db.prepare('SELECT COUNT(*) AS n FROM chat_thread_messages WHERE thread_id=? AND deleted_at IS NULL AND id>? AND login<>?')
    .get(threadId,r?r.last_read_message_id:0,user.login).n;
}
function threadPendingReply(user,threadId) {
  const last=db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM chat_thread_messages WHERE thread_id=? AND deleted_at IS NULL AND login=?')
    .get(threadId,user.login).n;
  return db.prepare('SELECT COUNT(*) AS n FROM chat_thread_messages WHERE thread_id=? AND deleted_at IS NULL AND id>? AND login<>?')
    .get(threadId,last,user.login).n;
}
function threadReceiptSummary(threadId,messageId,sender) {
  const members=threadMembers(threadId).map(x=>x.login).filter(x=>x!==sender);
  if(!members.length)return {delivered_count:0,read_count:0,recipient_count:0};
  const marks=members.map(()=>'?').join(',');
  const delivered=db.prepare('SELECT login,last_delivered_message_id FROM chat_thread_deliveries WHERE thread_id=? AND login IN ('+marks+')').all(threadId,...members);
  const read=db.prepare('SELECT login,last_read_message_id FROM chat_thread_reads WHERE thread_id=? AND login IN ('+marks+')').all(threadId,...members);
  return {delivered_count:delivered.filter(x=>x.last_delivered_message_id>=messageId).length,
    read_count:read.filter(x=>x.last_read_message_id>=messageId).length,recipient_count:members.length};
}
function chatThreadsList(user) {
  const rows=db.prepare('SELECT t.*,task.title AS task_title,task.due_date FROM chat_threads t LEFT JOIN tasks task ON task.id=t.task_id WHERE t.deleted_at IS NULL ORDER BY t.updated_at DESC')
    .all().filter(t=>canAccessThread(user,t.id));
  const chats=rows.map(t=>{
    const members=threadMembers(t.id).map(x=>x.login);
    const last=db.prepare('SELECT m.id,m.login,m.text,m.created_at,m.file_id,f.filename AS file_name,f.size AS file_size FROM chat_thread_messages m LEFT JOIN chat_thread_files f ON f.id=m.file_id AND f.deleted_at IS NULL WHERE m.thread_id=? AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 1').get(t.id);
    const title=t.kind==='task'?(t.task_title||t.title):members.filter(x=>x!==user.login).join(', ');
    return {kind:'thread',chat_key:'thread:'+t.id,thread_id:t.id,thread_kind:t.kind,title,
      task_id:t.task_id||null,due_date:t.due_date||'',created_by:t.created_by,updated_at:t.updated_at,
      participants:members,can_manage_participants:false,unread:threadUnread(user,t.id),
      pending_reply:threadPendingReply(user,t.id),
      last_message:last?{id:last.id,login:last.login,text:(last.text||'').slice(0,200),file_id:last.file_id,
        file_name:last.file_name||'',file_size:last.file_size||0,created_at:last.created_at,
        ...(last.login===user.login?threadReceiptSummary(t.id,last.id,user.login):{})}:null};
  });
  return {chats,total_unread:chats.reduce((n,c)=>n+c.unread,0),
    total_pending_reply:chats.reduce((n,c)=>n+c.pending_reply,0)};
}

/* ---------- пуш-уведомления: получатели событий ---------- */
const adminLogins = () => db.prepare("SELECT login FROM users WHERE role='admin' AND disabled=0").all().map(x => x.login);
/* Сообщение/стадия по сделке: участники + создатель + admin, кроме автора */
function notifyDeal(deal, actorLogin, payload) {
  const to = recipients({ participants: participantsOf(deal.id).map(x => x.login),
    creator: deal.created_by, admins: adminLogins() }, actorLogin);
  if (to.length) push.notifyAsync(to, { url: `/?deal=${deal.id}`, tag: `deal-${deal.id}`, ...payload });
}
/* Онлайн: heartbeat за последние 90 секунд. Чужие статусы видит только admin. */
const ONLINE_WINDOW_MS = 90 * 1000;
const isOnline = lastSeen => !!lastSeen && (Date.now() - new Date(lastSeen).getTime()) < ONLINE_WINDOW_MS;
function presenceList() {
  return db.prepare('SELECT login, role, disabled, last_seen_at FROM users ORDER BY id').all()
    .map(u => ({ login: u.login, role: u.role, disabled: !!u.disabled,
      last_seen_at: u.last_seen_at || null, online: !u.disabled && isOnline(u.last_seen_at) }));
}
/* Сигналы снабжения для баннера и аналитики: только доступные пользователю объекты */
function supplySignals(user) {
  const deals = db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL').all()
    .filter(d => canSeeAttentionDeal(user, d));
  const byId = new Map(deals.map(d => [d.id, d]));
  const tomorrow = addDateDays(today(), 1);
  const signals = [];
  let spent = 0, savings = 0;
  const byStatus = {};
  const byDeal = new Map(deals.map(d => [d.id, { deal_id: d.id, spent: 0, savings: 0, by_status: {} }]));
  for (const r of db.prepare(`SELECT * FROM supply_requests WHERE deleted_at IS NULL ORDER BY updated_at DESC`).all()) {
    const deal = byId.get(r.deal_id); if (!deal) continue;
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    const dealStats = byDeal.get(deal.id);
    dealStats.by_status[r.status] = (dealStats.by_status[r.status] || 0) + 1;
    if (r.status === 'pending') signals.push({ tone:'gold', kind:'supply_pending', deal_id: deal.id,
      text:`Заявка на материалы №${r.id} ждёт согласования: «${deal.title}»` });
    if (r.status === 'invoice_pending') signals.push({ tone:'gold', kind:'supply_invoice', deal_id: deal.id,
      text:`Счёт по заявке №${r.id} ждёт согласования: «${deal.title}»` });
    if (r.delivery_date && (r.delivery_date === today() || r.delivery_date === tomorrow)
        && ['to_pay','paid','delivery'].includes(r.status))
      signals.push({ tone:'gold', kind:'supply_delivery', deal_id: deal.id,
        text:`Доставка по заявке №${r.id} ${r.delivery_date === today() ? 'сегодня' : 'завтра'}: «${deal.title}»` });
    if (['to_pay','paid','delivery','received'].includes(r.status) && r.selected_offer_id) {
      const offer = db.prepare('SELECT * FROM supply_offers WHERE id=? AND deleted_at IS NULL').get(r.selected_offer_id);
      if (offer) {
        const goods = db.prepare('SELECT COALESCE(SUM(qty*price),0) AS s FROM supply_offer_items WHERE offer_id=?').get(offer.id).s;
        const actualCost = goods + (offer.delivery_cost || 0);
        spent += actualCost;
        dealStats.spent += actualCost;
        const limit = db.prepare('SELECT COALESCE(SUM(qty*limit_price),0) AS s FROM supply_request_items WHERE request_id=?').get(r.id).s;
        if (limit > 0) {
          const saved = limit - goods;
          savings += saved;
          dealStats.savings += saved;
        }
      }
    }
  }
  for (const item of db.prepare("SELECT * FROM deal_cost_items WHERE category='cash_out' AND status='pending' AND deleted_at IS NULL ORDER BY created_at DESC").all()) {
    const deal = byId.get(item.deal_id); if (!deal) continue;
    signals.push({ tone:'gold', kind:'cash_out_pending', deal_id: deal.id,
      text:`Кэш-аут ${item.planned_amount.toLocaleString('ru-RU')} ₽ ждёт согласования администратора: «${deal.title}»` });
  }
  for (const deal of deals) {
    const budget = deal.budget_amount || deal.amount || 0;
    if (!budget) continue;
    let dealSpent = 0;
    for (const r of db.prepare(`SELECT * FROM supply_requests WHERE deal_id=? AND deleted_at IS NULL
        AND status IN ('to_pay','paid','delivery','received') AND selected_offer_id IS NOT NULL`).all(deal.id)) {
      const offer = db.prepare('SELECT * FROM supply_offers WHERE id=? AND deleted_at IS NULL').get(r.selected_offer_id);
      if (offer) dealSpent += db.prepare('SELECT COALESCE(SUM(qty*price),0) AS s FROM supply_offer_items WHERE offer_id=?').get(offer.id).s + (offer.delivery_cost || 0);
    }
    if (dealSpent > budget) signals.push({ tone:'red', kind:'supply_overrun', deal_id: deal.id,
      text:`Перерасход бюджета снабжения на ${Math.round(dealSpent-budget).toLocaleString('ru-RU')} ₽: «${deal.title}»` });
  }
  return { signals, spent, savings, by_status: byStatus, by_deal: [...byDeal.values()] };
}
function canUseClient(user, client) { return user.role === 'admin' || client.created_by === user.login || !!client.shared || canManageClient(user, client); }
function canManageClient(user, client) {
  if (user.role === 'admin' || client.created_by === user.login) return true;
  const hasDeal = db.prepare('SELECT * FROM deals WHERE client_id=? AND deleted_at IS NULL').all(client.id)
    .some(d => canManageParticipants(user, d));
  const hasLead = db.prepare('SELECT * FROM leads WHERE client_id=? AND deleted_at IS NULL').all(client.id)
    .some(l => l.created_by === user.login);
  return hasDeal || hasLead;
}
function isTaskParticipant(taskId, login) { return !!db.prepare('SELECT 1 FROM task_participants WHERE task_id=? AND login=?').get(taskId,login); }
function canAccessTask(user, task) {
  if (user.role==='admin' || task.created_by===user.login || isTaskParticipant(task.id,user.login)) return true;
  if (!task.deal_id) return false;
  const deal=db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(task.deal_id);
  return !!deal && canAccessDeal(user,deal);
}
function state(user) {
  const allDeals = db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL ORDER BY updated_at DESC').all();
  const deals = user.role === 'admin' ? allDeals : allDeals.filter(d => canAccessDeal(user, d));
  const visibleDealIds = new Set(deals.map(d => d.id));
  const allLeads = db.prepare('SELECT * FROM leads WHERE deleted_at IS NULL ORDER BY updated_at DESC').all();
  const leads = user.role === 'admin' ? allLeads : allLeads.filter(l => l.created_by === user.login);
  const clients = db.prepare('SELECT * FROM clients WHERE deleted_at IS NULL ORDER BY name').all()
    .filter(c => user.role === 'admin' || c.shared || c.created_by === user.login || deals.some(d => d.client_id === c.id) || leads.some(l => l.client_id === c.id));
  const tasks = db.prepare('SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY done, due_date').all()
    .filter(t => canAccessTask(user,t));
  const files = db.prepare('SELECT id,deal_id,stage,filename,mime,size,uploaded_by,created_at FROM deal_files WHERE deleted_at IS NULL ORDER BY created_at').all()
    .filter(f => visibleDealIds.has(f.deal_id));
  return {
    clients, leads, deals: deals.map(d => ({ ...dealRow(d), attention_visible: canSeeAttentionDeal(user, d), participants: participantsOf(d.id).map(x => x.login),
      unread: unreadFor(user, d.id), pending_reply: pendingReplyFor(user, d.id), can_chat: true })),
    tasks, files,
    users: db.prepare('SELECT login, role FROM users WHERE disabled=0 ORDER BY id').all(),
    ...(user.role === 'admin' ? { presence: presenceList() } : {}),
    supply_signals: supplySignals(user).signals,
    meta: { stages: STAGES, object_stages: OBJECT_STAGES, sales_stages: SALES_STAGES, services: SERVICES, sources: SOURCES, docs: DOCS },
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
  /* Услуга обязательна: без неё объект теряется в фильтрах и аналитике.
     Существующие сделки без услуги сохранятся только после выбора услуги. */
  if (!SERVICES.includes(d.service))
    return { error: 'Укажите услугу объекта (Проектирование, Монтаж, ТО и т.д.) — без услуги объект не попадёт в фильтры и аналитику' };
  for (const f of ['address','next_payment_date','prescription_deadline','prescription_note','next_step','next_step_date','refusal_reason','contract_date','contract_end_date'])
    if (b[f] !== undefined) d[f] = str(b[f]);
  if (b.source !== undefined) d.source = SOURCES.includes(b.source) ? b.source : '';
  if (b.area !== undefined) d.area = b.area === '' || b.area === null ? null : num(b.area);
  for (const f of ['amount','contract_amount','advance','paid']) if (b[f] !== undefined) d[f] = num(b[f]);
  /* Сумма договора по умолчанию равна сумме сделки при переходе к договору/работам. */
  if (['contract','work','done'].includes(d.stage) && !(d.contract_amount > 0) && d.amount > 0)
    d.contract_amount = d.amount;
  if (d.stage === 'refusal' && !d.refusal_reason) return { error: 'При стадии «Отказ» причина обязательна' };
  return { deal: d };
}
function validateLead(b, existing = {}) {
  const lead = { ...existing };
  if (b.client_id !== undefined) lead.client_id = b.client_id ? Number(b.client_id) : null;
  if (!Number.isInteger(lead.client_id) || lead.client_id <= 0) return { error: 'Выберите клиента из CRM' };
  if (b.title !== undefined) lead.title = str(b.title, 200);
  if (!lead.title || lead.title.length < 2) return { error: 'Укажите предмет продажи или название будущего объекта' };
  if (b.service !== undefined) lead.service = SERVICES.includes(b.service) ? b.service : '';
  if (!SERVICES.includes(lead.service)) return { error: 'Выберите услугу' };
  if (b.stage !== undefined) {
    if (!SALES_STAGES.includes(b.stage) || b.stage === 'won') return { error: 'Стадия продажи указана неверно. Заключение сделки выполняется отдельной командой.' };
    lead.stage = b.stage;
  }
  if (b.source !== undefined) lead.source = SOURCES.includes(b.source) ? b.source : '';
  if (b.estimated_amount !== undefined) lead.estimated_amount = num(b.estimated_amount);
  for (const f of ['address','next_step','next_step_date','notes','lost_reason'])
    if (b[f] !== undefined) lead[f] = str(b[f], f === 'notes' || f === 'lost_reason' ? 1000 : 500);
  if (b.area !== undefined) lead.area = b.area === '' || b.area === null ? null : num(b.area);
  if (lead.stage === 'lost' && !lead.lost_reason)
    return { error: 'Укажите причину отказа' };
  return { lead };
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
  let m;
  if (p === '/api/health') return send(res, 200, { ok: true });
  if (p === '/api/push/public-key' && method === 'GET')
    return send(res, 200, { public_key: push.publicKey });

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
    db.prepare('UPDATE users SET last_seen_at=? WHERE id=?').run(now(), user.id);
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
  if (p === '/api/me' && method === 'GET') return send(res, 200, {
    login: user.login, role: user.role, must_change: !!user.must_change,
    full_name: user.full_name || '', phone: user.phone || '', email: user.email || ''
  });
  if (p === '/api/me' && method === 'PUT') {
    const b = await readBody(req);
    const fullName = str(b.full_name, 120), phone = str(b.phone, 40), email = str(b.email, 100).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
      return send(res, 400, { error: 'Email должен быть в формате name@company.ru' });
    if (phone && !/^[+0-9()\s-]{5,40}$/.test(phone))
      return send(res, 400, { error: 'Проверьте формат телефона' });
    db.prepare('UPDATE users SET full_name=?, phone=?, email=? WHERE id=?').run(fullName, phone, email, user.id);
    audit(user.login, 'update', 'user_profile', user.id, 'Обновил контактные данные профиля');
    return send(res, 200, { login: user.login, role: user.role, must_change: !!user.must_change,
      full_name: fullName, phone, email });
  }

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

  if (p === '/api/state' && method === 'GET') return send(res, 200, state(user));
  if (p === '/api/chats' && method === 'GET') return send(res, 200, chatsList(user));

  if (p === '/api/chats' && method === 'POST') {
    const b=await readBody(req);
    const kind=b.kind==='task'?'task':b.kind==='direct'?'direct':'';
    if(!kind)return send(res,400,{error:'Выберите тип чата'});
    const members=[...new Set((Array.isArray(b.participants)?b.participants:[]).map(x=>str(x,64)).filter(x=>x&&x!==user.login))];
    if(!members.length)return send(res,400,{error:'Выберите хотя бы одного сотрудника'});
    if(kind==='direct'&&members.length!==1)return send(res,400,{error:'Личный диалог создаётся с одним сотрудником'});
    const active=db.prepare('SELECT login FROM users WHERE disabled=0 AND login IN ('+members.map(()=>'?').join(',')+')').all(...members).map(x=>x.login);
    if(active.length!==members.length)return send(res,400,{error:'Один из выбранных сотрудников недоступен'});
    const allMembers=[...new Set([user.login,...members])].sort((a,b)=>a.localeCompare(b));
    const directKey=kind==='direct'?allMembers.join('|'):null;
    const title=kind==='task'?str(b.title,300):'';
    const dueDate=kind==='task'?str(b.due_date,32):'';
    if(kind==='task'&&!title)return send(res,400,{error:'Укажите название задачи'});
    if(directKey){
      const existing=db.prepare("SELECT id FROM chat_threads WHERE kind='direct' AND direct_key=? AND deleted_at IS NULL").get(directKey);
      if(existing)return send(res,200,{id:existing.id,existing:true});
    }
    const stamp=now();
    db.exec('BEGIN IMMEDIATE');
    try{
      let taskId=null;
      if(kind==='task'){
        const tr=db.prepare('INSERT INTO tasks(title,due_date,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?)')
          .run(title,dueDate,user.login,user.login,stamp,stamp);
        taskId=Number(tr.lastInsertRowid);
        const taskMember=db.prepare('INSERT INTO task_participants(task_id,login,added_by,created_at) VALUES(?,?,?,?)');
        for(const login of allMembers)taskMember.run(taskId,login,user.login,stamp);
      }
      const cr=db.prepare('INSERT INTO chat_threads(kind,title,task_id,direct_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
        .run(kind,title,taskId,directKey,user.login,stamp,stamp);
      const threadId=Number(cr.lastInsertRowid);
      const add=db.prepare('INSERT INTO chat_thread_members(thread_id,login,added_by,created_at) VALUES(?,?,?,?)');
      for(const login of allMembers)add.run(threadId,login,user.login,stamp);
      audit(user.login,'create','chat_thread',threadId,kind==='task'?'Создан чат задачи «'+title+'» и задача №'+taskId:'Создан личный диалог с '+members[0]);
      db.exec('COMMIT');
      push.notifyAsync(members,{title:kind==='task'?'Новая задача и чат':'Новый личный диалог',
        body:kind==='task'?title+' · создал '+user.login:user.login+' начал с вами диалог',url:'/',tag:'thread-'+threadId});
      return send(res,201,{id:threadId,task_id:taskId});
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  m=p.match(/^\/api\/chat-threads\/(\d+)\/messages$/);
  if(m&&(method==='GET'||method==='POST')){
    const id=Number(m[1]),thread=db.prepare('SELECT * FROM chat_threads WHERE id=? AND deleted_at IS NULL').get(id);
    if(!thread)return send(res,404,{error:'Чат не найден'});
    if(!canAccessThread(user,id))return send(res,403,{error:'Нет доступа к этому чату'});
    if(method==='GET'){
      const after=Number(url.searchParams.get('after')||0);
      const rows=db.prepare('SELECT m.id,m.login,m.text,m.created_at,m.file_id,m.file_id AS thread_file_id,f.filename AS file_name,f.size AS file_size FROM chat_thread_messages m LEFT JOIN chat_thread_files f ON f.id=m.file_id AND f.deleted_at IS NULL WHERE m.thread_id=? AND m.deleted_at IS NULL AND m.id>? ORDER BY m.id ASC LIMIT 1000').all(id,after);
      if(rows.length)db.prepare('INSERT INTO chat_thread_deliveries(thread_id,login,last_delivered_message_id,delivered_at) VALUES(?,?,?,?) ON CONFLICT(thread_id,login) DO UPDATE SET last_delivered_message_id=MAX(chat_thread_deliveries.last_delivered_message_id,excluded.last_delivered_message_id),delivered_at=excluded.delivered_at')
        .run(id,user.login,rows[rows.length-1].id,now());
      const own=db.prepare('SELECT id FROM chat_thread_messages WHERE thread_id=? AND login=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1000').all(id,user.login);
      return send(res,200,{messages:rows,receipt_updates:own.map(x=>({id:x.id,...threadReceiptSummary(id,x.id,user.login)})),
        participants:threadMembers(id),can_manage_participants:false,thread:{id,kind:thread.kind,title:thread.title,task_id:thread.task_id}});
    }
    const b=await readBody(req,16e6),text=str(b.text,4000);
    let fileId=null,fileName='';
    if(b.file&&b.file.data_base64){
      fileName=str(b.file.filename,200).replace(/[\\\\/]/g,'_');
      const ext=(fileName.split('.').pop()||'').toLowerCase();
      const allowed=['pdf','doc','docx','xls','xlsx','jpg','jpeg','png','zip','dwg','txt','html'];
      if(!fileName||!allowed.includes(ext))return send(res,400,{error:'Недопустимый тип файла'});
      const data=Buffer.from(String(b.file.data_base64),'base64');
      if(!data.length)return send(res,400,{error:'Файл пустой'});
      if(data.length>10*1024*1024)return send(res,400,{error:'Файл больше 10 МБ'});
      const fr=db.prepare('INSERT INTO chat_thread_files(thread_id,filename,mime,size,data,uploaded_by,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(id,fileName,str(b.file.mime,100),data.length,data,user.login,now());
      fileId=Number(fr.lastInsertRowid);
    }
    if(!text&&!fileId)return send(res,400,{error:'Пустое сообщение'});
    const stamp=now();
    const mr=db.prepare('INSERT INTO chat_thread_messages(thread_id,login,text,file_id,created_at) VALUES(?,?,?,?,?)')
      .run(id,user.login,text,fileId,stamp);
    const msgId=Number(mr.lastInsertRowid);
    db.prepare('INSERT INTO chat_thread_reads(thread_id,login,last_read_message_id,read_at) VALUES(?,?,?,?) ON CONFLICT(thread_id,login) DO UPDATE SET last_read_message_id=excluded.last_read_message_id,read_at=excluded.read_at')
      .run(id,user.login,msgId,stamp);
    db.prepare('UPDATE chat_threads SET updated_at=? WHERE id=?').run(stamp,id);
    audit(user.login,'create','chat_thread_message',msgId,'Сообщение в чате №'+id+(fileName?' с файлом «'+fileName+'»':''));
    const to=threadMembers(id).map(x=>x.login).filter(x=>x!==user.login);
    if(to.length)push.notifyAsync(to,{title:thread.kind==='task'?'Чат задачи':(thread.title||'Личный диалог'),
      body:user.login+': '+(text?text.slice(0,140):'прикрепил файл «'+fileName+'»'),url:'/',tag:'thread-'+id});
    return send(res,201,{id:msgId,file_id:fileId});
  }
  m=p.match(/^\/api\/chat-threads\/(\d+)\/read$/);
  if(m&&method==='POST'){
    const id=Number(m[1]),thread=db.prepare('SELECT id FROM chat_threads WHERE id=? AND deleted_at IS NULL').get(id);
    if(!thread)return send(res,404,{error:'Чат не найден'});
    if(!canAccessThread(user,id))return send(res,403,{error:'Нет доступа к этому чату'});
    const b=await readBody(req),max=db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM chat_thread_messages WHERE thread_id=? AND deleted_at IS NULL').get(id).n;
    const last=Math.min(Number(b.last_read_message_id)||max,max);
    db.prepare('INSERT INTO chat_thread_reads(thread_id,login,last_read_message_id,read_at) VALUES(?,?,?,?) ON CONFLICT(thread_id,login) DO UPDATE SET last_read_message_id=MAX(chat_thread_reads.last_read_message_id,excluded.last_read_message_id),read_at=excluded.read_at')
      .run(id,user.login,last,now());
    return send(res,200,{ok:true,unread:threadUnread(user,id)});
  }
  m=p.match(/^\/api\/thread-files\/(\d+)$/);
  if(m&&method==='GET'){
    const file=db.prepare('SELECT * FROM chat_thread_files WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if(!file)return send(res,404,{error:'Файл не найден'});
    if(!canAccessThread(user,file.thread_id))return send(res,403,{error:'Нет доступа к файлу'});
    res.writeHead(200,{'Content-Type':file.mime||'application/octet-stream',
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename),
      'Content-Length':file.size,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'});
    return res.end(file.data);
  }


  /* веб-пуш подписки текущего пользователя */
  if (p === '/api/push/subscribe' && method === 'POST') {
    const b = await readBody(req);
    const r = push.subscribe(user.login, b.subscription || b, req.headers['user-agent']);
    if (r.error) return send(res, 400, { error: r.error });
    audit(user.login, 'create', 'push_subscription', null, 'Включены пуш-уведомления на устройстве');
    return send(res, 201, { ok: true });
  }
  if (p === '/api/push/unsubscribe' && method === 'POST') {
    const b = await readBody(req);
    const r = push.unsubscribe(user.login, b.endpoint);
    if (r.removed) audit(user.login, 'delete', 'push_subscription', null, 'Отключены пуш-уведомления на устройстве');
    return send(res, 200, r);
  }
  if (p === '/api/presence' && method === 'POST') {
    db.prepare('UPDATE users SET last_seen_at=? WHERE id=?').run(now(), user.id);
    return send(res, 200, { ok: true, ...(user.role === 'admin' ? { presence: presenceList() } : {}) });
  }
  if (p === '/api/push/test' && method === 'POST') {
    const r = await push.notify([user.login], { title: 'Луч CRM',
      body: 'Тестовое уведомление: пуши работают ✓', url: '/', tag: 'push-test' });
    return send(res, 200, { ok: true, ...r });
  }

  /* Резервная копия базы — только admin. Файл можно развернуть на любом сервере:
     положить как crm.db в DATA_DIR нового экземпляра CRM. */
  if (p === '/api/backup' && method === 'GET') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Только для администратора' });
    const tmp = path.join(DATA_DIR, 'backup-download.db');
    let data;
    try {
      try { fs.rmSync(tmp, { force: true }); } catch {}
      db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      data = fs.readFileSync(tmp);
    } finally {
      try { fs.rmSync(tmp, { force: true }); } catch {}
    }
    audit(user.login, 'update', 'backup', null, 'Скачана резервная копия базы CRM');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="crm-backup-${today()}.db"`,
      'Content-Length': data.length, 'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    return res.end(data);
  }

  /* Воронка продаж: отдельный процесс до подписания договора. */
  if (p === '/api/leads' && method === 'POST') {
    const b = await readBody(req);
    const v = validateLead({ ...b, stage: b.stage || 'first_contact' });
    if (v.error) return send(res, 400, { error: v.error });
    const lead = v.lead;
    const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(lead.client_id);
    if (!client) return send(res, 404, { error: 'Клиент не найден' });
    if (!canManageClient(user, client)) return send(res, 403, { error: 'Нет доступа к этому клиенту' });
    const stamp = now();
    const result = db.prepare(`INSERT INTO leads(client_id,title,service,stage,source,estimated_amount,address,area,
      next_step,next_step_date,notes,lost_reason,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(lead.client_id,lead.title,lead.service,lead.stage,
      lead.source || '',lead.estimated_amount || 0,lead.address || '',lead.area ?? null,
      lead.next_step || '',lead.next_step_date || '',lead.notes || '',lead.lost_reason || '',
      user.login,user.login,stamp,stamp);
    const id = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO lead_events(lead_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(id,'stage',`Продажа создана. Стадия: ${SALES_STAGE_LABELS[lead.stage]}`,user.login,stamp);
    audit(user.login,'create','lead',id,`Создана продажа «${lead.title}» для клиента «${client.name}»`);
    return send(res,201,{ id });
  }
  let lm = p.match(/^\/api\/leads\/(\d+)\/events$/);
  if (lm && method === 'POST') {
    const id = Number(lm[1]);
    const lead = db.prepare('SELECT * FROM leads WHERE id=? AND deleted_at IS NULL').get(id);
    if (!lead) return send(res,404,{ error:'Продажа не найдена' });
    if (user.role !== 'admin' && lead.created_by !== user.login) return send(res,403,{ error:'Нет доступа к этой продаже' });
    const b = await readBody(req);
    const kind = ['call','meeting','comment'].includes(b.kind) ? b.kind : 'comment';
    const text = str(b.text,1000);
    if (!text) return send(res,400,{ error:'Опишите результат контакта' });
    const stamp = now();
    db.prepare('INSERT INTO lead_events(lead_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(id,kind,text,user.login,stamp);
    db.prepare('UPDATE leads SET updated_by=?,updated_at=? WHERE id=?').run(user.login,stamp,id);
    audit(user.login,'create','lead_event',id,`Активность по продаже «${lead.title}»: ${kind} — ${text}`);
    return send(res,201,{ ok:true });
  }
  lm = p.match(/^\/api\/leads\/(\d+)$/);
  if (lm && method === 'GET') {
    const lead = db.prepare('SELECT * FROM leads WHERE id=? AND deleted_at IS NULL').get(Number(lm[1]));
    if (!lead) return send(res,404,{ error:'Продажа не найдена' });
    if (user.role !== 'admin' && lead.created_by !== user.login) return send(res,403,{ error:'Нет доступа к этой продаже' });
    const events = db.prepare('SELECT * FROM lead_events WHERE lead_id=? ORDER BY created_at DESC,id DESC').all(lead.id);
    return send(res,200,{ lead, events });
  }
  if (lm && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(lm[1]);
    const current = db.prepare('SELECT * FROM leads WHERE id=? AND deleted_at IS NULL').get(id);
    if (!current) return send(res,404,{ error:'Продажа не найдена' });
    if (user.role !== 'admin' && current.created_by !== user.login) return send(res,403,{ error:'Изменять продажу может её ответственный или администратор' });
    if (current.converted_deal_id) return send(res,409,{ error:'Продажа уже передана в исполнение объекта' });
    if (method === 'DELETE') {
      db.prepare('UPDATE leads SET deleted_at=?,updated_by=?,updated_at=? WHERE id=?').run(now(),user.login,now(),id);
      audit(user.login,'delete','lead',id,`Удалена продажа «${current.title}»`);
      return send(res,200,{ ok:true });
    }
    const b = await readBody(req);
    const v = validateLead(b,current);
    if (v.error) return send(res,400,{ error:v.error });
    const lead = v.lead;
    const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(lead.client_id);
    if (!client) return send(res,404,{ error:'Клиент не найден' });
    if (!canUseClient(user,client)) return send(res,403,{ error:'Нет доступа к этому клиенту' });
    const stamp = now();
    db.prepare(`UPDATE leads SET client_id=?,title=?,service=?,stage=?,source=?,estimated_amount=?,address=?,area=?,
      next_step=?,next_step_date=?,notes=?,lost_reason=?,updated_by=?,updated_at=? WHERE id=?`)
      .run(lead.client_id,lead.title,lead.service,lead.stage,lead.source || '',lead.estimated_amount || 0,
        lead.address || '',lead.area ?? null,lead.next_step || '',lead.next_step_date || '',
        lead.notes || '',lead.lost_reason || '',user.login,stamp,id);
    if (current.stage !== lead.stage)
      db.prepare('INSERT INTO lead_events(lead_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
        .run(id,'stage',`Стадия: ${SALES_STAGE_LABELS[current.stage]} → ${SALES_STAGE_LABELS[lead.stage]}`,user.login,stamp);
    audit(user.login,'update','lead',id,`Продажа «${lead.title}»: ${diffSummary(current,lead,['client_id','title','service','stage','source','estimated_amount','address','area','next_step','next_step_date','notes','lost_reason']) || 'без изменений'}`);
    return send(res,200,{ ok:true });
  }
  lm = p.match(/^\/api\/leads\/(\d+)\/convert$/);
  if (lm && method === 'POST') {
    const id = Number(lm[1]);
    const lead = db.prepare('SELECT * FROM leads WHERE id=? AND deleted_at IS NULL').get(id);
    if (!lead) return send(res,404,{ error:'Продажа не найдена' });
    if (user.role !== 'admin' && lead.created_by !== user.login) return send(res,403,{ error:'Нет доступа к этой продаже' });
    if (lead.converted_deal_id) return send(res,409,{ error:'Продажа уже передана в объекты',deal_id:lead.converted_deal_id });
    if (lead.stage === 'lost') return send(res,409,{ error:'Отказанную продажу нельзя передать в объекты' });
    if (lead.stage !== 'negotiation')
      return send(res,409,{ error:'Передача в объекты доступна после подписания договора на этапе «Переговоры»' });
    const b = await readBody(req);
    const contractAmount = num(b.contract_amount === undefined ? lead.estimated_amount : b.contract_amount);
    if (!(contractAmount > 0)) return send(res,400,{ error:'Укажите сумму подписанного договора' });
    const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(lead.client_id);
    if (!client) return send(res,404,{ error:'Клиент не найден' });
    if (!canUseClient(user,client)) return send(res,403,{ error:'Нет доступа к этому клиенту' });
    const stamp = now(), contractDate = today();
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = db.prepare(`INSERT INTO deals(title,client_id,stage,service,address,area,amount,contract_amount,
        source,next_step,next_step_date,contract_date,created_by,updated_by,created_at,updated_at)
        VALUES(?,?,'contract',?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          lead.title,lead.client_id,lead.service,lead.address || '',lead.area ?? null,
          contractAmount,contractAmount,lead.source || '','Передать объект ответственному и запустить работы',
          '',contractDate,user.login,user.login,stamp,stamp);
      const dealId = Number(result.lastInsertRowid);
      db.prepare('UPDATE leads SET stage=\'won\',converted_deal_id=?,updated_by=?,updated_at=? WHERE id=?')
        .run(dealId,user.login,stamp,id);
      db.prepare('INSERT INTO lead_events(lead_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
        .run(id,'stage',`Сделка заключена. Создан объект №${dealId} на сумму ${contractAmount.toLocaleString('ru-RU')} ₽`,user.login,stamp);
      db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
        .run(dealId,'comment',`Объект создан из воронки продаж №${id}: «${lead.title}».`,user.login,stamp);
      audit(user.login,'convert','lead',id,`Продажа «${lead.title}» переведена в объект №${dealId}`);
      audit(user.login,'create','deal',dealId,`Создан объект из продажи №${id}: «${lead.title}»`);
      notifyDeal({id:dealId,title:lead.title,created_by:user.login},user.login,
        {title:'Новый объект из продажи',body:`«${lead.title}» · договор ${contractAmount.toLocaleString('ru-RU')} ₽`});
      db.exec('COMMIT');
      return send(res,201,{ ok:true,deal_id:dealId });
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  /* Excel-импорт клиентского реестра: администратор, без перезаписи существующих карточек. */
  if (p === '/api/clients/import' && method === 'POST') {
    if (user.role !== 'admin') return send(res,403,{ error:'Импорт клиентской базы доступен только администратору' });
    const b=await readBody(req,6*1024*1024), rows=Array.isArray(b.rows)?b.rows:[];
    if(!rows.length)return send(res,400,{error:'В файле нет строк для импорта'});
    if(rows.length>3000)return send(res,400,{error:'За один импорт можно загрузить не более 3000 строк'});
    const old=db.prepare('SELECT name,phone,email FROM clients WHERE deleted_at IS NULL').all();
    const phones=new Set(old.map(x=>String(x.phone||'').replace(/\D/g,'')).filter(Boolean)), emails=new Set(old.map(x=>String(x.email||'').trim().toLowerCase()).filter(Boolean)), names=new Set(old.map(x=>String(x.name||'').trim().toLowerCase()).filter(Boolean));
    let created=0,duplicates=0,invalid=0; const stamp=now();
    const ins=db.prepare('INSERT INTO clients(name,contact,phone,email,note,created_by,updated_by,created_at,updated_at,shared) VALUES(?,?,?,?,?,?,?,?,?,1)');
    db.exec('BEGIN IMMEDIATE'); try {
      for(const row of rows){if(!row||typeof row!=='object'){invalid++;continue;} const name=str(row.name,200); if(name.length<2){invalid++;continue;}
        const contact=str(row.contact,100),raw=str(row.phone,40).replace(/[^0-9+()\s-]/g,''),phone=raw?(normalizePhone(raw)||raw):'',pk=phone.replace(/\D/g,''),email=str(row.email,100).toLowerCase();
        if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){invalid++;continue;} const nk=name.toLowerCase();
        if((pk&&phones.has(pk))||(email&&emails.has(email))||(!pk&&!email&&names.has(nk))){duplicates++;continue;}
        ins.run(name,contact,phone,email,str(row.note,2000),user.login,user.login,stamp,stamp);created++;if(pk)phones.add(pk);if(email)emails.add(email);names.add(nk);
      } db.exec('COMMIT');
    } catch(e){db.exec('ROLLBACK');throw e;}
    audit(user.login,'import','clients',null,'Импорт клиентского реестра: добавлено '+created+', дубликатов '+duplicates+', пропущено '+invalid);
    return send(res,200,{ok:true,total:rows.length,created,duplicates,invalid});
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
    push.notifyAsync(recipients({ admins: adminLogins() }, user.login),
      { title: 'Новый клиент', body: `«${c.name}» · добавил ${user.login}`, url: '/', tag: 'new-client' });
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/clients\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Клиент не найден' });
    if (!canManageClient(user, cur))
      return send(res, 403, { error: 'Клиента может изменять администратор, создатель или владелец связанной сделки' });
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
    if (['contract','work','done'].includes(d.stage) && !(d.contract_amount > 0) && d.amount > 0)
      d.contract_amount = d.amount;
    if (d.client_id) {
      const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(d.client_id);
      if (!client) return send(res, 400, { error: 'Клиент не найден' });
      if (!canManageClient(user, client))
        return send(res, 403, { error: 'Нет доступа к выбранному клиенту' });
    }
    const r = db.prepare(`INSERT INTO deals(title,client_id,stage,service,address,area,amount,contract_amount,
      advance,paid,next_payment_date,source,refusal_reason,prescription_deadline,prescription_note,
      next_step,next_step_date,contract_date,contract_end_date,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(d.title, d.client_id ?? null, d.stage, d.service || '',
      d.address || '', d.area ?? null, d.amount || 0, d.contract_amount || 0, d.advance || 0, d.paid || 0,
      d.next_payment_date || '', d.source || '', d.refusal_reason || '', d.prescription_deadline || '',
      d.prescription_note || '', d.next_step || '', d.next_step_date || '', d.contract_date || '', d.contract_end_date || '', user.login, user.login, now(), now());
    const id = Number(r.lastInsertRowid);
    audit(user.login, 'create', 'deal', id, `Создан объект «${d.title}»`);
    const client = d.client_id ? db.prepare('SELECT name FROM clients WHERE id=?').get(d.client_id) : null;
    notifyDeal({ id, title: d.title, created_by: user.login }, user.login,
      { title: 'Новый объект', body: `«${d.title}»${client ? ' · ' + client.name : ''} · ${STAGE_LABELS[d.stage]} · добавил ${user.login}` });
    return send(res, 201, { id });
  }
  m = p.match(/^\/api\/deals\/(\d+)$/);
  if (m && method === 'GET') {
    const d = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!d) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, d))
      return send(res, 403, { error: 'Нет доступа к этой сделке. Попросите подключить вас к объекту.' });
    const events = db.prepare('SELECT * FROM deal_events WHERE deal_id=? AND deleted_at IS NULL ORDER BY created_at DESC').all(d.id);
    return send(res, 200, { deal: dealRow(d), events, participants: participantsOf(d.id),
      can_chat: canAccessDeal(user, d), can_manage_participants: canManageParticipants(user, d) });
  }
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Объект не найден' });
    if (!canManageParticipants(user, cur))
      return send(res, 403, { error: 'Сделку может изменять только администратор или её создатель' });
    if (method === 'DELETE') {
      db.prepare('UPDATE deals SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'deal', id, `Удалён объект «${cur.title}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    const v = validateDeal(b, cur);
    if (v.error) return send(res, 400, { error: v.error });
    const d = v.deal;
    if (['contract','work','done'].includes(d.stage) && !(d.contract_amount > 0) && d.amount > 0)
      d.contract_amount = d.amount;
    if (cur.stage === 'done' && d.stage !== 'done')
      return send(res, 409, { error: 'Закрытый объект нельзя повторно открыть: фактическая прибыль уже зафиксирована' });
    if (cur.stage !== 'done' && d.stage === 'done') {
      const openTasks = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=? AND deleted_at IS NULL AND done=0').get(id).n;
      if (openTasks > 0)
        return send(res, 409, { error: `Нельзя закрыть объект: осталось незавершённых задач — ${openTasks}` });
      if (!(Number(d.contract_amount || d.amount) > 0))
        return send(res, 400, { error: 'Перед закрытием объекта укажите сумму договора' });
    }
    if (d.client_id && d.client_id !== cur.client_id) {
      const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(d.client_id);
      if (!client) return send(res, 400, { error: 'Клиент не найден' });
      if (!canManageClient(user, client))
        return send(res, 403, { error: 'Нет доступа к выбранному клиенту' });
    }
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
    if (cur.service !== d.service)
      db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
        .run(id, 'comment', `Услуга изменена: ${cur.service || 'не указана'} → ${d.service}`, user.login, now());
    if (cur.stage !== d.stage) {
      notifyDeal(cur, user.login, { title: cur.title,
        body: `Объект перешёл: ${STAGE_LABELS[cur.stage]} → ${STAGE_LABELS[d.stage]} · ${user.login}` });
      if (d.stage === 'done') createActualProfitSnapshot(id, user.login);
    }
    return send(res, 200, { ok: true });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/events$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, deal))
      return send(res, 403, { error: 'Нет доступа к истории этой сделки' });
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
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!deal || !canAccessDeal(user, deal))
      return send(res, 403, { error: 'Нет доступа к истории этой сделки' });
    if (user.role !== 'admin' && ev.created_by !== user.login)
      return send(res, 403, { error: 'Удалить запись может её автор или администратор' });
    db.prepare('UPDATE deal_events SET deleted_at=? WHERE id=?').run(now(), ev.id);
    audit(user.login, 'delete', 'deal_event', ev.id, `Удалена запись истории: ${ev.text.slice(0,120)}`);
    return send(res, 200, { ok: true });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/docs$/);
  if (m && method === 'PUT') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, deal))
      return send(res, 403, { error: 'Нет доступа к документам этой сделки' });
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
    if (!canManageParticipants(user, deal))
      return send(res, 403, { error: 'Отмечать выполнение ТО может администратор или создатель сделки' });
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
    if (!canAccessDeal(user, deal))
      return send(res, 403, { error: 'Нет доступа к документам этой сделки' });
    const b = await readBody(req, 16e6);
    const stage = STAGES.includes(b.stage) ? b.stage : deal.stage;
    const filename = str(b.filename, 200).replace(/[\\/]/g, '_');
    if (!filename || !b.data_base64) return send(res, 400, { error: 'Не выбран файл' });
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const allowed = ['pdf','doc','docx','xls','xlsx','jpg','jpeg','png','zip','dwg','txt','html'];
    if (!allowed.includes(ext)) return send(res, 400, { error: 'Такой тип файла нельзя: разрешены PDF, Word, Excel, фото, ZIP, DWG, HTML' });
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
  /* скачивание оригинала и inline-просмотр: доступ как к чату сделки */
  m = p.match(/^\/api\/files\/(\d+)(\/view)?$/);
  if (m && method === 'GET') {
    const f = db.prepare('SELECT * FROM deal_files WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!f) return send(res, 404, { error: 'Файл не найден' });
    const deal = db.prepare('SELECT * FROM deals WHERE id=?').get(f.deal_id);
    if (!deal || !canAccessDeal(user, deal))
      return send(res, 403, { error: 'Нет доступа к документам этой сделки. Попросите подключить вас к объекту.' });
    const inline = !!m[2];
    const ext = (f.filename.split('.').pop() || '').toLowerCase();
    const isHtml = ['html','htm','xhtml'].includes(ext) || /^text\/html(?:;|$)/i.test(f.mime || '');
    const viewMime = { pdf:'application/pdf', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png',
      html:'text/html; charset=utf-8', htm:'text/html; charset=utf-8',
      xhtml:'application/xhtml+xml; charset=utf-8', txt:'text/plain; charset=utf-8' }[ext];
    res.writeHead(200, { 'Content-Type': (inline && viewMime) || f.mime || 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      /* Прямой HTML-просмотр: opaque sandbox, без скриптов, сети, форм и вложенных фреймов. */
      ...(inline && isHtml ? {
        'X-Frame-Options': 'SAMEORIGIN',
        'Content-Security-Policy': "sandbox; default-src 'none'; base-uri 'none'; object-src 'none'; script-src 'none'; connect-src 'none'; form-action 'none'; frame-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data:"
      } : {}) });
    return res.end(f.data);
  }
  m = p.match(/^\/api\/files\/(\d+)$/);
  if (m && method === 'DELETE') {
    const f = db.prepare('SELECT * FROM deal_files WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!f) return send(res, 404, { error: 'Файл не найден' });
    const deal = db.prepare('SELECT * FROM deals WHERE id=?').get(f.deal_id);
    if (!deal || !canManageParticipants(user, deal))
      return send(res, 403, { error: 'Удалять документы может только администратор или создатель сделки' });
    db.prepare('UPDATE deal_files SET deleted_at=? WHERE id=?').run(now(), f.id);
    audit(user.login, 'delete', 'deal_file', f.id, `Удалён документ «${f.filename}»`);
    return send(res, 200, { ok: true });
  }

  /* результат генератора КП: файл в документы стадии «КП и смета»,
     сумма сделки = итог сметы, стадия не раньше «КП и смета», умная ссылка в историю */
  m = p.match(/^\/api\/deals\/(\d+)\/kp-result$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canManageParticipants(user, deal))
      return send(res, 403, { error: 'Формировать и прикреплять КП может администратор или создатель сделки' });
    const b = await readBody(req, 16e6);
    const filename = str(b.filename, 200).replace(/[\\/]/g, '_');
    if (!filename.toLowerCase().endsWith('.html') || !b.data_base64)
      return send(res, 400, { error: 'Нужно КП в формате HTML из генератора' });
    const data = Buffer.from(String(b.data_base64), 'base64');
    if (!data.length) return send(res, 400, { error: 'Файл КП пустой' });
    if (data.length > 10 * 1024 * 1024) return send(res, 400, { error: 'Файл КП больше 10 МБ' });
    const total = num(b.total);
    const smartUrl = str(b.smart_url, 20000);
    if (smartUrl && !/^https:\/\//.test(smartUrl))
      return send(res, 400, { error: 'Умная ссылка должна начинаться с https://' });
    const stage = STAGES.indexOf(deal.stage) < STAGES.indexOf('proposal') ? 'proposal' : deal.stage;
    const r = db.prepare(`INSERT INTO deal_files(deal_id,stage,filename,mime,size,data,uploaded_by,created_at)
      VALUES(?,?,?,?,?,?,?,?)`).run(id, 'proposal', filename, 'text/html', data.length, data, user.login, now());
    db.prepare('UPDATE deals SET amount=?, stage=?, updated_by=?, updated_at=? WHERE id=?')
      .run(total || deal.amount, stage, user.login, now(), id);
    const moneyTxt = (total || deal.amount).toLocaleString('ru-RU') + ' ₽';
    const text = `Сделано КП из сметы: «${filename}», итого ${moneyTxt}. Файл прикреплён к стадии «КП и смета».` +
      (smartUrl ? `\nУмная ссылка клиенту: ${smartUrl}` : '');
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(id, 'comment', text, user.login, now());
    audit(user.login, 'create', 'deal_file', Number(r.lastInsertRowid),
      `К объекту «${deal.title}» прикреплено КП из генератора «${filename}», итого ${moneyTxt}` +
      (smartUrl ? ', умная ссылка сохранена в истории' : ''));
    if (stage !== deal.stage)
      notifyDeal(deal, user.login, { title: deal.title,
        body: `Объект перешёл: ${STAGE_LABELS[deal.stage]} → ${STAGE_LABELS[stage]} · сделано КП из сметы` });
    return send(res, 201, { id: Number(r.lastInsertRowid), amount: total || deal.amount, stage });
  }


  /* ---------- чат сделки ---------- */
  m = p.match(/^\/api\/deals\/(\d+)\/messages$/);
  if (m && (method === 'GET' || method === 'POST')) {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, deal))
      return send(res, 403, { error: 'Вы не подключены к этому объекту. Попросите администратора или создателя сделки подключить вас.' });
    if (method === 'GET') {
      const after = Number(url.searchParams.get('after') || 0);
      const rows = db.prepare(`SELECT msg.id, msg.login, msg.text, msg.created_at, msg.file_id,
          f.filename AS file_name, f.size AS file_size, f.stage AS file_stage
        FROM deal_messages msg LEFT JOIN deal_files f ON f.id=msg.file_id AND f.deleted_at IS NULL
        WHERE msg.deal_id=? AND msg.deleted_at IS NULL AND msg.id>?
        ORDER BY msg.id ASC LIMIT 1000`).all(id, after);
      if (rows.length) {
        const deliveredTo = rows[rows.length - 1].id;
        db.prepare(`INSERT INTO deal_deliveries(deal_id,login,last_delivered_message_id,delivered_at)
          VALUES(?,?,?,?) ON CONFLICT(deal_id,login) DO UPDATE SET
          last_delivered_message_id=MAX(deal_deliveries.last_delivered_message_id,excluded.last_delivered_message_id),
          delivered_at=excluded.delivered_at`).run(id, user.login, deliveredTo, now());
      }
      const receiptRows = db.prepare(`SELECT id FROM deal_messages
        WHERE deal_id=? AND login=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1000`).all(id, user.login);
      const receiptSummaries = messageReceiptSummaries(deal, receiptRows, user.login);
      const receipt_updates = receiptRows.map((msg, i) => ({ id: msg.id, ...receiptSummaries[i] }));
      return send(res, 200, { messages: rows, receipt_updates, participants: participantsOf(id),
        can_manage_participants: canManageParticipants(user, deal) });
    }
    const b = await readBody(req, 16e6);
    const text = str(b.text, 4000);
    let fileId = null, fileName = '';
    if (b.file && b.file.data_base64) {
      fileName = str(b.file.filename, 200).replace(/[\\/]/g, '_');
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      const allowed = ['pdf','doc','docx','xls','xlsx','jpg','jpeg','png','zip','dwg','txt','html'];
      if (!fileName || !allowed.includes(ext))
        return send(res, 400, { error: 'Такой тип файла нельзя: разрешены PDF, Word, Excel, фото, ZIP, DWG, HTML' });
      const data = Buffer.from(String(b.file.data_base64), 'base64');
      if (!data.length) return send(res, 400, { error: 'Файл пустой' });
      if (data.length > 10 * 1024 * 1024) return send(res, 400, { error: 'Файл больше 10 МБ' });
      /* файл из чата ложится в документы текущей стадии сделки */
      const fr = db.prepare(`INSERT INTO deal_files(deal_id,stage,filename,mime,size,data,uploaded_by,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(id, deal.stage, fileName, str(b.file.mime, 100), data.length, data, user.login, now());
      fileId = Number(fr.lastInsertRowid);
      audit(user.login, 'create', 'deal_file', fileId,
        `К объекту «${deal.title}» прикреплён документ «${fileName}» из чата (стадия ${deal.stage})`);
    }
    if (!text && !fileId) return send(res, 400, { error: 'Пустое сообщение' });
    const r = db.prepare('INSERT INTO deal_messages(deal_id,login,text,file_id,created_at) VALUES(?,?,?,?,?)')
      .run(id, user.login, text, fileId, now());
    const msgId = Number(r.lastInsertRowid);
    /* своё сообщение сразу прочитано */
    db.prepare(`INSERT INTO deal_reads(deal_id,login,last_read_message_id,read_at) VALUES(?,?,?,?)
      ON CONFLICT(deal_id,login) DO UPDATE SET last_read_message_id=excluded.last_read_message_id, read_at=excluded.read_at`)
      .run(id, user.login, msgId, now());
    audit(user.login, 'create', 'deal_message', msgId,
      `Сообщение в чате объекта «${deal.title}»` + (fileName ? ` с файлом «${fileName}»` : '') +
      (text ? `: ${text.slice(0, 120)}` : ''));
    notifyDeal(deal, user.login, { title: deal.title,
      body: `${user.login}: ${text ? text.slice(0, 140) : `прикрепил файл «${fileName}»`}` });
    return send(res, 201, { id: msgId, file_id: fileId });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/participants$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canManageParticipants(user, deal))
      return send(res, 403, { error: 'Подключать сотрудников может администратор или создатель сделки' });
    const b = await readBody(req);
    const login = str(b.login, 64);
    const target = db.prepare('SELECT login FROM users WHERE login=? AND disabled=0').get(login);
    if (!target) return send(res, 400, { error: 'Такого пользователя нет' });
    if (login === deal.created_by) return send(res, 400, { error: 'Создатель сделки и так имеет доступ к чату' });
    const before = isParticipant(id, login);
    db.prepare('INSERT OR IGNORE INTO deal_participants(deal_id,login,added_by,created_at) VALUES(?,?,?,?)')
      .run(id, login, user.login, now());
    if (!before) audit(user.login, 'create', 'deal_participant', id,
      `К объекту «${deal.title}» подключён сотрудник ${login}`);
    return send(res, 201, { participants: participantsOf(id) });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/participants\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const id = Number(m[1]), login = decodeURIComponent(m[2]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canManageParticipants(user, deal))
      return send(res, 403, { error: 'Отключать сотрудников может администратор или создатель сделки' });
    const r = db.prepare('DELETE FROM deal_participants WHERE deal_id=? AND login=?').run(id, login);
    if (r.changes) audit(user.login, 'delete', 'deal_participant', id,
      `От объекта «${deal.title}» отключён сотрудник ${login}`);
    return send(res, 200, { participants: participantsOf(id) });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/read$/);
  if (m && method === 'POST') {
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, deal)) return send(res, 403, { error: 'Нет доступа к чату этой сделки' });
    const b = await readBody(req);
    const maxId = db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM deal_messages WHERE deal_id=? AND deleted_at IS NULL').get(id).n;
    const last = Math.min(Number(b.last_read_message_id) || maxId, maxId);
    db.prepare(`INSERT INTO deal_reads(deal_id,login,last_read_message_id,read_at) VALUES(?,?,?,?)
      ON CONFLICT(deal_id,login) DO UPDATE SET
        last_read_message_id=MAX(deal_reads.last_read_message_id, excluded.last_read_message_id),
        read_at=excluded.read_at`).run(id, user.login, last, now());
    return send(res, 200, { ok: true, unread: unreadFor(user, id) });
  }

  /* ---------- снабжение объекта ---------- */
  const supplyDeal = async (dealId) => db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(dealId);
  const supplyAccess = (deal) => {
    if (!deal) return 404;
    if (!canAccessDeal(user, deal)) return 403;
    return 0;
  };
  const supplyEvent = (deal, text) => {
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(deal.id, 'comment', text, user.login, now());
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(now(), user.login, deal.id);
  };
  const supplyRequest = (id) => db.prepare(`SELECT r.*, d.title AS deal_title, d.created_by AS deal_created_by
    FROM supply_requests r JOIN deals d ON d.id=r.deal_id
    WHERE r.id=? AND r.deleted_at IS NULL AND d.deleted_at IS NULL`).get(id);
  const offerTotal = (offer) => {
    const items = db.prepare('SELECT * FROM supply_offer_items WHERE offer_id=?').all(offer.id);
    const goods = items.reduce((s, x) => s + (x.qty || 0) * (x.price || 0), 0);
    return { items, goods, total: goods + (offer.delivery_cost || 0) };
  };
  const supplyDetail = (deal) => {
    const budgetItems = db.prepare('SELECT * FROM deal_budget_items WHERE deal_id=? AND deleted_at IS NULL ORDER BY id').all(deal.id);
    const requests = db.prepare('SELECT * FROM supply_requests WHERE deal_id=? AND deleted_at IS NULL ORDER BY id DESC').all(deal.id)
      .map(r => {
        const items = db.prepare('SELECT * FROM supply_request_items WHERE request_id=? ORDER BY id').all(r.id);
        const offers = db.prepare(`SELECT o.*, s.name AS supplier_name, s.email AS supplier_email
          FROM supply_offers o JOIN suppliers s ON s.id=o.supplier_id
          WHERE o.request_id=? AND o.deleted_at IS NULL ORDER BY o.id`).all(r.id)
          .map(o => ({ ...o, ...offerTotal(o) }));
        const limitTotal = items.reduce((s, x) => s + (x.qty || 0) * (x.limit_price || 0), 0);
        return { ...r, items, offers, limit_total: limitTotal };
      });
    const spentStatuses = ['to_pay','paid','delivery','received'];
    let spent = 0, savings = 0;
    for (const r of requests) {
      if (!spentStatuses.includes(r.status) || !r.selected_offer_id) continue;
      const offer = r.offers.find(o => o.id === r.selected_offer_id);
      if (!offer) continue;
      spent += offer.total;
      if (r.limit_total > 0) savings += r.limit_total - offer.goods;
    }
    const budget = deal.budget_amount || deal.amount || 0;
    return { budget, budget_is_default: !deal.budget_amount, spent, remaining: budget - spent,
      overrun: Math.max(0, spent - budget), savings, budget_items: budgetItems, requests,
      suppliers: db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name').all(),
      can_approve: user.role === 'admin',
      can_edit_budget: user.role === 'admin' || deal.created_by === user.login };
  };
  const validateSupplier = (b, existing = {}) => {
    const s = { ...existing };
    if (b.name !== undefined) s.name = str(b.name, 200);
    if (!s.name || s.name.length < 2) return { error: 'Название поставщика — от 2 до 200 символов' };
    if (b.contact !== undefined) s.contact = str(b.contact, 100);
    if (b.note !== undefined) s.note = str(b.note, 500);
    if (b.phone !== undefined) {
      const p = normalizePhone(b.phone);
      if (p === null) return { error: 'Телефон поставщика должен быть в формате +7(XXX)XXX-XX-XX' };
      s.phone = p;
    }
    if (b.email !== undefined) {
      const e = str(b.email, 100).toLowerCase();
      if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e))
        return { error: 'Email поставщика должен быть в формате name@company.ru' };
      s.email = e;
    }
    return { supplier: s };
  };
  const cleanSupplyItems = (raw, withPrice) => {
    if (!Array.isArray(raw) || !raw.length) return { error: 'Нужна хотя бы одна позиция' };
    if (raw.length > 300) return { error: 'Слишком много позиций (максимум 300)' };
    const items = [];
    for (const x of raw) {
      const name = str(x && x.name, 300);
      const qty = Number(x && x.qty);
      if (!name) return { error: 'У каждой позиции нужно название' };
      if (!Number.isFinite(qty) || qty <= 0) return { error: `Количество позиции «${name}» должно быть больше нуля` };
      items.push({ name, qty, unit: str(x.unit, 30) || 'шт',
        limit_price: num(x.limit_price), price: num(x.price),
        budget_item_id: x.budget_item_id ? Number(x.budget_item_id) : null,
        request_item_id: x.request_item_id ? Number(x.request_item_id) : null,
        due_date: str(x.due_date, 32), comment: str(x.comment, 500) });
    }
    return { items };
  };

  if (p === '/api/suppliers' && method === 'GET')
    return send(res, 200, { suppliers: db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name').all() });
  if (p === '/api/suppliers' && method === 'POST') {
    const b = await readBody(req);
    const v = validateSupplier(b);
    if (v.error) return send(res, 400, { error: v.error });
    const s = v.supplier;
    const r = db.prepare(`INSERT INTO suppliers(name,contact,phone,email,note,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(s.name, s.contact || '', s.phone || '', s.email || '', s.note || '',
      user.login, user.login, now(), now());
    audit(user.login, 'create', 'supplier', Number(r.lastInsertRowid), `Создан поставщик «${s.name}»`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/suppliers\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM suppliers WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Поставщик не найден' });
    if (method === 'DELETE') {
      if (user.role !== 'admin') return send(res, 403, { error: 'Удалять поставщиков может только администратор' });
      db.prepare('UPDATE suppliers SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'supplier', id, `Удалён поставщик «${cur.name}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    const v = validateSupplier(b, cur);
    if (v.error) return send(res, 400, { error: v.error });
    const s = v.supplier;
    db.prepare('UPDATE suppliers SET name=?,contact=?,phone=?,email=?,note=?,updated_by=?,updated_at=? WHERE id=?')
      .run(s.name, s.contact || '', s.phone || '', s.email || '', s.note || '', user.login, now(), id);
    audit(user.login, 'update', 'supplier', id, `Поставщик «${cur.name}» обновлён`);
    return send(res, 200, { ok: true });
  }

  /* общий реестр снабжения: только объекты, доступные пользователю */
  if (p === '/api/supply' && method === 'GET') {
    const deals = db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL').all()
      .filter(d => canAccessDeal(user, d));
    const dealIds = new Set(deals.map(d => d.id));
    const requests = db.prepare(`SELECT r.*, d.title AS deal_title FROM supply_requests r
      JOIN deals d ON d.id=r.deal_id WHERE r.deleted_at IS NULL AND d.deleted_at IS NULL
      ORDER BY r.updated_at DESC`).all().filter(r => dealIds.has(r.deal_id))
      .map(r => {
        const items = db.prepare('SELECT * FROM supply_request_items WHERE request_id=?').all(r.id);
        const offers = db.prepare('SELECT * FROM supply_offers WHERE request_id=? AND deleted_at IS NULL').all(r.id)
          .map(o => ({ ...o, ...offerTotal(o) }));
        const selected = offers.find(o => o.id === r.selected_offer_id);
        return { ...r, items_count: items.length,
          limit_total: items.reduce((s, x) => s + x.qty * x.limit_price, 0),
          offers_count: offers.length, selected_total: selected ? selected.total : null,
          selected_goods: selected ? selected.goods : null };
      });
    let spent = 0, savings = 0;
    for (const r of requests) if (['to_pay','paid','delivery','received'].includes(r.status) && r.selected_total != null) {
      spent += r.selected_total;
      if (r.limit_total > 0 && r.selected_goods != null) savings += r.limit_total - r.selected_goods;
    }
    const byStatus = {};
    for (const r of requests) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    return send(res, 200, { requests,
      suppliers: db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name').all(),
      summary: { spent, savings, by_status: byStatus, total: requests.length } });
  }

  m = p.match(/^\/api\/deals\/(\d+)\/supply$/);
  if (m && method === 'GET') {
    const deal = await supplyDeal(Number(m[1]));
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: code === 404 ? 'Объект не найден' : 'Нет доступа к снабжению этой сделки. Попросите подключить вас к объекту.' });
    return send(res, 200, supplyDetail(deal));
  }
  m = p.match(/^\/api\/deals\/(\d+)\/supply\/budget$/);
  if (m && method === 'PUT') {
    const deal = await supplyDeal(Number(m[1]));
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!(user.role === 'admin' || deal.created_by === user.login))
      return send(res, 403, { error: 'Бюджет объекта меняет администратор или создатель сделки' });
    const b = await readBody(req);
    const budget = b.budget_amount === null || b.budget_amount === '' ? 0 : num(b.budget_amount);
    db.prepare('UPDATE deals SET budget_amount=?, updated_by=?, updated_at=? WHERE id=?').run(budget, user.login, now(), deal.id);
    audit(user.login, 'update', 'deal_budget', deal.id, `Бюджет снабжения объекта «${deal.title}»: ${budget.toLocaleString('ru-RU')} ₽`);
    supplyEvent(deal, `Бюджет снабжения установлен: ${budget.toLocaleString('ru-RU')} ₽`);
    return send(res, 200, supplyDetail({ ...deal, budget_amount: budget }));
  }
  m = p.match(/^\/api\/deals\/(\d+)\/supply\/budget-items$/);
  if (m && method === 'POST') {
    const deal = await supplyDeal(Number(m[1]));
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!(user.role === 'admin' || deal.created_by === user.login))
      return send(res, 403, { error: 'Бюджет и смету может изменять только администратор или создатель сделки' });
    const b = await readBody(req);
    /* Пустой список допустим только при явной полной замене: это позволяет очистить смету. */
    const v = b.replace === true && Array.isArray(b.items) && b.items.length === 0
      ? { items: [] } : cleanSupplyItems(b.items);
    if (v.error) return send(res, 400, { error: v.error });
    if (b.replace) db.prepare('UPDATE deal_budget_items SET deleted_at=? WHERE deal_id=? AND deleted_at IS NULL').run(now(), deal.id);
    const ins = db.prepare(`INSERT INTO deal_budget_items(deal_id,name,qty,unit,limit_price,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?)`);
    for (const x of v.items) ins.run(deal.id, x.name, x.qty, x.unit, x.limit_price, user.login, now(), now());
    audit(user.login, 'create', 'deal_budget_item', deal.id,
      `В бюджет объекта «${deal.title}» добавлено позиций: ${v.items.length}${b.replace ? ' (замена сметы)' : ''}`);
    supplyEvent(deal, `Позиции бюджета снабжения ${b.replace ? 'заменены импортом сметы' : 'добавлены'}: ${v.items.length} поз.`);
    return send(res, 201, supplyDetail(deal));
  }
  m = p.match(/^\/api\/supply\/budget-items\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const item = db.prepare('SELECT * FROM deal_budget_items WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!item) return send(res, 404, { error: 'Позиция бюджета не найдена' });
    const deal = await supplyDeal(item.deal_id);
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!(user.role === 'admin' || deal.created_by === user.login))
      return send(res, 403, { error: 'Бюджет и смету может изменять только администратор или создатель сделки' });
    if (method === 'DELETE') {
      db.prepare('UPDATE deal_budget_items SET deleted_at=? WHERE id=?').run(now(), item.id);
      audit(user.login, 'delete', 'deal_budget_item', item.id, `Удалена позиция бюджета «${item.name}» объекта «${deal.title}»`);
      return send(res, 200, supplyDetail(deal));
    }
    const b = await readBody(req);
    const v = cleanSupplyItems([{ ...item, ...b }]);
    if (v.error) return send(res, 400, { error: v.error });
    const x = v.items[0];
    db.prepare('UPDATE deal_budget_items SET name=?,qty=?,unit=?,limit_price=?,updated_at=? WHERE id=?')
      .run(x.name, x.qty, x.unit, x.limit_price, now(), item.id);
    audit(user.login, 'update', 'deal_budget_item', item.id, `Позиция бюджета «${x.name}» объекта «${deal.title}» обновлена`);
    return send(res, 200, supplyDetail(deal));
  }

  m = p.match(/^\/api\/deals\/(\d+)\/supply\/requests$/);
  if (m && method === 'POST') {
    const deal = await supplyDeal(Number(m[1]));
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    const b = await readBody(req);
    const v = cleanSupplyItems(b.items);
    if (v.error) return send(res, 400, { error: v.error });
    const status = b.submit ? 'pending' : 'draft';
    const r = db.prepare(`INSERT INTO supply_requests(deal_id,title,status,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?)`).run(deal.id, str(b.title, 200) || 'Заявка на материалы', status,
      user.login, user.login, now(), now());
    const reqId = Number(r.lastInsertRowid);
    const ins = db.prepare(`INSERT INTO supply_request_items(request_id,budget_item_id,name,qty,unit,limit_price,due_date,comment)
      VALUES(?,?,?,?,?,?,?,?)`);
    for (const x of v.items) {
      let limit = x.limit_price;
      if (x.budget_item_id && !limit) {
        const bi = db.prepare('SELECT limit_price FROM deal_budget_items WHERE id=? AND deal_id=? AND deleted_at IS NULL')
          .get(x.budget_item_id, deal.id);
        if (bi) limit = bi.limit_price;
      }
      ins.run(reqId, x.budget_item_id, x.name, x.qty, x.unit, limit, x.due_date, x.comment);
    }
    audit(user.login, 'create', 'supply_request', reqId,
      `Заявка на материалы №${reqId} по объекту «${deal.title}» (${status === 'pending' ? 'на согласовании' : 'черновик'}, позиций: ${v.items.length})`);
    supplyEvent(deal, `Снабжение: создана заявка №${reqId} «${str(b.title, 200) || 'Заявка на материалы'}»${status === 'pending' ? ' и отправлена на согласование' : ' (черновик)'}.`);
    if (status === 'pending')
      push.notifyAsync(recipients({ admins: adminLogins() }, user.login),
        { title: deal.title, body: `Заявка на материалы №${reqId} ждёт согласования · ${user.login}`,
          url: `/?deal=${deal.id}`, tag: `supply-${reqId}` });
    return send(res, 201, { id: reqId, ...supplyDetail(deal) });
  }

  m = p.match(/^\/api\/supply\/requests\/(\d+)$/);
  if (m && method === 'PUT') {
    const reqRow = supplyRequest(Number(m[1]));
    if (!reqRow) return send(res, 404, { error: 'Заявка не найдена' });
    const deal = await supplyDeal(reqRow.deal_id);
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!['draft','rejected'].includes(reqRow.status))
      return send(res, 400, { error: 'Редактировать можно только черновик или отклонённую заявку' });
    const b = await readBody(req);
    const v = cleanSupplyItems(b.items);
    if (v.error) return send(res, 400, { error: v.error });
    db.prepare('DELETE FROM supply_request_items WHERE request_id=?').run(reqRow.id);
    const ins = db.prepare(`INSERT INTO supply_request_items(request_id,budget_item_id,name,qty,unit,limit_price,due_date,comment)
      VALUES(?,?,?,?,?,?,?,?)`);
    for (const x of v.items) ins.run(reqRow.id, x.budget_item_id, x.name, x.qty, x.unit, x.limit_price, x.due_date, x.comment);
    db.prepare('UPDATE supply_requests SET title=?, status=?, reject_reason=\'\', updated_by=?, updated_at=? WHERE id=?')
      .run(str(b.title, 200) || reqRow.title, b.submit ? 'pending' : 'draft', user.login, now(), reqRow.id);
    audit(user.login, 'update', 'supply_request', reqRow.id, `Заявка №${reqRow.id} по объекту «${deal.title}» отредактирована`);
    if (b.submit) push.notifyAsync(recipients({ admins: adminLogins() }, user.login),
      { title: deal.title, body: `Заявка на материалы №${reqRow.id} ждёт согласования · ${user.login}`,
        url: `/?deal=${deal.id}`, tag: `supply-${reqRow.id}` });
    return send(res, 200, supplyDetail(deal));
  }

  m = p.match(/^\/api\/supply\/requests\/(\d+)\/offers$/);
  if (m && method === 'POST') {
    const reqRow = supplyRequest(Number(m[1]));
    if (!reqRow) return send(res, 404, { error: 'Заявка не найдена' });
    const deal = await supplyDeal(reqRow.deal_id);
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!['approved','rfq','competitive'].includes(reqRow.status))
      return send(res, 400, { error: 'Предложения поставщиков добавляют после согласования заявки' });
    const b = await readBody(req, 16e6);
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id=? AND deleted_at IS NULL').get(Number(b.supplier_id));
    if (!supplier) return send(res, 400, { error: 'Выберите поставщика из справочника' });
    const v = cleanSupplyItems(b.items);
    if (v.error) return send(res, 400, { error: v.error });
    const reqItems = db.prepare('SELECT id FROM supply_request_items WHERE request_id=?').all(reqRow.id).map(x => x.id);
    for (const x of v.items)
      if (x.request_item_id && !reqItems.includes(x.request_item_id))
        return send(res, 400, { error: 'Позиция предложения не относится к этой заявке' });
    let fileId = null;
    if (b.file && b.file.data_base64) {
      const filename = str(b.file.filename, 200).replace(/[\\/]/g, '_');
      const ext = (filename.split('.').pop() || '').toLowerCase();
      if (!filename || !['pdf','doc','docx','xls','xlsx','jpg','jpeg','png','zip','txt','html'].includes(ext))
        return send(res, 400, { error: 'Счёт поставщика: разрешены PDF, Word, Excel, фото, ZIP' });
      const data = Buffer.from(String(b.file.data_base64), 'base64');
      if (!data.length || data.length > 10 * 1024 * 1024) return send(res, 400, { error: 'Файл счёта пустой или больше 10 МБ' });
      const fr = db.prepare(`INSERT INTO deal_files(deal_id,stage,filename,mime,size,data,uploaded_by,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(deal.id, deal.stage, filename, str(b.file.mime, 100), data.length, data, user.login, now());
      fileId = Number(fr.lastInsertRowid);
      audit(user.login, 'create', 'deal_file', fileId, `Счёт поставщика «${supplier.name}» «${filename}» к объекту «${deal.title}»`);
    }
    const r = db.prepare(`INSERT INTO supply_offers(request_id,supplier_id,delivery_cost,delivery_days,payment_terms,file_id,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(reqRow.id, supplier.id, num(b.delivery_cost),
      b.delivery_days === '' || b.delivery_days == null ? null : Math.round(num(b.delivery_days)),
      str(b.payment_terms, 300), fileId, user.login, now(), now());
    const offerId = Number(r.lastInsertRowid);
    const ins = db.prepare(`INSERT INTO supply_offer_items(offer_id,request_item_id,name,qty,unit,price)
      VALUES(?,?,?,?,?,?)`);
    for (const x of v.items) ins.run(offerId, x.request_item_id, x.name, x.qty, x.unit, x.price);
    if (reqRow.status !== 'competitive')
      db.prepare("UPDATE supply_requests SET status='competitive', updated_by=?, updated_at=? WHERE id=?")
        .run(user.login, now(), reqRow.id);
    const total = offerTotal({ id: offerId, delivery_cost: num(b.delivery_cost) }).total;
    audit(user.login, 'create', 'supply_offer', offerId,
      `Предложение «${supplier.name}» по заявке №${reqRow.id} объекта «${deal.title}»: ${total.toLocaleString('ru-RU')} ₽ с доставкой`);
    supplyEvent(deal, `Снабжение: предложение поставщика «${supplier.name}» по заявке №${reqRow.id} — ${total.toLocaleString('ru-RU')} ₽ с доставкой.`);
    return send(res, 201, { id: offerId, ...supplyDetail(deal) });
  }
  m = p.match(/^\/api\/supply\/offers\/(\d+)$/);
  if (m && method === 'DELETE') {
    const offer = db.prepare(`SELECT o.*, r.deal_id, r.status AS req_status FROM supply_offers o
      JOIN supply_requests r ON r.id=o.request_id WHERE o.id=? AND o.deleted_at IS NULL`).get(Number(m[1]));
    if (!offer) return send(res, 404, { error: 'Предложение не найдено' });
    const deal = await supplyDeal(offer.deal_id);
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    if (!['approved','rfq','competitive'].includes(offer.req_status))
      return send(res, 400, { error: 'Нельзя удалить предложение после выбора поставщика' });
    db.prepare('UPDATE supply_offers SET deleted_at=? WHERE id=?').run(now(), offer.id);
    audit(user.login, 'delete', 'supply_offer', offer.id, `Удалено предложение поставщика по заявке объекта «${deal.title}»`);
    return send(res, 200, supplyDetail(deal));
  }

  m = p.match(/^\/api\/supply\/requests\/(\d+)\/action$/);
  if (m && method === 'POST') {
    const reqRow = supplyRequest(Number(m[1]));
    if (!reqRow) return send(res, 404, { error: 'Заявка не найдена' });
    const deal = await supplyDeal(reqRow.deal_id);
    const code = supplyAccess(deal);
    if (code) return send(res, code, { error: 'Нет доступа к снабжению этой сделки' });
    const b = await readBody(req);
    const action = str(b.action, 40);
    const setStatus = (status, extra = '', params = []) =>
      db.prepare(`UPDATE supply_requests SET status=?, updated_by=?, updated_at=? ${extra} WHERE id=?`)
        .run(status, user.login, now(), ...params, reqRow.id);
    const done = (text, pushTo, pushBody) => {
      audit(user.login, 'update', 'supply_request', reqRow.id, `Заявка №${reqRow.id} объекта «${deal.title}»: ${text}`);
      supplyEvent(deal, `Снабжение: заявка №${reqRow.id} — ${text}.`);
      if (pushTo && pushTo.length) push.notifyAsync(pushTo,
        { title: deal.title, body: pushBody, url: `/?deal=${deal.id}`, tag: `supply-${reqRow.id}` });
      return send(res, 200, supplyDetail(deal));
    };
    if (action === 'submit') {
      if (!['draft','rejected'].includes(reqRow.status)) return send(res, 400, { error: 'Отправить на согласование можно черновик или отклонённую заявку' });
      setStatus('pending', ", reject_reason=''");
      return done('отправлена на согласование', recipients({ admins: adminLogins() }, user.login),
        `Заявка на материалы №${reqRow.id} ждёт согласования · ${user.login}`);
    }
    if (action === 'approve' || action === 'reject') {
      /* Согласование — только admin: менеджер не согласовывает сам себе,
         даже если он создатель сделки. */
      if (user.role !== 'admin') return send(res, 403, { error: 'Согласовать заявку может только администратор' });
      if (reqRow.status !== 'pending') return send(res, 400, { error: 'Заявка не на согласовании' });
      if (action === 'reject') {
        const reason = str(b.reason, 500);
        if (!reason) return send(res, 400, { error: 'Укажите причину отклонения' });
        setStatus('rejected', ', reject_reason=?', [reason]);
        return done(`отклонена: ${reason}`, recipients({ creator: reqRow.created_by }, user.login),
          `Заявка №${reqRow.id} отклонена: ${reason}`);
      }
      setStatus('approved', ', approved_by=?', [user.login]);
      return done('согласована', recipients({ creator: reqRow.created_by }, user.login),
        `Заявка №${reqRow.id} согласована, можно запрашивать КП у поставщиков`);
    }
    if (action === 'rfq') {
      if (reqRow.status !== 'approved') return send(res, 400, { error: 'Запрос КП — после согласования заявки' });
      setStatus('rfq');
      return done('запрос КП поставщикам', null, '');
    }
    if (action === 'competitive') {
      if (!['approved','rfq'].includes(reqRow.status)) return send(res, 400, { error: 'Конкурентный лист — после запроса КП' });
      const n = db.prepare('SELECT COUNT(*) AS n FROM supply_offers WHERE request_id=? AND deleted_at IS NULL').get(reqRow.id).n;
      if (!n) return send(res, 400, { error: 'Сначала добавьте хотя бы одно предложение поставщика' });
      setStatus('competitive');
      return done('конкурентный лист', null, '');
    }
    if (action === 'select_offer') {
      if (!['rfq','competitive','approved'].includes(reqRow.status))
        return send(res, 400, { error: 'Выбрать поставщика можно на этапе конкурентного листа' });
      const offer = db.prepare(`SELECT o.*, s.name AS supplier_name FROM supply_offers o
        JOIN suppliers s ON s.id=o.supplier_id WHERE o.id=? AND o.request_id=? AND o.deleted_at IS NULL`)
        .get(Number(b.offer_id), reqRow.id);
      if (!offer) return send(res, 400, { error: 'Предложение не найдено' });
      setStatus('invoice_pending', ', selected_offer_id=?', [offer.id]);
      const total = offerTotal(offer).total;
      return done(`выбран поставщик «${offer.supplier_name}», счёт ${total.toLocaleString('ru-RU')} ₽ на согласовании`,
        recipients({ admins: adminLogins() }, user.login),
        `Счёт по заявке №${reqRow.id} ждёт согласования: «${offer.supplier_name}», ${total.toLocaleString('ru-RU')} ₽`);
    }
    if (action === 'approve_invoice') {
      if (user.role !== 'admin') return send(res, 403, { error: 'Согласовать счёт может только администратор' });
      if (reqRow.status !== 'invoice_pending' || !reqRow.selected_offer_id)
        return send(res, 400, { error: 'Счёт не на согласовании' });
      const detail = supplyDetail(deal);
      const reqDetail = detail.requests.find(x => x.id === reqRow.id);
      const offer = reqDetail.offers.find(o => o.id === reqRow.selected_offer_id);
      const overItems = reqDetail.limit_total > 0 ? offer.goods - reqDetail.limit_total : 0;
      const overBudget = detail.spent + offer.total - detail.budget;
      if ((overItems > 0 || overBudget > 0) && !b.confirm_overrun)
        return send(res, 400, { error: `Перерасход: ${overItems > 0 ? 'выше сметных цен на ' + Math.round(overItems).toLocaleString('ru-RU') + ' ₽; ' : ''}` +
          `${overBudget > 0 ? 'выше бюджета объекта на ' + Math.round(overBudget).toLocaleString('ru-RU') + ' ₽; ' : ''}` +
          'подтвердите перерасход отдельно', overrun: Math.max(overItems, overBudget) });
      const paymentDate = str(b.payment_date, 32), deliveryDate = str(b.delivery_date, 32);
      setStatus('to_pay', ', payment_date=?, delivery_date=?, overrun_confirmed=?',
        [paymentDate, deliveryDate, b.confirm_overrun ? 1 : 0]);
      const to = recipients({ participants: participantsOf(deal.id).map(x => x.login),
        creator: deal.created_by, admins: adminLogins() }, user.login);
      if (deliveryDate) {
        const tomorrow = addDateDays(today(), 1);
        if (deliveryDate === tomorrow && to.length)
          push.notifyAsync(to, { title: deal.title, body: `Доставка по заявке №${reqRow.id} завтра (${deliveryDate})`,
            url: `/?deal=${deal.id}`, tag: `supply-delivery-${reqRow.id}` });
      }
      return done(`счёт согласован, к оплате${paymentDate ? ' до ' + paymentDate : ''}${deliveryDate ? ', доставка ' + deliveryDate : ''}`,
        to, `Счёт по заявке №${reqRow.id} согласован${paymentDate ? ', оплата до ' + paymentDate : ''}`);
    }
    if (action === 'schedule') {
      if (!['to_pay','paid','delivery'].includes(reqRow.status))
        return send(res, 400, { error: 'Даты оплаты и доставки ставят после согласования счёта' });
      db.prepare('UPDATE supply_requests SET payment_date=?, delivery_date=?, updated_by=?, updated_at=? WHERE id=?')
        .run(str(b.payment_date, 32) || reqRow.payment_date, str(b.delivery_date, 32) || reqRow.delivery_date,
          user.login, now(), reqRow.id);
      const deliveryDate = str(b.delivery_date, 32) || reqRow.delivery_date;
      const tomorrow = addDateDays(today(), 1);
      const to = recipients({ participants: participantsOf(deal.id).map(x => x.login),
        creator: deal.created_by, admins: adminLogins() }, user.login);
      if (deliveryDate === tomorrow && to.length)
        push.notifyAsync(to, { title: deal.title, body: `Доставка по заявке №${reqRow.id} завтра (${deliveryDate})`,
          url: `/?deal=${deal.id}`, tag: `supply-delivery-${reqRow.id}` });
      return done('даты оплаты/доставки обновлены', null, '');
    }
    if (action === 'mark_paid') {
      if (reqRow.status !== 'to_pay') return send(res, 400, { error: 'Оплатить можно заявку в статусе «к оплате»' });
      setStatus('paid', ', paid_at=?', [today()]);
      const to = recipients({ participants: participantsOf(deal.id).map(x => x.login),
        creator: deal.created_by, admins: adminLogins() }, user.login);
      return done('оплачена', to, `Заявка №${reqRow.id} оплачена`);
    }
    if (action === 'mark_delivery') {
      if (reqRow.status !== 'paid') return send(res, 400, { error: 'Доставка — только после фактической оплаты счёта' });
      setStatus('delivery', ', delivery_date=COALESCE(NULLIF(delivery_date,\'\'), ?)', [str(b.delivery_date, 32) || today()]);
      return done('доставка на объект', null, '');
    }
    if (action === 'mark_received') {
      if (!['delivery','paid'].includes(reqRow.status)) return send(res, 400, { error: 'Принять можно доставленную заявку' });
      setStatus('received', ', received_at=?', [today()]);
      const to = recipients({ participants: participantsOf(deal.id).map(x => x.login),
        creator: deal.created_by, admins: adminLogins() }, user.login);
      return done('принята на объекте', to, `Материалы по заявке №${reqRow.id} приняты на объекте`);
    }
    if (action === 'cancel') {
      if (['received','cancelled'].includes(reqRow.status)) return send(res, 400, { error: 'Заявку уже нельзя отменить' });
      setStatus('cancelled');
      return done('отменена', null, '');
    }
    return send(res, 400, { error: 'Неизвестное действие снабжения' });
  }

  /* задачи */
  if (p === '/api/tasks' && method === 'POST') {
    const b = await readBody(req); const title = str(b.title, 300);
    if (!title) return send(res, 400, { error: 'Нужно название задачи' });
    const clientId = b.client_id ? Number(b.client_id) : null;
    const dealId = b.deal_id ? Number(b.deal_id) : null;
    const linkedDeal = dealId
      ? db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(dealId) : null;
    if (dealId && !linkedDeal) return send(res, 400, { error: 'Объект не найден' });
    if (linkedDeal && !canAccessDeal(user, linkedDeal))
      return send(res, 403, { error: 'Нет доступа к выбранному объекту' });
    if (linkedDeal && linkedDeal.stage === 'done')
      return send(res, 409, { error: 'Нельзя добавлять задачи к закрытому объекту' });
    if (clientId) {
      const client = db.prepare('SELECT * FROM clients WHERE id=? AND deleted_at IS NULL').get(clientId);
      if (!client) return send(res, 400, { error: 'Клиент не найден' });
      const hasLinkedDealAccess = linkedDeal && linkedDeal.client_id === clientId && canAccessDeal(user, linkedDeal);
      if (!canManageClient(user, client) && !hasLinkedDealAccess)
        return send(res, 403, { error: 'Нет доступа к выбранному клиенту' });
    }
    if (linkedDeal && clientId && linkedDeal.client_id && linkedDeal.client_id !== clientId)
      return send(res, 400, { error: 'Клиент задачи не совпадает с клиентом объекта' });
    const r = db.prepare(`INSERT INTO tasks(title,client_id,deal_id,due_date,created_by,updated_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?)`).run(title, clientId, dealId, str(b.due_date, 32), user.login, user.login, now(), now());
    audit(user.login, 'create', 'task', Number(r.lastInsertRowid), `Создана задача «${title}»`);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }
  m = p.match(/^\/api\/tasks\/(\d+)$/);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(m[1]);
    const cur = db.prepare('SELECT * FROM tasks WHERE id=? AND deleted_at IS NULL').get(id);
    if (!cur) return send(res, 404, { error: 'Задача не найдена' });
    const isTaskMember=isTaskParticipant(id,user.login);
    if (user.role !== 'admin' && cur.created_by !== user.login && !isTaskMember)
      return send(res, 403, { error: 'Нет доступа к этой задаче' });
    const linkedDealForTask = cur.deal_id
      ? db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(cur.deal_id) : null;
    if (linkedDealForTask && linkedDealForTask.stage === 'done')
      return send(res, 409, { error: 'Задачи закрытого объекта нельзя изменять: фактическая прибыль уже зафиксирована' });
    if (method === 'DELETE') {
      if (user.role !== 'admin' && cur.created_by !== user.login)
        return send(res,403,{error:'Удалить задачу может только её автор или администратор'});
      db.prepare('UPDATE tasks SET deleted_at=?, updated_by=? WHERE id=?').run(now(), user.login, id);
      audit(user.login, 'delete', 'task', id, `Удалена задача «${cur.title}» (мягкое удаление)`);
      return send(res, 200, { ok: true });
    }
    const b = await readBody(req);
    if (isTaskMember && user.role !== 'admin' && cur.created_by !== user.login && (b.title !== undefined || b.due_date !== undefined))
      return send(res,403,{error:'Участник чата может отмечать выполнение задачи; название и срок меняет автор или администратор'});
    const next = { title: str(b.title,300) || cur.title,
      due_date: b.due_date !== undefined ? str(b.due_date,32) : cur.due_date,
      done: b.done !== undefined ? (b.done ? 1 : 0) : cur.done };
    db.prepare('UPDATE tasks SET title=?,due_date=?,done=?,updated_by=?,updated_at=? WHERE id=?')
      .run(next.title, next.due_date, next.done, user.login, now(), id);
    audit(user.login, 'update', 'task', id, `Задача «${cur.title}»: ` + diffSummary(cur, next, ['title','due_date','done']));
    return send(res, 200, { ok: true });
  }

  /* плановая экономика объекта: снабжение считается из согласованных счетов,
     монтаж/ПНР/прочее — из статей затрат, кэш-аут требует admin approval. */
  m = p.match(/^\/api\/deals\/(\d+)\/financials$/);
  if (m && method === 'POST') {
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (!canAccessDeal(user, deal)) return send(res, 403, { error: 'Нет доступа к расходам этого объекта' });
    const b = await readBody(req);
    const category = str(b.category, 30);
    if (!['installation','commissioning','cash_out','other'].includes(category))
      return send(res, 400, { error: 'Неизвестная статья расходов' });
    const name = str(b.name, 200);
    const amount = Number(b.planned_amount);
    if (!name || !Number.isFinite(amount) || amount <= 0)
      return send(res, 400, { error: 'Укажите название и сумму расхода больше нуля' });
    const status = category === 'cash_out' && user.role !== 'admin' ? 'pending' : 'approved';
    const approvedBy = status === 'approved' ? user.login : null;
    const stamp = now();
    const result = db.prepare(`INSERT INTO deal_cost_items(deal_id,category,name,planned_amount,status,created_by,approved_by,approved_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(deal.id, category, name, amount, status, user.login, approvedBy, status === 'approved' ? stamp : null, stamp, stamp);
    audit(user.login, 'create', 'deal_cost_item', Number(result.lastInsertRowid),
      `Расход «${name}» по объекту «${deal.title}»: ${amount.toLocaleString('ru-RU')} ₽ (${status})`);
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(deal.id, 'comment', `Плановый расход «${name}»: ${amount.toLocaleString('ru-RU')} ₽ — ${status === 'pending' ? 'ожидает согласования' : 'учтён'}.`, user.login, stamp);
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(stamp, user.login, deal.id);
    if (status === 'pending') push.notifyAsync(recipients({ admins: adminLogins() }, user.login),
      { title: deal.title, body: `Кэш-аут ${amount.toLocaleString('ru-RU')} ₽ ожидает согласования · ${user.login}`, url: `/?deal=${deal.id}`, tag: `cashout-${result.lastInsertRowid}` });
    return send(res, 201, { financials: dealFinancials(deal), id: Number(result.lastInsertRowid) });
  }
  m = p.match(/^\/api\/deal-costs\/(\d+)\/payment$/);
  if (m && method === 'POST') {
    const item = db.prepare('SELECT * FROM deal_cost_items WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!item) return send(res, 404, { error: 'Расход не найден' });
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(item.deal_id);
    if (!deal || !canAccessDeal(user, deal)) return send(res, 403, { error: 'Нет доступа к расходам этого объекта' });
    if (item.status !== 'approved') return send(res, 409, { error: 'Сначала расход должен быть согласован' });
    if (item.payment_status === 'paid') return send(res, 409, { error: 'Этот расход уже отмечен как оплаченный' });
    const b = await readBody(req);
    const actualAmount = b.actual_amount === undefined || b.actual_amount === ''
      ? Number(item.planned_amount) : Number(b.actual_amount);
    if (!Number.isFinite(actualAmount) || actualAmount < 0)
      return send(res, 400, { error: 'Фактическая сумма должна быть числом не меньше нуля' });
    const stamp = now();
    db.prepare("UPDATE deal_cost_items SET actual_amount=?,payment_status='paid',paid_by=?,paid_at=?,updated_at=? WHERE id=?")
      .run(roundMoney(actualAmount), user.login, stamp, stamp, item.id);
    audit(user.login, 'update', 'deal_cost_item', item.id,
      `Расход «${item.name}» по объекту «${deal.title}» отмечен оплаченным: ${roundMoney(actualAmount).toLocaleString('ru-RU')} ₽`);
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(deal.id, 'comment', `Расход «${item.name}» отмечен как оплаченный: ${roundMoney(actualAmount).toLocaleString('ru-RU')} ₽.`, user.login, stamp);
    return send(res, 200, { ok: true, financials: dealFinancials(deal) });
  }
  m = p.match(/^\/api\/deal-costs\/(\d+)\/action$/);
  if (m && method === 'POST') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Согласовать кэш-аут может только администратор' });
    const item = db.prepare('SELECT * FROM deal_cost_items WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!item) return send(res, 404, { error: 'Расход не найден' });
    if (item.category !== 'cash_out' || item.status !== 'pending') return send(res, 400, { error: 'Этот кэш-аут уже обработан или не требует согласования' });
    const b = await readBody(req);
    if (!['approve','reject'].includes(b.action)) return send(res, 400, { error: 'Неизвестное действие' });
    const status = b.action === 'approve' ? 'approved' : 'rejected';
    db.prepare('UPDATE deal_cost_items SET status=?,approved_by=?,approved_at=?,updated_at=? WHERE id=?')
      .run(status, user.login, status === 'approved' ? now() : null, now(), item.id);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(item.deal_id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    audit(user.login, 'update', 'deal_cost_item', item.id,
      `Кэш-аут «${item.name}» по объекту «${deal.title}»: ${status === 'approved' ? 'согласован' : 'отклонён'}`);
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(deal.id, 'comment', `Кэш-аут «${item.name}» на ${item.planned_amount.toLocaleString('ru-RU')} ₽ ${status === 'approved' ? 'согласован' : 'отклонён'} администратором.`, user.login, now());
    db.prepare('UPDATE deals SET updated_at=?, updated_by=? WHERE id=?').run(now(), user.login, deal.id);
    return send(res, 200, { ok: true, financials: dealFinancials(deal) });
  }
  m = p.match(/^\/api\/deal-costs\/(\d+)$/);
  if (m && method === 'DELETE') {
    const item = db.prepare('SELECT * FROM deal_cost_items WHERE id=? AND deleted_at IS NULL').get(Number(m[1]));
    if (!item) return send(res, 404, { error: 'Расход не найден' });
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(item.deal_id);
    if (!deal || !canAccessDeal(user, deal)) return send(res, 403, { error: 'Нет доступа к расходам этого объекта' });
    if (user.role !== 'admin' && item.created_by !== user.login) return send(res, 403, { error: 'Удалить свой расход может его автор или администратор' });
    if (item.status === 'approved' && item.category === 'cash_out' && user.role !== 'admin')
      return send(res, 403, { error: 'Согласованный кэш-аут может удалить только администратор' });
    db.prepare('UPDATE deal_cost_items SET deleted_at=?,updated_at=? WHERE id=?').run(now(), now(), item.id);
    audit(user.login, 'delete', 'deal_cost_item', item.id, `Удалён расход «${item.name}» объекта «${deal.title}»`);
    return send(res, 200, { ok: true, financials: dealFinancials(deal) });
  }

  m = p.match(/^\/api\/deals\/(\d+)\/actual-profit\/finalize$/);
  if (m && method === 'POST') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Зафиксировать фактическую прибыль может только администратор' });
    const id = Number(m[1]);
    const deal = db.prepare('SELECT * FROM deals WHERE id=? AND deleted_at IS NULL').get(id);
    if (!deal) return send(res, 404, { error: 'Объект не найден' });
    if (deal.stage !== 'done') return send(res, 409, { error: 'Сначала закройте объект' });
    const result = createActualProfitSnapshot(id, user.login);
    if (!result.snapshot) return send(res, 409, { error: result.reason === 'tasks_pending'
      ? 'Есть незавершённые задачи объекта' : 'Не указана сумма договора' });
    return send(res, result.created ? 201 : 200, { ok: true, financials: dealFinancials(deal) });
  }
  m = p.match(/^\/api\/deals\/(\d+)\/actual-profit\/correction$/);
  if (m && method === 'POST') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Корректировать фактическую прибыль может только администратор' });
    const id = Number(m[1]);
    const snapshot = db.prepare('SELECT * FROM deal_profit_snapshots WHERE deal_id=?').get(id);
    if (!snapshot) return send(res, 404, { error: 'Фактическая прибыль ещё не зафиксирована' });
    const b = await readBody(req);
    const adjustment = Number(b.adjustment_amount);
    const reason = str(b.reason, 500);
    if (!Number.isFinite(adjustment) || !reason)
      return send(res, 400, { error: 'Укажите сумму корректировки и причину' });
    const nextAdjustment = roundMoney(adjustment);
    const nextProfit = roundMoney(snapshot.base_actual_profit + nextAdjustment);
    const nextMargin = snapshot.contract_amount > 0 ? roundMoney(nextProfit / snapshot.contract_amount * 100) : 0;
    const stamp = now();
    db.prepare('INSERT INTO deal_profit_snapshot_history(snapshot_id,previous_adjustment,new_adjustment,reason,changed_by,changed_at) VALUES(?,?,?,?,?,?)')
      .run(snapshot.id, snapshot.adjustment_amount || 0, nextAdjustment, reason, user.login, stamp);
    db.prepare('UPDATE deal_profit_snapshots SET adjustment_amount=?,actual_profit=?,margin_percent=?,adjustment_reason=? WHERE id=?')
      .run(nextAdjustment, nextProfit, nextMargin, reason, snapshot.id);
    const deal = db.prepare('SELECT * FROM deals WHERE id=?').get(id);
    audit(user.login, 'update', 'deal_profit_snapshot', id,
      `Администратор скорректировал фактическую прибыль объекта «${deal.title}»: ${nextProfit.toLocaleString('ru-RU')} ₽. Причина: ${reason}`);
    db.prepare('INSERT INTO deal_events(deal_id,kind,text,created_by,created_at) VALUES(?,?,?,?,?)')
      .run(id, 'comment', `Администратор скорректировал фактическую прибыль до ${nextProfit.toLocaleString('ru-RU')} ₽. Причина: ${reason}`, user.login, stamp);
    return send(res, 200, { ok: true, financials: dealFinancials(deal) });
  }

  /* аналитика */
  if (p === '/api/analytics' && method === 'GET') {
    const deals = db.prepare('SELECT * FROM deals WHERE deleted_at IS NULL').all()
      .filter(d => canAccessDeal(user, d)).map(dealRow);
    const attentionDeals = deals.filter(d => canSeeAttentionDeal(user, d));
    const countBy = (arr, f) => arr.reduce((acc, x) => { const k = f(x) || 'Не указан'; acc[k] = (acc[k]||0)+1; return acc; }, {});
    return send(res, 200, {
      sources: countBy(deals, d => d.source),
      services: SERVICES.map(sv => { const ds = deals.filter(d => d.service === sv);
        return { service: sv, count: ds.length, sum: ds.reduce((a,d) => a + (d.amount||0), 0),
          active: ds.filter(d => d.stage !== 'done' && d.stage !== 'refusal').length }; }),
      refusals: countBy(deals.filter(d => d.stage === 'refusal'), d => d.refusal_reason),
      debts: attentionDeals.filter(d => d.debt > 0)
        .map(d => ({ id: d.id, title: d.title, debt: d.debt, contract_end_date: d.contract_end_date, next_payment_date: d.next_payment_date })),
      deadlines: attentionDeals.filter(d => d.deadline_alert)
        .map(d => ({ id: d.id, title: d.title, alert: d.deadline_alert, days_left: d.days_left, contract_end_date: d.contract_end_date }))
        .sort((a,b) => (a.days_left ?? 999) - (b.days_left ?? 999)),
      to_pending: attentionDeals.filter(d => d.to_pending)
        .map(d => ({ id: d.id, title: d.title, to_month_end: d.to_month_end, to_done_month: d.to_done_month })),
      stalled: attentionDeals.filter(d => d.stalled).map(d => ({ id: d.id, title: d.title, stage: d.stage, next_step: d.next_step, next_step_date: d.next_step_date })),
      supply: supplySignals(user),
      prescriptions: attentionDeals.filter(d => d.prescription_deadline && d.stage !== 'done' && d.stage !== 'refusal')
        .sort((a,b) => a.prescription_deadline.localeCompare(b.prescription_deadline))
        .map(d => ({ id: d.id, title: d.title, deadline: d.prescription_deadline, overdue: d.prescription_deadline < today() })),
    });
  }

  /* управление пользователями — только admin */
  if (p === '/api/users' || p.startsWith('/api/users/')) {
    if (user.role !== 'admin') return send(res, 403, { error: 'Только для администратора' });
    if (p === '/api/users' && method === 'GET') {
      return send(res, 200, { users: db.prepare(
        'SELECT id,login,role,must_change,disabled,created_at,last_seen_at FROM users ORDER BY id').all()
        .map(u => ({ ...u, online: !u.disabled && isOnline(u.last_seen_at) })) });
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
  '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon' };
/* Иконка с логотипом «Луча» для вкладки браузера и экрана «Домой» на телефоне */
const ICON_PNG_B64 = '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';
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/kp-generator.html' && !sessionUser(req)) {
      res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
      return res.end();
    }
    if (['/icon.png','/apple-touch-icon.png','/favicon.png','/favicon.ico'].includes(url.pathname)) {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
      return res.end(Buffer.from(ICON_PNG_B64, 'base64'));
    }
    if (url.pathname === '/manifest.webmanifest') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      return res.end(JSON.stringify({ name: 'CRM · ЛучСтрой Групп', short_name: 'Луч CRM',
        start_url: '/', display: 'standalone', background_color: '#18120e', theme_color: '#18120e',
        icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' }] }));
    }
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.normalize(path.join(PUBLIC_DIR, file));
    if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory())
      return send(res, 404, 'Не найдено', 'text/plain; charset=utf-8');
    const ext = path.extname(full).toLowerCase();
    const isKp = url.pathname === '/kp-generator.html';
    const nonce = ext === '.html' && !isKp ? crypto.randomBytes(18).toString('base64') : '';
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-cache' };
    if (ext === '.html') headers['Content-Security-Policy'] = isKp
      ? "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://cdn.sheetjs.com; connect-src 'self'; font-src 'self' data: https://fonts.gstatic.com https:; frame-src 'self' blob:; worker-src 'self' blob:"
      : `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-${nonce}' https://cdn.sheetjs.com; connect-src 'self'; font-src 'self' data:; frame-src 'self' blob:; worker-src 'self' blob:`;
    if (COOKIE_SECURE) headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    res.writeHead(200, headers);
    if (ext === '.html' && !isKp) {
      const html = fs.readFileSync(full, 'utf8').replaceAll('__CSP_NONCE__', nonce);
      return res.end(html);
    }
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Внутренняя ошибка' });
  }
});
server.listen(PORT, () => console.log(`CRM «ЛучСтрой Групп» слушает порт ${PORT}, база: ${DATA_DIR}/crm.db`));
