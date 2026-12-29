'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const app = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const styles = fs.readFileSync(require.resolve('../public/styles.css'), 'utf8');
const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');

assert.match(app, /done:'Сдан заказчику'/, 'стадия завершённого объекта называется «Сдан заказчику» в интерфейсе');
assert.match(server, /done:'Сдан заказчику'/, 'сервер возвращает корректное название стадии завершения объекта');
assert.match(app, /конверсия в сдачу объектов/, 'аналитика использует нейтральное название сдачи объектов');
assert.doesNotMatch(app + server, /Сдан в МЧС|конверсия в сдачу МЧС/, 'устаревшая формулировка о сдаче МЧС удалена из CRM');
assert.match(server, /const SERVICES = \['Проектирование','Монтаж','ТО','Аудит','Расчёт рисков и категорий','Документация для МЧС'\]/, 'СОУЭ не предлагается как отдельная услуга');
assert.match(server, /UPDATE deals SET service='Монтаж' WHERE service='СОУЭ'/, 'старые объекты с услугой СОУЭ переводятся в монтаж');
assert.match(server, /UPDATE leads SET service='Монтаж' WHERE service='СОУЭ'/, 'старые продажи с услугой СОУЭ переводятся в монтаж');

// Commercial proposal generator must have a real file-import handler wired to both picker and drag/drop.
const kpGenerator = fs.readFileSync(require.resolve('../public/kp-generator.html'), 'utf8');
assert.match(kpGenerator, /async function handleFile\(file\)/,
  'генератор КП содержит обработчик загрузки сметы');
assert.match(kpGenerator, /fileInput\.onchange=\(\)=>handleFile\(fileInput\.files\[0\]\)/,
  'выбор файла запускает импорт сметы');
