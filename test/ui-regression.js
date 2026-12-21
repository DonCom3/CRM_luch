'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const app = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const styles = fs.readFileSync(require.resolve('../public/styles.css'), 'utf8');

// Header layout must use explicit semantic groups, not fragile child positions.
assert.match(app, /class="brand-lockup"[\s\S]{0,500}class="brand-copy"/,
  'логотип и название собраны в отдельный бренд-блок');
assert.match(app, /class="top-meta"[\s\S]{0,500}id="profile-btn"/,
  'профиль пользователя отделён от управляющих кнопок');
assert.match(app, /class="top-actions"[\s\S]{0,500}id="push-ui"[\s\S]{0,200}id="logout"/,
  'анимация, уведомления и выход сгруппированы без наложения');
assert.match(app, /data-anim-cycle/);
assert.match(styles, /@media\(max-width:760px\)[\s\S]{0,2200}header\.top \.top-actions/,
  'для мобильной ширины предусмотрена отдельная сетка управляющих кнопок');
assert.match(styles, /@media\(max-width:380px\)[\s\S]{0,600}header\.top \.top-actions #push-ui/,
  'на узком экране уведомления переносятся на отдельную строку');
assert.doesNotMatch(styles, /header\.top>div:nth-child\(2\)|header\.top #push-ui\{grid-column:2;grid-row:2\}/,
  'устранены хрупкие nth-child и конфликтующие старые позиции шапки');
const start = app.indexOf('function bindDealTabNavigation(');
assert.notEqual(start, -1, 'обработчик вкладок вынесен в отдельную тестируемую функцию');
const end = app.indexOf('\n}', start);
assert.notEqual(end, -1, 'функция обработчика имеет закрывающую границу');
const source = app.slice(start, end + 2);

let chatScrolls = 0;
const sandbox = { dealTab: 'object', scrollChatBottom: () => { chatScrolls++; } };
vm.runInNewContext(source + '\nglobalThis.bind = bindDealTabNavigation;', sandbox);

const buttons = ['object', 'chat', 'docs', 'supply'].map(name => ({
  dataset: { dealtab: name },
  active: false,
  classList: { toggle(_className, active) { this.owner.active = active; } }
}));
buttons.forEach(button => { button.classList.owner = button; });
const panes = ['object', 'chat', 'docs', 'supply'].map(name => ({
  dataset: { pane: name }, hidden: name !== 'object'
}));
const tabBar = { querySelectorAll(selector) {
  assert.equal(selector, '[data-dealtab]');
  return buttons;
} };
const layout = {
  dataset: { active: 'object' },
  querySelectorAll(selector) {
    assert.equal(selector, '[data-pane]');
    return panes;
  }
};

// Simulate real clicks and verify active tab + visible panel.
sandbox.bind(tabBar, layout);
assert.ok(buttons.every(button => typeof button.onclick === 'function'),
  'обработчик назначен каждой кнопке вкладки');
buttons.find(button => button.dataset.dealtab === 'supply').onclick();
assert.equal(sandbox.dealTab, 'supply');
assert.equal(layout.dataset.active, 'supply');
assert.equal(buttons.find(button => button.dataset.dealtab === 'supply').active, true);
assert.deepEqual(panes.map(pane => pane.hidden), [true, true, true, false],
  'после клика видна только панель выбранной вкладки');
buttons.find(button => button.dataset.dealtab === 'chat').onclick();
assert.equal(chatScrolls, 1, 'при открытии чата выполняется прокрутка к последним сообщениям');

// The tab bar is outside .deal-layout: preserve the correct DOM lookup.
assert.match(app, /bindDealTabNavigation\(dealTabs, dealLayout\)/,
  'карточка передаёт в обработчик отдельную панель вкладок и контейнер панелей');
assert.match(app, /const dealTabs = \$\('\.deal-tabs'\);/,
  'кнопки ищутся в .deal-tabs, а не внутри .deal-layout');
assert.match(app, /document\.querySelectorAll\('\[data-deal\]'\)\.forEach\(c => c\.onclick = \(\) => dealCard\(Number\(c\.dataset\.deal\)\)\)/,
  'нажатие на карточку воронки открывает объект');
assert.doesNotMatch(app, /dealLayout\?\.querySelectorAll\('\[data-dealtab\]'\)/,
  'обработчики вкладок не ищутся внутри .deal-layout');

console.log('UI REGRESSION TEST PASSED (click simulation)');
