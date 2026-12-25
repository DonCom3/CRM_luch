'use strict';
const CSP_NONCE = document.querySelector('meta[name="csp-nonce"]')?.content || '';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => (Number(n)||0).toLocaleString('ru-RU') + ' ₽';
/* Даты интерфейса и графиков привязаны к календарю Москвы, а не к UTC устройства. */
const localDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const v = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${v.year}-${v.month}-${v.day}`;
};
const addDateDays = (dateKey, days) =>
  new Date(Date.parse(`${dateKey}T00:00:00.000Z`) + days * 864e5).toISOString().slice(0,10);
const STAGE_LABELS = { new:'Новая заявка', survey:'Обследование', proposal:'КП и смета', contract:'Договор',
  work:'Работы', done:'Сдан заказчику', refusal:'Отказ' };
const SALES_STAGE_LABELS = { first_contact:'Первое касание', contacted:'Контакт установлен', needs:'Выявление потребности', meeting:'Встреча / обследование', proposal:'Подготовка КП', negotiation:'Переговоры', won:'Сделка заключена', lost:'Отказ' };
const DOC_LABELS = { plan:'План объекта', photo:'Фото', proposal:'КП', contract:'Договор', acts:'Акты' };
const KIND_LABELS = { call:'Звонок', meeting:'Встреча', comment:'Комментарий' };
const LOGO = 'data:image/png;base64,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';
let me = null, S = null, tab = 'sales', filterService = '', onlyStalled = false, clientQuery = '', mobileStage = 'contract', salesMobileStage = 'first_contact';
let chatTimer = null, dealTab = 'object';
let chatsData = [], chatsQuery = '', activeChatId = null, activeThreadId = null, chatsTimer = null, threadChatTimer = null;

/* ---------- Управление анимацией интерфейса ---------- */
const ANIM_KEY = 'luch-anim-mode';
let animMode = (() => {
  try {
    const saved = localStorage.getItem(ANIM_KEY);
    if (saved === 'off') return 'off';
    if (['on','fast','calm'].includes(saved)) return 'on';
  } catch {}
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on';
})();
function formatAnimatedNumber(el) {
  const value = Number(el.dataset.animNum) || 0;
  if (el.dataset.animFmt === 'money') return money(value);
  if (el.dataset.animFmt === 'percent') return `${Math.round(value)}%`;
  return String(Math.round(value));
}
function applyAnimMode(mode, save = true) {
  animMode = mode === 'off' ? 'off' : 'on';
  document.documentElement.dataset.anim = animMode;
  if (save) { try { localStorage.setItem(ANIM_KEY, animMode); } catch {} }
  const input = document.querySelector('[data-anim-toggle]');
  if (input) { input.checked = animMode === 'on'; input.setAttribute('aria-checked', String(input.checked)); }
  if (animMode === 'off') document.querySelectorAll('[data-anim-key]').forEach(el => {
    el.dataset.animToken = String((Number(el.dataset.animToken) || 0) + 1);
    el.textContent = formatAnimatedNumber(el);
    el.classList.remove('num-changed');
  });
}
applyAnimMode(animMode, false);
const animDur = () => animMode === 'on' ? 400 : 0;
function animSwitchHtml() {
  return `<label class="anim-toggle" title="Включить или отключить движение и числовые эффекты интерфейса"><input type="checkbox" role="switch" data-anim-toggle ${animMode === 'on' ? 'checked' : ''} aria-label="Анимация интерфейса" aria-checked="${animMode === 'on'}"><span class="anim-track" aria-hidden="true"></span><span class="anim-label">Анимация</span></label>`;
}
function bindAnimSwitch() {
  const input = document.querySelector('[data-anim-toggle]');
  if (input) input.onchange = () => applyAnimMode(input.checked ? 'on' : 'off');
}
const animPrevNums = {};
function animateNumbers(scope) {
  if (!scope) return;
  scope.querySelectorAll('[data-anim-key]').forEach(el => {
    const key = el.dataset.animKey, val = Number(el.dataset.animNum) || 0;
    const fmt = el.dataset.animFmt === 'money' ? money : el.dataset.animFmt === 'percent' ? n => `${Math.round(n)}%` : n => String(Math.round(n));
    const prev = animPrevNums[key]; animPrevNums[key] = val;
    if (prev === undefined || prev === val || animMode === 'off') { el.textContent = fmt(val); return; }
    const dur = 650, token = (Number(el.dataset.animToken) || 0) + 1;
    el.dataset.animToken = token; el.classList.add('num-changed');
    const t0 = performance.now();
    const step = now => {
      if (Number(el.dataset.animToken) !== token || !el.isConnected) return;
      if (animMode === 'off') { el.textContent = fmt(val); el.classList.remove('num-changed'); return; }
      const p = Math.min(1,(now-t0)/dur), eased = 1-Math.pow(1-p,3);
      el.textContent = fmt(prev+(val-prev)*eased);
      if (p<1) requestAnimationFrame(step);
      else { el.textContent=fmt(val); setTimeout(()=>el.classList.remove('num-changed'),250); }
    };
    requestAnimationFrame(step);
  });
}
let renderedTab = null, prevAlertSig = null, prevSignalSig = null, glowDealId = null;

const pendingMutations = new Map();
async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const bodyText = opts.body ? JSON.stringify(opts.body) : '';
  const dedupeKey = method === 'GET' || /\/files(\/|$)/.test(path)
    ? null : `${me?.login || 'anonymous'}:${method}:${path}:${bodyText}`;
  if (dedupeKey && pendingMutations.has(dedupeKey)) return pendingMutations.get(dedupeKey);
  const active = document.activeElement;
  const lockEl = method !== 'GET' && active && (
    active.tagName === 'BUTTON' ||
    (active.tagName === 'INPUT' && ['button','submit'].includes(active.type)) ||
    active.tagName === 'SELECT'
  ) && !active.disabled ? active : null;
  if (lockEl) { lockEl.disabled = true; lockEl.setAttribute('aria-busy', 'true'); }
  const request = (async () => {
    try {
      const r = await fetch(path, { method,
        headers: { 'Content-Type':'application/json', 'X-Requested-With':'fetch' },
        body: opts.body ? bodyText : undefined });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Ошибка запроса');
      if (method !== 'GET' && (/\/api\/(supply|suppliers)(\/|$)|\/api\/deals\/\d+\/supply(\/|$)/.test(path)))
        supplyDataCache = null;
      return data;
    } finally {
      if (lockEl?.isConnected) {
        lockEl.disabled = false;
        lockEl.removeAttribute('aria-busy');
      }
    }
  })();
  if (dedupeKey) pendingMutations.set(dedupeKey, request);
  try { return await request; }
  finally { if (dedupeKey && pendingMutations.get(dedupeKey) === request) pendingMutations.delete(dedupeKey); }
}
async function load() { S = await api('/api/state'); render(); }

function renderAuth(error = '', mustChange = false) {
  $('#app').innerHTML = `<div class="auth glass">
    <div class="logo-box"><img src="${LOGO}" alt="Луч Строй Групп"></div>
    <h1>CRM · ЛучСтрой Групп</h1><div class="muted">Пожарная безопасность · Москва</div>
    ${mustChange ? `<p>Вы вошли с начальным паролем. Задайте новый пароль (минимум 10 символов).</p>
      <input id="cur" type="password" placeholder="Начальный пароль" autocomplete="current-password">
      <input id="next" type="password" placeholder="Новый пароль" autocomplete="new-password">
      <div class="err">${esc(error)}</div>
      <button class="primary" id="go" style="width:100%">Сменить пароль и войти</button>`
    : `<input id="login" placeholder="Логин" autocomplete="username">
      <input id="pw" type="password" placeholder="Пароль" autocomplete="current-password">
      <div class="err">${esc(error)}</div>
      <button class="primary" id="go" style="width:100%">Войти</button>`}
  </div>`;
  $('#go').onclick = async () => {
    try {
      if (mustChange) {
        await api('/api/change-password', { method:'POST', body:{ current:$('#cur').value, next:$('#next').value } });
        me.must_change = false; await load();
      } else {
        me = await api('/api/login', { method:'POST', body:{ login:$('#login').value.trim(), password:$('#pw').value } });
        if (me.must_change) renderAuth('', true); else await load();
      }
    } catch (e) { renderAuth(e.message, mustChange); }
  };
  document.querySelectorAll('.auth input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') $('#go').click(); });
}

function clientName(id) { const c = S.clients.find(c => c.id === id); return c ? c.name : ''; }
function canManageClientUI(c) {
  return !!c && (me?.role === 'admin' || c.created_by === me?.login ||
    S.deals.some(d => d.client_id === c.id && d.created_by === me?.login) ||
    (S.leads || []).some(l => l.client_id === c.id && l.created_by === me?.login));
}
function profileForm() {
  modal(`<h2>Мои контакты для КП</h2>
    <p class="muted">Эти данные автоматически подставляются в коммерческие предложения, которые вы создаёте из CRM.</p>
    ${field('ФИО / имя ответственного', inp('profile-name', me.full_name || ''))}
    ${field('Рабочий телефон', inp('profile-phone', me.phone || ''))}
    ${field('Рабочий email', inp('profile-email', me.email || '', 'email'))}
    <div class="err" id="profile-err"></div>
    <div style="display:flex;gap:10px"><button class="primary" id="profile-save">Сохранить</button><button id="profile-cancel">Отмена</button></div>`);
  $('#profile-cancel').onclick = closeModal;
  $('#profile-save').onclick = async () => {
    try {
      me = { ...me, ...await api('/api/me', { method: 'PUT', body: {
        full_name: $('#profile-name').value, phone: $('#profile-phone').value, email: $('#profile-email').value
      } }) };
      closeModal(); render();
    } catch (e) { $('#profile-err').textContent = e.message; }
  };
}
function navIcon(key) {
  const paths = {
    sales: '<path d="M4 5h16l-6.5 7.5V19l-3 1v-7.5L4 5Z"/>',
    funnel: '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/><rect x="13" y="13" width="8" height="7" rx="1"/>',
    chats: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-1 2v-6a7.5 7.5 0 1 1 16-3.5Z"/><path d="M8 10h8M8 14h5"/>',
    clients: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 11a3.5 3.5 0 1 0-1-6.8M17 14.5a4 4 0 0 1 4 4V20"/>',
    supply: '<path d="m3 7 9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
    tasks: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="m8 10 2 2 5-5M8 16h8"/>',
    analytics: '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>',
    journal: '<path d="M6 4h14v16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1.5A4.5 4.5 0 0 1 7.5 14h3a4.5 4.5 0 0 1 4.5 4.5V20M16 5.5a3 3 0 0 1 0 5.8M18 14a4 4 0 0 1 3 3.9V20"/>'
  };
  return `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key] || paths.funnel}</svg>`;
}
function render() {
  const active = S.deals.filter(d => d.stage !== 'done' && d.stage !== 'refusal');
  const funnelSum = active.reduce((s,d) => s + (d.amount||0), 0);
  const debt = S.deals.filter(d => d.stage !== 'refusal').reduce((s,d) => s + d.debt, 0);
  const stalled = S.deals.filter(d => d.stalled).length;
  const todayStr = localDateKey();
  const tasksToday = S.tasks.filter(t => !t.done && t.due_date && t.due_date <= todayStr).length;
  const alerts = S.deals.filter(d => d.attention_visible && (d.deadline_alert || d.to_pending));
  const supplyAlerts = S.supply_signals || [];
  const toPending = S.deals.filter(d => d.to_pending).length;
  const alertSig = alerts.map(d => d.id + ':' + (d.deadline_alert || '') + (d.to_pending ? ':to' : '')).join(',')
    + '|' + supplyAlerts.map(x => x.text).join(',');
  const tabChanged = renderedTab !== null && renderedTab !== tab;
  $('#app').innerHTML = `<div class="wrap">
    <header class="top glass" aria-label="Панель пользователя и уведомлений">
      <div class="brand-lockup">
        <div class="logo-box"><img src="${LOGO}" alt="Логотип ЛучСтрой Групп"></div>
        <div class="brand-copy">
          <h1>ЛучСтрой Групп</h1>
          <div class="sub">Управление продажами и объектами</div>
        </div>
      </div>
      <div class="top-meta">
        <button type="button" class="user-chip" id="profile-btn" title="Открыть настройки профиля" aria-label="Профиль пользователя">
          <span class="avatar">${esc(me.login.slice(0,2).toUpperCase())}</span>
          <span class="user-details"><b>${esc(me.login)}</b><small>${me.role === 'admin' ? 'Администратор' : 'Менеджер'}</small></span>
        </button>
      </div>
      <div class="top-actions">
        ${animSwitchHtml()}
        <span id="push-ui" class="push-ui" aria-live="polite"></span>
        <button class="small logout-btn" id="logout">Выйти</button>
      </div>
    </header>
