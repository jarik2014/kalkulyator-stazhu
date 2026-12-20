/*
 * StazhEngine — розрахунок трудового (страхового) стажу за календарною методикою.
 * Працює і в браузері (window.StazhEngine), і в Node (module.exports) для тестів.
 *
 * Методика:
 *  - період враховується включно: день прийому і день звільнення входять у стаж;
 *  - календарно: повний місяць = 30 днів, повний рік = 12 місяців;
 *  - перекриття (одночасні періоди) враховується один раз — за більш раннім записом;
 *  - коефіцієнт (пільговий стаж) множить тривалість періоду.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StazhEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MS = 86400000;

  function pad(n) { return String(n).padStart(2, '0'); }

  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function toDate(ymd) { return new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d)); }
  function fromDate(dt) { return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; }
  function addDays(ymd, n) { return fromDate(new Date(toDate(ymd).getTime() + n * DAY_MS)); }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  function addMonths(ymd, n) {
    var t = ymd.y * 12 + (ymd.m - 1) + n;
    var y = Math.floor(t / 12), m = t % 12 + 1;
    return { y: y, m: m, d: Math.min(ymd.d, daysInMonth(y, m)) };
  }

  function compare(a, b) { return toDate(a).getTime() - toDate(b).getTime(); }

  // Різниця між a і b (a <= b) у повних місяцях + залишок днів (календарно).
  function calendarDiff(a, b) {
    var months = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.d < a.d) months--;
    var anchor = addMonths(a, months);
    var days = Math.round((toDate(b).getTime() - toDate(anchor).getTime()) / DAY_MS);
    return { months: months, days: days };
  }

  // Тривалість періоду [start..end] включно у «30-денних» днях.
  // plusDay=true — додає день звільнення (стандартна практика кадрового обліку).
  function periodDays(start, end, plusDay) {
    if (compare(start, end) > 0) return null;
    var b = plusDay === false ? end : addDays(end, 1);
    var diff = calendarDiff(start, b);
    return diff.months * 30 + diff.days;
  }

  function daysToYMD(totalDays) {
    var d = Math.round(totalDays);
    var y = Math.floor(d / 360);
    var rem = d % 360;
    return { y: y, m: Math.floor(rem / 30), d: rem % 30, days: d, months: Math.floor(d / 30) };
  }

  function normalizeRows(rows, today) {
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      var s = r.start, e = r.end;
      if (typeof s === 'string') s = parseISO(s);
      if (typeof e === 'string') e = parseISO(e);
      if (r.ongoing) e = today || null;
      if (!s || !e) out.push({ index: i, valid: false, error: 'missing', coef: 1 });
      else if (compare(s, e) > 0) out.push({ index: i, valid: false, error: 'order', coef: 1 });
      else out.push({
        index: i, valid: true, start: s, end: e,
        coef: (isFinite(r.coef) && r.coef > 0) ? r.coef : 1
      });
    }
    return out;
  }

  /**
   * @param {Array} rows — [{start:'YYYY-MM-DD', end:'YYYY-MM-DD', ongoing:false, coef:1}]
   * @param {{today?:string, plusDay?:boolean, before2004?:boolean}} opts
   */
  function compute(rows, opts) {
    opts = opts || {};
    var today = opts.today ? parseISO(opts.today) : null;
    var plusDay = opts.plusDay !== false;
    var norm = normalizeRows(rows || [], today);

    var valid = norm.filter(function (r) { return r.valid; });
    var invalid = norm.filter(function (r) { return !r.valid; }).map(function (r) { return r.index; });

    valid.sort(function (a, b) {
      var c = compare(a.start, b.start);
      return c !== 0 ? c : compare(a.end, b.end);
    });

    var total = 0, before2004 = 0, calendarDays = 0;
    var overlapIndexes = [], fullCovered = [];
    var coverEnd = null;
    var CUT = { y: 2003, m: 12, d: 31 };

    for (var i = 0; i < valid.length; i++) {
      var r = valid[i];
      var s = r.start, e = r.end;

      var overlapped = false;
      if (coverEnd !== null && compare(s, coverEnd) <= 0) {
        overlapped = true;
        var ns = addDays(coverEnd, 1);
        if (compare(ns, e) > 0) {
          fullCovered.push(r.index);
          continue;
        }
        s = ns;
      }

      if (coverEnd === null || compare(e, coverEnd) > 0) coverEnd = e;

      var pd = periodDays(s, e, plusDay);
      if (pd === null) continue;

      total += pd * r.coef;
      calendarDays += Math.round((toDate(e).getTime() - toDate(s).getTime()) / DAY_MS) + 1;

      if (opts.before2004) {
        if (compare(s, CUT) <= 0) {
          var ce = compare(e, CUT) <= 0 ? e : CUT;
          var p2 = periodDays(s, ce, plusDay);
          if (p2 !== null) before2004 += p2 * r.coef;
        }
      }

      if (overlapped) overlapIndexes.push(r.index);
    }

    var ymd = daysToYMD(total);
    var ymd2004 = daysToYMD(before2004);

    // Вимоги до стажу для пенсії за віком (ст. 26 Закону № 1058-IV), 2026 рік.
    var req = { y60: 33, y63: 23, y65: 15 };
    var years = total / 360;
    var level;
    if (years >= req.y60 - 1e-9) level = 60;
    else if (years >= req.y63 - 1e-9) level = 63;
    else if (years >= req.y65 - 1e-9) level = 65;
    else level = 0;

    return {
      validCount: valid.length,
      invalidIndexes: invalid,
      totalDays: total,
      total: ymd,
      before2004: ymd2004,
      calendarDays: calendarDays,
      overlapIndexes: overlapIndexes,
      fullyCoveredIndexes: fullCovered,
      pension: {
        level: level,
        required: req,
        to60: Math.max(0, req.y60 * 360 - total),
        to60YMD: daysToYMD(Math.max(0, req.y60 * 360 - total))
      }
    };
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100;
    if (a >= 11 && a <= 14) return many;
    switch (a % 10) {
      case 1: return one;
      case 2: case 3: case 4: return few;
      default: return many;
    }
  }

  // «27 років 4 місяці 12 днів» (нульові компоненти пропускаються, крім нульового результату)
  function formatYMD(ymd) {
    var parts = [];
    if (ymd.y) parts.push(ymd.y + ' ' + plural(ymd.y, 'рік', 'роки', 'років'));
    if (ymd.m) parts.push(ymd.m + ' ' + plural(ymd.m, 'місяць', 'місяці', 'місяців'));
    if (ymd.d || !parts.length) parts.push(ymd.d + ' ' + plural(ymd.d, 'день', 'дні', 'днів'));
    return parts.join(' ');
  }

  function formatNumber(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  }

  return {
    parseISO: parseISO,
    addDays: addDays,
    calendarDiff: calendarDiff,
    periodDays: periodDays,
    daysToYMD: daysToYMD,
    compute: compute,
    plural: plural,
    formatYMD: formatYMD,
    formatNumber: formatNumber
  };
});