assert.match(kpGenerator, /drop\.addEventListener\('drop',[\s\S]{0,100}handleFile\(e\.dataTransfer\.files\[0\]\)/,
  'перетаскивание файла запускает импорт сметы');
assert.match(kpGenerator, /XLSX\.read\(buffer,\{type:'array'/,
  'Excel и CSV читаются через SheetJS');
assert.match(kpGenerator, /await parseDocx\(buffer\)/,
  'Word DOCX разбирается встроенным парсером');

// Excel client registry import regression checks.
assert.ok(server.includes("p === '/api/clients/import'"), 'импорт клиентской базы доступен отдельным API-маршрутом');
assert.ok(server.includes("user.role !== 'admin'"), 'импорт доступен только администратору');
assert.ok(server.includes("ALTER TABLE clients ADD COLUMN shared INTEGER NOT NULL DEFAULT 0"), 'импортированные клиенты помечаются как общая база');
assert.ok(server.includes("c.shared || c.created_by === user.login"), 'общие клиенты видны менеджерам');
assert.ok(server.includes('canUseClient(user,client)'), 'менеджеры могут создавать продажи по общим клиентам');
assert.ok(app.includes('id="import-clients"'), 'кнопка импорта доступна во вкладке клиентов');
assert.ok(fs.readFileSync(require.resolve('../public/index.html'),'utf8').includes('client-import.js'), 'модуль импорта подключён');
assert.ok(fs.readFileSync(require.resolve('../public/client-import.js'),'utf8').includes('X.read(await f.arrayBuffer()'), 'Excel разбирается локально в браузере');
assert.ok(fs.readFileSync(require.resolve('../public/client-import.js'),'utf8').includes("api('/api/clients/import'"), 'результат импорта отправляется в API');
// Header layout must use explicit semantic groups, not fragile child positions.
assert.match(app, /class="brand-lockup"[\s\S]{0,500}class="brand-copy"/,
  'логотип и название собраны в отдельный бренд-блок');
assert.match(app, /<button type="button" class="user-chip" id="profile-btn"/,
  'профиль использует нативную кнопку');
assert.match(app, /class="top-meta"[\s\S]{0,500}id="profile-btn"/,
  'профиль пользователя отделён от управляющих кнопок');
assert.match(app, /class="top-actions"[\s\S]{0,500}id="push-ui"[\s\S]{0,200}id="logout"/,
  'анимация, уведомления и выход сгруппированы без наложения');
assert.match(app, /type="checkbox" role="switch" data-anim-toggle/,
  'переключатель анимации — доступный on/off switch');
assert.match(app, /input\.onchange = \(\) => applyAnimMode\(input\.checked \? 'on' : 'off'\)/,
  'переключатель реально меняет режим анимации');
assert.match(styles, /html:not\(\[data-anim="on"\]\)[\s\S]{0,220}animation-duration:\.01ms!important/,
  'пользователь может вручную включить анимацию даже при системном reduced-motion');
assert.match(styles, /html\[data-anim="off"\][\s\S]{0,220}transition:none!important/,
  'выключение отключает CSS-анимации и переходы');
assert.match(app, /\['sales','Продажи'\][\s\S]{0,80}\['funnel','Объекты'\]/,
  'продажи и исполнение объектов разведены в навигации');
assert.match(app, /function viewSales\(\)[\s\S]{0,700}Воронка продаж/);
assert.match(app, /function leadCard\(id\)[\s\S]{0,3000}lead-convert/);
assert.ok(app.includes("api('/api/leads/'+id+'/convert'"), 'кнопка заключения сделки вызывает конвертацию продажи в объект');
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
assert.match(app, /document\.querySelectorAll\('\[data-deal\]'\)\.forEach\(b=>b\.onclick=\(\)=>dealCard\(Number\(b\.dataset\.deal\)\)\)/,
  'нажатие на карточку воронки объектов открывает объект');
const objectStart = app.indexOf('function viewFunnel() {');
const objectEnd = app.indexOf('let modalCloseTimer', objectStart);
const objectView = app.slice(objectStart, objectEnd);
assert.match(objectView, /const objectStages = S\.meta\.object_stages/,
  'исполнительная воронка строится только по договорным стадиям');
assert.match(objectView, /Старые заявки до договора/,
  'старые записи до договора не теряются, но отделены от новых объектов');
assert.match(objectView, /data-legacy-deal/,
  'старую заявку можно открыть из отдельного блока для просмотра');
assert.doesNotMatch(objectView, /data-stage-quick|data-drop-stage|draggable=/,
  'в объектной воронке нет двух параллельных способов менять стадию');
assert.doesNotMatch(app, /id="d-service"|data-c-service|data-c-edit=|data-c-del=|id="new-deal"/,
  'удалены дублирующие быстрые кнопки изменения услуги, клиента и создания объекта');
assert.ok(app.includes("!l.converted_deal_id&&l.stage==='negotiation'?\`<div class=\"grid2\""),
  'сумма подписанного договора показывается только на этапе переговоров');
assert.match(app, /id="lead-event-add"/, 'в истории продажи можно фиксировать звонки, встречи и комментарии');
assert.match(app, /id="cc-new-sale"/, 'новая продажа создаётся из единой карточки клиента');
assert.match(app, /id="cc-new-object"/, 'создание объекта доступно прямо из карточки клиента');
assert.match(app, /\$\('#cc-new-object'\)\.onclick=\(\)=>dealForm\(\{client_id:c\.id,stage:'contract',contract_date:localDateKey\(\)/, 'новый объект автоматически привязывается к клиенту и открывается на стадии договора с датой по московскому календарю');
assert.match(app, /if \(created && created\.id\) await dealCard\(Number\(created\.id\)\)/, 'после сохранения новый объект сразу открывается');
assert.match(app, /id="cc-edit"/, 'редактирование клиента доступно в его карточке');
assert.match(app, /id="cc-delete"/, 'удаление клиента доступно в его карточке');
assert.doesNotMatch(app, /dealLayout\?\.querySelectorAll\('\[data-dealtab\]'\)/,
  'обработчики вкладок не ищутся внутри .deal-layout');


assert.match(app, /\['supply','Снабжение'\]/, 'вкладка снабжения остаётся доступна в карточке объекта');
assert.match(app, /<section data-pane="supply"/, 'панель снабжения доступна для всех типов объектов');
assert.doesNotMatch(app, /isInstallationService|hasSupply/,
  'интерфейс не скрывает снабжение по типу услуги');
assert.doesNotMatch(server, /isInstallationService/,
  'сервер не ограничивает сметы, закупки и снабжение только монтажом');
assert.match(server, /const budgetTotal = budgetItems\.reduce/,
  'плановая смета учитывается без нового ограничения по услуге');
assert.match(server, /const paidRequests = db\.prepare/,
  'фактические оплаченные закупки учитываются для всех объектов');
assert.match(server, /\.filter\(d => canAccessDeal\(user, d\)\)/,
  'общий реестр снабжения сохраняет фильтр доступа к объекту');
assert.match(server, /\.filter\(d => canSeeAttentionDeal\(user, d\)\)/,
  'сигналы снабжения сохраняют фильтр доступа к объекту');
assert.match(styles, /Unified native header \(single source of truth\)/,
  'единая финальная сетка шапки переопределяет устаревшие стили');
assert.doesNotMatch(styles, /header\.top #push-ui\{grid-column:2;grid-row:2|header\.top #logout\{grid-column:3;grid-row:2/,
  'устаревшие мобильные grid-координаты не конфликтуют с новой сеткой шапки');
assert.match(styles, /header\.top \.top-actions:has\(#push-ui:empty\)/,
  'шапка не оставляет пустую колонку, если пуш-уведомления недоступны');
assert.doesNotMatch(styles, /CRM header: aligned desktop and mobile layout|Native, compact CRM header/,
  'устаревшие конкурирующие наборы правил шапки удалены');
assert.match(styles, /#view \.grid2,\.modal \.grid2\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/,
  'двухколоночные формы не растягивают поля из-за длинного содержимого');
assert.match(styles, /#view \.sales-kanban\{grid-template-columns:repeat\(8,minmax\(205px,1fr/,
  'колонки воронки продаж имеют одинаковую минимальную ширину');
assert.match(styles, /#view \.object-kanban\{grid-template-columns:repeat\(4,minmax\(205px,1fr/,
  'колонки воронки объектов имеют одинаковую минимальную ширину');
assert.match(styles, /@media\(max-width:900px\)[\s\S]{0,180}#view \.kanban\{display:block;overflow:visible\}/,
  'на мобильных устройствах канбан показывает выбранную колонку без сдвига остальных блоков');
assert.match(styles, /@media\(max-width:760px\)[\s\S]{0,180}#view \.grid2,#view \.grid3,#view \.form-grid,\.modal \.grid2,\.modal \.grid3\{/,
  'формы переходят в одну колонку на узком экране');


assert.match(app, /class="row client-row" data-c-open=/,
  'тестируется фактическая разметка клиента: кликабельная строка-кнопка');
assert.match(app, /class="client-main"/, 'основные данные клиента имеют отдельный контейнер');
assert.match(app, /class="client-counts"/, 'счётчики клиента имеют отдельный контейнер');
assert.match(app, /class="client-open"/, 'ссылка открытия карточки клиента имеет отдельный элемент');
assert.match(app, /radar\.map\(r =>[\s\S]{0,450}class="row"/,
  'радар сроков использует адаптивные строки аналитики');
assert.match(styles, /#view \.j-signal\{[\s\S]{0,180}overflow-wrap:anywhere/,
  'длинные сигналы аналитики переносятся внутри панели');
assert.match(styles, /#view \.j-panel \.row > span,[\s\S]{0,220}overflow-wrap:anywhere/,
  'длинные названия объектов в радаре переносятся без обрезания');
assert.match(styles, /#view \.j-bar-row > \*\{[\s\S]{0,120}overflow-wrap:anywhere/,
  'подписи услуг не выталкивают диаграмму за границы панели');

assert.match(styles, /#view \.clients-list > \.client-row\{/,
  'разметка строк ограничена только списком клиентов');
assert.match(styles, /#view \.clients-list \.client-main/,
  'переносы текста ограничены только карточками клиентов');
assert.match(styles, /#view \.clients-tools #c-q\{/,
  'стили поиска ограничены панелью клиентов');
assert.doesNotMatch(styles, /#view > \.list\.glass\s*\{|#view > \.toolbar\s*\{/,
  'нет общих правил, меняющих списки и панели инструментов на всех вкладках');
assert.doesNotMatch(styles, /#view > \.list\.glass > \.client-row|#view > \.toolbar #c-q/,
  'нет старых широких селекторов клиентов, затрагивающих соседние вкладки');
assert.doesNotMatch(styles, /#view > \.list\.glass > \.row > div:first-child|#view > \.list\.glass > \.row > button/,
  'нет CSS-селекторов, которые обращаются к отсутствующим div/button внутри client-row');

const animStart = app.indexOf('function formatAnimatedNumber(');
const animEnd = app.indexOf('\nfunction animSwitchHtml()', animStart);
assert.notEqual(animStart, -1, 'форматирование анимируемых значений выделено в функцию');
assert.ok(animEnd > animStart, 'блок управления анимацией имеет ожидаемую границу');
const animSource = app.slice(animStart, animEnd);
let storedMode = null, removedHighlight = false;
const animatedNumber = {
  dataset: { animNum: '1250', animFmt: 'money', animToken: '2' },
  textContent: '1 000 ₽',
  classList: { remove(name) { if (name === 'num-changed') removedHighlight = true; } }
};
const switchInput = { checked: true, attrs: {}, setAttribute(k,v) { this.attrs[k] = v; } };
const animSandbox = {
  ANIM_KEY: 'luch-anim-mode', animMode: 'on',
  money: n => `money:${n}`,
  localStorage: { setItem(_key,value) { storedMode = value; } },
  document: {
    documentElement: { dataset: {} },
    querySelector(selector) { assert.equal(selector,'[data-anim-toggle]'); return switchInput; },
    querySelectorAll(selector) { assert.equal(selector,'[data-anim-key]'); return [animatedNumber]; }
  }
};
vm.runInNewContext(animSource + '\nglobalThis.setAnimMode = applyAnimMode;', animSandbox);
animSandbox.setAnimMode('off');
assert.equal(animSandbox.document.documentElement.dataset.anim,'off');
assert.equal(switchInput.checked,false);
assert.equal(switchInput.attrs['aria-checked'],'false');
assert.equal(storedMode,'off');
assert.equal(animatedNumber.textContent,'money:1250');
assert.equal(animatedNumber.dataset.animToken,'3');
assert.equal(removedHighlight,true,'при выключении анимации сбрасывается подсветка чисел и отменяется текущий кадр');
animSandbox.setAnimMode('on');
assert.equal(animSandbox.document.documentElement.dataset.anim,'on');
assert.equal(switchInput.checked,true);
assert.equal(storedMode,'on');

console.log('UI REGRESSION TEST PASSED (click simulation)');


/* Clients page controls stay compact and do not inherit generic mobile toolbar stretching. */
assert.match(app, /class="clients-page"[\s\S]{0,500}class="toolbar clients-tools"/,
  'страница клиентов использует собственную компактную панель поиска');
assert.match(app, /id="c-q" type="search" aria-label="Поиск клиентов"/,
  'поиск клиентов имеет семантический тип и доступное имя');
assert.match(styles, /#view \.clients-tools #c-q\{[\s\S]{0,260}height:40px;min-height:40px/ ,
  'поле поиска клиентов имеет обычную фиксированную высоту');
assert.match(styles, /@media\(max-width:560px\)[\s\S]*?#view \.toolbar\.clients-tools>\*\{flex:0 1 420px/,
  'поиск не растягивается правилами общего мобильного тулбара');
assert.match(styles, /#view \.clients-list \.client-counts>span\{[\s\S]{0,240}border-radius:5px/,
  'счётчики клиентов оформлены компактными метками');


/* iPhone viewport: real page structures, readable cards and usable tap targets. */
assert.match(app, /class="objects-page"[\s\S]{0,700}class="objects-filters"/,
  'объекты имеют отдельную семантическую страницу и собственный блок фильтров');
assert.ok(app.includes('object-stage-nav') && app.includes('data-mstage='),
  'этапы объектов представлены отдельными доступными кнопками');
assert.match(app, /class="object-card-top"[\s\S]{0,350}class="object-card-badges"/,
  'карточка объекта разделяет заголовок и статусы на независимые строки');
assert.match(app, /class="object-card-finance"[\s\S]{0,300}class="object-card-next"/,
  'сумма и следующий шаг имеют отдельные читаемые зоны');
assert.match(app, /<button type="button" class="card glass object-card[\s\S]{0,250}data-deal=/,
  'вся карточка объекта остаётся нативной кликабельной кнопкой');
assert.match(styles, /#view \.object-stage-nav\s*\{[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/,
  'этапы объектов собраны в предсказуемую сетку на широком экране');
assert.match(styles, /@media\(max-width:760px\)[\s\S]*?#view \.object-stage-nav\s*\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
  'на мобильном этапе переключаются сеткой 2×2 без обрезания');
assert.match(styles, /#view \.object-kanban>\.col\.mobile-active\s*\{display:flex/,
  'на телефоне видна только активная колонка объектов');
assert.match(styles, /#view \.object-card\s*\{[\s\S]*?width:100%;[\s\S]*?overflow-wrap:anywhere/s,
  'карточка объекта ограничена шириной контейнера и переносит длинный текст');
assert.match(app, /class="client-contact"/,
  'контактные данные клиента имеют отдельную область');
assert.match(app, /<button type="button" class="row client-row" data-c-open=/,
  'строка клиента остаётся одной нативной кликабельной кнопкой');
assert.match(styles, /#view \.clients-list>\.client-row\s*\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) auto auto/s,
  'строка клиента на широком экране использует выровненную сетку');
assert.match(styles, /@media\(max-width:760px\)[\s\S]*?#view \.clients-list>\.client-row\s*\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)/s,
  'на мобильном данные клиента, счётчики и действие складываются вертикально');
assert.match(styles, /#view \.clients-tools #c-q\s*\{[\s\S]*?width:100%;[\s\S]*?max-width:100%;[\s\S]*?min-width:0/s,
  'поиск клиентов занимает доступную ширину без горизонтального переполнения');
assert.match(styles, /#view \.object-stage-button\s*\{[\s\S]*?min-height:42px/,
  'кнопки этапов объектов имеют достаточную высоту для нажатия');
assert.match(styles, /#view \.clients-add\s*\{[\s\S]*?min-height:42px/,
  'кнопка добавления клиента имеет достаточную высоту для нажатия');


/* Client detail: contact fields and related cards must use a dedicated responsive layout. */
assert.match(app, /function clientCard\(c\)[\s\S]{0,1800}class="client-card-info"/,
  'карточка клиента разделяет контактные поля на отдельные элементы');
assert.match(app, /class="client-card-related" data-client-lead=/,
  'строки продаж в карточке клиента используют собственную разметку');
assert.match(app, /class="client-card-related" data-client-deal=/,
  'строки объектов в карточке клиента используют собственную разметку');
assert.match(styles, /\.modal\.client-modal\s*\{[^}]*max-width:100%/,
  'модальное окно клиента ограничено шириной экрана');
assert.match(styles, /\.client-card-info\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
  'контактные поля клиента выровнены в предсказуемую сетку');
assert.match(styles, /@media\(max-width:760px\)[\s\S]*?\.client-card-info\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/,
  'на мобильном контактные поля складываются в одну колонку');
assert.match(styles, /\.client-card-related\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) auto/,
  'строки продаж и объектов выравнивают описание и сумму');
assert.match(styles, /@media\(max-width:760px\)[\s\S]*?\.client-card-related\s*\{grid-template-columns:minmax\(0,1fr\)/,
  'на мобильном сумма переносится под описание без горизонтального сдвига');


/* KP generator: file selection/drop must be wired and the manual build action must be present. */
const kp = fs.readFileSync(path.join(__dirname, '../public/kp-generator.html'), 'utf8');
assert.match(kp, /id="btnBuildKp"[^>]*>Собрать КП/,
  'генератор КП предоставляет явную кнопку сборки');
assert.match(kp, /fileInput\.addEventListener\('change'/,
  'выбранный файл передаётся в единый обработчик импорта');
assert.match(kp, /drop\.addEventListener\('drop',[\s\S]{0,300}handleFile\(file\)/,
  'перетаскивание файла передаёт файл в обработчик импорта');
assert.match(kp, /document\.addEventListener\(ev,e=>e\.preventDefault\(\)\)/,
  'браузер не перехватывает файл при сбросе за пределами зоны импорта');
assert.match(kp, /window\.__luchXlsxLoadError/,
  'ошибка загрузки SheetJS отображается пользователю');