${tab === 'funnel' ? `<div class="stats">
      <div class="stat glass"><div class="v" data-anim-key="stat-active" data-anim-num="${active.length}">${active.length}</div><div class="l">объектов в работе</div></div>
      <div class="stat glass"><div class="v" data-anim-key="stat-funnel" data-anim-num="${funnelSum}" data-anim-fmt="money">${money(funnelSum)}</div><div class="l">сумма воронки</div></div>
      <div class="stat glass"><div class="v" data-anim-key="stat-debt" data-anim-num="${debt}" data-anim-fmt="money">${money(debt)}</div><div class="l">долги по договорам (срок наступил)</div></div>
      <div class="stat glass"><div class="v" data-anim-key="stat-stalled" data-anim-num="${stalled}">${stalled}</div><div class="l">зависших объектов</div></div>
      <div class="stat glass"><div class="v" data-anim-key="stat-tasks" data-anim-num="${tasksToday}">${tasksToday}</div><div class="l">задач на сегодня и просрочено</div></div>
      <div class="stat glass"><div class="v" data-anim-key="stat-alerts" data-anim-num="${alerts.length}">${alerts.length}</div><div class="l">сроки договоров и ТО требуют внимания</div></div>
    </div>` : ''}
    ${(alerts.length || supplyAlerts.length) ? `<div class="list glass ${alertSig !== prevAlertSig ? 'signal-enter' : ''}" id="alert-banner" style="margin-bottom:12px;cursor:pointer;border-color:rgba(255,90,90,.7)">
      <b class="overdue">⚠ Требует внимания сегодня: ${alerts.length + supplyAlerts.length}</b>
      <span class="muted">— сроки договоров${toPending ? `, невыполненное ТО (${toPending})` : ''}${supplyAlerts.length ? `, снабжение: ${supplyAlerts.map(x => esc(x.text)).join('; ')}` : ''}. Нажмите, чтобы открыть аналитику.</span></div>` : ''}
    <nav class="tabs" aria-label="Основная навигация">${[['sales','Продажи'],['funnel','Объекты'],['clients','Клиенты'],['chats','Чаты'],['supply','Снабжение'],['tasks','Задачи'],['analytics','Аналитика'],['journal','Журнал'],
      ...(me.role === 'admin' ? [['users','Пользователи']] : [])]
      .map(([k,l]) => `<button type="button" data-tab="${k}" class="${tab===k?'active':''}" aria-label="${l}" title="${l}"><span class="ic">${navIcon(k)}</span><span class="nav-label">${l}</span>${k==='chats' ? '<span class="tab-badge" id="chats-badge" hidden></span>' : ''}</button>`).join('')}</nav>
    <div id="view"></div>
  </div>`;
  const openProfile = () => profileForm();
  $('#profile-btn').onclick = openProfile;
  $('#logout').onclick = async () => {
    try {
      const currentSub = pushReg ? await pushReg.pushManager.getSubscription() : null;
      if (currentSub) {
        try { await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: currentSub.endpoint } }); }
        catch { /* выход не блокируется, если push-сервис временно недоступен */ }
      }
      await api('/api/logout', { method:'POST' });
    } finally {
      pushSyncedEndpoint = null; pushSyncedUser = null;
      stopChatPolling();
      chatState = null;
      if (chatsTimer) { clearInterval(chatsTimer); chatsTimer = null; }
      if (chatBadgeTimer) { clearInterval(chatBadgeTimer); chatBadgeTimer = null; }
      chatsPendingReplyTotal = null;
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      me = null; renderAuth();
    }
  };
  const banner = $('#alert-banner');
  if (banner) banner.onclick = () => { tab = 'analytics'; render(); };
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    if (b.dataset.tab !== 'chats') { stopChatPolling(); if (chatsTimer) { clearInterval(chatsTimer); chatsTimer = null; } }
    tab = b.dataset.tab;
    if (tab === 'supply') supplyDataCache = null;
    render();
  });
  bindAnimSwitch();
  updateChatsBadge();
  startChatBadgePolling();
  const activeTabBtn = document.querySelector('.tabs button.active');
  if (activeTabBtn && tabChanged) activeTabBtn.classList.add('glow-in');
  if (activeTabBtn && window.innerWidth <= 760) activeTabBtn.scrollIntoView({ block: 'nearest', inline: 'center' });
  initPushUI();
  startHeartbeat();
  animateNumbers(document.querySelector('.stats'));
  prevAlertSig = alertSig;
  ({ sales: viewSales, funnel: viewFunnel, chats: viewChats, clients: viewClients, supply: viewSupply, tasks: viewTasks, analytics: viewAnalytics, journal: viewJournal, users: viewUsers })[tab]();
  renderedTab = tab;
  if (tabChanged && animMode !== 'off') {
    const view = $('#view');
    if (view) {
      view.classList.add('view-enter');
      /* класс снимаем после анимации: transform на #view иначе станет
         containing block для fixed-диалога чатов на телефоне */
      setTimeout(() => view.classList.remove('view-enter'), animDur() + 180);
    }
  }
}


/* ---------- веб-пуш уведомления ---------- */
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
let pushReg = null, pushRegPromise = null, pushSyncedEndpoint = null, pushSyncedUser = null;
async function initPushUI() {
  const box = $('#push-ui');
  if (!box) return;
  if (!pushSupported()) {
    box.innerHTML = '<button class="small" id="push-btn">🔔 Уведомления</button>';
    $('#push-btn').onclick = () => alert(isIOS() && !isStandalone()
      ? 'На iPhone пуш-уведомления работают, только если CRM добавлена на экран «Домой».\n\nНажмите «Поделиться» → «На экран „Домой"», откройте CRM с ярлыка «Луч CRM» и включите уведомления там.'
      : 'Этот браузер не поддерживает пуш-уведомления. Откройте CRM в Chrome, Edge, Firefox или Safari на компьютере/Android.');
    return;
  }
  if (!pushRegPromise) {
    pushRegPromise = (async () => {
      pushReg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      return pushReg;
    })();
  }
  try { await pushRegPromise; }
  catch { pushRegPromise = null; pushReg = null; box.innerHTML = ''; return; }
  const renderBtn = async () => {
    /* шапка перерисовывается при каждой смене вкладки: если этот box уже
       заменён новым render(), не пишем в оторванный от DOM элемент */
    if (!box.isConnected) return;
    const sub = await pushReg.pushManager.getSubscription().catch(() => null);
    if (!box.isConnected) return;
    if (Notification.permission === 'denied') {
      box.innerHTML = '<button class="small" id="push-btn" title="Уведомления запрещены в настройках браузера">🔕 Уведомления запрещены</button>';
      $('#push-btn').onclick = () => alert('Уведомления для CRM запрещены в настройках браузера. Разрешите их для этого сайта в настройках браузера и обновите страницу.');
      return;
    }
    if (sub) {
      /* Сервер синхронизируется один раз на каждую локальную подписку. */
      if (pushSyncedEndpoint !== sub.endpoint || pushSyncedUser !== me.login) {
        pushSyncedEndpoint = sub.endpoint;
        pushSyncedUser = me.login;
        api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } })
          .catch(() => {
            if (pushSyncedEndpoint === sub.endpoint && pushSyncedUser === me?.login) {
              pushSyncedEndpoint = null; pushSyncedUser = null;
            }
          });
      }
      box.innerHTML = '<button class="small" id="push-btn" title="Нажмите, чтобы отключить на этом устройстве">🔔 Уведомления включены</button>';
      $('#push-btn').onclick = async () => {
        if (!confirm('Отключить пуш-уведомления на этом устройстве?')) return;
        try {
          await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
          await sub.unsubscribe();
          pushSyncedEndpoint = null; pushSyncedUser = null;
        } catch (e) { alert(e.message); }
        renderBtn();
      };
    } else {
      box.innerHTML = '<button class="small" id="push-btn">🔔 Включить уведомления</button>';
      $('#push-btn').onclick = async () => {
        try {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') { renderBtn(); return; }
          const { public_key } = await api('/api/push/public-key');
          const newSub = await pushReg.pushManager.subscribe(
            { userVisibleOnly: true, applicationServerKey: urlB64ToUint8(public_key) });
          await api('/api/push/subscribe', { method: 'POST', body: { subscription: newSub.toJSON() } });
          pushSyncedEndpoint = newSub.endpoint; pushSyncedUser = me.login;
          renderBtn();
          api('/api/push/test', { method: 'POST' }).catch(() => {});
        } catch (e) {
          alert('Не получилось включить уведомления: ' + e.message +
            (isIOS() ? '\n\nНа iPhone откройте CRM с ярлыка «Луч CRM» на экране «Домой».' : ''));
          renderBtn();
        }
      };
    }
  };
  renderBtn();
}


/* ---------- presence: кто онлайн (видит только admin) ---------- */
function lastSeenText(iso) {
  if (!iso) return 'ещё не входил(а)';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'только что';
  if (mins < 60) return `был(а) ${mins} мин назад`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `был(а) ${hours} ч назад`;
  return 'был(а) ' + new Date(iso).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
}
function renderPresence() {
  const box = $('#presence-ui');
  if (!box || !S || !S.presence) { if (box) box.innerHTML = ''; return; }
  const online = S.presence.filter(u => u.online);
  box.innerHTML = `<button class="small" id="presence-btn" title="${esc(online.map(u => u.login).join(', ') || 'никого онлайн')}">
    <span class="online-dot ${online.length ? 'on' : ''}"></span>${online.length} онлайн</button>`;
  $('#presence-btn').onclick = () => alert('Сейчас в CRM:\n' + S.presence.map(u =>
    `${u.online ? '🟢' : '⚪'} ${u.login}${u.disabled ? ' (отключён)' : u.online ? ' — онлайн' : ' — ' + lastSeenText(u.last_seen_at)}`).join('\n'));
}
let heartbeatTimer = null;
async function heartbeat() {
  if (!me || me.must_change) return;
  try {
    const r = await api('/api/presence', { method: 'POST' });
    if (r.presence && S) { S.presence = r.presence; renderPresence(); }
  } catch {}
}
function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeat();
  heartbeatTimer = setInterval(heartbeat, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heartbeat(); });
  window.addEventListener('focus', heartbeat);
}

function viewSales() {
  const stages = S.meta.sales_stages || Object.keys(SALES_STAGE_LABELS);
  const leads = S.leads || [];
  const active = leads.filter(l => !['won','lost'].includes(l.stage));
  const potential = active.reduce((sum,l) => sum + Number(l.estimated_amount || 0), 0);
  $('#view').innerHTML = `
    <div class="section-intro"><div><h2>Воронка продаж</h2><p>Сначала карточка клиента, затем первое касание, потребность, встреча, КП и переговоры. После подписания договора продажа автоматически становится объектом.</p></div><button class="primary" id="new-lead" ${S.clients.length ? '' : 'disabled title="Сначала создайте карточку клиента"'}>+ Новая продажа</button></div>
    ${!S.clients.length ? '<div class="list glass empty-guidance"><b>Начните с карточки клиента</b><p class="muted">Добавьте заказчика и его контакты. Затем откройте карточку клиента и создайте первую продажу.</p><button class="primary" id="sales-create-client">Создать клиента</button></div>' : ''}
    <div class="sales-summary">
      <div class="stat glass"><div class="v">${active.length}</div><div class="l">активных продаж</div></div>
      <div class="stat glass"><div class="v">${money(potential)}</div><div class="l">потенциал продаж</div></div>
      <div class="stat glass"><div class="v">${leads.filter(l => l.stage === 'won').length}</div><div class="l">заключено сделок</div></div>
      <div class="stat glass"><div class="v">${leads.filter(l => l.stage === 'lost').length}</div><div class="l">отказов</div></div>
    </div>
    <div class="stage-chips">${stages.map(stage => `<button data-sales-stage="${stage}" class="${salesMobileStage===stage?'active':''}">${SALES_STAGE_LABELS[stage]} · ${leads.filter(l=>l.stage===stage).length}</button>`).join('')}</div>
    <div class="kanban sales-kanban">${stages.map(stage => {
      const col = leads.filter(l=>l.stage===stage);
      return `<div class="col glass ${salesMobileStage===stage?'mobile-active':''}"><h3>${SALES_STAGE_LABELS[stage]} <span class="sum">${col.length} · ${money(col.reduce((sum,l)=>sum+(l.estimated_amount||0),0))}</span></h3>
        ${col.map(l=>`<button type="button" class="card glass lead-card" data-lead="${l.id}">
          <span class="t">${esc(l.title)}</span><span class="m">${esc(clientName(l.client_id))}</span>
          <span class="m"><span class="badge">${esc(l.service)}</span> ${l.source?'· '+esc(l.source):''}</span>
          <span class="m"><b>${money(l.estimated_amount)}</b> · ${esc(l.created_by)}</span>
          ${l.next_step?`<span class="m">Следующий шаг: ${esc(l.next_step)}${l.next_step_date?' · '+esc(l.next_step_date):''}</span>`:'<span class="m overdue">Не задан следующий шаг</span>'}
          ${l.converted_deal_id?`<span class="badge">Объект №${l.converted_deal_id}</span>`:''}
        </button>`).join('') || '<div class="muted">Пока пусто</div>'}</div>`;
    }).join('')}</div>`;
  $('#new-lead').onclick = () => { if (S.clients.length) leadForm(); };
  const createClient = $('#sales-create-client'); if (createClient) createClient.onclick = () => { tab = 'clients'; render(); clientForm(); };
  document.querySelectorAll('[data-sales-stage]').forEach(b=>b.onclick=()=>{salesMobileStage=b.dataset.salesStage;viewSales();});
  document.querySelectorAll('[data-lead]').forEach(b=>b.onclick=()=>leadCard(Number(b.dataset.lead)));
}

function leadForm(lead = {}) {
  const stages = (S.meta.sales_stages || Object.keys(SALES_STAGE_LABELS)).filter(s=>s!=='won');
  modal(`<h2>${lead.id?'Продажа':'Новая продажа'}</h2>
    <p class="muted">Продажа привязана к существующей карточке клиента. После подписания договора она станет объектом в следующей воронке.</p>
    <div class="grid2">
      ${field('Клиент *',sel('lead-client',[['','— выберите клиента —'],...S.clients.map(c=>[c.id,c.name])],lead.client_id))}
      ${field('Предмет продажи / объект *',inp('lead-title',lead.title))}
      ${field('Услуга *',sel('lead-service',[['','— выберите услугу —'],...S.meta.services.map(s=>[s,s])],lead.service))}
      ${field('Этап продажи',sel('lead-stage',stages.map(s=>[s,SALES_STAGE_LABELS[s]]),lead.stage||'first_contact'))}
      ${field('Источник обращения',sel('lead-source',[['','— не указан —'],...S.meta.sources.map(s=>[s,s])],lead.source))}
      ${field('Планируемая сумма, ₽',inp('lead-amount',lead.estimated_amount||'','number','min="0" step="0.01"'))}
      ${field('Адрес объекта',inp('lead-address',lead.address))}
      ${field('Площадь, м²',inp('lead-area',lead.area||'','number','min="0" step="0.01"'))}
      ${field('Следующий шаг',inp('lead-next',lead.next_step))}
      ${field('Дата следующего шага',inp('lead-next-date',lead.next_step_date,'date'))}
      ${field('Причина отказа',inp('lead-lost',lead.lost_reason))}
      ${field('Заметки по продаже',inp('lead-notes',lead.notes))}
    </div><div class="err" id="lead-error"></div><div class="row"><button class="primary" id="lead-save">Сохранить</button><button id="lead-cancel">Отмена</button></div>`);
  $('#lead-cancel').onclick=closeModal;
  $('#lead-save').onclick=async()=>{
    const body={client_id:$('#lead-client').value,title:$('#lead-title').value,service:$('#lead-service').value,
      stage:$('#lead-stage').value,source:$('#lead-source').value,estimated_amount:$('#lead-amount').value,
      address:$('#lead-address').value,area:$('#lead-area').value,next_step:$('#lead-next').value,
      next_step_date:$('#lead-next-date').value,lost_reason:$('#lead-lost').value,notes:$('#lead-notes').value};
    try{if(lead.id)await api('/api/leads/'+lead.id,{method:'PUT',body});else await api('/api/leads',{method:'POST',body});
      closeModal();tab='sales';await load();}
    catch(e){$('#lead-error').textContent=e.message;}
  };
}

async function leadCard(id) {
  const {lead:l,events}=await api('/api/leads/'+id);
  modal(`<h2>${esc(l.title)}</h2><div class="muted">${esc(clientName(l.client_id))} · ${esc(l.service)} · ${SALES_STAGE_LABELS[l.stage]}</div>
    <div class="financial-summary"><div>Планируемая сумма: <b>${money(l.estimated_amount)}</b></div>
      <div>Источник: ${esc(l.source||'не указан')}</div><div>Ответственный: ${esc(l.created_by)}</div>
      ${l.address?'<div>Адрес: '+esc(l.address)+'</div>':''}${l.area?'<div>Площадь: '+Number(l.area).toLocaleString('ru-RU')+' м²</div>':''}
      <div>Следующий шаг: ${l.next_step?esc(l.next_step):'<span class="overdue">не задан</span>'}${l.next_step_date?' · '+esc(l.next_step_date):''}</div>
      ${l.notes?'<div>Заметки: '+esc(l.notes)+'</div>':''}${l.lost_reason?'<div>Причина отказа: '+esc(l.lost_reason)+'</div>':''}</div>
    ${!l.converted_deal_id&&l.stage==='negotiation'?`<div class="grid2" style="margin-top:12px">${field('Сумма подписанного договора, ₽',inp('lead-contract-amount',l.estimated_amount||'','number','min="0.01" step="0.01"'))}</div><div class="err" id="lead-convert-error"></div>`:''}
    <h3 class="sec">История контактов и этапов</h3>
    <div class="row lead-activity-form">
      <select id="lead-event-kind" aria-label="Тип активности"><option value="call">Звонок</option><option value="meeting">Встреча</option><option value="comment">Комментарий</option></select>
      <input id="lead-event-text" placeholder="Результат контакта / договорённость…" maxlength="1000">
      <button class="primary" id="lead-event-add">Зафиксировать</button>
    </div><div class="err" id="lead-event-error"></div>
    ${events.map(e=>`<div class="event"><span class="badge">${e.kind==='stage'?'Этап':(KIND_LABELS[e.kind]||'Комментарий')}</span> ${esc(e.text)}<div class="muted">${esc(e.created_by)} · ${new Date(e.created_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})}</div></div>`).join('')||'<div class="muted">История пока пуста</div>'}
    <div class="row" style="margin-top:14px;flex-wrap:wrap">
      ${!l.converted_deal_id&&l.stage==='negotiation'?'<button class="primary" id="lead-convert">Договор подписан → передать в объекты</button>':''}
      ${!l.converted_deal_id&&l.stage!=='lost'&&l.stage!=='negotiation'?'<span class="muted">Передача в объекты доступна на этапе «Переговоры» после подписания договора.</span>':''}
      ${!l.converted_deal_id&&(me.role==='admin'||l.created_by===me.login)?'<button id="lead-edit">Изменить</button>':''}
      ${l.converted_deal_id?'<button class="primary" id="lead-open-object">Открыть объект №'+l.converted_deal_id+'</button>':''}
      ${!l.converted_deal_id&&(me.role==='admin'||l.created_by===me.login)?'<button class="danger" id="lead-delete">Удалить продажу</button>':''}
      <button id="lead-close">Закрыть</button></div>`);
  $('#lead-close').onclick=closeModal;
  const addEvent=$('#lead-event-add');
  if(addEvent)addEvent.onclick=async()=>{
    const text=$('#lead-event-text').value.trim();
    if(!text){$('#lead-event-error').textContent='Укажите результат контакта.';$('#lead-event-text').focus();return;}
    addEvent.disabled=true;
    try{await api('/api/leads/'+id+'/events',{method:'POST',body:{kind:$('#lead-event-kind').value,text}});await leadCard(id);}
    catch(e){$('#lead-event-error').textContent=e.message;addEvent.disabled=false;}
  };
  const edit=$('#lead-edit');if(edit)edit.onclick=()=>leadForm(l);
  const del=$('#lead-delete');if(del)del.onclick=async()=>{if(!confirm('Удалить эту продажу? Запись останется в журнале аудита.'))return;try{await api('/api/leads/'+id,{method:'DELETE'});closeModal();await load();}catch(e){alert(e.message);}};
  const convert=$('#lead-convert');if(convert)convert.onclick=async()=>{
    if(!confirm('Подтверждаете, что договор с клиентом заключён? Продажа закроется, а в воронке объектов появится новый объект.'))return;
    const raw=$('#lead-contract-amount')?.value||'';
    if(!(Number(raw)>0)){$('#lead-convert-error').textContent='Укажите сумму подписанного договора.';$('#lead-contract-amount')?.focus();return;}
    try{const result=await api('/api/leads/'+id+'/convert',{method:'POST',body:{contract_amount:raw}});closeModal();tab='funnel';await load();await dealCard(result.deal_id);}catch(e){$('#lead-convert-error').textContent=e.message;}
  };
  const open=$('#lead-open-object');if(open)open.onclick=async()=>{closeModal();tab='funnel';await load();dealCard(l.converted_deal_id);};
}

function viewFunnel() {
  const objectStages = S.meta.object_stages || ['contract','work','done','refusal'];
  const matchesFilters = d => (!filterService || (filterService === '__none__' ? !d.service : d.service === filterService)) &&
    (!onlyStalled || d.stalled);
  const deals = S.deals.filter(d => objectStages.includes(d.stage) && matchesFilters(d));
  const legacyDeals = S.deals.filter(d => ['new','survey','proposal'].includes(d.stage) && matchesFilters(d));
  $('#view').innerHTML = `<section class="objects-page">
    <header class="objects-header">
      <div class="objects-heading"><h2>Объекты</h2><p>Подписанные договоры: контроль исполнения, сроков и сдачи работ.</p></div>
    </header>
    <div class="objects-filters" aria-label="Фильтры объектов">
      <label class="objects-service-filter" for="f-service"><span>Услуга</span><select id="f-service"><option value="">Все услуги</option>${S.meta.services.map(s=>`<option value="${esc(s)}" ${s===filterService?'selected':''}>${esc(s)}</option>`).join('')}
        <option value="__none__" ${filterService==='__none__'?'selected':''}>Без услуги</option></select></label>
      <label class="objects-stalled-filter"><input type="checkbox" id="f-stalled" ${onlyStalled?'checked':''}> <span>Только зависшие</span></label>
    </div>
    ${legacyDeals.length ? `<section class="legacy-deals"><div class="legacy-deals-head"><b>Старые заявки до договора</b><span>${legacyDeals.length} · сохранены из прежней версии CRM</span></div>
      <p>Эти записи созданы до разделения продаж и исполнения. Они не перенесены автоматически, чтобы не менять историю. Откройте запись, чтобы посмотреть данные.</p>
      <div class="legacy-deals-list">${legacyDeals.map(d=>`<button type="button" class="legacy-deal" data-legacy-deal="${d.id}"><span><b>${esc(d.title)}</b><small>${esc(clientName(d.client_id))} · ${STAGE_LABELS[d.stage]}</small></span><b>${money(d.amount)}</b></button>`).join('')}</div>
    </section>` : ''}
    <nav class="stage-chips object-stage-nav" aria-label="Этапы объектов">${objectStages.map(stage=>`<button type="button" data-mstage="${stage}" class="object-stage-button ${mobileStage===stage?'active':''}" aria-pressed="${mobileStage===stage}"><span>${STAGE_LABELS[stage]}</span><b>${deals.filter(d=>d.stage===stage).length}</b></button>`).join('')}</nav>
    <div class="kanban object-kanban">${objectStages.map(stage=>{const col=deals.filter(d=>d.stage===stage);return `<section class="col glass ${mobileStage===stage?'mobile-active':''}" aria-label="${STAGE_LABELS[stage]}">
      <div class="object-column-head"><h3>${STAGE_LABELS[stage]}</h3><span class="sum">${col.length} · ${money(col.reduce((sum,d)=>sum+(d.amount||0),0))}</span></div>
      ${col.map(d=>`<button type="button" class="card glass object-card ${d.stalled?'stalled':''} ${d.id===glowDealId?'card-glow':''}" data-deal="${d.id}" aria-label="Открыть объект: ${esc(d.title)}">
        <span class="object-card-top"><span class="object-card-title">${esc(d.title)}</span>${d.unread?`<span class="unread-badge" title="Непрочитанные сообщения в чате объекта">${d.unread}</span>`:''}</span>
        <span class="object-card-client">${esc(clientName(d.client_id))}</span>
        <span class="object-card-badges">${d.service?`<span class="badge">${esc(d.service)}</span>`:'<span class="badge red">услуга не указана</span>'}${d.stalled?'<span class="badge red">завис</span>':''}
          ${d.deadline_alert==='overdue'?'<span class="badge red">срок договора истёк</span>':''}${d.deadline_alert==='soon'?`<span class="badge gold">до конца договора ${d.days_left} дн.</span>`:''}
          ${d.deadline_alert==='no_date'?'<span class="badge gold">нет даты окончания договора</span>':''}${d.to_pending?`<span class="badge red">ТО не выполнено до ${d.to_month_end}</span>`:''}</span>
        <span class="object-card-location">${esc(d.address||'Адрес не указан')}${d.area?' · '+d.area+' м²':''}</span>
        <span class="object-card-finance"><b>${money(d.amount)}</b>${d.debt>0?`<span class="overdue">Долг: ${money(d.debt)}</span>`:''}</span>
        <span class="object-card-next">${d.next_step?'Следующий шаг: '+esc(d.next_step)+(d.next_step_date?' · '+d.next_step_date:''):'<span class="overdue">Не задан следующий шаг</span>'}</span>
      </button>`).join('')||'<div class="muted object-empty">На этом этапе пока нет объектов</div>'}</section>`;}).join('')}</div>
  </section>`;
  document.querySelectorAll('[data-mstage]').forEach(b=>b.onclick=()=>{mobileStage=b.dataset.mstage;viewFunnel();});
  $('#f-service').onchange=e=>{filterService=e.target.value;viewFunnel();};
  $('#f-stalled').onchange=e=>{onlyStalled=e.target.checked;viewFunnel();};
  document.querySelectorAll('[data-deal]').forEach(b=>b.onclick=()=>dealCard(Number(b.dataset.deal)));
  document.querySelectorAll('[data-legacy-deal]').forEach(b=>b.onclick=()=>dealCard(Number(b.dataset.legacyDeal)));
  if(glowDealId){const g=glowDealId;setTimeout(()=>{if(glowDealId===g)glowDealId=null;},900);}
}

let modalCloseTimer = null;
function modal(html, cls = '') {
  stopChatPolling();
  if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = null; }
  /* карточка перерисовывается после каждого действия — анимация входа
     только при первом открытии, не при обновлении уже открытой */
  const alreadyOpen = !!$('.modal-back:not(.closing)');
  $('#modal-root').innerHTML = `<div class="modal-back ${alreadyOpen ? 'no-enter' : ''}"><div class="modal glass ${cls}">${html}</div></div>`;
  $('.modal-back').onclick = e => { if (e.target.classList.contains('modal-back')) closeModal(); };
}
function closeModal() {
  stopChatPolling();
  const back = $('.modal-back');
  if (!back) { $('#modal-root').innerHTML = ''; return; }
  if (animMode === 'off' || back.classList.contains('closing')) {
    if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = null; }
    $('#modal-root').innerHTML = ''; return;
  }
  back.classList.add('closing');
  /* Анимация закрытия не должна блокировать интерфейс: окно убирает
     fallback-таймер, а не animationend. Таймер привязан к конкретному
     элементу: если за это время открыли новое окно, старое его не снесёт. */
  modalCloseTimer = setTimeout(() => {
    modalCloseTimer = null;
    if (back.isConnected) $('#modal-root').innerHTML = '';
  }, animDur() + 60);
}
function stopChatPolling() { if (chatTimer) { clearInterval(chatTimer); chatTimer = null; } if (threadChatTimer) { clearInterval(threadChatTimer); threadChatTimer = null; } }
const field = (label, inner) => `<div><label>${label}</label>${inner}</div>`;
const inp = (id, val = '', type = 'text', attrs = '') => `<input id="${id}" type="${type}" value="${esc(val ?? '')}" ${attrs}>`;
const sel = (id, options, val) => `<select id="${id}">${options.map(([v,l]) =>
  `<option value="${esc(v)}" ${String(v)===String(val ?? '')?'selected':''}>${esc(l)}</option>`).join('')}</select>`;

function dealForm(d = {}) {
  const contractValue = d.contract_amount || (['contract','work','done'].includes(d.stage) ? d.amount : '');
  modal(`<h2>${d.id ? 'Объект' : 'Новый объект'}</h2><div class="grid2">
    ${field('Название объекта *', inp('f-title', d.title))}
    ${field('Клиент', sel('f-client', [['','— не выбран —'], ...S.clients.map(c => [c.id, c.name])], d.client_id))}
    ${field('Стадия', sel('f-stage', S.meta.stages.map(s => [s, STAGE_LABELS[s]]), d.stage || 'new'))}
    ${field('Услуга *', sel('f-service', [['','— выберите услугу —'], ...S.meta.services.map(s => [s,s])], d.service))}
    ${field('Адрес объекта', inp('f-address', d.address))}
    ${field('Площадь, м²', inp('f-area', d.area, 'number'))}
    ${field('Сумма сделки, ₽', inp('f-amount', d.amount, 'number'))}
    ${field('Источник заявки', sel('f-source', [['','—'], ...S.meta.sources.map(s => [s,s])], d.source))}
    ${field('Следующий шаг', inp('f-next-step', d.next_step))}
    ${field('Дата следующего шага', inp('f-next-step-date', d.next_step_date, 'date'))}
    ${field('Предписание МЧС — срок', inp('f-presc', d.prescription_deadline, 'date'))}
    ${field('Предписание — комментарий', inp('f-presc-note', d.prescription_note))}
    ${field('Сумма договора, ₽ (для ТО — в месяц)', inp('f-contract', contractValue, 'number'))}
    ${field('Дата заключения договора', inp('f-contract-date', d.contract_date, 'date'))}
    ${field('Дата окончания работ по договору', inp('f-contract-end', d.contract_end_date, 'date'))}
    ${field('Аванс, ₽', inp('f-advance', d.advance, 'number'))}
    ${field('Оплачено дополнительно, ₽ (без аванса)', inp('f-paid', d.paid, 'number'))}
    ${field('Дата следующего платежа', inp('f-next-pay', d.next_payment_date, 'date'))}
    ${field('Причина отказа (обязательна при «Отказ»)', inp('f-refusal', d.refusal_reason))}
  </div><div class="err" id="f-err"></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap">
    <button class="primary" id="f-save">Сохранить</button>
    ${d.id && (me.role === 'admin' || d.created_by === me.login) ? '<button class="danger" id="f-del">Удалить объект</button>' : ''}
    <button id="f-cancel">Отмена</button></div>`);
  $('#f-cancel').onclick = closeModal;
  $('#f-stage').onchange = () => {
    if (!Number($('#f-contract').value) && ['contract','work','done'].includes($('#f-stage').value))
      $('#f-contract').value = $('#f-amount').value || '';
  };
  $('#f-save').onclick = async () => {
    if (!$('#f-service').value) {
      $('#f-err').textContent = 'Укажите услугу объекта — без неё объект не попадёт в фильтры и аналитику.';
      $('#f-service').focus();
      $('#f-service').style.borderColor = 'rgba(255,90,80,.9)';
      return;
    }
    const body = { title:$('#f-title').value, client_id:$('#f-client').value || null,
      stage:$('#f-stage').value, service:$('#f-service').value, address:$('#f-address').value,
      area:$('#f-area').value, amount:$('#f-amount').value, source:$('#f-source').value,
      next_step:$('#f-next-step').value, next_step_date:$('#f-next-step-date').value,
      prescription_deadline:$('#f-presc').value, prescription_note:$('#f-presc-note').value,
      contract_amount:$('#f-contract').value, contract_date:$('#f-contract-date').value, contract_end_date:$('#f-contract-end').value,
      advance:$('#f-advance').value, paid:$('#f-paid').value,
      next_payment_date:$('#f-next-pay').value, refusal_reason:$('#f-refusal').value };
    try {
      if (d.id) { await api('/api/deals/' + d.id, { method:'PUT', body });
        if (body.stage !== d.stage) glowDealId = d.id; }
      else {
        const created = await api('/api/deals', { method:'POST', body });
        closeModal();
        await load();
        if (created && created.id) await dealCard(Number(created.id));
        return;
      }
      closeModal(); await load();
    } catch (e) { $('#f-err').textContent = e.message; }
  };
  if (d.id && (me.role === 'admin' || d.created_by === me.login)) $('#f-del').onclick = async () => {
    if (!confirm('Удалить объект? Запись останется в журнале аудита.')) return;
    await api('/api/deals/' + d.id, { method:'DELETE' }); closeModal(); await load();
  };
}

function dealCostForm(dealId) {
  modal('<h2>Добавить расход по объекту</h2><div class="grid2">' +
    field('Статья расходов', sel('cost-category', [['installation','Монтажные работы'],['commissioning','Пусконаладочные работы'],['cash_out','Кэш-аут (согласование администратора)'],['other','Прочие расходы']], 'installation')) +
    field('Наименование / комментарий', inp('cost-name', '')) +
    field('Планируемая сумма, ₽', inp('cost-amount', '', 'number', 'min="0.01" step="0.01"')) +
    '</div><div class="err" id="cost-error"></div><div class="row"><button class="primary" id="cost-save">Сохранить</button><button id="cost-cancel">Отмена</button></div>', 'deal-modal');
  $('#cost-cancel').onclick = () => dealCard(dealId);
  $('#cost-save').onclick = async () => {
    const button = $('#cost-save'); button.disabled = true;
    try {
      await api('/api/deals/' + dealId + '/financials', { method:'POST', body:{ category:$('#cost-category').value, name:$('#cost-name').value, planned_amount:$('#cost-amount').value } });
      S = await api('/api/state'); dealCard(dealId);
    } catch (e) { $('#cost-error').textContent = e.message; button.disabled = false; }
  };
}

function bindDealTabNavigation(tabBar, dealLayout) {
  if (!tabBar || !dealLayout) return;
  tabBar.querySelectorAll('[data-dealtab]').forEach(b => b.onclick = () => {
    dealTab = b.dataset.dealtab;
    tabBar.querySelectorAll('[data-dealtab]').forEach(x => x.classList.toggle('active', x === b));
    dealLayout.dataset.active = dealTab;
    dealLayout.querySelectorAll('[data-pane]').forEach(pane => {
      pane.hidden = pane.dataset.pane !== dealTab;
    });
    if (dealTab === 'chat') scrollChatBottom();
  });
}

async function dealCard(id) {
  const { deal: d, events, participants, can_chat, can_manage_participants } = await api('/api/deals/' + id);
  const NEXT_SVC = { 'Проектирование': ['Монтаж','монтаж','проектирования'], 'Монтаж': ['ТО','ТО','монтажа'] };
  const nextSvc = NEXT_SVC[d.service];
  const financials = d.financials || {};
  const costCategoryLabels = { installation: 'Монтажные работы', commissioning: 'Пусконаладочные работы', cash_out: 'Кэш-аут', other: 'Прочие расходы' };
  modal(`<button class="deal-close" id="d-close" type="button" aria-label="Закрыть карточку">×</button>
    <div class="deal-tabs">${[['object','Объект'],['chat','Чат'],['docs','Документы'],['supply','Снабжение']]
      .map(([k,l]) => `<button data-dealtab="${k}" class="${dealTab===k?'active':''}">${l}</button>`).join('')}</div>
    <div class="deal-layout" data-active="${dealTab}">
    <div class="deal-left">
    <section data-pane="object" ${dealTab === 'object' ? '' : 'hidden'}><h2>${esc(d.title)} ${d.stalled ? '<span class="badge red">завис</span>' : ''}</h2>
    <div class="muted">${esc(clientName(d.client_id))} · ${STAGE_LABELS[d.stage]} · источник: ${esc(d.source || '—')}</div>
    <div class="muted">Услуга: <b>${esc(d.service || 'не указана')}</b></div>
    <div class="muted">${esc(d.address)}${d.area ? ' · ' + d.area + ' м²' : ''}</div>
    <h3 class="sec">Следующий шаг</h3>
    <div>${d.next_step ? esc(d.next_step) + (d.next_step_date ? ' · до ' + d.next_step_date : '') : '<span class="overdue">не задан</span>'}</div>
    <h3 class="sec">Договор и деньги</h3>
    <div>Сумма сделки (воронка) ${money(d.amount)} · договор ${money(d.contract_amount)}${d.is_to ? ' / месяц' : ''}
      ${d.contract_date ? '· заключён ' + d.contract_date : ''}${d.contract_end_date ? ' · окончание работ ' + d.contract_end_date : ''}
      · аванс ${money(d.advance)} · оплачено ${money(d.paid)}
      ${d.next_payment_date ? '· следующий платёж ' + d.next_payment_date : ''}</div>
    <h3 class="sec">Прибыль объекта: план, прогноз и факт</h3>
    ${financials.ready ? '<div class="financial-summary">' +
      '<div>Договор: <b>' + money(financials.contract_amount) + '</b></div>' +
      '<div>Бюджет оборудования и материалов (ручная смета): ' + money(financials.budget_equipment) + '</div>' +
      '<div>Текущая стоимость оборудования и материалов (снабжение): ' + money(financials.equipment) + '</div>' +
      '<div>Монтажные работы: ' + money(financials.installation) + '</div>' +
      '<div>Пусконаладочные работы: ' + money(financials.commissioning) + '</div>' +
      '<div>Согласованный кэш-аут: ' + money(financials.cash_out) + '</div>' +
      '<div>Прочие расходы: ' + money(financials.other) + '</div>' +
      '<div style="margin-top:8px"><b>План по первоначальному бюджету:</b> расходы ' + money(financials.planned_total_expenses) +
        ' · прибыль <b class="' + (financials.planned_profit < 0 ? 'overdue' : '') + '">' + money(financials.planned_profit) +
        '</b> · рентабельность ' + Number(financials.planned_margin_percent).toFixed(1) + '%</div>' +
      '<div style="margin-top:6px"><b>Прогноз по текущему снабжению:</b> расходы ' + money(financials.forecast_total_expenses) +
        ' · прибыль <b class="' + (financials.forecast_profit < 0 ? 'overdue' : '') + '">' + money(financials.forecast_profit) +
        '</b> · рентабельность ' + Number(financials.forecast_margin_percent).toFixed(1) + '%</div>' +
      (financials.actual_snapshot
        ? '<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)"><b>Фактическая прибыль зафиксирована</b>' +
          '<div>Расходы по оплаченным закупкам и затратам: ' + money(financials.actual_snapshot.actual_expenses) + '</div>' +
          '<div>Фактическая прибыль: <b>' + money(financials.actual_snapshot.actual_profit) + '</b> · рентабельность ' + Number(financials.actual_snapshot.actual_profit / financials.actual_snapshot.contract_amount * 100).toFixed(1) + '%</div>' +
          '<div class="muted">Зафиксировано ' + new Date(financials.actual_snapshot.created_at).toLocaleString('ru-RU') +
          ' · задач завершено: ' + financials.actual_snapshot.task_count + '</div>' +
          (financials.actual_snapshot.adjustment_reason ? '<div class="muted">Последняя корректировка: ' + esc(financials.actual_snapshot.adjustment_reason) + '</div>' : '') +
          (financials.actual_snapshot.history || []).map(h => '<div class="muted">Корректировка ' + new Date(h.changed_at).toLocaleString('ru-RU') + ': ' + money(h.previous_adjustment) + ' → ' + money(h.new_adjustment) + ' · ' + esc(h.changed_by) + ' · ' + esc(h.reason) + '</div>').join('') +
          '</div>'
        : (d.stage === 'done'
          ? '<div class="muted" style="margin-top:8px">Фактическая прибыль ещё не зафиксирована. ' +
            'Ожидается фиксация администратором.' + '</div>'
          : '<div class="muted" style="margin-top:8px">Фактическая прибыль будет зафиксирована после закрытия объекта и завершения всех его задач. Учитываются только оплаченные закупки и расходы.</div>')) + '</div>'
      : '<div class="muted">Расчёт пока недоступен. Заполните: ' + (financials.missing || ['сумму договора','дату заключения договора']).join(', ') + '.</div>'}
    ${!financials.ready && financials.actual_snapshot ? '<div class="financial-summary"><b>Фактическая прибыль зафиксирована: ' + money(financials.actual_snapshot.actual_profit) + '</b><div>Оплаченные расходы: ' + money(financials.actual_snapshot.actual_expenses) + '</div><div class="muted">Дата фиксации: ' + new Date(financials.actual_snapshot.created_at).toLocaleString('ru-RU') + '</div>' + '</div>' : ''}
    ${financials.actual_snapshot && me.role === 'admin' ? '<button class="small" id="d-actual-correction">Корректировать факт</button>' : ''}
    ${d.stage === 'done' && !financials.actual_snapshot && me.role === 'admin' ? '<button class="small primary" id="d-actual-finalize">Зафиксировать фактическую прибыль</button>' : ''}
    ${financials.pending_cash_out > 0 ? '<div class="overdue">Ожидает согласования кэш-аут: ' + money(financials.pending_cash_out) + '. До решения администратора в расходах и прибыли не учитывается.</div>' : ''}
    ${can_chat ? '<button class="small" id="d-add-cost">+ Добавить расход</button>' : ''}
    ${(financials.cost_items || []).map(x => '<div class="row" style="gap:8px;align-items:center"><span style="flex:1">' + esc(costCategoryLabels[x.category] || x.category) + ': ' + esc(x.name) + ' · ' + money(x.planned_amount) + ' <span class="muted">· ' + (x.status === 'pending' ? 'ожидает согласования' : x.status === 'rejected' ? 'отклонён' : 'согласован') + ' · ' + (x.payment_status === 'paid' ? 'оплачен ' + money(x.actual_amount == null ? x.planned_amount : x.actual_amount) : 'не оплачен') + '</span></span>' + (x.status === 'pending' && me.role === 'admin' ? '<button class="small primary" data-cost-action="approve" data-cost-id="' + x.id + '">Согласовать</button><button class="small danger" data-cost-action="reject" data-cost-id="' + x.id + '">Отклонить</button>' : '') + (x.status === 'approved' && x.payment_status !== 'paid' && !financials.actual_snapshot ? '<button class="small" data-cost-paid="' + x.id + '">Отметить оплачено</button>' : '') + ((me.role === 'admin' || x.created_by === me.login) && !(x.category === 'cash_out' && x.status === 'approved' && me.role !== 'admin') ? '<button class="small danger" data-cost-del="' + x.id + '">Удалить</button>' : '') + '</div>').join('')}
    <div>${d.debt > 0 ? `<b class="overdue">Долг клиента: ${money(d.debt)}</b> (срок по договору наступил, оплата не закрыта)`
      : d.unpaid > 0 ? `К получению по договору: ${money(d.unpaid)} — долгом станет после ${d.is_to ? 'выполнения ТО и конца месяца' : 'даты окончания работ'}`
      : 'Долга нет'}</div>
    ${d.deadline_alert==='overdue' ? '<div class="overdue"><b>Срок работ по договору истёк.</b> Если работы не закрыты — нужно дополнительное соглашение об изменении сроков.</div>' : ''}
    ${d.deadline_alert==='soon' ? `<div class="overdue">До окончания работ по договору ${d.days_left} дн. Если не успеваете закрыть — готовьте дополнительное соглашение о продлении сроков.</div>` : ''}
    ${d.contract_amount_missing ? '<div class="overdue">Не указана сумма договора. При сохранении карточки CRM подставит сумму сделки.</div>' : ''}
    ${d.contract_date_missing ? '<div class="overdue">Не указана дата заключения договора — внесите её для корректной аналитики и контроля сроков.</div>' : ''}
    ${d.deadline_alert==='no_date' ? '<div class="overdue">Договор заключён, но дата окончания работ не указана — CRM не сможет предупредить о сроке и долге.</div>' : ''}
    ${d.is_to ? `<h3 class="sec">ТО в этом месяце</h3>
      <div>${d.to_pending ? `<span class="overdue"><b>Не выполнено.</b> Нужно выполнить до ${d.to_month_end} (последний день месяца).</span>
        ${can_manage_participants ? '<button class="primary small" id="d-to-done">Отметить ТО выполнено</button>' : ''}`
        : 'Выполнено за текущий месяц ✓'}</div>` : ''}
    <h3 class="sec">Предписание МЧС</h3>
    <div>${d.prescription_deadline ? 'Срок: ' + d.prescription_deadline + (d.prescription_note ? ' · ' + esc(d.prescription_note) : '') : 'Нет предписания'}</div>
    ${d.stage === 'refusal' ? `<h3 class="sec">Причина отказа</h3><div>${esc(d.refusal_reason)}</div>` : ''}
    <h3 class="sec">Коммерческое предложение</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      ${can_manage_participants ? '<button class="primary" id="d-kp">Сделать КП из сметы</button>' : ''}
      <span class="muted">Загрузите расчёт Excel или Word — КП соберётся в согласованном дизайне и прикрепится к сделке, сумма обновится.</span></div>
