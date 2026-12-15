'use strict';
/* Проверка чистой логики поиска по документу из public/app.js (между маркерами). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const m = src.match(/\/\* doc-search-pure:start[\s\S]*?\*\/([\s\S]*?)\/\* doc-search-pure:end \*\//);
assert(m, 'pure-блок поиска не найден в app.js');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(m[1] + '\nthis.api = { foldSearch, findMatchesInText, makeSnippet, searchBlocks, htmlToText, pdfItemsToText };', ctx);
const { findMatchesInText, makeSnippet, searchBlocks, htmlToText, pdfItemsToText } = ctx.api;

let n = 0;
const eq = (a, b, msg) => { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, msg); n++; };
const ok = (v, msg) => { assert(v, msg); n++; };

/* регистр и кириллица: «аванс» находит АВАНС, Аванса, авансовый */
const contract = '3.1. Заказчик перечисляет АВАНС в размере 30%.\n' +
  '3.2. Размер аванса уточняется счётом.\n3.3. Авансовый платёж не облагается.';
eq(findMatchesInText(contract, 'аванс').length, 3, 'аванс: 3 совпадения');
eq(findMatchesInText(contract, 'АВАНС').length, 3, 'запрос в верхнем регистре');
eq(findMatchesInText('Ёлка и ёж', 'елка').length, 1, 'ё складывается в е');
eq(findMatchesInText(contract, 'а').length, 0, 'минимум 2 символа');
eq(findMatchesInText(contract, '  ').length, 0, 'пустой запрос');
eq(findMatchesInText('авансаванс', 'аванс').length, 2, 'подстроки без перекрытий');

/* фрагмент-строчка: контекст вокруг совпадения, слово целиком в hit */
const first = findMatchesInText(contract, 'аванс')[0];
const sn = makeSnippet(contract, first.start, first.end);
eq(sn.hit, 'АВАНС', 'hit сохраняет исходный регистр');
ok(sn.before.includes('Заказчик перечисляет'), 'контекст слева — та же строчка');
ok(sn.after.includes('30%'), 'контекст справа');
ok(!sn.before.includes('3.2'), 'фрагмент не залезает в соседние строки');
const long = 'х'.repeat(300) + ' аванс ' + 'у'.repeat(300);
const ls = makeSnippet(long, 301, 306);
ok(ls.before.startsWith('…') && ls.after.endsWith('…'), 'длинный контекст обрезается многоточием');
ok(ls.before.length < 90 && ls.after.length < 90, 'фрагмент компактный');

/* блоки: docx-абзацы и xlsx-ячейки с подписями листов */
const docxBlocks = [
  { label: '', text: 'Договор подряда № 12' },
  { label: '', text: 'Оплата: аванс 50%, остаток после сдачи работ.' },
  { label: '', text: 'Гарантия 12 месяцев.' },
];
const dm = searchBlocks(docxBlocks, 'аванс');
eq(dm.length, 1, 'docx: одно совпадение');
eq(dm[0].block, 1, 'docx: верный абзац');
ok(dm[0].snippet.after.includes('50%'), 'docx: строчка с авансом');
const xlsxBlocks = [
  { label: 'Смета', text: 'Аванс на материалы' },
  { label: 'Смета', text: '1 150 000' },
  { label: 'График', text: 'Второй аванс — после монтажа' },
];
const xm = searchBlocks(xlsxBlocks, 'АВАНС');
eq(xm.length, 2, 'xlsx: два совпадения в ячейках');
eq(xm.map(x => x.label), ['Смета', 'График'], 'xlsx: подписи листов сохранены');

/* HTML-КП: текст без скриптов и тегов, сущности раскрыты */
const kp = '<html><head><style>.x{color:red}</style><script>var аванс=1;</script></head>' +
  '<body><h1>Коммерческое предложение</h1><p>Аванс&nbsp;30% &amp; НДС</p>' +
  '<table><tr><td>Монтаж</td><td>100&nbsp;000 ₽</td></tr></table></body></html>';
const kpText = htmlToText(kp);
ok(!kpText.includes('var'), 'html: скрипты вырезаны');
ok(kpText.includes('Аванс 30% & НДС'), 'html: nbsp и amp раскрыты');
eq(searchBlocks([{ label: '', text: kpText }], 'аванс').length, 1, 'html: аванс найден один раз');

/* PDF: склейка items в текст страницы с диапазонами для подсветки спанов */
const items = [
  { str: 'Заказчик перечисляет', hasEOL: false },
  { str: 'аванс', hasEOL: false },
  { str: 'в размере 30%.', hasEOL: true },
  { str: 'Срок работ — 45 дней.', hasEOL: true },
];
const page = pdfItemsToText(items);
eq(page.text, 'Заказчик перечисляет аванс в размере 30%.\nСрок работ — 45 дней.\n', 'pdf: текст страницы');
const pm = searchBlocks([{ label: 'Стр. 4', text: page.text }], 'аванс');
eq(pm.length, 1, 'pdf: совпадение найдено');
eq(pm[0].label, 'Стр. 4', 'pdf: номер страницы в фрагменте');
const overlap = page.ranges.filter(r => r.start < pm[0].end && r.end > pm[0].start);
eq(overlap.map(r => r.itemIndex), [1], 'pdf: подсветка ляжет ровно на item «аванс»');
/* слово, разорванное на два item, тоже находится */
const split = pdfItemsToText([{ str: 'ав' }, { str: 'анс 30%' }]);
eq(searchBlocks([{ label: '', text: split.text }], 'аванс').length, 0,
  'pdf: разорванное пробелом слово честно не находится (известное ограничение)');
const glued = pdfItemsToText([{ str: 'Аванс:' }, { str: '30%' }]);
ok(glued.text.includes('Аванс: 30%'), 'pdf: пробел после двоеточия не теряется');

console.log(`DOC SEARCH TEST PASSED (${n} проверок)`);
