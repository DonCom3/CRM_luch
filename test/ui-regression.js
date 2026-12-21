'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

const app = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');

// The tab bar is a sibling of .deal-layout, not its descendant.
// Guard against wiring listeners on the wrong container again.
assert.match(app, /const dealTabs = \$\('\.deal-tabs'\);[\s\S]{0,180}dealTabs\?\.querySelectorAll\('\[data-dealtab\]'\)/,
  'карточка объекта назначает обработчики кнопкам из .deal-tabs');
assert.match(app, /dealTabs\.querySelectorAll\('\[data-dealtab\]'\)\.forEach\(x => x\.classList\.toggle\('active', x === b\)\)/,
  'переключение вкладки обновляет активную кнопку');
assert.match(app, /dealLayout\.dataset\.active = dealTab;[\s\S]{0,180}pane\.hidden = pane\.dataset\.pane !== dealTab/,
  'переключение вкладки показывает только соответствующие панели');
assert.match(app, /document\.querySelectorAll\('\[data-deal\]'\)\.forEach\(c => c\.onclick = \(\) => dealCard\(Number\(c\.dataset\.deal\)\)\)/,
  'нажатие на карточку воронки открывает объект');
assert.doesNotMatch(app, /const dealLayout = \$\('\.deal-layout'\);\s*dealLayout\?\.querySelectorAll\('\[data-dealtab\]'\)/,
  'обработчики вкладок не ищутся внутри .deal-layout');

console.log('UI REGRESSION TEST PASSED');