</section>
    <section data-pane="supply" ${dealTab === 'supply' ? '' : 'hidden'}><div id="supply-pane"><h3 class="sec">Снабжение</h3><div class="muted">Загружаю снабжение…</div></div></section>
    <section data-pane="docs" ${dealTab === 'docs' ? '' : 'hidden'}>    <h3 class="sec">Документы по стадиям</h3>
    <div class="muted">КП на стадии расчёта, договор на согласовании, счёт на аванс, КС-2/КС-3 и исполнительная при сдаче — каждый файл к своей стадии. До 10 МБ: PDF, Word, Excel, фото, ZIP, DWG.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
      <select id="file-stage" style="width:auto">${S.meta.stages.map(s =>
        `<option value="${s}" ${s === d.stage ? 'selected' : ''}>${STAGE_LABELS[s]}</option>`).join('')}</select>
      <input type="file" id="file-input" style="flex:1;min-width:200px" multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.zip,.dwg,.txt">
      <button class="primary" id="file-upload">Прикрепить</button></div>
    ${S.meta.stages.map(s => {
      const fs = (S.files || []).filter(f => f.deal_id === d.id && f.stage === s);
      if (!fs.length) return '';
      return `<div style="margin:8px 0"><b>${STAGE_LABELS[s]}</b>${fs.map(f => `
        <div class="row"><span style="flex:1">📎 <a href="#" data-file-view="${f.id}">${esc(f.filename)}</a>
          <span class="muted">${Math.max(1, Math.round(f.size / 1024))} КБ · ${esc(f.uploaded_by)} · ${new Date(f.created_at).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}</span></span>
          ${can_manage_participants ? `<button class="small danger" data-file-del="${f.id}">удалить</button>` : ''}</div>`).join('')}</div>`;
    }).join('') || '<div class="muted">Файлов пока нет</div>'}
    <h3 class="sec">Чек-лист документов</h3>
    ${S.meta.docs.map(k => `<label class="doc"><input type="checkbox" data-doc="${k}" ${d.docs[k]?'checked':''}> ${DOC_LABELS[k]}</label>`).join('')}
