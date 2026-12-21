'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const app = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const start = app.indexOf("const ANIM_KEY = 'luch-anim-mode';");
const end = app.indexOf('let renderedTab =', start);
assert.notEqual(start, -1);
assert.ok(end > start);
const source = app.slice(start, end);

const saved = new Map();
const input = { checked: true, attrs: {}, setAttribute(k,v){this.attrs[k]=v;} };
const root = { dataset: {} };
const frames = [];
const sandbox = {
  document: { documentElement: root, querySelector: () => input, querySelectorAll: () => [] },
  localStorage: { getItem: key => saved.get(key) || null, setItem: (key,value) => saved.set(key,value) },
  window: { matchMedia: () => ({ matches: false }) },
  money: value => String(Math.round(value)),
  performance: { now: () => 0 },
  requestAnimationFrame: callback => { frames.push(callback); },
  setTimeout: () => 1
};
vm.runInNewContext(source + '\nglobalThis.bindSwitch=bindAnimSwitch; globalThis.animate=animateNumbers;', sandbox);

assert.equal(root.dataset.anim, 'on', 'по умолчанию анимация включена, если ОС не просит уменьшить движение');
sandbox.bindSwitch();
input.checked = false;
input.onchange();
assert.equal(root.dataset.anim, 'off', 'переключатель выключает анимацию');
assert.equal(saved.get('luch-anim-mode'), 'off', 'выбор выключения сохраняется');
assert.equal(input.attrs['aria-checked'], 'false');

input.checked = true;
input.onchange();
assert.equal(root.dataset.anim, 'on', 'переключатель повторно включает анимацию');
assert.equal(saved.get('luch-anim-mode'), 'on', 'выбор включения сохраняется');

const element = {
  dataset: { animKey: 'counter', animNum: '10' },
  textContent: '',
  isConnected: true,
  classes: new Set(),
  classList: { add(name){element.classes.add(name);}, remove(name){element.classes.delete(name);} }
};
const scope = { querySelectorAll: selector => {
  assert.equal(selector, '[data-anim-key]');
  return [element];
} };
sandbox.animate(scope);
assert.equal(element.textContent, '10');
element.dataset.animNum = '20';
sandbox.animate(scope);
assert.equal(frames.length, 1, 'при включённой анимации изменение KPI запускает кадр');
input.checked = false;
input.onchange();
frames.shift()(1000);
assert.equal(element.textContent, '20', 'выключение останавливает уже запущенную анимацию и показывает итоговое значение');
assert.equal(element.classes.has('num-changed'), false);

const reducedInput = { checked:false, attrs:{}, setAttribute(k,v){this.attrs[k]=v;} };
const reducedRoot = { dataset:{} };
const reduced = {
  document:{documentElement:reducedRoot,querySelector:()=>reducedInput,querySelectorAll:()=>[]},
  localStorage:{getItem:()=>null,setItem:()=>{}},
  window:{matchMedia:()=>({matches:true})},
  money:value=>String(Math.round(value)),
  performance:{now:()=>0},requestAnimationFrame:()=>1,setTimeout:()=>1
};
vm.runInNewContext(`${source}
globalThis.bindSwitch=bindAnimSwitch;`, reduced);
assert.equal(reducedRoot.dataset.anim,'off','системная настройка reduced motion задаёт безопасный режим по умолчанию');
reduced.bindSwitch();reducedInput.checked=true;reducedInput.onchange();
assert.equal(reducedRoot.dataset.anim,'on','пользователь может явно включить анимацию поверх системной настройки');

console.log('ANIMATION TOGGLE REGRESSION TEST PASSED');
