/* UI калькулятора стажу. Залежить від assets/engine.js (window.StazhEngine). */
(function () {
  'use strict';

  var E = window.StazhEngine;
  if (!E) return;

  var STORAGE_KEY = 'stazh.rows.v1';
  var COEFS = ['1', '1.33', '1.5', '2', '3'];

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  }

  function loadRows() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [{ start: '', end: '', ongoing: false, coef: 1 }];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.length) return [{ start: '', end: '', ongoing: false, coef: 1 }];
      return parsed.map(function (r) {
        return {
          start: r.start || '',
          end: r.end || '',
          ongoing: !!r.ongoing,
          coef: Number(r.coef) || 1
        };
      });
    } catch (e) {
      return [{ start: '', end: '', ongoing: false, coef: 1 }];
    }
  }

  function saveRows(rows) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rows)); } catch (e) { /* ignore */ }
  }

  function init() {
    var form = document.getElementById('calc');
    if (!form) return;

    var rowsBox = document.getElementById('rows');
    var out = document.getElementById('out');
    var addBtn = document.getElementById('add-row');
    var exampleBtn = document.getElementById('example-btn');
    var copyBtn = document.getElementById('copy-btn');
    var printBtn = document.getElementById('print-btn');
    var plusDayBox = document.getElementById('plus-day');

    var rows = loadRows();

    function sync() {
      saveRows(rows);
      render();
    }

    function update(kind, i, value) {
      if (kind === 'start') rows[i].start = value;
      if (kind === 'end') rows[i].end = value;
      if (kind === 'ongoing') rows[i].ongoing = value;
      if (kind === 'coef') rows[i].coef = Number(value) || 1;
      saveRows(rows);
      if (kind === 'ongoing') render();
      else recalc();
    }

    function buildRow(r, i) {
      var row = el('div', 'row');
      row.dataset.i = String(i);

      var f1 = el('div', 'f');
      var l1 = el('label');
      l1.setAttribute('for', 'start-' + i);
      l1.textContent = 'Прийнято';
      var in1 = el('input');
      in1.type = 'date';
      in1.id = 'start-' + i;
      in1.value = r.start || '';
      in1.addEventListener('input', function () { update('start', i, in1.value); });
      f1.appendChild(l1); f1.appendChild(in1);

      var f2 = el('div', 'f');
      var l2 = el('label');
      l2.setAttribute('for', 'end-' + i);
      l2.textContent = 'Звільнено';
      var in2 = el('input');
      in2.type = 'date';
      in2.id = 'end-' + i;
      in2.value = r.end || '';
      in2.disabled = !!r.ongoing;
      in2.addEventListener('input', function () { update('end', i, in2.value); });
      f2.appendChild(l2); f2.appendChild(in2);

      var del = el('button', 'del', '&times;');
      del.type = 'button';
      del.setAttribute('aria-label', 'Видалити період ' + (i + 1));
      del.title = 'Видалити період';
      del.addEventListener('click', function () {
        rows.splice(i, 1);
        if (!rows.length) rows.push({ start: '', end: '', ongoing: false, coef: 1 });
        sync();
        render();
      });

      var o = el('label', 'c-ongoing');
      var ochk = el('input');
      ochk.type = 'checkbox';
      ochk.checked = !!r.ongoing;
      ochk.addEventListener('change', function () { update('ongoing', i, ochk.checked); });
      o.appendChild(ochk);
      o.appendChild(document.createTextNode('досі працюю тут (дата звільнення = сьогодні)'));

      var fc = el('div', 'f coef');
      var lc = el('label');
      lc.setAttribute('for', 'coef-' + i);
      lc.textContent = 'Коефіцієнт (пільговий стаж)';
      var sc = el('select');
      sc.id = 'coef-' + i;
      COEFS.forEach(function (v) {
        var opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v === '1' ? '1 — звичайний' : v;
        if (Math.abs(Number(v) - (r.coef || 1)) < 0.001) opt.selected = true;
        sc.appendChild(opt);
      });
      sc.addEventListener('change', function () { update('coef', i, sc.value); });
      fc.appendChild(lc); fc.appendChild(sc);

      row.appendChild(f1);
      row.appendChild(f2);
      row.appendChild(fc);
      row.appendChild(del);
      row.appendChild(o);
      return row;
    }

    function render() {
      rowsBox.innerHTML = '';
      rows.forEach(function (r, i) { rowsBox.appendChild(buildRow(r, i)); });
      recalc();
    }

    function rowErrors() {
      var map = {};
      rows.forEach(function (r, i) {
        var s = r.start ? E.parseISO(r.start) : null;
        var e = r.ongoing ? E.parseISO(todayISO()) : (r.end ? E.parseISO(r.end) : null);
        var isEmpty = !r.start && !r.end && !r.ongoing;
        if (isEmpty) return; // порожній рядок не підсвічуємо
        if (!s || !e) map[i] = 'missing';
        else if (s.y * 10000 + s.m * 100 + s.d > e.y * 10000 + e.m * 100 + e.d) map[i] = 'order';
      });
      return map;
    }

    function applyRowStates(result, errors) {
      var nodes = rowsBox.querySelectorAll('.row');
      nodes.forEach(function (n) {
        n.classList.remove('overlap', 'err');
        n.querySelectorAll('.err-text').forEach(function (e) { e.remove(); });
      });
      Object.keys(errors).forEach(function (idx) {
        var n = rowsBox.querySelector('.row[data-i="' + idx + '"]');
        if (!n) return;
        n.classList.add('err');
        var msg = errors[idx] === 'order'
          ? 'Дата звільнення раніше за дату прийому'
          : 'Вкажіть обидві дати або позначте «досі працюю»';
        n.appendChild(el('p', 'err-text', msg));
      });
      (result.overlapIndexes || []).concat(result.fullyCoveredIndexes || []).forEach(function (idx) {
        var n = rowsBox.querySelector('.row[data-i="' + idx + '"]');
        if (n) n.classList.add('overlap');
      });
    }

    function recalc() {
      var plusDay = plusDayBox ? plusDayBox.checked : true;
      var payload = rows.map(function (r) {
        return { start: r.start, end: r.end, ongoing: r.ongoing, coef: r.coef };
      });
      var errors = rowErrors();
      var result = E.compute(payload, { today: todayISO(), plusDay: plusDay, before2004: true });
      applyRowStates(result, errors);
      renderOut(result, errors);
      return result;
    }

    function renderOut(r, errors) {
      if (!out) return;
      if (!r.validCount) {
        out.innerHTML = '<p class="label">Результат</p><p class="sub">Додайте хоча б один період роботи — дату прийому і дату звільнення (або позначте «досі працюю»).</p>';
        return;
      }
      var t = r.total;
      var html = '';
      html += '<p class="label">Ваш стаж</p>';
      html += '<p class="total">' + E.formatYMD(t) + '</p>';
      html += '<p class="sub">' + E.formatNumber(t.months) + ' ' + E.plural(t.months, 'місяць', 'місяці', 'місяців') +
        ' · ' + E.formatNumber(t.days) + ' ' + E.plural(t.days, 'день', 'дні', 'днів') +
        ' · ' + E.formatNumber(r.calendarDays) + ' календарних ' + E.plural(r.calendarDays, 'день', 'дні', 'днів') + '</p>';

      html += '<ul class="facts">';
      html += '<li>Періодів у розрахунку: ' + r.validCount + '</li>';
      if (r.before2004.days > 0) {
        html += '<li>З них до 01.01.2004: <strong>' + E.formatYMD(r.before2004) + '</strong></li>';
      }
      if (r.overlapIndexes.length) {
        var nums = r.overlapIndexes.map(function (i) { return (i + 1); }).join(', ');
        html += '<li class="warn">Період(и) ' + nums + ' перекриваються з попередніми — перекриття враховано один раз.</li>';
      }
      if (r.fullyCoveredIndexes.length) {
        var nums2 = r.fullyCoveredIndexes.map(function (i) { return (i + 1); }).join(', ');
        html += '<li class="warn">Період(и) ' + nums2 + ' повністю перекрито — у розрахунок не додано.</li>';
      }
      html += '</ul>';

      html += renderPension(r);

      html += '<div class="btns no-print">' +
        '<button type="button" class="btn small" id="copy-btn-2">Скопіювати результат</button>' +
        '<button type="button" class="btn small ghost" id="print-btn-2">Роздрукувати / PDF</button>' +
        '</div>';
      html += '<p class="meta">Розрахунок попередній і довідковий. Остаточний страховий стаж визначає Пенсійний фонд України.</p>';

      out.innerHTML = html;

      var c2 = document.getElementById('copy-btn-2');
      if (c2) c2.addEventListener('click', copyResult);
      var p2 = document.getElementById('print-btn-2');
      if (p2) p2.addEventListener('click', function () { window.print(); });
    }

    function renderPension(r) {
      var p = r.pension, h = '';
      h += '<div class="pension">';
      if (p.level === 60) {
        h += '<p class="p-title">✅ Ви маєте 33 роки стажу — право на пенсію за віком у 60 років</p>';
      } else if (p.level === 63) {
        h += '<p class="p-title">Право на пенсію у 63 роки</p>';
        h += '<p>Для 60 років (у 2026 році) потрібно 33 роки — не вистачає <strong>' + E.formatYMD(p.to60YMD) + '</strong>. У 63 роки в 2026 році потрібно 23 роки.</p>';
      } else if (p.level === 65) {
        h += '<p class="p-title">Право на пенсію у 65 років</p>';
        h += '<p>Для 60 років потрібно 33 роки, для 63 — 23. Вашого стажу вистачає для пенсії у 65 років (потрібно 15).</p>';
      } else {
        h += '<p class="p-title">Стажу поки недостатньо</p>';
        h += '<p>До 15 років не набирається — права на пенсію за віком немає. У 65 років можлива державна соціальна допомога.</p>';
      }

      if (p.level !== 60 && p.to60 > 0) {
        h += '<p style="margin-top:10px">До 33 років (вимога для пенсії у 60 років у 2026 році) не вистачає: <strong>' + E.formatYMD(p.to60YMD) + '</strong>.</p>';
      }

      var pct = Math.min(100, Math.round(r.totalDays / (p.required.y60 * 360) * 100));
      h += '<div class="progress" aria-hidden="true"><i style="width:' + pct + '%"></i></div>';

      h += '<div class="scale">' +
        '<span class="' + (p.level === 60 ? 'on' : '') + '">60 років — 33 роки</span>' +
        '<span class="' + (p.level === 63 ? 'on' : '') + '">63 роки — 23 роки</span>' +
        '<span class="' + (p.level === 65 ? 'on' : '') + '">65 років — 15 років</span>' +
        '</div>';
      h += '<p class="small" style="margin-top:10px">Вимоги до стажу діють для тих, кому 60, 63 або 65 років виповнюється у 2026 році. <a href="stazh-dlya-pensii-2026.html">Детальніше про вимоги 2026 року →</a></p>';
      h += '</div>';
      return h;
    }

    function copyResult() {
      var t = out.querySelector('.total');
      var sub = out.querySelector('.sub');
      var text = (t ? t.textContent : '') + '\n' + (sub ? sub.textContent : '') + '\n— Розраховано на https://jarik2014.github.io/kalkulyator-stazhu/';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { flashCopy('Скопійовано ✓'); }, function () { fallbackCopy(text); });
      } else fallbackCopy(text);
    }

    function fallbackCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); flashCopy('Скопійовано ✓'); } catch (e) { alert(text); }
      document.body.removeChild(ta);
    }

    function flashCopy(msg) {
      var b = document.getElementById('copy-btn-2');
      if (!b) return;
      var old = b.textContent; b.textContent = msg;
      setTimeout(function () { b.textContent = old; }, 1600);
    }

    rowsBox.addEventListener('change', recalc);

    addBtn.addEventListener('click', function () {
      rows.push({ start: '', end: '', ongoing: false, coef: 1 });
      sync();
      render();
      var nodes = rowsBox.querySelectorAll('.row');
      var last = nodes[nodes.length - 1];
      if (last) { var inp = last.querySelector('input[type=date]'); if (inp) inp.focus(); }
    });

    if (exampleBtn) {
      exampleBtn.addEventListener('click', function () {
        rows = [
          { start: '2005-09-01', end: '2010-12-31', ongoing: false, coef: 1 },
          { start: '2011-01-10', end: '2015-08-31', ongoing: false, coef: 1 },
          { start: '2015-09-01', end: '', ongoing: true, coef: 1 }
        ];
        sync();
        render();
        if (out && out.scrollIntoView) out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    if (plusDayBox) plusDayBox.addEventListener('change', recalc);
    if (copyBtn) copyBtn.addEventListener('click', copyResult);
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

    // перший рендер
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