</section>
    <section data-pane="object" ${dealTab === 'object' ? '' : 'hidden'}>    <h3 class="sec">История</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <select id="ev-kind" style="width:auto">${Object.entries(KIND_LABELS).map(([v,l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <input id="ev-text" placeholder="Что произошло…" style="flex:1;min-width:180px">
      <button class="primary" id="ev-add">Добавить</button></div>
    <div>${events.map(ev => `<div class="event"><span class="badge">${KIND_LABELS[ev.kind] || ev.kind}</span>
      ${esc(ev.text)}<div class="muted">${esc(ev.created_by)} · ${new Date(ev.created_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}
      ${me.role === 'admin' || ev.created_by === me.login ? `<button class="small danger" data-ev-del="${ev.id}">удалить</button>` : ''}</div></div>`).join('') || '<div class="muted">Записей пока нет</div>'}</div>
    <div class="muted" style="margin-top:12px">Создал: ${esc(d.created_by)} · изменил: ${esc(d.updated_by)} · ${new Date(d.updated_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}</div>
    <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">
      ${can_manage_participants ? '<button class="primary" id="d-edit">Редактировать</button>' : ''}
      ${can_manage_participants && nextSvc ? `<button class="primary" id="d-next">Предложить ${nextSvc[1]} → новая сделка</button>` : ''}
      </div></section>
    </div>
    <aside class="deal-chat" data-pane="chat" ${dealTab === 'chat' ? '' : 'hidden'}>
      <div class="chat-head">
        <div class="chats-dialog-title"><b>Чат объекта</b>
          <div class="muted">${esc(d.title)}</div></div>
        <span class="chat-avatars" id="chat-participants"></span>
        <button class="icon-btn" id="chat-people-btn" title="Участники чата" aria-label="Участники чата">👥</button>
      </div>
      <div class="chat-people" id="chat-people" hidden>
        <div id="chat-people-list"></div>
        <div class="chat-add" id="chat-add"></div>
      </div>
      ${can_chat ? `<div class="chat-messages" id="chat-messages"><div class="muted">Загружаю переписку…</div></div>
      <div class="chat-input">
        <label class="chat-attach" title="Прикрепить файл" aria-label="Прикрепить файл">📎<input type="file" id="chat-file" hidden
          accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.zip,.dwg,.txt,.html"></label>
        <textarea id="chat-text" rows="1" maxlength="4000" placeholder="Сообщение…"></textarea>
        <button class="primary chat-send-btn" id="chat-send" title="Отправить" aria-label="Отправить">➤</button>
      </div>`
      : '<div class="muted" style="padding:14px">Вы не подключены к этому объекту. Попросите администратора или создателя сделки подключить вас кнопкой выше — тогда здесь появится чат команды по объекту.</div>'}
    </aside>
    </div>`, 'deal-modal');
  $('#d-close').onclick = closeModal;
  const dealLayout = $('.deal-layout');
  const dealTabs = $('.deal-tabs');
  bindDealTabNavigation(dealTabs, dealLayout);
  const addCostBtn = $('#d-add-cost');
  if (addCostBtn) addCostBtn.onclick = () => dealCostForm(id);
  document.querySelectorAll('[data-cost-action]').forEach(button => button.onclick = async () => {
    const action = button.dataset.costAction;
    if (!confirm(action === 'reject' ? 'Отклонить этот кэш-аут?' : 'Согласовать этот кэш-аут?')) return;
    try { await api('/api/deal-costs/' + button.dataset.costId + '/action', { method:'POST', body:{ action } });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  });
  document.querySelectorAll('[data-cost-paid]').forEach(button => button.onclick = async () => {
    const item = (financials.cost_items || []).find(x => x.id === Number(button.dataset.costPaid));
    if (!item) return;
    const raw = prompt('Фактически оплаченная сумма, ₽:', String(item.planned_amount));
    if (raw === null) return;
    try {
      await api('/api/deal-costs/' + item.id + '/payment', { method:'POST', body:{ actual_amount: raw } });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  });
  const finalizeActualBtn = $('#d-actual-finalize');
  if (finalizeActualBtn) finalizeActualBtn.onclick = async () => {
    if (!confirm('Зафиксировать фактическую прибыль по оплаченным расходам и закупкам? После фиксации автоматический пересчёт невозможен.')) return;
    try { await api('/api/deals/' + id + '/actual-profit/finalize', { method:'POST' });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  };
  const correctActualBtn = $('#d-actual-correction');
  if (correctActualBtn) correctActualBtn.onclick = async () => {
    const current = financials.actual_snapshot;
    const adjustment = prompt('Корректировка к зафиксированной фактической прибыли, ₽ (может быть отрицательной):', String(current.adjustment_amount || 0));
    if (adjustment === null) return;
    const reason = prompt('Причина корректировки:');
    if (!reason) return;
    try { await api('/api/deals/' + id + '/actual-profit/correction', { method:'POST', body:{ adjustment_amount: adjustment, reason } });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  };
  document.querySelectorAll('[data-cost-del]').forEach(button => button.onclick = async () => {
    if (!confirm('Удалить эту статью расходов?')) return;
    try { await api('/api/deal-costs/' + button.dataset.costDel, { method:'DELETE' });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  });
  document.querySelectorAll('[data-file-view]').forEach(el => el.onclick = e => {
    e.preventDefault();
    const f = (S.files || []).find(x => x.id === Number(el.dataset.fileView));
    if (f) openViewer(f);
  });
  initChat(id, d, participants || [], can_chat, can_manage_participants);
  initSupply(d);
  if (can_manage_participants) $('#d-kp').onclick = () => {
    const q = new URLSearchParams({ deal: d.id, client: clientName(d.client_id) || '',
      object: d.title || '', address: d.address || '' });
    location.href = '/kp-generator.html?' + q.toString();
  };
  if (can_manage_participants) $('#d-edit').onclick = () => dealForm(d);
  const nextBtn = can_manage_participants ? $('#d-next') : null;
  if (nextBtn) nextBtn.onclick = () => {
    leadForm({ client_id:d.client_id, title:d.title + ' — ' + nextSvc[0], service:nextSvc[0],
      address:d.address, area:d.area, source:d.source,
      next_step:`Предложить ${nextSvc[1]} после ${nextSvc[2]}`,
      next_step_date:addDateDays(localDateKey(),7) });
  };
  const toDoneBtn = can_manage_participants ? $('#d-to-done') : null;
  if (toDoneBtn) toDoneBtn.onclick = async () => {
    await api(`/api/deals/${id}/to-done`, { method:'POST' });
    S = await api('/api/state'); dealCard(id);
  };
  document.querySelectorAll('[data-doc]').forEach(cb => cb.onchange = async () => {
    await api(`/api/deals/${id}/docs`, { method:'PUT', body:{ doc_key:cb.dataset.doc, done:cb.checked } });
    S = await api('/api/state');
  });

  const uploadBtn = $('#file-upload');
  if (uploadBtn) uploadBtn.onclick = async () => {
    const input = $('#file-input');
    if (!input.files.length) return alert('Выберите файл');
    uploadBtn.disabled = true; uploadBtn.textContent = 'Загружаю…';
    try {
      for (const file of input.files) {
        if (file.size > 10 * 1024 * 1024) throw new Error(`«${file.name}» больше 10 МБ`);
        const data_base64 = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(',')[1]);
          r.onerror = reject; r.readAsDataURL(file);
        });
        await api(`/api/deals/${id}/files`, { method:'POST',
          body:{ stage: $('#file-stage').value, filename: file.name, mime: file.type, data_base64 } });
      }
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); uploadBtn.disabled = false; uploadBtn.textContent = 'Прикрепить'; }
  };
  document.querySelectorAll('[data-file-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Удалить этот документ из сделки?')) return;
    await api(`/api/files/${b.dataset.fileDel}`, { method:'DELETE' });
    S = await api('/api/state'); dealCard(id);
  });
  $('#ev-add').onclick = async () => {
    try { await api(`/api/deals/${id}/events`, { method:'POST',
      body:{ kind:$('#ev-kind').value, text:$('#ev-text').value } });
      S = await api('/api/state'); dealCard(id);
    } catch (e) { alert(e.message); }
  };
  document.querySelectorAll('[data-ev-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Удалить запись истории?')) return;
    await api(`/api/deals/${id}/events/${b.dataset.evDel}`, { method:'DELETE' });
    S = await api('/api/state'); dealCard(id);
  });
}

/* ---------- снабжение объекта ---------- */
const SUPPLY_STATUS = { draft:'Черновик', pending:'На согласовании', approved:'Согласована',
  rejected:'Отклонена', rfq:'Запрос КП', competitive:'Конкурентный лист',
  invoice_pending:'Счёт на согласовании', to_pay:'К оплате', paid:'Оплачена',
  delivery:'Доставка', received:'Принята', cancelled:'Отменена' };
let supplyFilter = '', supplyQuery = '', supplyDataCache = null;
const supplyBadge = st => `<span class="badge ${['pending','invoice_pending'].includes(st) ? 'gold' : st === 'rejected' || st === 'cancelled' ? 'red' : ''}">${SUPPLY_STATUS[st] || st}</span>`;
const fileToBase64 = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = reject; r.readAsDataURL(file);
});
/* Импорт сметы/счёта тем же подходом, что генератор КП: Excel через SheetJS,
   Word .docx — свой парсер таблиц без библиотек (unzipEntry выше). */
async function estimateRows(file) {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (name.endsWith('.docx')) {
    const xml = new TextDecoder('utf-8').decode(await unzipEntry(buf, 'word/document.xml'));
    const rows = [];
    const tblRe = /<w:tbl>[\s\S]*?<\/w:tbl>/g; let m;
    while ((m = tblRe.exec(xml)) !== null) {
      const rowRe = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g; let rm;
      while ((rm = rowRe.exec(m[0])) !== null) {
        const cells = [];
        const cellRe = /<w:tc>[\s\S]*?<\/w:tc>/g; let cm;
        while ((cm = cellRe.exec(rm[0])) !== null) cells.push(docxXmlText(cm[0]));
        if (cells.length) rows.push(cells);
      }
    }
    if (!rows.length) throw new Error('В Word-файле нет таблицы сметы');
    return rows;
  }
  if (name.endsWith('.doc')) throw new Error('Старый формат .doc не поддерживается — сохраните как .docx или Excel');
  await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const rows = [];
  for (const sheetName of wb.SheetNames)
    rows.push(...XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' }));
  return rows;
}
const parseNumCell = v => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
/* Эвристика сметы: название — самая длинная текстовая ячейка, цена — последнее
   число > 0, количество и единица — по заголовкам/значениям. Всё правится вручную. */
function rowsToItems(rows) {
  const items = [];
  for (const row of rows || []) {
    const cells = (row || []).map(c => String(c ?? '').trim());
    const textCells = cells.filter(c => c && Number.isNaN(parseNumCell(c)) && c.length > 2);
    if (!textCells.length) continue;
    const name = textCells.sort((a, b) => b.length - a.length)[0];
    if (/^(наименование|название|позиция|товар|материал|итого|всего|ндс)/i.test(name)) continue;
    const nums = cells.map(parseNumCell).filter(n => Number.isFinite(n) && n > 0);
    if (!nums.length) continue;
    const unitCell = cells.find(c => /^(шт|м|м2|м²|м3|м³|кг|компл|упак|л|п\.?м\.?)$/i.test(c));
    let qty = 1, price = nums[nums.length - 1];
    if (nums.length >= 3) { qty = nums[nums.length - 3] || 1; price = nums[nums.length - 2]; }
    else if (nums.length === 2) { qty = nums[0]; price = nums[1]; }
    if (qty > 100000 || price <= 0) continue;
    items.push({ name: name.slice(0, 300), qty, unit: unitCell || 'шт', price, limit_price: price });
  }
  return items.slice(0, 300);
}
const normItemName = s => String(s || '').toLowerCase().replace(/ё/g, 'е')
  .replace(/[^a-zа-я0-9 ]/gi, ' ').split(/\s+/).filter(w => w.length > 2);
function matchImported(imported, requestItems) {
  return imported.map(x => {
    const words = new Set(normItemName(x.name));
    let best = null, bestScore = 0;
    for (const ri of requestItems) {
      const rw = normItemName(ri.name);
      const score = rw.filter(w => words.has(w)).length / Math.max(1, Math.min(words.size, rw.length));
      if (score > bestScore) { bestScore = score; best = ri; }
    }
    return { ...x, request_item_id: bestScore >= 0.34 && best ? best.id : null, match_score: bestScore };
  });
}
async function supplyAction(reqId, body, dealId) {
  try {
    await api(`/api/supply/requests/${reqId}/action`, { method: 'POST', body });
    S = await api('/api/state'); dealTab = 'supply'; dealCard(dealId);
  } catch (e) {
    if (e.message.includes('Перерасход') && confirm(e.message + '\n\nСогласовать счёт с перерасходом?'))
      return supplyAction(reqId, { ...body, confirm_overrun: true }, dealId);
    alert(e.message);
  }
}
function itemsEditorHtml(items, prefix, withLimit) {
  return `<div id="${prefix}-items">${items.map((x, i) => `<div class="supply-item-row" data-item-row>
    <input data-f="name" value="${esc(x.name || '')}" placeholder="Название позиции">
    <input data-f="qty" type="number" step="any" min="0" value="${esc(x.qty ?? 1)}" title="Количество">
    <input data-f="unit" value="${esc(x.unit || 'шт')}" title="Единица">
    <input data-f="${withLimit ? 'limit_price' : 'price'}" type="number" step="any" min="0"
      value="${esc(withLimit ? (x.limit_price ?? '') : (x.price ?? ''))}" title="${withLimit ? 'Лимит цены, ₽' : 'Цена, ₽'}">
    <button type="button" class="small danger" data-item-del>×</button></div>`).join('')}</div>
    <button type="button" class="small" id="${prefix}-add">+ Позиция</button>`;
}
function bindItemsEditor(prefix, withLimit) {
  const box = $('#' + prefix + '-items');
  const bindDel = () => box.querySelectorAll('[data-item-del]').forEach(b => b.onclick = () => b.closest('[data-item-row]').remove());
  bindDel();
  $('#' + prefix + '-add').onclick = () => {
    box.insertAdjacentHTML('beforeend', `<div class="supply-item-row" data-item-row>
      <input data-f="name" placeholder="Название позиции"><input data-f="qty" type="number" step="any" value="1">
      <input data-f="unit" value="шт"><input data-f="${withLimit ? 'limit_price' : 'price'}" type="number" step="any" placeholder="₽">
      <button type="button" class="small danger" data-item-del>×</button></div>`);
    bindDel();
  };
}
function readItemsEditor(prefix, withLimit) {
  return [...document.querySelectorAll(`#${prefix}-items [data-item-row]`)].map(row => {
    const get = f => row.querySelector(`[data-f="${f}"]`).value;
    return { name: get('name').trim(), qty: Number(get('qty')), unit: get('unit').trim() || 'шт',
      [withLimit ? 'limit_price' : 'price']: Number(get(withLimit ? 'limit_price' : 'price')) || 0,
      budget_item_id: row.dataset.budgetItemId ? Number(row.dataset.budgetItemId) : null,
      request_item_id: row.dataset.requestItemId ? Number(row.dataset.requestItemId) : null };
  }).filter(x => x.name);
}
function supplierForm(s = {}, backDealId = null, returnToOffer = null) {
  modal(`<h2>${s.id ? 'Поставщик' : 'Новый поставщик'}</h2><div class="grid2">
    ${field('Название *', inp('sup-name', s.name))}
    ${field('Контактное лицо', inp('sup-contact', s.contact))}
    ${field('Телефон +7(XXX)XXX-XX-XX', inp('sup-phone', s.phone))}
    ${field('Email', inp('sup-email', s.email, 'email'))}
    ${field('Примечание', inp('sup-note', s.note))}
  </div><div class="err" id="sup-err"></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="primary" id="sup-save">Сохранить</button>
  <button id="sup-cancel">Отмена</button></div>`);
  /* Из реестра снабжения «Отмена»/сохранение закрывают окно (раньше здесь
     был только render() — окно оставалось висеть, закрывалось лишь кликом
     по фону). Из карточки объекта возвращаемся в карточку. */
  const back = async () => {
    if (returnToOffer) {
      const freshData = await api(`/api/deals/${backDealId}/supply`);
      offerForm(returnToOffer.deal, freshData, returnToOffer.req, returnToOffer.draft);
      return;
    }
    if (backDealId) { dealTab = 'supply'; await dealCard(backDealId); return; }
    closeModal(); tab = 'supply'; render();
  };
  $('#sup-cancel').onclick = back;
  $('#sup-save').onclick = async () => {
    try {
      const body = { name: $('#sup-name').value, contact: $('#sup-contact').value,
        phone: $('#sup-phone').value, email: $('#sup-email').value, note: $('#sup-note').value };
      if (s.id) await api('/api/suppliers/' + s.id, { method: 'PUT', body });
      else await api('/api/suppliers', { method: 'POST', body });
      back();
    } catch (e) { $('#sup-err').textContent = e.message; }
  };
}
function budgetForm(deal, data) {
  modal(`<h2>Бюджет снабжения объекта</h2>
    <p class="muted">По умолчанию лимит — сумма сделки ${money(deal.amount)}. Укажите свой лимит закупок или оставьте пустым.</p>
    ${field('Лимит бюджета, ₽', inp('bud-amount', data.budget_is_default ? '' : data.budget, 'number'))}
    <h3 class="sec">Позиции сметы (лимиты цен)</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <input type="file" id="bud-file" accept=".xlsx,.xls,.csv,.docx" style="flex:1;min-width:200px">
      <button id="bud-import">Импорт из сметы Excel/Word</button>
      <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="bud-replace" style="width:auto" ${data.budget_items.length ? 'checked' : ''}> заменить все позиции (снимите, чтобы добавить к существующим)</label>
    </div>
    <div id="bud-editor">${itemsEditorHtml(data.budget_items.length ? data.budget_items : [{ name: '', qty: 1, unit: 'шт', limit_price: '' }], 'bud', true)}</div>
    <div class="err" id="bud-err"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="primary" id="bud-save">Сохранить бюджет и позиции</button>
    <button id="bud-cancel">Отмена</button></div>`, 'deal-modal');
  bindItemsEditor('bud', true);
  $('#bud-cancel').onclick = () => { dealTab = 'supply'; dealCard(deal.id); };
  $('#bud-import').onclick = async () => {
    const file = $('#bud-file').files[0];
    if (!file) return alert('Выберите файл сметы Excel или Word');
    try {
      const items = rowsToItems(await estimateRows(file));
      if (!items.length) throw new Error('Не нашёл позиций с ценами в файле — проверьте смету или заведите позиции вручную');
      $('#bud-editor').innerHTML = itemsEditorHtml(items, 'bud', true);
      bindItemsEditor('bud', true);
      $('#bud-err').textContent = `Импортировано позиций: ${items.length}. Проверьте названия, количество и лимиты цен перед сохранением.`;
    } catch (e) { $('#bud-err').textContent = e.message; }
  };
  $('#bud-save').onclick = async () => {
    try {
      await api(`/api/deals/${deal.id}/supply/budget`, { method: 'PUT',
        body: { budget_amount: $('#bud-amount').value === '' ? null : Number($('#bud-amount').value) } });
      const items = readItemsEditor('bud', true);
      await api(`/api/deals/${deal.id}/supply/budget-items`, { method: 'POST',
        body: { items, replace: $('#bud-replace').checked } });
      S = await api('/api/state'); dealTab = 'supply'; dealCard(deal.id);
    } catch (e) { $('#bud-err').textContent = e.message; }
  };
}
function supplyRequestForm(deal, data, req = null) {
  const items = req ? req.items : (data.budget_items.length
    ? data.budget_items.map(x => ({ ...x, budget_item_id: x.id }))
    : [{ name: '', qty: 1, unit: 'шт', limit_price: '' }]);
  modal(`<h2>${req ? 'Заявка №' + req.id : 'Новая заявка на материалы'}</h2>
    ${field('Название заявки', inp('sr-title', req ? req.title : 'Заявка на материалы'))}
    <h3 class="sec">Позиции</h3>
    <div class="muted">Название · количество · единица · лимит цены из сметы, ₽. Позиции подтянуты из бюджета объекта — оставьте нужные.</div>
    <div id="sr-editor">${itemsEditorHtml(items, 'sr', true)}</div>
    <div class="err" id="sr-err"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="primary" id="sr-submit">Отправить на согласование</button>
      <button id="sr-draft">Сохранить черновик</button>
      <button id="sr-cancel">Отмена</button></div>`, 'deal-modal');
  [...document.querySelectorAll('#sr-items [data-item-row]')].forEach((row, i) => {
    if (items[i] && items[i].budget_item_id) row.dataset.budgetItemId = items[i].budget_item_id;
  });
  bindItemsEditor('sr', true);
  $('#sr-cancel').onclick = () => { dealTab = 'supply'; dealCard(deal.id); };
  const save = async submit => {
    try {
      const body = { title: $('#sr-title').value, items: readItemsEditor('sr', true), submit };
      if (req) await api(`/api/supply/requests/${req.id}`, { method: 'PUT', body });
      else await api(`/api/deals/${deal.id}/supply/requests`, { method: 'POST', body });
      S = await api('/api/state'); dealTab = 'supply'; dealCard(deal.id);
    } catch (e) { $('#sr-err').textContent = e.message; }
  };
  $('#sr-submit').onclick = () => save(true);
  $('#sr-draft').onclick = () => save(false);
}
function offerForm(deal, data, req, draft = null) {
  const items = draft?.rows || req.items.map(x => ({ name: x.name, qty: x.qty, unit: x.unit, price: '', request_item_id: x.id }));
  modal(`<h2>Предложение поставщика по заявке №${req.id}</h2>
    <div class="grid2">
    ${field('Поставщик *', sel('of-supplier', [['', '— выберите —'], ...data.suppliers.map(s => [s.id, s.name])], draft?.supplier_id || ''))}
    ${field('Доставка, ₽', inp('of-delivery', draft?.delivery ?? 0, 'number'))}
    ${field('Срок поставки, дней', inp('of-days', draft?.days ?? '', 'number'))}
    ${field('Условия оплаты', inp('of-terms', draft?.terms ?? '', 'text', 'placeholder="например: предоплата 50%, отсрочка 14 дней"'))}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
      <button id="of-new-supplier">+ Новый поставщик</button>
      <input type="file" id="of-file" accept=".xlsx,.xls,.csv,.docx,.pdf,.jpg,.jpeg,.png" style="flex:1;min-width:200px">
      <button id="of-import">Импорт счёта Excel/Word</button></div>
    <div class="muted">Импорт сопоставит позиции счёта с заявкой по названию; сопоставление можно поправить вручную в колонке справа. Файл счёта прикрепится к документам сделки.</div>
    <div id="of-editor"></div>
    <div class="err" id="of-err"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="primary" id="of-save">Добавить предложение</button>
    <button id="of-cancel">Отмена</button></div>`, 'deal-modal');
  const renderEditor = rows => {
    $('#of-editor').innerHTML = `<div id="of-items">${rows.map(x => `<div class="supply-item-row offer" data-item-row data-request-item-id="${x.request_item_id || ''}">
      <input data-f="name" value="${esc(x.name || '')}" placeholder="Название у поставщика">
      <input data-f="qty" type="number" step="any" value="${esc(x.qty ?? 1)}" title="Количество">
      <input data-f="unit" value="${esc(x.unit || 'шт')}" title="Единица">
      <input data-f="price" type="number" step="any" value="${esc(x.price ?? '')}" title="Цена, ₽">
      <select data-f="match" title="Позиция заявки"><option value="">— не сопоставлена —</option>
        ${req.items.map(ri => `<option value="${ri.id}" ${ri.id === x.request_item_id ? 'selected' : ''}>${esc(ri.name)}</option>`).join('')}</select>
      <button type="button" class="small danger" data-item-del>×</button></div>`).join('')}</div>
      <button type="button" class="small" id="of-add">+ Позиция</button>`;
    const bindDel = () => document.querySelectorAll('#of-items [data-item-del]').forEach(b =>
      b.onclick = () => b.closest('[data-item-row]').remove());
    bindDel();
    $('#of-add').onclick = () => { renderEditor([...readOfferRows(), { name: '', qty: 1, unit: 'шт', price: '' }]); };
  };
  const readOfferRows = () => [...document.querySelectorAll('#of-items [data-item-row]')].map(row => {
    const get = f => row.querySelector(`[data-f="${f}"]`).value;
    return { name: get('name').trim(), qty: Number(get('qty')), unit: get('unit').trim() || 'шт',
      price: Number(get('price')) || 0, request_item_id: get('match') ? Number(get('match')) : null };
  }).filter(x => x.name);
  renderEditor(items);
  if (draft?.file) {
    try {
      const transfer = new DataTransfer();
      transfer.items.add(draft.file);
      $('#of-file').files = transfer.files;
    } catch { /* браузер может запретить восстановление FileList; цены и строки КП всё равно сохраняются */ }
  }
  $('#of-cancel').onclick = () => { dealTab = 'supply'; dealCard(deal.id); };
  $('#of-new-supplier').onclick = () => supplierForm({}, deal.id, {
    deal, req, draft: { supplier_id: $('#of-supplier').value, delivery: $('#of-delivery').value,
      days: $('#of-days').value, terms: $('#of-terms').value, rows: readOfferRows(), file: $('#of-file').files[0] || null }
  });
  $('#of-import').onclick = async () => {
    const file = $('#of-file').files[0];
    if (!file) return alert('Выберите счёт Excel или Word');
    try {
      const imported = rowsToItems(await estimateRows(file));
      if (!imported.length) throw new Error('Не нашёл позиций с ценами — введите цены вручную, файл всё равно прикрепится');
      renderEditor(matchImported(imported, req.items));
      $('#of-err').textContent = `Импортировано позиций: ${imported.length}. Проверьте сопоставление с заявкой и цены.`;
    } catch (e) { $('#of-err').textContent = e.message; }
  };
  $('#of-save').onclick = async () => {
    try {
      if (!$('#of-supplier').value) throw new Error('Выберите поставщика');
      const file = $('#of-file').files[0];
      const body = { supplier_id: Number($('#of-supplier').value),
        delivery_cost: Number($('#of-delivery').value) || 0,
        delivery_days: $('#of-days').value, payment_terms: $('#of-terms').value,
        items: readOfferRows() };
      if (file) body.file = { filename: file.name, mime: file.type, data_base64: await fileToBase64(file) };
      await api(`/api/supply/requests/${req.id}/offers`, { method: 'POST', body });
      S = await api('/api/state'); dealTab = 'supply'; dealCard(deal.id);
    } catch (e) { $('#of-err').textContent = e.message; }
  };
}
function competitiveHtml(deal, data, req) {
  if (!req.offers.length) return '';
  const bestByItem = {};
  for (const ri of req.items) {
    const prices = req.offers.map(o => {
      const oi = o.items.find(x => x.request_item_id === ri.id);
      return oi ? oi.price : null;
    }).filter(p => p != null && p > 0);
    if (prices.length) bestByItem[ri.id] = Math.min(...prices);
  }
  return `<div class="supply-scroll"><table class="supply-table"><tr><th>Позиция заявки</th><th>Лимит сметы</th>
    ${req.offers.map(o => `<th>${esc(o.supplier_name)}<br><span class="muted">${o.delivery_days != null ? o.delivery_days + ' дн. · ' : ''}${esc(o.payment_terms || '')}</span></th>`).join('')}</tr>
    ${req.items.map(ri => `<tr><td>${esc(ri.name)}<br><span class="muted">${ri.qty} ${esc(ri.unit)}</span></td>
      <td>${ri.limit_price ? money(ri.limit_price) : '—'}</td>
      ${req.offers.map(o => {
        const oi = o.items.find(x => x.request_item_id === ri.id);
        if (!oi) return '<td class="muted">нет позиции</td>';
        const cls = oi.price === bestByItem[ri.id] ? 'supply-best' : ri.limit_price && oi.price > ri.limit_price ? 'supply-over' : '';
        return `<td class="${cls}">${money(oi.price)}<br><span class="muted">= ${money(oi.qty * oi.price)}</span></td>`;
      }).join('')}</tr>`).join('')}
    <tr><td><b>Товары</b></td><td>${req.limit_total ? money(req.limit_total) : '—'}</td>
      ${req.offers.map(o => `<td><b>${money(o.goods)}</b>${req.limit_total ? `<br><span class="${o.goods > req.limit_total ? 'overdue' : 'supply-save'}">${o.goods > req.limit_total ? 'перерасход ' + money(o.goods - req.limit_total) : 'экономия ' + money(req.limit_total - o.goods)}</span>` : ''}</td>`).join('')}</tr>
    <tr><td>Доставка</td><td>—</td>${req.offers.map(o => `<td>${money(o.delivery_cost)}</td>`).join('')}</tr>
    <tr><td><b>Итого с доставкой</b></td><td>—</td>${req.offers.map(o => `<td><b>${money(o.total)}</b>
      ${o.file_id ? `<br><a href="#" data-supply-file="${o.file_id}">📎 счёт</a>` : ''}
      ${req.selected_offer_id === o.id ? '<br><span class="badge gold">выбран</span>' : ''}
      ${['approved','rfq','competitive'].includes(req.status) ? `<br><button class="small primary" data-select-offer="${o.id}" data-req="${req.id}">Выбрать поставщика</button>
        <button class="small danger" data-del-offer="${o.id}">удалить</button>` : ''}</td>`).join('')}</tr>
    </table></div>`;
}
function supplyRequestHtml(deal, data, req) {
  const btns = [];
  if (['draft','rejected'].includes(req.status)) {
    btns.push(`<button class="small primary" data-supply-action="submit" data-req="${req.id}">На согласование</button>`);
    btns.push(`<button class="small" data-edit-request="${req.id}">Редактировать</button>`);
  }
  if (req.status === 'pending' && data.can_approve) {
    btns.push(`<button class="small primary" data-supply-action="approve" data-req="${req.id}">Согласовать заявку</button>`);
    btns.push(`<button class="small danger" data-supply-action="reject" data-req="${req.id}">Отклонить</button>`);
  }
  if (req.status === 'approved')
    btns.push(`<button class="small primary" data-supply-action="rfq" data-req="${req.id}">Запросить КП у поставщиков</button>`);
  if (['approved','rfq','competitive'].includes(req.status)) {
    btns.push(`<button class="small primary" data-add-offer="${req.id}">+ Предложение поставщика</button>`);
    const mailSuppliers = data.suppliers.filter(s => s.email);
    if (mailSuppliers.length) btns.push(`<span class="muted">Запрос КП письмом (откроется ваша почта): ${mailSuppliers.map(s => {
      const subject = encodeURIComponent(`Запрос КП: ${req.title} — ${deal.title}`);
      const body = encodeURIComponent(`Здравствуйте!\n\nПросим коммерческое предложение по объекту «${deal.title}»${deal.address ? ' (' + deal.address + ')' : ''}:\n` +
        req.items.map((x, i) => `${i + 1}. ${x.name} — ${x.qty} ${x.unit}`).join('\n') +
        `\n\nНужны цены, срок поставки, стоимость доставки и условия оплаты. Счёт можно прислать в ответном письме.\n\nЛучСтрой Групп`);
      return `<a href="mailto:${esc(s.email)}?subject=${subject}&body=${body}">${esc(s.name)}</a>`;
    }).join(' · ')}</span>`);
  }
  if (req.status === 'invoice_pending' && data.can_approve)
    btns.push(`<button class="small primary" data-approve-invoice="${req.id}">Согласовать счёт</button>`);
  if (req.status === 'to_pay')
    btns.push(`<button class="small primary" data-supply-action="mark_paid" data-req="${req.id}">Отметить оплачено</button>`);
  if (req.status === 'paid')
    btns.push(`<button class="small" data-supply-action="mark_delivery" data-req="${req.id}">Доставка</button>`);
  if (['delivery','paid'].includes(req.status))
    btns.push(`<button class="small primary" data-supply-action="mark_received" data-req="${req.id}">Принято на объекте</button>`);
  if (!['received','cancelled'].includes(req.status))
    btns.push(`<button class="small danger" data-supply-action="cancel" data-req="${req.id}">Отменить</button>`);
  return `<div class="supply-req">
    <div class="row" style="border:none;padding-bottom:2px"><b>Заявка №${req.id} · ${esc(req.title)}</b>${supplyBadge(req.status)}
      <span class="muted">${esc(req.created_by)} · ${new Date(req.created_at).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}
      ${req.limit_total ? '· лимит сметы ' + money(req.limit_total) : ''}
      ${req.payment_date ? '· оплата до ' + req.payment_date : ''}${req.delivery_date ? '· доставка ' + req.delivery_date : ''}
      ${req.paid_at ? '· оплачено ' + req.paid_at : ''}${req.received_at ? '· принято ' + req.received_at : ''}</span></div>
    ${req.status === 'rejected' && req.reject_reason ? `<div class="overdue">Отклонена: ${esc(req.reject_reason)}</div>` : ''}
    <div class="muted">${req.items.map(x => `${esc(x.name)} — ${x.qty} ${esc(x.unit)}${x.limit_price ? ' · лимит ' + money(x.limit_price) : ''}`).join('<br>')}</div>
    ${competitiveHtml(deal, data, req)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${btns.join('')}</div>
  </div>`;
}
async function initSupply(deal) {
  const box = $('#supply-pane');
  if (!box) return;
  let data;
  try { data = await api(`/api/deals/${deal.id}/supply`); }
  catch (e) {
    box.innerHTML = `<h3 class="sec">Снабжение</h3><div class="muted">${esc(e.message)}</div>`;
    return;
  }
  const pct = data.budget > 0 ? Math.min(100, Math.round(data.spent / data.budget * 100)) : 0;
  const calendar = data.requests.filter(r => r.payment_date || r.delivery_date)
    .flatMap(r => [
      ...(r.payment_date && r.status === 'to_pay' ? [{ date: r.payment_date, text: `Оплата по заявке №${r.id}` }] : []),
      ...(r.delivery_date && ['to_pay','paid','delivery'].includes(r.status) ? [{ date: r.delivery_date, text: `Доставка по заявке №${r.id}` }] : []),
    ]).sort((a, b) => a.date.localeCompare(b.date));
  box.innerHTML = `<h3 class="sec">Снабжение</h3>
    <div class="supply-budget">
      <div><span class="muted">Бюджет объекта${data.budget_is_default ? ' (сумма сделки)' : ''}</span><br><b>${money(data.budget)}</b></div>
      <div><span class="muted">Закуплено по согласованным счетам</span><br><b>${money(data.spent)}</b></div>
      <div><span class="muted">Остаток</span><br><b class="${data.remaining < 0 ? 'overdue' : ''}">${money(data.remaining)}</b></div>
      <div><span class="muted">Экономия против сметы</span><br><b class="${data.savings < 0 ? 'overdue' : 'supply-save'}">${money(data.savings)}</b></div>
    </div>
    <div class="supply-progress"><i style="width:${pct}%" class="${data.overrun ? 'over' : ''}"></i></div>
    ${data.overrun ? `<div class="overdue">Перерасход бюджета снабжения: ${money(data.overrun)}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
      <button class="primary" id="supply-new-request">+ Заявка на материалы</button>
      ${data.can_edit_budget ? '<button id="supply-budget-edit">Бюджет и смета</button>' : '<span class="muted">Изменять бюджет может владелец сделки или администратор</span>'}
      <button id="supply-new-supplier">+ Поставщик</button>
    </div>
    ${data.budget_items.length ? `<div class="muted">Позиции сметы: ${data.budget_items.map(x =>
      `${esc(x.name)} — ${x.qty} ${esc(x.unit)} · лимит ${money(x.limit_price)}`).join('<br>')}</div>` : '<div class="muted">Позиций сметы пока нет: импортируйте смету Excel/Word в «Бюджет и смета» — лимиты цен подтянутся в заявки и конкурентный лист.</div>'}
    ${calendar.length ? `<h3 class="sec">Календарь оплат и доставок</h3>${calendar.map(c =>
      `<div class="row"><span style="flex:1">${esc(c.text)}</span><b>${c.date}</b></div>`).join('')}` : ''}
    <h3 class="sec">Заявки на материалы</h3>
    ${data.requests.map(r => supplyRequestHtml(deal, data, r)).join('') || '<div class="muted">Заявок пока нет</div>'}`;
  $('#supply-new-request').onclick = () => supplyRequestForm(deal, data);
  if (data.can_edit_budget) $('#supply-budget-edit').onclick = () => budgetForm(deal, data);
  $('#supply-new-supplier').onclick = () => supplierForm({}, deal.id);
  box.querySelectorAll('[data-edit-request]').forEach(b => b.onclick = () =>
    supplyRequestForm(deal, data, data.requests.find(r => r.id === Number(b.dataset.editRequest))));
  box.querySelectorAll('[data-add-offer]').forEach(b => b.onclick = () =>
    offerForm(deal, data, data.requests.find(r => r.id === Number(b.dataset.addOffer))));
  box.querySelectorAll('[data-supply-action]').forEach(b => b.onclick = () => {
    const action = b.dataset.supplyAction;
    if (action === 'reject') {
      const reason = prompt('Причина отклонения заявки:');
      if (!reason) return;
      return supplyAction(Number(b.dataset.req), { action, reason }, deal.id);
    }
    if (action === 'cancel' && !confirm('Отменить заявку?')) return;
    supplyAction(Number(b.dataset.req), { action }, deal.id);
  });
  box.querySelectorAll('[data-select-offer]').forEach(b => b.onclick = () =>
    supplyAction(Number(b.dataset.req), { action: 'select_offer', offer_id: Number(b.dataset.selectOffer) }, deal.id));
  box.querySelectorAll('[data-del-offer]').forEach(b => b.onclick = async () => {
    if (!confirm('Удалить предложение поставщика?')) return;
    await api(`/api/supply/offers/${b.dataset.delOffer}`, { method: 'DELETE' });
    dealTab = 'supply'; dealCard(deal.id);
  });
  box.querySelectorAll('[data-approve-invoice]').forEach(b => b.onclick = () => {
    const paymentInput = prompt('Плановая дата оплаты (ГГГГ-ММ-ДД), можно пусто:', localDateKey());
    if (paymentInput === null) return;
    const deliveryInput = prompt('Плановая дата доставки (ГГГГ-ММ-ДД), можно пусто:', '');
    if (deliveryInput === null) return;
    const payment_date = paymentInput.trim(), delivery_date = deliveryInput.trim();
    supplyAction(Number(b.dataset.approveInvoice), { action: 'approve_invoice', payment_date, delivery_date }, deal.id);
  });
  box.querySelectorAll('[data-supply-file]').forEach(el => el.onclick = e => {
    e.preventDefault();
    const f = (S.files || []).find(x => x.id === Number(el.dataset.supplyFile));
    if (f) openViewer(f); else alert('Файл счёта прикреплён к документам сделки — обновите карточку');
  });
}
async function viewSupply(force = false) {
  if (tab !== 'supply') return;
  if (force || !supplyDataCache) {
    const fresh = await api('/api/supply');
    if (tab !== 'supply') return;
    supplyDataCache = fresh;
  }
  const data = supplyDataCache;
  const q = supplyQuery.toLowerCase();
  const list = data.requests.filter(r => (!supplyFilter || r.status === supplyFilter) &&
    (!q || [r.deal_title, r.title, r.created_by].join(' ').toLowerCase().includes(q)));
  const calendar = data.requests.flatMap(r => [
    ...(r.payment_date && r.status === 'to_pay' ? [{ date: r.payment_date, text: `Оплата · заявка №${r.id} · ${r.deal_title}`, deal_id: r.deal_id }] : []),
    ...(r.delivery_date && ['to_pay','paid','delivery'].includes(r.status) ? [{ date: r.delivery_date, text: `Доставка · заявка №${r.id} · ${r.deal_title}`, deal_id: r.deal_id }] : []),
  ]).sort((a, b) => a.date.localeCompare(b.date));
  $('#view').innerHTML = `<div class="list glass"><h2>Снабжение</h2>
    <div class="supply-budget">
      <div><span class="muted">Заявок</span><br><b>${data.summary.total}</b></div>
      <div><span class="muted">Закуплено по согласованным счетам</span><br><b>${money(data.summary.spent)}</b></div>
      <div><span class="muted">Экономия против сметы</span><br><b class="${data.summary.savings < 0 ? 'overdue' : 'supply-save'}">${money(data.summary.savings)}</b></div>
      <div><span class="muted">Ждут согласования</span><br><b>${(data.summary.by_status.pending || 0) + (data.summary.by_status.invoice_pending || 0)}</b></div>
    </div>
    <div class="toolbar">
      <input id="supply-q" placeholder="Поиск по объекту или заявке" value="${esc(supplyQuery)}" style="flex:1;min-width:200px">
      <select id="supply-status"><option value="">Все статусы</option>
        ${Object.entries(SUPPLY_STATUS).map(([k, l]) => `<option value="${k}" ${supplyFilter === k ? 'selected' : ''}>${l} (${data.summary.by_status[k] || 0})</option>`).join('')}</select>
      <button class="primary" id="supply-add-supplier">+ Поставщик</button>
    </div>
    ${list.map(r => `<div class="row" data-supply-deal="${r.deal_id}" style="cursor:pointer">
      <span style="flex:1"><b>Заявка №${r.id} · ${esc(r.title)}</b><br>
      <span class="muted">${esc(r.deal_title)} · позиций ${r.items_count} · предложений ${r.offers_count}
      ${r.limit_total ? '· лимит сметы ' + money(r.limit_total) : ''}
      ${r.selected_total != null ? '· выбранный счёт ' + money(r.selected_total) : ''}
      ${r.payment_date ? '· оплата до ' + r.payment_date : ''}${r.delivery_date ? '· доставка ' + r.delivery_date : ''}</span></span>
      ${supplyBadge(r.status)}</div>`).join('') || '<div class="muted">Заявок нет. Откройте объект и создайте заявку во вкладке «Снабжение».</div>'}
    ${calendar.length ? `<h3 class="sec">Календарь оплат и доставок</h3>${calendar.map(c =>
      `<div class="row" data-supply-deal="${c.deal_id}" style="cursor:pointer"><span style="flex:1">${esc(c.text)}</span><b>${c.date}</b></div>`).join('')}` : ''}
    <h3 class="sec">Поставщики</h3>
    ${data.suppliers.map(s => `<div class="row"><span style="flex:1"><b>${esc(s.name)}</b>
      <span class="muted">${esc(s.contact || '')}${s.phone ? ' · ' + esc(s.phone) : ''}${s.email ? ' · ' + esc(s.email) : ''}${s.note ? ' · ' + esc(s.note) : ''}</span></span>
      <button class="small" data-supplier-edit="${s.id}">Изменить</button>
      ${me.role === 'admin' ? `<button class="small danger" data-supplier-del="${s.id}">Удалить</button>` : ''}</div>`).join('')
      || '<div class="muted">Поставщиков пока нет</div>'}
  </div>`;
  $('#supply-q').oninput = e => { supplyQuery = e.target.value; const pos = e.target.selectionStart;
    viewSupply().then(() => { const i = $('#supply-q'); i.focus(); i.setSelectionRange(pos, pos); }); };
  $('#supply-status').onchange = e => { supplyFilter = e.target.value; viewSupply(); };
  $('#supply-add-supplier').onclick = () => supplierForm();
  document.querySelectorAll('[data-supply-deal]').forEach(el => el.onclick = () => { dealTab = 'supply'; dealCard(Number(el.dataset.supplyDeal)); });
  document.querySelectorAll('[data-supplier-edit]').forEach(b => b.onclick = () =>
    supplierForm(data.suppliers.find(s => s.id === Number(b.dataset.supplierEdit))));
  document.querySelectorAll('[data-supplier-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Удалить поставщика?')) return;
    await api('/api/suppliers/' + b.dataset.supplierDel, { method: 'DELETE' });
    viewSupply();
  });
}


function viewClients() {
  const q=clientQuery.toLowerCase(), list=S.clients.filter(c=>!q||[c.name,c.contact,c.phone,c.email].join(' ').toLowerCase().includes(q));
  $('#view').innerHTML=`<section class="clients-page">
    <header class="clients-header">
      <div class="clients-heading"><h2>Клиенты</h2><p>Единая база заказчиков, продаж и объектов компании.</p></div>
      <div class="clients-actions"><button type="button" class="clients-import" id="import-clients">Импорт Excel</button><button type="button" class="primary clients-add" id="new-client">+ Новый клиент</button></div>
    </header>
    <div class="toolbar clients-tools">
      <input id="c-q" type="search" aria-label="Поиск клиентов" placeholder="Поиск по названию, контакту или телефону" value="${esc(clientQuery)}">
    </div>
    <div class="list glass clients-list">${list.map(c=>{const ls=(S.leads||[]).filter(l=>l.client_id===c.id),ds=S.deals.filter(d=>d.client_id===c.id);return `<button type="button" class="row client-row" data-c-open="${c.id}" aria-label="Открыть карточку клиента: ${esc(c.name)}">
      <span class="client-main"><b class="client-name">${esc(c.name)}</b><span class="client-contact">${[c.contact,c.phone,c.email].filter(Boolean).map(esc).join(' · ')||'Контактные данные не указаны'}</span>${c.note?`<span class="client-note">${esc(c.note)}</span>`:''}</span>
      <span class="client-counts"><span>${ls.length} продаж</span><span>${ds.length} объектов</span></span><span class="client-open">Открыть карточку <span aria-hidden="true">→</span></span></button>`;}).join('')||'<div class="clients-empty"><b>Клиентов пока нет</b><span>Добавьте первого заказчика, чтобы вести его продажи и объекты в одном месте.</span></div>'}</div>
  </section>`;
  $('#new-client').onclick=()=>clientForm();
  $('#import-clients').onclick=()=>openClientImport();
  $('#c-q').oninput=e=>{clientQuery=e.target.value;const pos=e.target.selectionStart;viewClients();const input=$('#c-q');input.focus();input.setSelectionRange(pos,pos);};
  document.querySelectorAll('[data-c-open]').forEach(b=>b.onclick=()=>clientCard(S.clients.find(c=>c.id===Number(b.dataset.cOpen))));
}

/* Карточка клиента: все его объекты/услуги одновременно (одна сделка = одна услуга) */
function clientCard(c) {
  if(!c)return;
  const leads=(S.leads||[]).filter(l=>l.client_id===c.id), deals=S.deals.filter(d=>d.client_id===c.id);
  const total=deals.filter(d=>d.stage!=='refusal').reduce((s,d)=>s+(d.amount||0),0), debt=deals.reduce((s,d)=>s+(d.debt||0),0);
  const contacts=[
    ['Контактное лицо',c.contact],
    ['Телефон',c.phone],
    ['Email',c.email]
  ].filter(([,value])=>String(value||'').trim());
  modal(`<div class="client-card">
    <header class="client-card-head"><h2>${esc(c.name)}</h2><p>Карточка заказчика</p></header>
    ${contacts.length?`<div class="client-card-info">${contacts.map(([label,value])=>`<div class="client-card-info-item"><span>${label}</span><b>${esc(value)}</b></div>`).join('')}</div>`:'<div class="client-card-empty-info">Контактные данные не указаны</div>'}
    ${c.note?`<div class="client-card-note"><span>Примечание</span><p>${esc(c.note)}</p></div>`:''}
    <section class="client-card-section">
      <div class="client-card-section-head"><h3>Продажи до заключения договора</h3><span>${leads.length}</span></div>
      <div class="client-card-related-list">${leads.map(l=>`<button type="button" class="client-card-related" data-client-lead="${l.id}">
        <span class="client-card-related-main"><b>${esc(l.title)}</b><small>${esc(l.service)} · ${SALES_STAGE_LABELS[l.stage]}</small></span><b class="client-card-related-amount">${money(l.estimated_amount)}</b>
      </button>`).join('')||'<div class="client-card-empty">Продаж пока нет</div>'}</div>
    </section>
    <section class="client-card-section">
      <div class="client-card-section-head"><h3>Объекты в исполнении</h3><span>${deals.length}</span></div>
      <div class="client-card-totals"><span>Сумма объектов <b>${money(total)}</b></span>${debt?`<span>Задолженность <b class="overdue">${money(debt)}</b></span>`:''}</div>
      <div class="client-card-related-list">${deals.map(d=>`<button type="button" class="client-card-related" data-client-deal="${d.id}">
        <span class="client-card-related-main"><b>${esc(d.title)}</b><small>${esc(d.service)} · ${STAGE_LABELS[d.stage]} · ${esc(d.address)}</small></span><b class="client-card-related-amount">${money(d.amount)}</b>
      </button>`).join('')||'<div class="client-card-empty">Объектов пока нет</div>'}</div>
    </section>
    <footer class="client-card-actions">${canManageClientUI(c)?'<button class="primary" id="cc-new-object">+ Новый объект</button><button id="cc-new-sale">+ Новая продажа</button><button id="cc-edit">Изменить клиента</button><button class="danger" id="cc-delete">Удалить клиента</button>':''}<button id="cc-close">Закрыть</button></footer>
  </div>`, 'client-modal');
  $('#cc-close').onclick=closeModal;
  if(canManageClientUI(c)){
    $('#cc-edit').onclick=()=>clientForm(c);
    $('#cc-new-object').onclick=()=>dealForm({client_id:c.id,stage:'contract',contract_date:localDateKey(),next_step:'Передать объект ответственному и запустить работы'});
    $('#cc-new-sale').onclick=()=>leadForm({client_id:c.id});
    $('#cc-delete').onclick=async()=>{if(!confirm('Удалить клиента? Запись останется в журнале аудита.'))return;try{await api('/api/clients/'+c.id,{method:'DELETE'});closeModal();await load();}catch(e){alert(e.message);}};
  }
  document.querySelectorAll('[data-client-lead]').forEach(b=>b.onclick=()=>leadCard(Number(b.dataset.clientLead)));
  document.querySelectorAll('[data-client-deal]').forEach(b=>b.onclick=()=>dealCard(Number(b.dataset.clientDeal)));
}

function clientForm(c = {}) {
  if (c.id && !canManageClientUI(c)) return alert('Изменять клиента может администратор или создатель связанной сделки.');
  modal(`<h2>${c.id ? 'Клиент' : 'Новый клиент'}</h2><div class="grid2">
    ${field('Название *', inp('c-name', c.name, 'text', 'maxlength="200"'))}
    ${field('Контактное лицо', inp('c-contact', c.contact, 'text', 'maxlength="100"'))}
    ${field('Телефон +7(XXX)XXX-XX-XX', inp('c-phone', c.phone, 'tel', 'maxlength="16" inputmode="tel" placeholder="+7(985)000-00-00 или +7(495)000-00-00"'))}
    ${field('Email', inp('c-email', c.email, 'email', 'maxlength="100" placeholder="name@company.ru"'))}
    ${field('Примечание', inp('c-note', c.note, 'text', 'maxlength="500"'))}</div>
    <div class="err" id="c-err"></div>
    <div style="display:flex;gap:10px"><button class="primary" id="c-save">Сохранить</button>
    <button id="c-cancel">Отмена</button></div>`);
  $('#c-phone').oninput = e => {
    let d = e.target.value.replace(/\D/g, '');
    if (d.startsWith('8')) d = '7' + d.slice(1);
    if (d && !d.startsWith('7')) d = '7' + d;
    d = d.slice(0, 11);
    let out = d ? '+7' : '';
    if (d.length > 1) out += '(' + d.slice(1, 4);
    if (d.length >= 4) out += ')';
    if (d.length > 4) out += d.slice(4, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    e.target.value = out;
  };
  $('#c-cancel').onclick = closeModal;
  $('#c-save').onclick = async () => {
    const body = { name:$('#c-name').value.trim(), contact:$('#c-contact').value.trim(), phone:$('#c-phone').value.trim(),
      email:$('#c-email').value.trim(), note:$('#c-note').value.trim() };
    if (body.phone && !/^\+7\([3-9]\d\d\)\d{3}-\d{2}-\d{2}$/.test(body.phone)) {
      $('#c-err').textContent = 'Телефон должен быть в формате +7(XXX)XXX-XX-XX'; return; }
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) {
      $('#c-err').textContent = 'Email должен быть в формате name@company.ru'; return; }
    if (!body.phone && !body.email) { $('#c-err').textContent = 'Укажите телефон или email клиента'; return; }
    try { if (c.id) await api('/api/clients/' + c.id, { method:'PUT', body });
      else await api('/api/clients', { method:'POST', body });
      closeModal(); await load();
    } catch (e) { $('#c-err').textContent = e.message; }
  };
}

function taskForm() {
  modal(`<h2>Новая задача</h2><div class="grid2">
    ${field('Задача *', inp('t-title'))}${field('Срок', inp('t-due', '', 'date'))}
    ${field('Клиент', sel('t-client', [['','—'], ...S.clients.map(c => [c.id, c.name])], ''))}</div>
    <div class="err" id="t-err"></div>
    <div style="display:flex;gap:10px"><button class="primary" id="t-save">Сохранить</button>
    <button id="t-cancel">Отмена</button></div>`);
  $('#t-cancel').onclick = closeModal;
  $('#t-save').onclick = async () => {
    try { await api('/api/tasks', { method:'POST', body:{ title:$('#t-title').value,
      due_date:$('#t-due').value, client_id:$('#t-client').value || null } });
      closeModal(); await load();
    } catch (e) { $('#t-err').textContent = e.message; }
  };
}
function viewTasks() {
  const todayStr = localDateKey();
  $('#view').innerHTML = `<div class="toolbar"><button class="primary" id="new-task">+ Новая задача</button></div>
    <div class="list glass">${S.tasks.map(t => `<div class="row">
      <input type="checkbox" data-t-done="${t.id}" ${t.done?'checked':''} style="width:auto">
      <div style="flex:1;min-width:200px;${t.done?'text-decoration:line-through;opacity:.6':''}">${esc(t.title)}
        <div class="muted">${esc(clientName(t.client_id))} ${t.created_by ? '· создал ' + esc(t.created_by) : ''}</div></div>
      <span class="${!t.done && t.due_date && t.due_date < todayStr ? 'overdue' : 'muted'}">${t.due_date || 'без срока'}</span>
      <button class="small danger" data-t-del="${t.id}">Удалить</button></div>`).join('') || '<div class="muted">Задач нет</div>'}</div>`;
  $('#new-task').onclick = () => taskForm();
  document.querySelectorAll('[data-t-done]').forEach(cb => cb.onchange = async () => {
    await api('/api/tasks/' + cb.dataset.tDone, { method:'PUT', body:{ done: cb.checked } }); await load();
  });
  document.querySelectorAll('[data-t-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Удалить задачу?')) return;
    await api('/api/tasks/' + b.dataset.tDel, { method:'DELETE' }); await load();
  });
}

let analyticsPeriod = 'all';
async function viewAnalytics() {
  const a = await api('/api/analytics');
  if (tab !== 'analytics') return;
  const now = new Date();
  const currentDateKey = localDateKey(now);
  const [currentYear, currentMonth] = currentDateKey.split('-').map(Number);
  const inPeriod = d => {
    if (analyticsPeriod === 'all') return true;
    const createdKey = localDateKey(new Date(d.created_at));
    const [year, month] = createdKey.split('-').map(Number);
    if (analyticsPeriod === 'month') return createdKey.slice(0,7) === currentDateKey.slice(0,7);
    if (analyticsPeriod === 'quarter') return year === currentYear &&
      Math.floor((month - 1) / 3) === Math.floor((currentMonth - 1) / 3);
    return year === currentYear;
  };
  const deals = S.deals.filter(inPeriod);
  const periodDealIds = new Set(deals.map(d => d.id));
  const active = deals.filter(d => d.stage !== 'done' && d.stage !== 'refusal');
  const funnelSum = active.reduce((s, d) => s + (d.amount || 0), 0);
  const debtSum = deals.reduce((s, d) => s + (d.debt || 0), 0);
  const receivable = deals.reduce((s, d) => s + Math.max(0, (d.unpaid || 0) - (d.debt || 0)), 0);
  const stalled = deals.filter(d => d.stalled);
  const tasksToday = S.tasks.filter(t => !t.done && t.due_date && t.due_date <= currentDateKey &&
    (t.deal_id ? periodDealIds.has(t.deal_id) : inPeriod(t))).length;
  const conversionBase = deals.filter(d => d.stage !== 'refusal');
  const conversion = conversionBase.length
    ? Math.round(conversionBase.filter(d => d.stage === 'done').length / conversionBase.length * 100) : 0;
  const periodDeadlines = (a.deadlines || []).filter(d => periodDealIds.has(d.id));
  const periodToPending = (a.to_pending || []).filter(d => periodDealIds.has(d.id));
  const periodDebts = (a.debts || []).filter(d => periodDealIds.has(d.id));
  const periodStalled = (a.stalled || []).filter(d => periodDealIds.has(d.id));
  const periodPrescriptions = (a.prescriptions || []).filter(d => periodDealIds.has(d.id));
  const periodSupplyRows = ((a.supply || {}).by_deal || []).filter(d => periodDealIds.has(d.deal_id));
  const periodSupply = {
    spent: periodSupplyRows.reduce((sum, d) => sum + (d.spent || 0), 0),
    savings: periodSupplyRows.reduce((sum, d) => sum + (d.savings || 0), 0),
    by_status: periodSupplyRows.reduce((acc, d) => {
      for (const [status, count] of Object.entries(d.by_status || {})) acc[status] = (acc[status] || 0) + count;
      return acc;
    }, {}),
  };
  const periodSupplySignals = ((a.supply || {}).signals || []).filter(x => periodDealIds.has(x.deal_id));
  const signals = [];
  for (const d of periodDeadlines) signals.push({ tone: d.alert === 'overdue' ? 'red' : 'gold', deal_id: d.id,
    text: d.alert === 'overdue' ? `Срок договора истёк: «${d.title}» — нужно ДС о продлении сроков`
      : d.alert === 'no_date' ? `Нет даты окончания договора: «${d.title}»`
      : `До конца договора ${d.days_left} дн.: «${d.title}»` });
  for (const d of periodToPending) signals.push({ tone: 'red', deal_id: d.id,
    text: `ТО за месяц не выполнено: «${d.title}» — выполнить до ${d.to_month_end}` });
  for (const d of periodDebts) signals.push({ tone: 'red', deal_id: d.id, text: `Долг клиента ${money(d.debt)}: «${d.title}»` });
  for (const d of periodStalled) signals.push({ tone: 'gold', deal_id: d.id, text: `Завис объект: «${d.title}» (${STAGE_LABELS[d.stage]})` });
  for (const x of periodSupplySignals) signals.push({ tone: x.tone, text: x.text });
  for (const d of periodPrescriptions.filter(x => x.overdue)) signals.push({ tone: 'red', deal_id: d.id,
    text: `Предписание МЧС просрочено: «${d.title}» — срок был ${d.deadline}` });
  const signalSig = signals.map(s => s.tone + ':' + s.text).join('|');

  /* Кольцо-реактор воронки по стадиям */
  const stageColors = { new:'#38e1ff', survey:'#4da3ff', proposal:'#8b7bff', contract:'#ffb03d', work:'#ff7a3d', done:'#3ddc97' };
  const stageData = S.meta.stages.filter(s => s !== 'refusal' && s !== 'done').map(s => {
    const ds = deals.filter(d => d.stage === s);
    return { stage: s, label: STAGE_LABELS[s], count: ds.length, sum: ds.reduce((x, d) => x + (d.amount || 0), 0) };
  });
  const ringTotal = Math.max(1, stageData.reduce((s, x) => s + x.sum, 0));
  const R = 84, C = 2 * Math.PI * R;
  let offset = 0;
  const segments = stageData.map(x => {
    const frac = x.sum / ringTotal;
    const seg = `<circle class="ring-seg" data-stage="${x.stage}" cx="110" cy="110" r="${R}" fill="none"
      stroke="${stageColors[x.stage]}" stroke-width="22" stroke-dasharray="${Math.max(0, frac * C - 3)} ${C}"
      stroke-dashoffset="${-offset * C}" transform="rotate(-90 110 110)"><title>${x.label}: ${x.count} · ${money(x.sum)}</title></circle>`;
    offset += frac; return seg;
  }).join('');
  const serviceRows = S.meta.services.map(service => {
    const ds = deals.filter(d => d.service === service);
    return { service, sum: ds.reduce((sum, d) => sum + (d.amount || 0), 0),
      active: ds.filter(d => d.stage !== 'done' && d.stage !== 'refusal').length };
  });

  const maxService = Math.max(1, ...serviceRows.map(x => x.sum));
  const chain = ['Проектирование', 'Монтаж', 'ТО'];
  const servicesHtml = serviceRows.map(x => `
    <div class="j-bar-row ${chain.includes(x.service) ? 'chain' : ''}">
      <span class="j-bar-label">${esc(x.service)}</span>
      <span class="j-bar"><i style="width:${Math.round(x.sum / maxService * 100)}%"></i></span>
      <span class="j-bar-val">${x.active} в работе · ${money(x.sum)}</span></div>`).join('');

  /* Деньги по месяцам заключения договоров, последние 6 месяцев */
  const months = [];
  const [moscowYear, moscowMonth] = localDateKey(now).split('-').map(Number);
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(moscowYear, moscowMonth - 1 - i, 1));
    const key = dt.toISOString().slice(0, 7);
    const ds = deals.filter(d => (d.contract_date || '').startsWith(key));
    months.push({ label: dt.toLocaleDateString('ru-RU', { month: 'short', timeZone: 'UTC' }),
      sum: ds.reduce((s, d) => s + (d.contract_amount || 0), 0),
      paid: ds.reduce((s, d) => s + (d.advance || 0) + (d.paid || 0), 0) });
  }
  const maxMonth = Math.max(1, ...months.map(m => m.sum));
  const moneyHtml = months.map(m => `<div class="j-col">
      <div class="j-col-bars"><i class="sum" style="height:${Math.round(m.sum / maxMonth * 100)}%" title="Договоры: ${money(m.sum)}"></i>
      <i class="paid" style="height:${Math.round(m.paid / maxMonth * 100)}%" title="Получено (аванс + оплаты): ${money(m.paid)}"></i></div>
      <span>${m.label}</span></div>`).join('');

  const radar = [...periodDeadlines.filter(d => d.contract_end_date).map(d => ({
      title: d.title, date: d.contract_end_date, days: d.days_left, kind: 'договор' })),
    ...periodPrescriptions.map(d => ({ title: d.title, date: d.deadline,
      days: Math.round((Date.parse(`${d.deadline}T00:00:00.000Z`) - Date.parse(`${currentDateKey}T00:00:00.000Z`)) / 864e5), kind: 'предписание МЧС' }))]
    .sort((x, y) => x.days - y.days).slice(0, 8);
  const counts = obj => Object.entries(obj).sort((x, y) => y[1] - x[1]).map(([k, v]) =>
    `<div class="row"><span style="flex:1">${esc(k)}</span><b class="j-num">${v}</b></div>`).join('')
    || '<div class="muted">Нет данных</div>';

  $('#view').innerHTML = `<div class="jarvis">
    <div class="j-head glass">
      <div><div class="j-title">ЛУЧ · АНАЛИТИКА</div>
      <div class="muted">${now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' })} ·
        ${signals.length ? `<span class="overdue">сигналов внимания: ${signals.length}</span>` : 'все системы в норме'}</div></div>
      <div class="j-period">${[['month','Месяц'],['quarter','Квартал'],['year','Год'],['all','Всё время']]
        .map(([k, l]) => `<button data-period="${k}" class="${analyticsPeriod === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    </div>
    <div class="j-kpis">
      ${[['active', active.length, '', 'объектов в работе'], ['funnel', funnelSum, 'money', 'сумма воронки'],
         ['debt', debtSum, 'money', 'долги по договорам'], ['receivable', receivable, 'money', 'к получению по договорам'],
         ['stalled', stalled.length, '', 'зависших объектов'], ['conversion', conversion, 'percent', 'конверсия в сдачу объектов'], ['tasks', tasksToday, '', 'задач на сегодня']]
        .map(([k, v, fmt, l]) => `<div class="j-kpi glass"><div class="j-num j-kpi-v" data-anim-key="j-${k}" data-anim-num="${v}" ${fmt ? `data-anim-fmt="${fmt}"` : ''}>${fmt === 'money' ? money(v) : fmt === 'percent' ? v + '%' : v}</div><div class="muted">${l}</div></div>`).join('')}
    </div>
    <div class="j-grid">
      <section class="j-panel glass j-ring-panel"><h2>Воронка</h2>
        <div class="j-ring-wrap">
          <svg viewBox="0 0 220 220" class="j-ring">
            <circle cx="110" cy="110" r="${R}" fill="none" stroke="rgba(120,180,255,.12)" stroke-width="22"/>
            ${segments}
            <circle cx="110" cy="110" r="58" fill="none" stroke="rgba(56,225,255,.35)" stroke-width="1" stroke-dasharray="4 6"/>
          </svg>
          <div class="j-ring-center"><div class="j-num">${money(funnelSum)}</div><div class="muted">воронка · ${active.length} объектов</div></div>
        </div>
        <div id="j-stage-info" class="muted" style="text-align:center">Нажмите на сегмент кольца или стадию</div>
        ${stageData.map(x => `<div class="row j-stage" data-stage="${x.stage}" style="cursor:pointer">
          <span class="j-dot" style="background:${stageColors[x.stage]}"></span>
          <span style="flex:1">${x.label}</span>
          <b class="j-num">${x.count} · ${money(x.sum)}</b></div>`).join('')}
      </section>
      <section class="j-panel glass"><h2>Сигналы Джарвиса</h2>
        ${signals.length ? signals.map(s => `<div class="j-signal ${s.tone} ${signalSig !== prevSignalSig ? 'signal-enter' : ''}" ${s.deal_id ? `data-signal-deal="${s.deal_id}" role="button" tabindex="0" title="Открыть объект"` : ''}>${esc(s.text)}</div>`).join('')
          : '<div class="muted">Сигналов нет: сроки, ТО и долги под контролем.</div>'}
        <h2 style="margin-top:18px">Радар сроков</h2>
        ${radar.length ? radar.map(r => `<div class="row"><span style="flex:1">${esc(r.title)}
          <span class="muted">· ${r.kind}</span></span>
          <b class="j-num ${r.days < 0 ? 'overdue' : ''}">${r.days < 0 ? 'просрочено ' + (-r.days) + ' дн.' : r.days + ' дн.'}</b>
          <span class="muted">${r.date}</span></div>`).join('') : '<div class="muted">Ближайших сроков нет</div>'}
      </section>
      <section class="j-panel glass"><h2>Услуги</h2>
        <div class="muted" style="margin-bottom:8px">Цепочка: Проектирование → Монтаж → ТО</div>${servicesHtml}</section>
      <section class="j-panel glass"><h2>Деньги по месяцам</h2>
        <div class="muted">Сумма договоров и получено (аванс + доп. оплаты), по дате заключения</div>
        <div class="j-chart">${moneyHtml}</div></section>
      <section class="j-panel glass"><h2>Снабжение</h2>
        <div class="row"><span style="flex:1">Закуплено по согласованным счетам</span><b class="j-num">${money(periodSupply.spent)}</b></div>
        <div class="row"><span style="flex:1">Экономия против сметы</span><b class="j-num">${money(periodSupply.savings)}</b></div>
        ${Object.entries(periodSupply.by_status).map(([k, v]) =>
          `<div class="row"><span style="flex:1">${SUPPLY_STATUS[k] || k}</span><b class="j-num">${v}</b></div>`).join('') || '<div class="muted">Заявок снабжения пока нет</div>'}
      </section>
      <section class="j-panel glass"><h2>Источники заявок</h2>${counts(deals.reduce((acc, d) => { const k = d.source || 'Не указан'; acc[k] = (acc[k] || 0) + 1; return acc; }, {}))}</section>
      <section class="j-panel glass"><h2>Причины отказа</h2>${counts(deals.filter(d => d.stage === 'refusal').reduce((acc, d) => { const k = d.refusal_reason || 'Не указана'; acc[k] = (acc[k] || 0) + 1; return acc; }, {}))}</section>
    </div></div>`;
  animateNumbers($('#view'));
  prevSignalSig = signalSig;
  document.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { analyticsPeriod = b.dataset.period; viewAnalytics(); });
  document.querySelectorAll('[data-signal-deal]').forEach(el => {
    const open = () => { dealTab = 'object'; dealCard(Number(el.dataset.signalDeal)); };
    el.onclick = open;
    el.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } };
  });
  document.querySelectorAll('.j-stage, .ring-seg').forEach(el => el.onclick = () => {
    const x = stageData.find(s => s.stage === el.dataset.stage);
    if (x) $('#j-stage-info').innerHTML = `<b>${x.label}</b>: ${x.count} объектов · ${money(x.sum)}`;
  });
}
async function viewJournal() {
  const a = await api('/api/audit');
  const ACTION = { create:'создал', update:'изменил', delete:'удалил', login:'вошёл', login_failed:'ошибка входа',
    password_change:'сменил пароль', user_create:'создал пользователя', password_reset:'сбросил пароль',
    user_disable:'отключил пользователя', user_enable:'включил пользователя' };
  $('#view').innerHTML = `<div class="list glass"><h2>Журнал действий ${a.scope === 'own' ? '(ваши действия)' : '(все пользователи)'}</h2>
    <table><tr><th>Когда</th><th>Кто</th><th>Действие</th><th>Что</th></tr>
    ${a.rows.map(r => `<tr><td>${new Date(r.created_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}</td><td>${esc(r.login)}</td>
      <td>${ACTION[r.action] || r.action}</td><td>${esc(r.summary)}</td></tr>`).join('')}</table></div>
    ${me.role === 'admin' ? `<div class="list glass" style="margin-top:12px"><h2>Удалённые записи (мягкое удаление)</h2>
      ${a.deleted.map(d => `<div class="row"><span class="badge">${esc(d.entity)}</span>
        <span style="flex:1">${esc(d.title)}</span><span class="muted">удалил ${esc(d.updated_by)} · ${new Date(d.deleted_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}</span></div>`).join('')
        || '<div class="muted">Удалённых записей нет</div>'}</div>` : ''}`;
}

function showTempPassword(login, tmp) {
  modal(`<h2>Временный пароль</h2>
    <p>Передайте пользователю <b>${esc(login)}</b> этот пароль. Он показывается один раз
    и нигде не сохраняется; при первом входе CRM потребует сменить его.</p>
    <input id="tmp-pw" readonly value="${esc(tmp)}" style="font-size:18px;text-align:center">
    <div style="display:flex;gap:10px;margin-top:14px">
      <button class="primary" id="tmp-copy">Скопировать</button>
      <button id="tmp-close">Закрыть</button></div>`);
  $('#tmp-copy').onclick = () => { $('#tmp-pw').select(); navigator.clipboard?.writeText(tmp); };
  $('#tmp-close').onclick = () => { closeModal(); viewUsers(); };
}

async function viewUsers() {
  const { users } = await api('/api/users');
  $('#view').innerHTML = `<div class="toolbar"><button class="primary" id="new-user">+ Новый пользователь</button>
      <a href="/api/backup" download><button>Скачать резервную копию базы</button></a>
      <span class="muted">файл базы для переноса CRM на другой сервер</span></div>
    <div class="list glass"><table><tr><th>Логин</th><th>Роль</th><th>Статус</th><th>Онлайн</th><th>Создан</th><th></th></tr>
    ${users.map(u => `<tr><td><b>${esc(u.login)}</b></td>
      <td>${u.role === 'admin' ? 'администратор' : 'менеджер'}</td>
      <td>${u.disabled ? '<span class="badge red">отключён</span>' : '<span class="badge gold">активен</span>'}
        ${u.must_change && !u.disabled ? '<span class="muted">ждёт смены пароля</span>' : ''}</td>
      <td>${u.disabled ? '<span class="muted">—</span>'
        : u.online ? '<span class="online-dot on"></span>онлайн'
        : `<span class="online-dot"></span><span class="muted">${lastSeenText(u.last_seen_at)}</span>`}</td>
      <td>${new Date(u.created_at).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}</td>
      <td style="white-space:nowrap">
        <button class="small" data-u-reset="${u.id}">Сбросить пароль</button>
        ${u.login !== me.login ? `<button class="small ${u.disabled ? '' : 'danger'}" data-u-toggle="${u.id}" data-disabled="${u.disabled ? 0 : 1}">
          ${u.disabled ? 'Включить' : 'Отключить'}</button>` : ''}
      </td></tr>`).join('')}</table></div>`;
  $('#new-user').onclick = () => {
    modal(`<h2>Новый пользователь</h2><div class="grid2">
      ${field('Логин (латиница, цифры)', inp('u-login'))}
      ${field('Роль', sel('u-role', [['manager','Менеджер'],['admin','Администратор']], 'manager'))}</div>
      <p class="muted">Система сгенерирует временный пароль и покажет его один раз.</p>
      <div class="err" id="u-err"></div>
      <div style="display:flex;gap:10px"><button class="primary" id="u-save">Создать</button>
      <button id="u-cancel">Отмена</button></div>`);
    $('#u-cancel').onclick = closeModal;
    $('#u-save').onclick = async () => {
      try { const r = await api('/api/users', { method:'POST',
          body:{ login:$('#u-login').value.trim(), role:$('#u-role').value } });
        showTempPassword(r.login, r.temp_password);
      } catch (e) { $('#u-err').textContent = e.message; }
    };
  };
  document.querySelectorAll('[data-u-reset]').forEach(b => b.onclick = async () => {
    if (!confirm('Сбросить пароль? Текущие сессии пользователя завершатся.')) return;
    const r = await api(`/api/users/${b.dataset.uReset}/reset-password`, { method:'POST' });
    showTempPassword(r.login, r.temp_password);
  });
  document.querySelectorAll('[data-u-toggle]').forEach(b => b.onclick = async () => {
    const disable = b.dataset.disabled === '1';
    if (disable && !confirm('Отключить пользователя? Он не сможет войти, сессии завершатся.')) return;
    await api('/api/users/' + b.dataset.uToggle, { method:'PUT', body:{ disabled: disable } });
    viewUsers();
  });
}

(async () => {
  try {
    me = await api('/api/me');
    if (me.must_change) renderAuth('', true);
    else {
      await load();
      const backDeal = Number(new URLSearchParams(location.search).get('deal') || 0);
      if (backDeal && S.deals.some(d => d.id === backDeal)) {
        history.replaceState(null, '', '/');
        dealCard(backDeal);
      }
    }
  } catch { renderAuth(); }
})();

/* ---------- вкладка «Чаты»: все чаты объектов в одном месте ----------
   Это тот же чат сделки (deal_messages): сообщения из вкладки видны в
   карточке объекта и наоборот, файлы ложатся в документы стадии. */
let prevChatsBadgeTotal = null, chatsPendingReplyTotal = null, chatBadgeTimer = null;
function updateChatsBadge() {
  const el = $('#chats-badge');
  if (!el || !S) return;
  const total = chatsPendingReplyTotal === null
    ? (S.deals || []).reduce((sum, d) => sum + (d.pending_reply || 0), 0)
    : chatsPendingReplyTotal;
  el.hidden = !total;
  el.textContent = total > 99 ? '99+' : total;
  el.title = total ? `Сообщений, требующих ответа: ${total}` : 'Нет сообщений, требующих ответа';
  if (prevChatsBadgeTotal !== null && total > prevChatsBadgeTotal && animMode !== 'off') {
    el.classList.remove('badge-pop'); void el.offsetWidth; el.classList.add('badge-pop');
  }
  prevChatsBadgeTotal = total;
}
async function refreshChatBadge() {
  try {
    const r = await api('/api/chats');
    chatsPendingReplyTotal = Number(r.total_pending_reply) || 0;
    updateChatsBadge();
  } catch { /* счётчик не должен блокировать работу CRM */ }
}
function startChatBadgePolling() {
  if (chatBadgeTimer) return;
  refreshChatBadge();
  chatBadgeTimer = setInterval(refreshChatBadge, 15000);
}
function chatReceiptMarkup(receipt) {
  const delivered = Number(receipt?.delivered_count) || 0;
  const read = Number(receipt?.read_count) || 0;
  const total = Number(receipt?.recipient_count) || 0;
  const fullyRead = total > 0 && read >= total;
  const fullyDelivered = total > 0 && delivered >= total;
  const partiallyDelivered = delivered > 0 && !fullyDelivered;
  const symbol = fullyDelivered || fullyRead ? '✓✓' : '✓';
  const state = fullyRead ? 'read' : fullyDelivered ? 'delivered' : partiallyDelivered ? 'partial' : 'sent';
  const title = total
    ? `Доставлено: ${delivered} из ${total}. Прочитано: ${read} из ${total}`
    : 'Отправлено';
  return { symbol, state, title };
}
function chatListTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  const today = new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const yest = new Date(Date.now() - 864e5).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const key = dt.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  if (key === today) return dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
  if (key === yest) return 'вчера';
  return dt.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Moscow' });
}
function renderChatsItems() {
  const box = $('#chats-items');
  if (!box) return;
  const q = chatsQuery.trim().toLowerCase();
  const list = chatsData.filter(c => !q ||
    [c.title,c.client_name,c.service,c.last_message?.login,c.last_message?.text,c.participants?.join(' ')]
      .join(' ').toLowerCase().includes(q));
  box.innerHTML = list.map(c => {
    const people = [...new Set([c.created_by,...(c.participants||[])].filter(Boolean))];
    const last = c.last_message;
    const preview = last ? esc(last.login)+': '+(last.text?esc(last.text):'📎 '+esc(last.file_name||'файл'))
      : 'Пока нет сообщений — напишите первым';
    const lastReceipt = last?.login===me.login?chatReceiptMarkup(last):null;
    const thread = c.kind==='thread';
    const active = thread ? c.thread_id===activeThreadId : c.deal_id===activeChatId;
    const meta = thread
      ? (c.thread_kind==='task'?'Задача'+(c.due_date?' · срок '+esc(c.due_date):''):'Личный диалог')
      : (esc(c.client_name||'без клиента')+(c.service?' · '+esc(c.service):'')+' · '+(STAGE_LABELS[c.stage]||esc(c.stage)));
    return '<button class="chat-item '+(active?'active':'')+'" '+(thread?'data-chat-thread="'+c.thread_id+'"':'data-chat-deal="'+c.deal_id+'"')+'>'+
      '<span class="chat-item-top"><b>'+esc(c.title)+'</b><span class="chat-item-time">'+chatListTime(last?.created_at)+'</span></span>'+
      '<span class="chat-item-meta">'+meta+(thread&&c.thread_kind==='task'?' <span class="badge">Задача</span>':'')+'</span>'+
      '<span class="chat-item-last"><span class="chat-item-preview '+(c.unread?'unread':'')+'">'+preview+'</span>'+
      (lastReceipt?'<span class="chat-preview-receipt '+lastReceipt.state+'" title="'+esc(lastReceipt.title)+'">'+lastReceipt.symbol+'</span>':'')+
      (c.pending_reply?'<span class="chat-reply-badge" title="Сообщений, требующих ответа">'+(c.pending_reply>99?'99+':c.pending_reply)+' ответить</span>':'')+
      (c.unread?'<span class="unread-badge" title="Непрочитанные">'+(c.unread>99?'99+':c.unread)+'</span>':'')+'</span>'+
      '<span class="chat-item-people">'+people.slice(0,4).map(login=>'<span class="avatar sm" title="'+esc(login)+'">'+initials(login)+'</span>').join('')+
      (people.length>4?'<span class="muted">+'+(people.length-4)+'</span>':'')+
      '<span class="muted">'+people.map(esc).join(', ')+'</span></span></button>';
  }).join('') || '<div class="muted" style="padding:12px">Чатов пока нет. Создайте личный диалог или чат новой задачи.</div>';
  box.querySelectorAll('[data-chat-deal]').forEach(b=>b.onclick=()=>{
    const c=chatsData.find(x=>x.deal_id===Number(b.dataset.chatDeal));if(c)openChatDialog(c);
  });
  box.querySelectorAll('[data-chat-thread]').forEach(b=>b.onclick=()=>{
    const c=chatsData.find(x=>x.thread_id===Number(b.dataset.chatThread));if(c)openChatDialog(c);
  });
}
async function refreshChatsList() {
  if (tab !== 'chats' || !$('#chats-items')) return;
  try {
    const r = await api('/api/chats');
    chatsData = r.chats;
    chatsPendingReplyTotal = Number(r.total_pending_reply) || 0;
    for (const c of chatsData) {
      const sd = S.deals.find(x => x.id === c.deal_id);
      if (sd) sd.unread = c.unread;
    }
    updateChatsBadge();
    renderChatsItems();
  } catch (e) { /* опрос списка не должен мешать переписке */ }
}
function openChatDialog(chat) {
  if(chat.kind==='thread') return openThreadChatDialog(chat);
  activeThreadId = null;
  activeChatId = chat.deal_id;
  const layout = $('.chats-layout');
  if (layout) layout.classList.add('has-active');
  renderChatsItems();
  const deal = { id: chat.deal_id, title: chat.title, stage: chat.stage, created_by: chat.created_by };
  $('#chats-dialog').innerHTML = `
    <div class="chat-head">
      <button class="icon-btn chats-back" id="chats-back" title="Назад к чатам" aria-label="Назад к чатам">‹</button>
      <div class="chats-dialog-title"><b>${esc(chat.title)}</b>
        <div class="muted">${esc(chat.client_name || 'без клиента')}${chat.service ? ' · ' + esc(chat.service) : ''} · ${STAGE_LABELS[chat.stage] || esc(chat.stage)}</div></div>
      <span class="chat-avatars" id="chat-participants"></span>
      <button class="icon-btn" id="chat-people-btn" title="Участники чата" aria-label="Участники чата">👥</button>
      <button class="small chats-open-btn" id="chats-open-deal" title="Открыть объект"><span class="hide-mobile">Открыть объект</span><span class="only-mobile" aria-hidden="true">↗</span></button>
    </div>
    <div class="chat-people" id="chat-people" hidden>
      <div id="chat-people-list"></div>
      <div class="chat-add" id="chat-add"></div>
    </div>
    <div class="chat-messages" id="chat-messages"><div class="muted">Загружаю переписку…</div></div>
    <div class="chat-input">
      <label class="chat-attach" title="Прикрепить файл" aria-label="Прикрепить файл">📎<input type="file" id="chat-file" hidden
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.zip,.dwg,.txt,.html"></label>
      <textarea id="chat-text" rows="1" maxlength="4000" placeholder="Сообщение…"></textarea>
      <button class="primary chat-send-btn" id="chat-send" title="Отправить" aria-label="Отправить">➤</button>
    </div>`;
  $('#chats-back').onclick = () => {
    stopChatPolling(); chatState = null; activeChatId = null;
    const l = $('.chats-layout'); if (l) l.classList.remove('has-active');
    refreshChatsList();
  };
  $('#chats-open-deal').onclick = () => {
    /* Убираем диалог из DOM: иначе его #chat-messages/#chat-participants
       перехватывают рендер чата в карточке объекта (одинаковые id). */
    stopChatPolling(); chatState = null; activeChatId = null;
    const l = $('.chats-layout'); if (l) l.classList.remove('has-active');
    $('#chats-dialog').innerHTML = '<div class="muted" style="padding:18px">Выберите чат слева</div>';
    dealTab = 'chat'; dealCard(chat.deal_id);
  };
  initChat(chat.deal_id, deal, chat.participants.map(login => ({ login })), true,
    chat.can_manage_participants);
}
async function viewChats() {
  $('#view').innerHTML = `<div class="chats-layout ${(activeChatId||activeThreadId) ? 'has-active' : ''}">
    <section class="chats-list glass">
      <div class="chats-list-head"><h2>Чаты</h2><button class="primary small" id="chat-create-new">+ Создать чат</button></div>
      <input id="chats-search" placeholder="Поиск по чату, сотруднику или объекту" value="${esc(chatsQuery)}">
      <div id="chats-items"><div class="muted" style="padding:12px">Загружаю чаты…</div></div>
    </section>
    <section class="chats-dialog glass" id="chats-dialog">
      <div class="muted" style="padding:22px">Выберите чат слева или создайте новый. Здесь собраны переписки объектов, личные диалоги и обсуждения задач.</div>
    </section>
  </div>`;
  $('#chats-search').oninput = e => { chatsQuery = e.target.value; renderChatsItems(); };
  $('#chat-create-new').onclick = renderNewChatForm;
  try {
    const r = await api('/api/chats');
    chatsData = r.chats;
    chatsPendingReplyTotal = Number(r.total_pending_reply) || 0;
    for (const c of chatsData) {
      const sd = S.deals.find(x => x.id === c.deal_id);
      if (sd) sd.unread = c.unread;
    }
    updateChatsBadge();
    renderChatsItems();
    const active = chatsData.find(c => c.thread_id===activeThreadId || c.deal_id===activeChatId);
    if (active) openChatDialog(active);
    else if (window.innerWidth > 760 && chatsData.length) openChatDialog(chatsData[0]);
  } catch (e) {
    const box = $('#chats-items');
    if (box) box.innerHTML = `<div class="err" style="padding:12px">${esc(e.message)}</div>`;
  }
  if (chatsTimer) clearInterval(chatsTimer);
  chatsTimer = setInterval(refreshChatsList, 10000);
}


function renderNewChatForm() {
  stopChatPolling();
  if(threadChatTimer){clearInterval(threadChatTimer);threadChatTimer=null;}
  chatState=null;activeChatId=null;activeThreadId=null;
  const layout=$('.chats-layout');if(layout)layout.classList.add('has-active');
  const dialog=$('#chats-dialog');if(!dialog)return;
  dialog.innerHTML='<div class="chat-head"><button class="icon-btn chats-back" id="new-chat-back" aria-label="Назад">‹</button><div class="chats-dialog-title"><b>Создать чат</b><div class="muted">Личный диалог или обсуждение новой задачи</div></div></div>'+
    '<div class="chat-create-form"><label>Тип чата<select id="new-chat-kind"><option value="direct">Личный диалог</option><option value="task">Чат по новой задаче</option></select></label>'+
    '<div id="new-chat-fields"></div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="small" id="new-chat-cancel">Отмена</button><button class="primary" id="new-chat-submit">Создать</button></div><div id="new-chat-error" class="err"></div></div>';
  const back=()=>{const l=$('.chats-layout');if(l)l.classList.remove('has-active');dialog.innerHTML='<div class="muted" style="padding:22px">Выберите чат слева или создайте новый.</div>';};
  $('#new-chat-back').onclick=back;$('#new-chat-cancel').onclick=back;
  const draw=()=>{
    const task=$('#new-chat-kind').value==='task';
    const users=(S.users||[]).filter(u=>u.login!==me.login);
    $('#new-chat-fields').innerHTML=(task?'<label>Название задачи<input id="new-chat-title" maxlength="300" placeholder="Например: Подготовить КП для клиента"></label><label>Срок выполнения<input id="new-chat-due" type="date"></label>':'')+
      '<div class="chat-create-users"><b>'+(task?'Участники задачи и чата':'С кем начать диалог')+'</b>'+
      (users.length?users.map(u=>'<label class="chat-create-user"><input type="'+(task?'checkbox':'radio')+'" name="new-chat-user" value="'+esc(u.login)+'"><span>'+esc(u.login)+'</span><small>'+(u.role==='admin'?'Администратор':'Менеджер')+'</small></label>').join(''):'<div class="muted">Нет других активных сотрудников.</div>')+'</div>';
  };
  $('#new-chat-kind').onchange=draw;draw();
  $('#new-chat-submit').onclick=async()=>{
    const kind=$('#new-chat-kind').value;
    const participants=[...dialog.querySelectorAll('input[name="new-chat-user"]:checked')].map(x=>x.value);
    const body={kind,participants};
    if(kind==='task'){body.title=$('#new-chat-title').value.trim();body.due_date=$('#new-chat-due').value;}
    const err=$('#new-chat-error');err.textContent='';
    if(!participants.length){err.textContent='Выберите сотрудника.';return;}
    if(kind==='task'&&!body.title){err.textContent='Укажите название задачи.';return;}
    try{
      const result=await api('/api/chats',{method:'POST',body});
      await refreshChatsList();
      const chat=chatsData.find(x=>x.thread_id===result.id);
      if(chat)openChatDialog(chat);
    }catch(e){err.textContent=e.message;}
  };
}
function openThreadChatDialog(chat) {
  stopChatPolling();
  if(threadChatTimer){clearInterval(threadChatTimer);threadChatTimer=null;}
  chatState=null;activeChatId=null;activeThreadId=chat.thread_id;
  const layout=$('.chats-layout');if(layout)layout.classList.add('has-active');
  renderChatsItems();
  const people=[...new Set(chat.participants||[])];
  const subtitle=chat.thread_kind==='task'?'Задача №'+chat.task_id+(chat.due_date?' · срок '+chat.due_date:''):'Личный диалог';
  $('#chats-dialog').innerHTML='<div class="chat-head"><button class="icon-btn chats-back" id="thread-back" aria-label="Назад">‹</button>'+
    '<div class="chats-dialog-title"><b>'+esc(chat.title)+'</b><div class="muted">'+esc(subtitle)+'</div></div>'+
    '<span class="chat-avatars">'+people.slice(0,4).map(x=>'<span class="avatar sm" title="'+esc(x)+'">'+initials(x)+'</span>').join('')+'</span><button class="icon-btn" id="thread-people-btn" title="Участники чата">👥</button></div>'+
    '<div class="chat-people" id="chat-people" hidden><div class="chat-people-head">Участники чата</div>'+people.map(x=>'<div class="chat-person"><span class="avatar sm">'+initials(x)+'</span><span class="chat-person-name">'+esc(x)+(x===me.login?' · вы':'')+'</span></div>').join('')+'</div>'+
    '<div class="chat-messages" id="chat-messages"><div class="muted">Загружаю переписку…</div></div>'+
    '<div class="chat-input"><label class="chat-attach" title="Прикрепить файл" aria-label="Прикрепить файл">📎<input type="file" id="chat-file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.zip,.dwg,.txt,.html"></label>'+
    '<textarea id="chat-text" rows="1" maxlength="4000" placeholder="Сообщение…"></textarea><button class="primary chat-send-btn" id="chat-send" title="Отправить" aria-label="Отправить">➤</button></div>';
  $('#thread-back').onclick=()=>{if(threadChatTimer){clearInterval(threadChatTimer);threadChatTimer=null;}activeThreadId=null;threadChatState=null;layout?.classList.remove('has-active');refreshChatsList();};
  const peopleBtn=$('#thread-people-btn');if(peopleBtn)peopleBtn.onclick=()=>$('#chat-people').hidden=!$('#chat-people').hidden;
  initThreadChat(chat);
}
let threadChatState=null;
function appendThreadMessages(messages) {
  const box=$('#chat-messages');if(!box||!messages.length)return;
  let html='',prev=threadChatState.lastDate||'';threadChatState.seenIds||=new Set();
  for(const msg of messages){if(threadChatState.seenIds.has(msg.id))continue;threadChatState.seenIds.add(msg.id);
    const view=chatMessageHtml({...msg,thread_file_id:msg.file_id},prev,!!threadChatState.loaded);prev=view.dateKey;html+=view.html;
    threadChatState.lastId=Math.max(threadChatState.lastId,msg.id);}
  if(html){threadChatState.lastDate=prev;box.insertAdjacentHTML('beforeend',html);}
}
async function markThreadRead(active=threadChatState) {
  if(!active||active.reading||!active.lastId||threadChatState!==active)return;
  active.reading=true;try{await api('/api/chat-threads/'+active.threadId+'/read',{method:'POST',body:{last_read_message_id:active.lastId}});
    if(tab==='chats')refreshChatsList();}catch{}finally{if(threadChatState===active)active.reading=false;}
}
async function pollThreadChat(first=false) {
  const active=threadChatState;if(!active||active.polling)return;
  const box=$('#chat-messages');if(!box)return;const stick=first||chatNearBottom(box);active.polling=true;
  try{const r=await api('/api/chat-threads/'+active.threadId+'/messages?after='+active.lastId);
    if(threadChatState!==active)return;
    if(r.messages.length){appendThreadMessages(r.messages);if(stick){scrollChatBottom();await markThreadRead(active);}}
    else if(first)box.innerHTML='<div class="muted" style="padding:12px">Пока пусто. Напишите первое сообщение.</div>';
    applyChatReceiptUpdates(r.receipt_updates);if(first)active.loaded=true;
  }catch{}finally{if(threadChatState===active)active.polling=false;}
}
function initThreadChat(chat) {
  threadChatState={threadId:chat.thread_id,lastId:0,lastDate:'',loaded:false,seenIds:new Set()};
  const box=$('#chat-messages');if(box)box.onscroll=()=>{if(chatNearBottom(box))markThreadRead();};
  const send=async()=>{
    const ta=$('#chat-text'),text=ta.value.trim();if(!text)return;ta.value='';
    try{await api('/api/chat-threads/'+chat.thread_id+'/messages',{method:'POST',body:{text}});
      await pollThreadChat();scrollChatBottom();}catch(e){alert(e.message);ta.value=text;}
  };
  $('#chat-send').onclick=send;$('#chat-text').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}};
  $('#chat-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>10*1024*1024)return alert('Файл больше 10 МБ');
    try{const data_base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
      await api('/api/chat-threads/'+chat.thread_id+'/messages',{method:'POST',body:{text:$('#chat-text').value.trim(),file:{filename:file.name,mime:file.type,data_base64}}});
      $('#chat-text').value='';await pollThreadChat();scrollChatBottom();
    }catch(err){alert(err.message);}
  };
  pollThreadChat(true);threadChatTimer=setInterval(()=>pollThreadChat(),5000);
}

