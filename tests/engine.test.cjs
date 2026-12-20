// Запуск: node tests/engine.test.cjs
const assert = require('assert');
const E = require('../assets/engine.js');

let passed = 0;
function eq(actual, expected, name) {
  assert.deepStrictEqual(actual, expected, name + ' — отримано ' + JSON.stringify(actual));
  passed++;
}

// --- базові періоди ---
eq(E.periodDays({y:2010,m:3,d:15}, {y:2012,m:6,d:20}, true), 816, '15.03.2010–20.06.2012 = 2р 3м 6д');
eq(E.formatYMD(E.daysToYMD(816)), '2 роки 3 місяці 6 днів', 'формат 816 днів');

// повний місяць = 30 днів (включно)
eq(E.periodDays({y:2020,m:1,d:1}, {y:2020,m:1,d:31}, true), 30, 'січень 01–31 = 1 місяць');
eq(E.periodDays({y:2011,m:2,d:1}, {y:2011,m:2,d:28}, true), 30, 'лютий 01–28 = 1 місяць');
eq(E.periodDays({y:2011,m:2,d:1}, {y:2011,m:2,d:28}, false), 27, 'лютий без +1 дня: 27 днів');
eq(E.periodDays({y:2020,m:1,d:1}, {y:2020,m:1,d:1}, true), 1, 'один день = 1 день');
eq(E.periodDays({y:2020,m:1,d:1}, {y:2020,m:1,d:1}, false), 0, 'один день без +1 дня = 0');

// рік = 360 «стажевих» днів
eq(E.periodDays({y:2000,m:1,d:1}, {y:2000,m:12,d:31}, true), 360, '2000 рік = 1 рік');
eq(E.periodDays({y:2001,m:1,d:1}, {y:2001,m:12,d:31}, true), 360, 'не високосний 2001 = 1 рік');

// --- перекриття ---
const r1 = E.compute([
  { start: '2010-01-01', end: '2010-12-31', coef: 1 },
  { start: '2010-07-01', end: '2011-06-30', coef: 1 }
], { today: '2026-12-20', plusDay: true });
eq(r1.totalDays, 540, 'перекриття враховано один раз (залишок 01.01–30.06.2011 = 180)');
eq(r1.overlapIndexes, [1], 'позначено другий період як перекриття');

const r2 = E.compute([
  { start: '2010-01-01', end: '2010-12-31', coef: 1 },
  { start: '2010-03-01', end: '2010-06-30', coef: 1 }
], { today: '2026-12-20', plusDay: true });
eq(r2.totalDays, 360, 'повністю перекритий період не додається');
eq(r2.fullyCoveredIndexes, [1], 'повне перекриття позначено');

// --- до 2004 року ---
const r3 = E.compute([
  { start: '2000-01-01', end: '2005-12-31', coef: 1 }
], { today: '2026-12-20', plusDay: true, before2004: true });
eq(r3.totalDays, 2160, '2000–2005 = 6 років');
eq(r3.before2004.days, 1440, 'до 2004 = 4 роки');

// --- коефіцієнт ---
const r4 = E.compute([
  { start: '2020-01-01', end: '2020-12-31', coef: 1.5 }
], { today: '2026-12-20', plusDay: true });
eq(r4.totalDays, 540, 'коефіцієнт 1,5 × 360 = 540');

// --- «триває досі» ---
const r5 = E.compute([
  { start: '2025-12-20', ongoing: true, coef: 1 }
], { today: '2026-12-20', plusDay: true });
eq(r5.totalDays, 361, '20.12.2025–20.12.2026 = 1 рік 1 день (361 «стажевий» день)');

// --- помилки ---
const r6 = E.compute([
  { start: '2020-05-01', end: '2020-01-01', coef: 1 },
  { start: '', end: '', coef: 1 }
], { today: '2026-12-20', plusDay: true });
eq(r6.invalidIndexes, [0, 1], 'некоректні періоди позначено');

// --- пенсійні пороги 2026 ---
const r7 = E.compute([{ start: '1993-01-01', end: '2025-12-31', coef: 1 }], { today: '2026-12-20', plusDay: true });
eq(r7.pension.level, 60, '33 роки → рівень 60');

const r8 = E.compute([{ start: '2010-01-01', end: '2010-12-31', coef: 1 }], { today: '2026-12-20', plusDay: true });
eq(r8.pension.level, 0, '1 рік → жодного порогу');
eq(E.formatYMD(r8.pension.to60YMD), '32 роки', 'до 33 років не вистачає 32');

// плюралізація
eq(E.plural(1, 'рік', 'роки', 'років'), 'рік', 'plural 1');
eq(E.plural(2, 'рік', 'роки', 'років'), 'роки', 'plural 2');
eq(E.plural(5, 'рік', 'роки', 'років'), 'років', 'plural 5');
eq(E.plural(11, 'рік', 'роки', 'років'), 'років', 'plural 11');
eq(E.plural(21, 'рік', 'роки', 'років'), 'рік', 'plural 21');

console.log('OK: ' + passed + ' перевірок пройдено');
