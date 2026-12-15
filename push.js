'use strict';
/* Веб-пуш уведомления без внешних зависимостей:
   VAPID (RFC 8292, ES256 JWT) + шифрование payload aes128gcm (RFC 8291/8188)
   на node:crypto. Ключи VAPID генерируются один раз и хранятся в БД (settings),
   приватный ключ наружу не отдаётся и в репозиторий не попадает. */
const crypto = require('node:crypto');
const fs = require('node:fs');

const b64url = buf => Buffer.from(buf).toString('base64url');
const fromB64url = s => Buffer.from(String(s || ''), 'base64url');

function hmac(key, data) { return crypto.createHmac('sha256', key).update(data).digest(); }
function hkdfExpand(prk, info, length) {
  const out = []; let t = Buffer.alloc(0), n = 0;
  while (Buffer.concat(out).length < length) {
    t = hmac(prk, Buffer.concat([t, info, Buffer.from([++n])]));
    out.push(t);
  }
  return Buffer.concat(out).subarray(0, length);
}

/* Шифрование одного push-сообщения по RFC 8291.
   payload — Buffer; p256dh/auth — base64url из подписки браузера.
   opts.salt / opts.senderPrivateKey — только для тестового вектора RFC. */
function encryptPayload(payload, p256dhB64, authB64, opts = {}) {
  const receiverPublic = fromB64url(p256dhB64);
  const authSecret = fromB64url(authB64);
  const ecdh = crypto.createECDH('prime256v1');
  if (opts.senderPrivateKey) ecdh.setPrivateKey(fromB64url(opts.senderPrivateKey));
  else ecdh.generateKeys();
  const senderPublic = ecdh.getPublicKey(null, 'uncompressed');
  const ecdhSecret = ecdh.computeSecret(receiverPublic);
  const salt = opts.salt ? fromB64url(opts.salt) : crypto.randomBytes(16);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'), receiverPublic, senderPublic]);
  const ikm = hkdfExpand(hmac(authSecret, ecdhSecret), keyInfo, 32);
  const prk = hmac(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([0x02])])), // делимитер последнего рекорда
    cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rs, Buffer.from([senderPublic.length]), senderPublic, ciphertext]);
}

/* Пара ключей VAPID: публичный — raw точка 65 байт base64url (для браузера),
   приватный храним как JWK только в БД сервера. */
function generateVapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([0x04]), fromB64url(jwk.x), fromB64url(jwk.y)]);
  return { publicKey: b64url(raw), privateJwk: jwk };
}
function vapidJwt(privateJwk, audience, subject) {
  const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64url(Buffer.from(JSON.stringify({
    aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = crypto.createPrivateKey({ key: privateJwk, format: 'jwk' });
  const signature = crypto.sign('sha256', Buffer.from(`${header}.${payload}`),
    { key, dsaEncoding: 'ieee-p1363' });
  return `${header}.${payload}.${b64url(signature)}`;
}

/* Получатели событий: без дублей и без автора действия */
function recipients({ participants = [], creator = null, admins = [] } = {}, exclude = null) {
  return [...new Set([...participants, creator, ...admins].filter(Boolean))]
    .filter(login => login !== exclude);
}

function createPush(db, opts = {}) {
  const subject = opts.subject || 'mailto:kvv@luchsg.ru';
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  /* Тестовый режим: вместо реальной отправки пишем доставки в файл (только если
     оператор явно задал PUSH_MOCK_LOG в окружении сервера). */
  const mockLog = opts.mockLog || process.env.PUSH_MOCK_LOG || '';

  db.exec(`
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS push_subscriptions(
    id INTEGER PRIMARY KEY, login TEXT NOT NULL, endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL, auth TEXT NOT NULL, user_agent TEXT DEFAULT '',
    created_at TEXT, updated_at TEXT);`);

  function vapidKeys() {
    const row = db.prepare("SELECT value FROM settings WHERE key='vapid_keys'").get();
    if (row) { try { return JSON.parse(row.value); } catch {} }
    const keys = generateVapidKeys();
    db.prepare("INSERT INTO settings(key,value) VALUES('vapid_keys',?) " +
      'ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(JSON.stringify(keys));
    return keys;
  }
  const keys = vapidKeys();

  function subscribe(login, sub, userAgent) {
    const endpoint = String((sub && sub.endpoint) || '');
    const p256dh = String((sub && sub.keys && sub.keys.p256dh) || '');
    const auth = String((sub && sub.keys && sub.keys.auth) || '');
    let url;
    try { url = new URL(endpoint); } catch { return { error: 'Некорректный endpoint подписки' }; }
    if (url.protocol !== 'https:') return { error: 'Endpoint подписки должен быть https' };
    const pub = fromB64url(p256dh);
    if (pub.length !== 65 || pub[0] !== 0x04) return { error: 'Некорректный ключ p256dh подписки' };
    if (fromB64url(auth).length < 16) return { error: 'Некорректный auth-секрет подписки' };
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO push_subscriptions(login,endpoint,p256dh,auth,user_agent,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET
      login=excluded.login, p256dh=excluded.p256dh, auth=excluded.auth,
      user_agent=excluded.user_agent, updated_at=excluded.updated_at`)
      .run(login, endpoint, p256dh, auth, String(userAgent || '').slice(0, 300), now, now);
    return { ok: true };
  }
  function unsubscribe(login, endpoint) {
    const r = db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND login=?')
      .run(String(endpoint || ''), login);
    return { ok: true, removed: r.changes };
  }
  function subscriptionsFor(logins) {
    if (!logins.length) return [];
    const marks = logins.map(() => '?').join(',');
    return db.prepare(`SELECT ps.* FROM push_subscriptions ps
      JOIN users u ON u.login=ps.login AND u.disabled=0
      WHERE ps.login IN (${marks})`).all(...logins);
  }

  async function sendOne(sub, payloadObj) {
    if (mockLog) {
      fs.appendFileSync(mockLog, JSON.stringify(
        { login: sub.login, endpoint: sub.endpoint, payload: payloadObj }) + '\n');
      return { ok: true, status: 201 };
    }
    const body = encryptPayload(Buffer.from(JSON.stringify(payloadObj), 'utf8'), sub.p256dh, sub.auth);
    const audience = new URL(sub.endpoint).origin;
    const res = await fetchImpl(sub.endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `vapid t=${vapidJwt(keys.privateJwk, audience, subject)}, k=${keys.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        'TTL': '86400',
        'Urgency': 'high',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 404 || res.status === 410)
      db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(sub.id);
    return { ok: res.status >= 200 && res.status < 300, status: res.status };
  }

  /* Отправка списку логинов; никогда не бросает — пуши не должны ломать основной запрос */
  async function notify(logins, payloadObj) {
    const result = { subscriptions: 0, sent: 0, failed: 0 };
    try {
      const subs = subscriptionsFor([...new Set((logins || []).filter(Boolean))]);
      result.subscriptions = subs.length;
      await Promise.all(subs.map(async sub => {
        try {
          const r = await sendOne(sub, payloadObj);
          if (r.ok) result.sent++; else result.failed++;
        } catch (e) {
          result.failed++;
          console.warn(`[push] не доставлено пользователю ${sub.login}: ${e.message}`);
        }
      }));
    } catch (e) {
      console.warn('[push] ошибка отправки:', e.message);
    }
    return result;
  }
  /* Fire-and-forget обёртка для обработчиков событий */
  function notifyAsync(logins, payloadObj) {
    notify(logins, payloadObj).catch(() => {});
  }

  return { publicKey: keys.publicKey, subscribe, unsubscribe, notify, notifyAsync, subscriptionsFor };
}

module.exports = { createPush, encryptPayload, generateVapidKeys, vapidJwt, recipients, b64url, fromB64url };