/* ---------- чат сделки ---------- */
const initials = login => esc(String(login || '?').slice(0, 2).toUpperCase());
let chatState = null; // { dealId, lastId, participants, canManage }

function scrollChatBottom() {
  const box = $('#chat-messages');
  if (box) box.scrollTop = box.scrollHeight;
}
function chatNearBottom(box) {
  return box.scrollHeight - box.scrollTop - box.clientHeight < 90;
}
function renderParticipants(deal) {
  if (!chatState) return;
  const people = [...new Set([deal.created_by, ...chatState.participants.map(x => x.login)].filter(Boolean))];
  /* В шапке — только стопка аватаров, логины живут в панели участников (👥):
     чипы с логинами на телефоне сжимали название объекта до «М…». */
  const el = $('#chat-participants');
  if (el) {
    const shown = people.slice(0, 4);
    el.innerHTML = shown.map(login =>
      `<span class="avatar sm" title="${esc(login)}${login === deal.created_by ? ' · создатель сделки' : ''}">${initials(login)}</span>`).join('')
      + (people.length > shown.length ? `<span class="avatar sm more" title="${esc(people.join(', '))}">+${people.length - shown.length}</span>` : '');
  }
  const list = $('#chat-people-list');
  if (!list) return;
  list.innerHTML = `<div class="muted chat-people-head">Участники объекта (${people.length})</div>`
    + people.map(login => `<div class="chat-person">
      <span class="avatar sm">${initials(login)}</span>
      <span class="chat-person-name">${esc(login)}${login === deal.created_by ? ' <span class="muted">· создатель</span>' : ''}${login === me.login ? ' <span class="muted">· вы</span>' : ''}</span>
      ${chatState.canManage && login !== deal.created_by
        ? `<button class="small danger" data-participant-del="${esc(login)}">Отключить</button>` : ''}
    </div>`).join('');
  list.querySelectorAll('[data-participant-del]').forEach(b => b.onclick = async () => {
    if (!confirm(`Отключить ${b.dataset.participantDel} от объекта? Чат и документы сделки станут ему недоступны.`)) return;
    try {
      const r = await api(`/api/deals/${chatState.dealId}/participants/${encodeURIComponent(b.dataset.participantDel)}`, { method: 'DELETE' });
      chatState.participants = r.participants; renderParticipants(deal); renderAddParticipant(deal);
    } catch (e) { alert(e.message); }
  });
}
function renderAddParticipant(deal) {
  const box = $('#chat-add');
  if (!box || !chatState) return;
  const connected = new Set([deal.created_by, ...chatState.participants.map(x => x.login)]);
  const candidates = (S.users || []).filter(u => !connected.has(u.login));
  if (!chatState.canManage) { box.innerHTML = ''; return; }
  box.innerHTML = candidates.length
    ? `<div class="muted chat-people-head">Подключить сотрудника</div>` + candidates.map(u =>
      `<div class="chat-person"><span class="avatar sm">${initials(u.login)}</span>
        <span class="chat-person-name">${esc(u.login)} <span class="muted">· ${u.role === 'admin' ? 'администратор' : 'менеджер'}</span></span>
        <button class="small primary" data-participant-add="${esc(u.login)}">+ Подключить</button></div>`).join('')
    : '<div class="muted chat-people-head">Все сотрудники уже подключены к объекту.</div>';
  box.querySelectorAll('[data-participant-add]').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/api/deals/${chatState.dealId}/participants`, { method: 'POST', body: { login: b.dataset.participantAdd } });
      chatState.participants = r.participants; renderParticipants(deal); renderAddParticipant(deal);
    } catch (e) { alert(e.message); }
  });
}
function chatMessageHtml(msg, prevDate, isNew = false) {
  const dt = new Date(msg.created_at);
  const dateKey = dt.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const todayKey = new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const yKey = new Date(Date.now() - 864e5).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const sep = dateKey !== prevDate
    ? `<div class="chat-date">${dateKey === todayKey ? 'Сегодня' : dateKey === yKey ? 'Вчера' : dateKey}</div>` : '';
  const mine = msg.login === me.login;
  const receipt = mine ? chatReceiptMarkup(msg) : null;
  const file = msg.thread_file_id && msg.file_name
    ? `<div class="chat-file"><a href="/api/thread-files/${msg.thread_file_id}" target="_blank" rel="noopener">📎 ${esc(msg.file_name)}</a><span class="muted">${Math.max(1,Math.round((msg.file_size||0)/1024))} КБ</span></div>`
    : msg.file_id && msg.file_name ? `<div class="chat-file"><a href="#" data-chat-file="${msg.file_id}">📎 ${esc(msg.file_name)}</a><span class="muted">${Math.max(1,Math.round((msg.file_size||0)/1024))} КБ</span></div>` : '';
  return { dateKey, html: sep + `<div class="chat-row ${mine ? 'mine' : ''} ${isNew ? 'msg-new' : ''}">
    ${mine ? '' : `<span class="avatar sm" title="${esc(msg.login)}">${initials(msg.login)}</span>`}
    <div class="chat-bubble">
      ${mine ? '' : `<div class="chat-author">${esc(msg.login)}</div>`}
      ${msg.text ? `<div class="chat-text">${esc(msg.text).replace(/\n/g, '<br>')}</div>` : ''}
      ${file}
      <div class="chat-time"><span>${dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' })}</span>
        ${receipt ? `<span class="chat-receipt ${receipt.state}" data-message-receipt="${msg.id}" title="${esc(receipt.title)}" aria-label="${esc(receipt.title)}">${receipt.symbol}</span>` : ''}</div>
    </div></div>` };
}
function appendChatMessages(messages, deal) {
  const box = $('#chat-messages');
  if (!box || !messages.length) return;
  if (chatState.lastId === 0) box.innerHTML = '';
  let prevDate = chatState.lastDate || '';
  let html = '';
  chatState.seenIds ||= new Set();
  /* Защита от параллельных poll/send, вернувших одно и то же сообщение. */
  const isNewBatch = !!chatState.loaded;
  for (const msg of messages) {
    if (chatState.seenIds.has(msg.id)) continue;
    chatState.seenIds.add(msg.id);
    const r = chatMessageHtml(msg, prevDate, isNewBatch);
    prevDate = r.dateKey; html += r.html;
    chatState.lastId = Math.max(chatState.lastId, msg.id);
  }
  if (!html) return;
  chatState.lastDate = prevDate;
  box.insertAdjacentHTML('beforeend', html);
  box.querySelectorAll('[data-chat-file]').forEach(el => {
    if (el.dataset.bound) return; el.dataset.bound = '1';
    el.onclick = e => {
      e.preventDefault();
      const msg = messages.find(x => x.file_id === Number(el.dataset.chatFile)) ||
        { file_id: Number(el.dataset.chatFile), file_name: el.textContent.replace('📎 ', '').trim() };
      openViewer({ id: msg.file_id, filename: msg.file_name, stage: msg.file_stage || deal.stage,
        uploaded_by: msg.login, created_at: msg.created_at, size: msg.file_size });
    };
  });
}
function applyChatReceiptUpdates(updates) {
  for (const receipt of updates || []) {
    const el = document.querySelector(`[data-message-receipt="${receipt.id}"]`);
    if (!el) continue;
    const view = chatReceiptMarkup(receipt);
    el.textContent = view.symbol;
    el.title = view.title;
    el.setAttribute('aria-label', view.title);
    el.className = `chat-receipt ${view.state}`;
  }
}
async function markChatRead(active = chatState) {
  if (!active || active.reading || !active.lastId || chatState !== active) return;
  active.reading = true;
  try {
    await api(`/api/deals/${active.dealId}/read`, {
      method: 'POST', body: { last_read_message_id: active.lastId }
    });
    const sd = S.deals.find(x => x.id === active.dealId);
    if (sd) sd.unread = 0;
    updateChatsBadge();
    if (tab === 'chats') refreshChatsList();
  } catch { /* повторная отметка произойдёт при следующем скролле/опросе */ }
  finally { if (chatState === active) active.reading = false; }
}
async function pollChat(deal, first = false) {
  if (!chatState || chatState.dealId !== deal.id || chatState.polling) return;
  const activeChat = chatState;
  const box = $('#chat-messages');
  if (!box) return;
  const stick = first || chatNearBottom(box);
  activeChat.polling = true;
  try {
    const r = await api(`/api/deals/${deal.id}/messages?after=${activeChat.lastId}`);
    if (chatState !== activeChat) return;
    if (r.messages.length) {
      appendChatMessages(r.messages, deal);
      if (stick) {
        scrollChatBottom();
        await markChatRead(activeChat);
      }
    } else if (first) {
      box.innerHTML = '<div class="muted" style="padding:12px">Пока пусто. Напишите первое сообщение команде по этому объекту.</div>';
    }
    applyChatReceiptUpdates(r.receipt_updates);
    if (first) activeChat.loaded = true;
    if (JSON.stringify(r.participants) !== JSON.stringify(activeChat.participants)) {
      activeChat.participants = r.participants; renderParticipants(deal); renderAddParticipant(deal);
    }
  } catch (e) { /* опрос не должен мешать работе */ }
  finally { if (chatState === activeChat) activeChat.polling = false; }
}
function initChat(dealId, deal, participants, canChat, canManage) {
  chatState = { dealId, lastId: 0, lastDate: '', participants, canManage };
  renderParticipants(deal);
  renderAddParticipant(deal);
  const messagesBox = $('#chat-messages');
  if (messagesBox) messagesBox.onscroll = () => {
    if (chatNearBottom(messagesBox)) markChatRead(chatState);
  };
  const peopleBtn = $('#chat-people-btn');
  if (peopleBtn) peopleBtn.onclick = () => {
    const panel = $('#chat-people');
    if (panel) panel.hidden = !panel.hidden;
    peopleBtn.classList.toggle('active', panel && !panel.hidden);
  };
  if (!canChat) return;
  const send = async () => {
    const ta = $('#chat-text');
    const text = ta.value.trim();
    if (!text) return;
    ta.value = '';
    try {
      await api(`/api/deals/${dealId}/messages`, { method: 'POST', body: { text } });
      await pollChat(deal);
      scrollChatBottom();
    } catch (e) { alert(e.message); ta.value = text; }
  };
  $('#chat-send').onclick = send;
  $('#chat-text').onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };
  $('#chat-file').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return alert('Файл больше 10 МБ');
    try {
      const data_base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1]);
        r.onerror = reject; r.readAsDataURL(file);
      });
      await api(`/api/deals/${dealId}/messages`, { method: 'POST',
        body: { text: $('#chat-text').value.trim(), file: { filename: file.name, mime: file.type, data_base64 } } });
      $('#chat-text').value = '';
      S = await api('/api/state');
      await pollChat(deal);
      scrollChatBottom();
    } catch (err) { alert(err.message); }
  };
  pollChat(deal, true);
  stopChatPolling();
  chatTimer = setInterval(() => pollChat(deal), 5000);
}

/* ---------- просмотр документов внутри CRM ---------- */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    if (src === 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js') {
      s.integrity = 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT';
      s.crossOrigin = 'anonymous';
    }
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}
/* .docx — ZIP с word/document.xml; распаковка как в генераторе КП, без библиотек */
async function unzipEntry(buf, wantName) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--)
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('нет ZIP-каталога');
  const count = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true), compSize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true), extraLen = dv.getUint16(off + 30, true),
      commentLen = dv.getUint16(off + 32, true), localOff = dv.getUint32(off + 42, true);
    const name = dec.decode(u8.subarray(off + 46, off + 46 + nameLen));
    if (name === wantName) {
      const lName = dv.getUint16(localOff + 26, true), lExtra = dv.getUint16(localOff + 28, true);
      const start = localOff + 30 + lName + lExtra;
      const data = u8.subarray(start, start + compSize);
      if (method === 0) return data.slice().buffer;
      if (method === 8) {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(stream).arrayBuffer();
      }
      throw new Error('неподдерживаемое сжатие');
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('нет word/document.xml');
}
function docxXmlText(fragment) {
  return fragment.replace(/<w:tab[^>]*\/>/g, ' ').replace(/<w:br[^>]*\/>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
async function docxPreviewHtml(buf) {
  const xml = new TextDecoder('utf-8').decode(await unzipEntry(buf, 'word/document.xml'));
  const paras = [];
  const re = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g; let m;
  while ((m = re.exec(xml)) !== null) { const t = docxXmlText(m[0]); if (t) paras.push(t); }
  const tables = [];
  const tblRe = /<w:tbl>[\s\S]*?<\/w:tbl>/g;
  while ((m = tblRe.exec(xml)) !== null) {
    const rows = [];
    const rowRe = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g; let rm;
    while ((rm = rowRe.exec(m[0])) !== null) {
      const cells = [];
      const cellRe = /<w:tc>[\s\S]*?<\/w:tc>/g; let cm;
      while ((cm = cellRe.exec(rm[0])) !== null) cells.push(docxXmlText(cm[0]));
      if (cells.length) rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  if (!paras.length && !tables.length) throw new Error('пустой документ');
  return paras.map(t => `<p>${esc(t)}</p>`).join('') +
    tables.map(rows => `<table class="viewer-table">${rows.map(r =>
      `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`).join('');
}
/* ---------- поиск по открытому документу ---------- */
/* doc-search-pure:start — чистая логика, проверяется test/doc-search.js */
function foldSearch(s) { return String(s ?? '').toLowerCase().replace(/ё/g, 'е'); }
function findMatchesInText(text, query) {
  const q = foldSearch(String(query || '').trim());
  if (q.length < 2) return [];
  const hay = foldSearch(text), out = [];
  let i = hay.indexOf(q);
  while (i !== -1) { out.push({ start: i, end: i + q.length }); i = hay.indexOf(q, i + Math.max(1, q.length)); }
  return out;
}
function makeSnippet(text, start, end, radius = 75) {
  const s = String(text ?? '');
  let from = Math.max(0, start - radius), to = Math.min(s.length, end + radius);
  const nlBefore = s.lastIndexOf('\n', start - 1);
  if (nlBefore >= from) from = nlBefore + 1;
  const nlAfter = s.indexOf('\n', end);
  if (nlAfter !== -1 && nlAfter < to) to = nlAfter;
  const clean = x => x.replace(/\s+/g, ' ');
  return {
    before: (from > 0 ? '…' : '') + clean(s.slice(from, start)),
    hit: clean(s.slice(start, end)),
    after: clean(s.slice(end, to)) + (to < s.length ? '…' : ''),
  };
}
function searchBlocks(blocks, query) {
  const out = [];
  (blocks || []).forEach((b, bi) => {
    for (const m of findMatchesInText(b.text, query))
      out.push({ block: bi, label: b.label || '', start: m.start, end: m.end,
        snippet: makeSnippet(b.text, m.start, m.end) });
  });
  return out;
}
function htmlToText(html) {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/section|\/article)[^>]*>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' · ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
function pdfItemsToText(items) {
  let text = ''; const ranges = [];
  (items || []).forEach((it, idx) => {
    const str = String(it && it.str || '');
    if (!str) return;
    if (text && !/[\s]$/.test(text) && !/^[\s.,;:!?%)\]]/.test(str)) text += ' ';
    const start = text.length;
    text += str;
    ranges.push({ start, end: text.length, itemIndex: idx });
    if (it.hasEOL) text += '\n';
  });
  return { text, ranges };
}
/* doc-search-pure:end */

/* Скрипт, который внедряется в HTML-КП внутри iframe (sandbox без доступа к CRM):
   получает запрос поиском через postMessage, подсвечивает и прокручивает к совпадению. */
function kpSearchInjected() {
  function fold(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }
  function clear() {
    document.querySelectorAll('mark.crm-hit').forEach(m => {
      m.replaceWith(document.createTextNode(m.textContent));
    });
    document.body.normalize();
  }
  window.addEventListener('message', e => {
    const d = e.data || {};
    if (e.source !== parent || d.type !== 'crm-doc-search') return;
    clear();
    const q = fold(String(d.query || '').trim());
    if (q.length < 2) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName) || !n.nodeValue.trim())
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    const marks = [];
    for (const node of nodes) {
      const hay = fold(node.nodeValue), hits = [];
      let i = hay.indexOf(q);
      while (i !== -1) { hits.push([i, i + q.length]); i = hay.indexOf(q, i + q.length); }
      const local = [];
      for (let k = hits.length - 1; k >= 0; k--) {
        node.splitText(hits[k][1]);
        const hitNode = node.splitText(hits[k][0]);
        const mark = document.createElement('mark');
        mark.className = 'crm-hit';
        mark.style.cssText = 'background:#ffe08a;color:inherit;border-radius:2px;padding:0 1px';
        hitNode.replaceWith(mark); mark.appendChild(hitNode);
        local.unshift(mark);
      }
      marks.push(...local);
    }
    const active = marks[Math.min(Math.max(0, d.active || 0), marks.length - 1)];
    if (active) {
      active.style.background = '#ff9a3d';
      active.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
}

function initViewerSearch(root, body, ext) {
  const bar = root.querySelector('#viewer-search');
  const resultsEl = root.querySelector('#viewer-results');
  const noteEl = root.querySelector('#viewer-note');
  const dummy = { setDom() {}, setPdf() {}, setHtml() {}, unavailable() {}, hide() {} };
  if (!['pdf', 'html', 'txt', 'docx', 'xlsx', 'xls'].includes(ext)) {
    bar.remove(); resultsEl.remove(); noteEl.remove();
    return dummy;
  }
  const input = root.querySelector('#vs-input');
  const countEl = root.querySelector('#vs-count');
  const st = { mode: 'loading', matches: [], active: -1, query: '', listOpen: true,
    pdfPages: [], htmlFrame: null, htmlText: '', highlightedSpans: [] };

  const setNote = msg => { noteEl.hidden = !msg; noteEl.textContent = msg || ''; };
  function updateCount() {
    if (st.mode === 'loading') countEl.textContent = 'загружаю…';
    else if (st.query.trim().length === 1) countEl.textContent = 'минимум 2 символа';
    else if (!st.query.trim()) countEl.textContent = '';
    else if (!st.matches.length) countEl.textContent = 'не найдено';
    else countEl.textContent = `${st.active + 1} из ${st.matches.length}`;
  }
  function renderResults() {
    const show = st.listOpen && st.matches.length > 0;
    resultsEl.hidden = !show;
    root.querySelector('#vs-list').textContent = st.listOpen ? 'Фрагменты ▾' : 'Фрагменты ▸';
    if (!show) { resultsEl.innerHTML = ''; return; }
    const cap = 200;
    resultsEl.innerHTML = st.matches.slice(0, cap).map((m, i) =>
      `<button class="vs-result${i === st.active ? ' active' : ''}" data-i="${i}">${
        m.label ? `<span class="vs-label">${esc(m.label)}</span>` : ''
      }${esc(m.snippet.before)}<mark>${esc(m.snippet.hit)}</mark>${esc(m.snippet.after)}</button>`).join('') +
      (st.matches.length > cap ? `<div class="muted" style="padding:6px 10px">Показаны первые ${cap} фрагментов, листайте стрелками.</div>` : '');
    resultsEl.querySelectorAll('.vs-result').forEach(b =>
      b.onclick = () => gotoMatch(Number(b.dataset.i)));
    const act = resultsEl.querySelector('.vs-result.active');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }
  function clearDomMarks() {
    body.querySelectorAll('mark.doc-hit').forEach(m =>
      m.replaceWith(document.createTextNode(m.textContent)));
    body.normalize();
  }
  function highlightDom(query) {
    clearDomMarks();
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE)$/.test(p.tagName) || !n.nodeValue.trim())
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    const blocks = nodes.map(node => {
      const sheet = node.parentElement.closest('.viewer-sheet');
      const h = sheet && sheet.querySelector('h4');
      return { text: node.nodeValue, label: h ? h.textContent : '' };
    });
    const matches = searchBlocks(blocks, query);
    const byNode = new Map();
    matches.forEach(m => {
      if (!byNode.has(m.block)) byNode.set(m.block, []);
      byNode.get(m.block).push(m);
    });
    byNode.forEach((ms, bi) => {
      const node = nodes[bi];
      [...ms].sort((a, b) => b.start - a.start).forEach(m => {
        node.splitText(m.end);
        const hitNode = node.splitText(m.start);
        const mark = document.createElement('mark');
        mark.className = 'doc-hit';
        hitNode.replaceWith(mark); mark.appendChild(hitNode);
        m.el = mark;
      });
    });
    return matches;
  }
  function highlightPdf(query) {
    st.highlightedSpans.forEach(s => s.classList.remove('pdf-hit', 'pdf-hit-active'));
    st.highlightedSpans = [];
    const matches = searchBlocks(st.pdfPages.map(p => ({ label: p.label, text: p.text })), query);
    matches.forEach(m => {
      const page = st.pdfPages[m.block];
      m.spanEls = page.spans.filter(s => s.start < m.end && s.end > m.start).map(s => s.el);
      m.spanEls.forEach(el => { el.classList.add('pdf-hit'); st.highlightedSpans.push(el); });
      m.pageEl = page.el;
    });
    return matches;
  }
  function sendHtmlSearch() {
    if (st.htmlFrame && st.htmlFrame.contentWindow)
      st.htmlFrame.contentWindow.postMessage(
        { type: 'crm-doc-search', query: st.query, active: Math.max(0, st.active) }, '*');
  }
  function run() {
    st.query = input.value;
    if (st.mode === 'loading' || st.mode === 'unavailable') { updateCount(); return; }
    if (st.mode === 'dom') st.matches = highlightDom(st.query);
    else if (st.mode === 'pdf') st.matches = highlightPdf(st.query);
    else if (st.mode === 'html')
      st.matches = searchBlocks([{ label: '', text: st.htmlText }], st.query);
    st.active = st.matches.length ? 0 : -1;
    if (st.mode === 'html') sendHtmlSearch();
    updateCount(); renderResults();
    if (st.active >= 0) gotoMatch(0);
  }
  function gotoMatch(i, scroll = true) {
    if (!st.matches.length) return;
    st.active = ((i % st.matches.length) + st.matches.length) % st.matches.length;
    const m = st.matches[st.active];
    if (st.mode === 'dom') {
      body.querySelectorAll('mark.doc-hit.active').forEach(x => x.classList.remove('active'));
      if (m.el) {
        m.el.classList.add('active');
        if (scroll) m.el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      }
    } else if (st.mode === 'pdf') {
      st.highlightedSpans.forEach(s => s.classList.remove('pdf-hit-active'));
      (m.spanEls || []).forEach(el => el.classList.add('pdf-hit-active'));
      if (scroll) {
        const target = (m.spanEls && m.spanEls[0]) || m.pageEl;
        if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } else if (st.mode === 'html') sendHtmlSearch();
    updateCount(); renderResults();
  }
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 180); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (input.value !== st.query) run();
      else gotoMatch(st.active + (e.shiftKey ? -1 : 1));
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (input.value) { input.value = ''; run(); } else input.blur();
    }
  });
  root.querySelector('#vs-next').onclick = () => gotoMatch(st.active + 1);
  root.querySelector('#vs-prev').onclick = () => gotoMatch(st.active - 1);
  root.querySelector('#vs-clear').onclick = () => { input.value = ''; run(); input.focus(); };
  root.querySelector('#vs-list').onclick = () => { st.listOpen = !st.listOpen; renderResults(); };
  const onKey = e => {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
      e.preventDefault(); input.focus(); input.select();
    }
  };
  document.addEventListener('keydown', onKey);
  updateCount();
  const ready = mode => {
    st.mode = mode;
    input.disabled = false;
    if (input.value.trim().length >= 2) run(); else updateCount();
  };
  return {
    setDom() { ready('dom'); },
    setPdf(pages) {
      st.pdfPages = pages;
      const totalText = pages.reduce((a, p) => a + p.text.trim().length, 0);
      ready('pdf');
      if (totalText < 10) {
        st.matches = []; st.active = -1; renderResults();
        input.disabled = true;
        setNote('В этом PDF нет текста для поиска (похоже на скан) — листайте страницы или скачайте оригинал.');
        countEl.textContent = '';
      }
    },
    setHtml(frame, text) {
      st.htmlFrame = frame; st.htmlText = text;
      frame.addEventListener('load', sendHtmlSearch);
      ready('html');
    },
    unavailable(msg) {
      st.mode = 'unavailable';
      input.disabled = true;
      countEl.textContent = '';
      setNote(msg);
    },
    hide() { bar.remove(); resultsEl.remove(); noteEl.remove(); },
  };
}

async function renderPdfViewer(body, viewUrl, search) {
  /* PDF.js 6.x — ES module; worker также загружается локально с того же origin. */
  const pdfjsLib = await import('/vendor/pdf.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs';
  const r = await fetch(viewUrl);
  if (!r.ok) { const e = new Error('нет доступа'); e.access = true; throw e; }
  /* Defense in depth: отключаем eval даже в исправленной версии PDF.js. */
  const pdf = await pdfjsLib.getDocument({
    data: await r.arrayBuffer(), isEvalSupported: false
  }).promise;
  body.innerHTML = '<div class="pdf-pages"></div>';
  const wrap = body.querySelector('.pdf-pages');
  const targetWidth = Math.max(300, Math.min(920, (body.clientWidth || 860) - 28));
  const pages = [];
  const renderQueue = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      renderQueue.unobserve(en.target);
      const job = en.target._renderJob;
      if (job) job();
    });
  }, { root: body, rootMargin: '700px' });
  for (let num = 1; num <= pdf.numPages; num++) {
    const page = await pdf.getPage(num);
    const base = page.getViewport({ scale: 1 });
    const scale = targetWidth / base.width;
    const viewport = page.getViewport({ scale });
    const pageEl = document.createElement('div');
    pageEl.className = 'pdf-page';
    pageEl.style.width = viewport.width + 'px';
    pageEl.style.height = viewport.height + 'px';
    pageEl.innerHTML = `<div class="pdf-page-num">Страница ${num} из ${pdf.numPages}</div>`;
    const canvas = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = viewport.width + 'px';
    canvas.style.height = viewport.height + 'px';
    pageEl.appendChild(canvas);
    const textLayer = document.createElement('div');
    textLayer.className = 'pdf-text-layer';
    pageEl.appendChild(textLayer);
    wrap.appendChild(pageEl);
    const tc = await page.getTextContent();
    const { text, ranges } = pdfItemsToText(tc.items);
    const spans = ranges.map(range => {
      const item = tc.items[range.itemIndex];
      const span = document.createElement('span');
      span.textContent = item.str;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || 10;
      span.style.left = tx[4] + 'px';
      span.style.top = (tx[5] - fontHeight) + 'px';
      span.style.fontSize = fontHeight + 'px';
      span.style.fontFamily = item.fontName || 'sans-serif';
      textLayer.appendChild(span);
      return { el: span, start: range.start, end: range.end, item };
    });
    spans.forEach(s => {
      const w = s.el.offsetWidth, want = s.item.width * scale;
      if (w > 0 && want > 0) s.el.style.transform = `scaleX(${want / w})`;
    });
    pageEl._renderJob = () => {
      page.render({ canvasContext: canvas.getContext('2d'),
        viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null })
        .promise.catch(() => {});
    };
    renderQueue.observe(pageEl);
    pages.push({ label: `Стр. ${num}`, text, el: pageEl, spans });
  }
  search.setPdf(pages);
}

async function renderHtmlViewer(body, viewUrl, search) {
  const r = await fetch(viewUrl);
  if (!r.ok) throw new Error('нет доступа');
  const html = await r.text();
  const nonceAttr = CSP_NONCE ? ` nonce="${CSP_NONCE}"` : '';
  const injected = `<script${nonceAttr}>(${kpSearchInjected.toString()})();<\/script>`;
  let withSearch = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, injected + '</body>') : html + injected;
  if (!/<base[\s>]/i.test(withSearch))
    withSearch = withSearch.replace(/<head([^>]*)>/i,
      `<head$1><base href="${location.origin}/">`);
  body.innerHTML = '';
  const frame = document.createElement('iframe');
  frame.className = 'viewer-frame';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = 'Коммерческое предложение';
  frame.srcdoc = withSearch;
  body.appendChild(frame);
  search.setHtml(frame, htmlToText(html));
}

function closeViewer(immediate = false) {
  const v = $('#viewer-root');
  if (!v) return;
  const back = v.querySelector('.viewer-back');
  if (immediate || animMode === 'off' || !back || back.classList.contains('closing')) { v.remove(); return; }
  back.classList.add('closing');
  /* fallback-таймер вместо animationend: окно уберётся в любом случае */
  setTimeout(() => v.remove(), animDur() + 60);
}
async function openViewer(f) {
  closeViewer(true);
  const ext = (f.filename.split('.').pop() || '').toLowerCase();
  const root = document.createElement('div');
  root.id = 'viewer-root';
  root.innerHTML = `<div class="viewer-back">
    <div class="viewer glass">
      <div class="viewer-head">
        <div class="viewer-head-main"><b class="viewer-title" title="${esc(f.filename)}">${esc(f.filename)}</b>
          <div class="viewer-meta muted">Стадия: ${STAGE_LABELS[f.stage] || esc(f.stage || '—')} · загрузил ${esc(f.uploaded_by || '—')}${f.created_at ? ' · ' + new Date(f.created_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }) : ''}${f.size ? ' · ' + Math.max(1, Math.round(f.size / 1024)) + ' КБ' : ''}</div></div>
        <div class="viewer-actions">
          <span id="viewer-zoom"></span>
          <a href="/api/files/${f.id}" download><button class="primary small">⬇ Скачать оригинал</button></a>
          <button class="small" id="viewer-close">Закрыть ✕</button>
        </div>
      </div>
      <div class="viewer-search" id="viewer-search">
        <input id="vs-input" type="search" autocomplete="off"
          placeholder="🔎 Найти в документе: например, аванс">
        <span class="vs-count muted" id="vs-count"></span>
        <button class="small" id="vs-prev" title="Предыдущее совпадение">↑</button>
        <button class="small" id="vs-next" title="Следующее совпадение (Enter)">↓</button>
        <button class="small" id="vs-list">Фрагменты ▾</button>
        <button class="small" id="vs-clear" title="Очистить поиск">✕</button>
      </div>
      <div class="viewer-note" id="viewer-note" hidden></div>
      <div class="viewer-results" id="viewer-results" hidden></div>
      <div class="viewer-body" id="viewer-body"><div class="muted" style="padding:18px">Открываю документ…</div></div>
    </div></div>`;
  document.body.appendChild(root);
  $('#viewer-close').onclick = closeViewer;
  root.querySelector('.viewer-back').onclick = e => { if (e.target.classList.contains('viewer-back')) closeViewer(); };
  const body = $('#viewer-body');
  const search = initViewerSearch(root, body, ext);
  const viewUrl = `/api/files/${f.id}/view`;
  const fallback = msg => { body.innerHTML = `<div style="padding:22px;text-align:center">
    <p>${esc(msg)}</p><a href="/api/files/${f.id}" download><button class="primary">⬇ Скачать оригинал (${esc(ext.toUpperCase())})</button></a></div>`; };
  try {
    if (ext === 'pdf') {
      try {
        await renderPdfViewer(body, viewUrl, search);
      } catch (e) {
        if (e.access) throw e;
        body.innerHTML = `<iframe class="viewer-frame" src="${viewUrl}" title="${esc(f.filename)}"></iframe>`;
        search.unavailable('Поиск по этому PDF недоступен (не загрузилась библиотека чтения PDF) — документ открыт обычным просмотром, для поиска скачайте оригинал.');
      }
    } else if (ext === 'html') {
      await renderHtmlViewer(body, viewUrl, search);
    } else if (['jpg', 'jpeg', 'png'].includes(ext)) {
      body.innerHTML = `<div class="viewer-img-wrap"><img id="viewer-img" src="${viewUrl}" alt="${esc(f.filename)}"></div>`;
      let zoom = 1;
      const apply = () => { const img = $('#viewer-img'); if (img) img.style.transform = `scale(${zoom})`; };
      $('#viewer-zoom').innerHTML = '<button class="small" id="vz-out">−</button> <button class="small" id="vz-in">+</button>';
      $('#vz-in').onclick = () => { zoom = Math.min(4, zoom * 1.3); apply(); };
      $('#vz-out').onclick = () => { zoom = Math.max(0.3, zoom / 1.3); apply(); };
      $('#viewer-img').onclick = () => { zoom = zoom > 1 ? 1 : 2; apply(); };
    } else if (ext === 'txt') {
      const r = await fetch(viewUrl);
      if (!r.ok) throw new Error('нет доступа');
      body.innerHTML = `<pre class="viewer-text">${esc(await r.text())}</pre>`;
      search.setDom();
    } else if (ext === 'docx') {
      const r = await fetch(viewUrl);
      if (!r.ok) throw new Error('нет доступа');
      body.innerHTML = `<div class="viewer-doc">${await docxPreviewHtml(await r.arrayBuffer())}</div>`;
      search.setDom();
    } else if (ext === 'xlsx' || ext === 'xls') {
      await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
      const r = await fetch(viewUrl);
      if (!r.ok) throw new Error('нет доступа');
      const wb = XLSX.read(await r.arrayBuffer(), { type: 'array' });
      body.innerHTML = wb.SheetNames.map(name => {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
        const table = `<table><tbody>${rows.map(row =>
          `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        return `<div class="viewer-sheet"><h4>${esc(name)}</h4><div class="viewer-sheet-scroll">${table}</div></div>`;
      }).join('');
      search.setDom();
    } else {
      fallback(`Предпросмотр для .${ext} недоступен в CRM — скачайте оригинал, он откроется в своей программе.`);
    }
  } catch (e) {
    search.hide();
    fallback('Не удалось показать документ внутри CRM (' + e.message + '). Скачайте оригинал.');
  }
}
/* Esc закрывает верхнее окно: сначала просмотрщик документа, затем
   модалку, затем панель участников чата. Поиск в просмотрщике перехватывает
   Esc раньше (stopPropagation), когда фокус в поле поиска. */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#viewer-root')) { closeViewer(); return; }
  if ($('.modal-back')) { closeModal(); return; }
  const panel = $('#chat-people');
  if (panel && !panel.hidden) {
    panel.hidden = true;
    const btn = $('#chat-people-btn');
    if (btn) btn.classList.remove('active');
  }
});
