(function () {
  'use strict';
  var ARD = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  var AR = function (n) { return String(n).replace(/[0-9]/g, function (d) { return ARD[+d]; }); };
  var GOALS = window.GOALS30 || {};
  var KIND = { audio: 'صوت', video: 'فيديو', text: 'نص', image: 'صورة', file: 'ملف', link: 'لينك' };

  var q = document.getElementById('q'), pool = document.getElementById('pool'), countEl = document.getElementById('count');
  var dayChips = document.getElementById('dayChips'), kindChips = document.getElementById('kindChips'), platChips = document.getElementById('platChips');
  var SEL = { day: {}, kind: {}, plat: {} };

  /* الفتح والقفل بالماوس/اللمس بس — إنتر والمسطرة على عناصر التوجل ميعملوش حاجة */
  (function () {
    var TOGGLE = '.src-h,.pitem-h,[data-src-toggle],.filtbtn';
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return;
      if (!t.closest(TOGGLE)) return;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
  })();

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  /* نفس الحارس: الروابط اللي مش http/https مبتتعرضش كلينك */
  function safeUrl(u) { var v = String(u == null ? '' : u).trim(); return /^https?:\/\//i.test(v) ? v : ''; }
  /* مسار ملف جوّه الموقع نفسه (زي audio/ep-d05.mp3) — safeUrl بيرفضه لأنه نسبي */
  function mediaSrc(u) {
    var v = String(u == null ? '' : u).trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.indexOf('//') === 0) return '';
    return v.replace(/^\.?\//, '');
  }
  /* آي دي فيديو يوتيوب من اللينك (watch / youtu.be / embed / shorts) */
  function ytId(u) {
    var m = String(u == null ? '' : u).match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function chip(label, key, val, extra) {
    return '<button type="button" class="chip' + (extra ? ' ' + extra : '') + '" data-key="' + key + '" data-val="' + esc(val) + '">' + esc(label) + '</button>';
  }
  function buildChips() {
    var html = '<span class="lbl">اليوم</span>' + '<button type="button" class="chip on" data-key="day" data-val="">كل الأيام</button>';
    for (var d = 1; d <= 30; d++) html += chip(AR(d), 'day', d, 'd');
    dayChips.innerHTML = html;

    var kh = '<span class="lbl">النوع</span>' + '<button type="button" class="chip on" data-key="kind" data-val="">كل الأنواع</button>';
    [['text', 'نص'], ['image', 'صورة'], ['video', 'فيديو'], ['audio', 'صوت'], ['file', 'ملف'], ['link', 'لينك']].forEach(function (k) { kh += chip(k[1], 'kind', k[0]); });
    kindChips.innerHTML = kh;

    var ph = '<span class="lbl">المنصة</span>' + '<button type="button" class="chip on" data-key="plat" data-val="">كل المنصات</button>';
    PLATS.forEach(function (p) { ph += chip(p, 'plat', p); });
    platChips.innerHTML = ph;

    document.querySelectorAll('.chips-row .chip').forEach(function (b) {
      b.addEventListener('click', function () { toggle(b.dataset.key, b.dataset.val); });
    });
  }
  function toggle(key, val) {
    if (val === '') { SEL[key] = {}; }
    else { if (SEL[key][val]) delete SEL[key][val]; else SEL[key][val] = 1; }
    PAGE = 1;
    syncChips();
    paint();
    if (typeof syncFiltBtn === 'function') syncFiltBtn();
  }
  function syncChips() {
    document.querySelectorAll('.chips-row .chip').forEach(function (b) {
      var k = b.dataset.key, v = b.dataset.val;
      var on = v === '' ? Object.keys(SEL[k]).length === 0 : !!SEL[k][v];
      b.classList.toggle('on', on);
    });
  }

  /* المنصات: من قاعدة البيانات، ولو فاضية نستخدم المتاح في المواد */
  var PLATS = [];

  function platsOf(text) {
    var hay = String(text || '').toLowerCase();
    return PLATS.filter(function (p) { return p && hay.indexOf(String(p).toLowerCase()) > -1; });
  }

  /* كل المواد: المواد المنسوبة لأهداف + أي مصادر مرفوعة في المكتبة */
  var ITEMS = [];
  function libToItems(rows) {
    return (rows || []).map(function (r) {
      var gnum = String(r.topic || '').replace(/^g/, '');
      return {
        day: Number(r.day) || 0, goal: Number(gnum) || 0, kind: r.kind || 'text', topic: String(r.topic || ''),
        title: r.title || '', body: r.body || '', org: AR(String(r.meta || '').replace(/^الجهة:\s*/, '')),
        src: r.path ? DB.publicUrl(r.path) : '', url: r.url || '', meta: r.meta || '', cat: r.category || 'عام',
        startSec: (r.startSec === null || r.startSec === undefined) ? '' : r.startSec,
        endSec: (r.endSec === null || r.endSec === undefined) ? '' : r.endSec,
        goalName: (GOALS[String(Number(r.day))] || [])[Number(String(r.topic || '').replace(/^g/, '')) - 1] || ''
      };
    });
  }

  /* بعض السجلات اتخزن فيها الوصف مرتين (نفس النص متكرر) — بنعرضه مرة واحدة */
  function dedupeMeta(v) {
    var t = String(v || '').trim();
    if (!t) return '';
    var parts = t.split('\s*·\s*').filter(function (x) { return x.trim(); });
    var half = Math.floor(parts.length / 2);
    if (parts.length > 1 && parts.length % 2 === 0) {
      var a = parts.slice(0, half).join(' · '), b = parts.slice(half).join(' · ');
      if (a === b) return a;
    }
    var out = [];
    parts.forEach(function (x) {
      if (/^الجهة:?$/.test(x.trim())) return;          /* وسم «الجهة» الفاضي */
      if (out.indexOf(x) < 0) out.push(x);
    });
    /* أرقام الوصف عربية-هندية زي باقي الموقع */
    return AR(out.join(' · '));
  }

  /* أول مادة لكل (يوم + هدف) بس اللي بتاخد id — عشان مايبقاش فيه id مكرر */
  var USED_IDS = {};
  var LIB_SEQ = 0;

  function itemHtml(it) {
    var tags = '';
    if (it.day) tags += '<span class="ptag day">اليوم ' + AR(it.day) + '</span>';
    tags += '<span class="mat-k ' + esc(it.kind) + '">' + (KIND[it.kind] || '') + '</span>';
    (it.plats || []).forEach(function (p) { tags += '<span class="ptag plat">' + esc(p) + '</span>'; });
    if (it.kind === 'video' && it.url && /youtu/.test(it.url)) tags += '<span class="ptag src">YouTube</span>';

    var meta = [];
    if (it.goal) meta.push('الهدف ' + AR(it.goal));
    var raw = dedupeMeta(it.meta || '');
    /* لو الوصف أصلاً فيه الجهة مش بنكررها */
    if (raw && it.org && raw.indexOf(it.org) > -1) {
      meta.push(/^الجهة:/.test(raw) ? raw : 'الجهة: ' + raw);
    } else {
      if (it.org) meta.push('الجهة: ' + it.org);
      if (raw) meta.push(raw);
    }
    var metaHtml = meta.length ? '<span class="src-meta">' + esc(meta.join(' · ')) + '</span>' : '';
    var pid = 'libc-' + (++LIB_SEQ);
    /* مصادر اليوم الصوتية (topic=day) بتظهر مفتوحة على طول — من غير سهم قفل وفتح */
    var dayAudio = (it.topic === 'day' && it.kind === 'audio');
    var head = dayAudio
      ? '<div class="pitem-h src-h is-static"><b>' + esc(it.title || 'مادة') + '</b>' + tags + metaHtml + '</div>'
      : '<button class="pitem-h src-h" type="button" aria-expanded="false" aria-controls="' + pid + '">' +
        '<span class="src-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span><b>' + esc(it.title || 'مادة') + '</b>' + tags + metaHtml + '</button>';

    var inner = '';
    if (it.kind === 'image' && it.src) {
      inner = '<img class="mat-img" src="' + esc(safeUrl(it.src)) + '" alt="' + esc(it.title || 'مادة') + '" loading="lazy">';
    } else if (it.kind === 'video' && it.src) {
      inner = '<video controls preload="metadata" src="' + esc(safeUrl(it.src)) + '"></video>';
    } else if (it.kind === 'audio' && (it.src || it.url)) {
      /* المصادر الصوتية بتوصل من الداتابيز في it.url (مفيش it.src)، فكانت بتطلع لينك «افتح المادة» بدل مشغل */
      inner = '<audio controls preload="metadata" src="' + esc(mediaSrc(it.src || it.url)) + '" style="width:100%"></audio>';
    } else if (it.kind === 'file' && it.src) {
      var isPdf = /\.pdf(\?|$)/i.test(it.src);
      inner = '<div class="file-actions"><a class="btn" href="' + esc(safeUrl(it.src) || '#') + '" target="_blank" rel="noopener">' +
        (isPdf ? 'افتح الـPDF' : 'افتح الملف') + '</a>' +
        '<a class="btn ghost" href="' + esc(safeUrl(it.src) || '#') + '" download>تحميل</a></div>';
    } else if (it.kind === 'video' && it.url && ytId(it.url)) {
      /* اليوم الأول: بيشتغل مكانه جوه الكارت — من غير أي نافذة منبثقة */
      var vid = ytId(it.url);
      var st0 = (it.startSec === null || it.startSec === undefined) ? '' : it.startSec;
      var en0 = (it.endSec === null || it.endSec === undefined) ? '' : it.endSec;
      inner = '<div class="ytbox src-poster" data-src-play data-yt="' + esc(vid) + '" data-start="' + esc(st0) + '" data-end="' + esc(en0) + '" data-title="' + esc(it.title || '') + '">' +
        '<img src="https://i.ytimg.com/vi/' + esc(vid) + '/hqdefault.jpg" alt="' + esc(it.title || 'فيديو') + '" loading="lazy">' +
        '<button class="ytplay" type="button" aria-label="شغّل الفيديو"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button></div>';
    } else if (it.kind === 'link' && it.url) {
      inner = (it.body ? '<p class="pitem-desc">' + esc(it.body) + '</p>' : '') +
        '<a class="btn" href="' + esc(safeUrl(it.url) || '#') + '" target="_blank" rel="noopener">افتح اللينك</a>';
    } else if ((it.kind === 'video' || it.kind === 'image' || it.kind === 'audio') && it.url) {
      inner = '<a class="btn" href="' + esc(safeUrl(it.url) || '#') + '" target="_blank" rel="noopener">' + (it.kind === 'video' ? 'افتح الفيديو' : 'افتح المادة') + '</a>';
    } else if (it.kind === 'link' && it.url) {
      inner = '<a class="btn" href="' + esc(safeUrl(it.url) || '#') + '" target="_blank" rel="noopener">افتح المادة</a>';
    } else if (it.body) {
      /* الجهة/المصدر بقت في شريط العنوان المقفول — مش بنكرّرها جوه النص */
      var line = '';
      var ps = String(it.body).split(/\n+/).filter(function (x) { return x.trim(); }).map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('');
      inner = '<div class="mat"><div class="mat-open">' + line + '<div class="mat-body">' + ps + '</div></div></div>';
    } else if (it.url) {
      inner = '<a class="btn" href="' + esc(safeUrl(it.url) || '#') + '" target="_blank" rel="noopener">افتح المادة</a>';
    } else {
      inner = '<p class="pitem-meta">المادة بتتجهز.</p>';
    }
    var anchor = '';
    if (it.day && it.goal) {
      var aid = 'd' + it.day + '-goal' + it.goal;
      if (!USED_IDS[aid]) { USED_IDS[aid] = 1; anchor = ' id="' + aid + '"'; }
    }
    if (dayAudio) {
      if (it.body) inner = '<p class="pitem-desc">' + esc(it.body) + '</p>' + inner;
      return '<article class="pitem is-open"' + anchor + '>' + head + '<div class="src-c" id="' + pid + '">' + inner + '</div></article>';
    }
    return '<article class="pitem"' + anchor + '>' + head + '<div class="src-c" id="' + pid + '" hidden>' + inner + '</div></article>';
  }

  var PER = 5, PAGE = 1;
  function arrow(dbl, left) {
    var paths = left
      ? (dbl ? '<path d="M15 5l-7 7 7 7"/><path d="M20 5l-7 7 7 7"/>' : '<path d="M15 5l-7 7 7 7"/>')
      : (dbl ? '<path d="M9 5l7 7-7 7"/><path d="M4 5l7 7-7 7"/>' : '<path d="M9 5l7 7-7 7"/>');
    return '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  }

  function filtered() {
    var term = (q.value || '').trim().toLowerCase();
    var days = Object.keys(SEL.day), kinds = Object.keys(SEL.kind), plats = Object.keys(SEL.plat);
    var out = [];
    ITEMS.forEach(function (it) {
      if (days.length && days.indexOf(String(it.day)) < 0) return;
      if (kinds.length && kinds.indexOf(it.kind) < 0) return;
      if (plats.length) {
        var hit = (it.plats || []).some(function (p) { return plats.indexOf(p) > -1; });
        if (!hit) return;
      }
      if (term) {
        var hay = [it.title, it.body, it.org, it.meta, (it.plats || []).join(' '), (it.day ? 'اليوم ' + AR(it.day) + ' ' + it.day : '')].join(' ').toLowerCase();
        if (hay.indexOf(term) < 0) return;
      }
      out.push(it);
    });
    /* جوه نفس (اليوم + الهدف): النصوص الأول وبعدين الباقي — نفس ترتيب صفحة اليوم */
    var groups = {}, order = [];
    out.forEach(function (it) {
      var k = (it.day || 0) + '|' + (it.goal || 0);
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(it);
    });
    var sorted = [];
    order.forEach(function (k) {
      var g = groups[k];
      g.filter(function (x) { return x.kind === 'text'; })
       .concat(g.filter(function (x) { return x.kind === 'image'; }))
       .concat(g.filter(function (x) { return x.kind !== 'text' && x.kind !== 'image'; }))
       .forEach(function (x) { sorted.push(x); });
    });
    return { list: sorted, term: term, days: days, kinds: kinds, plats: plats };
  }

  function paint() {
    var f = filtered();
    var list = f.list;
    var pages = Math.max(1, Math.ceil(list.length / PER));
    if (PAGE > pages) PAGE = pages;
    if (PAGE < 1) PAGE = 1;
    var start = (PAGE - 1) * PER;
    var slice = list.slice(start, start + PER);

    USED_IDS = {};   /* كل رندر بيبدأ من صفحة نضيفة — مفيش id مكرر ومفيش id ناقص */
    LIB_SEQ = 0;
    var html = slice.map(itemHtml).join('');
    if (!html) {
      html = (f.days.length === 1 && !f.kinds.length && !f.plats.length && !f.term)
        ? '<p class="note">مفيش مواد لليوم ' + AR(f.days[0]) + ' لسه.</p>'
        : '<p class="note">مفيش مادة مطابقة للفلاتر دي.</p>';
    }

    var nav = '';
    if (list.length) {
      nav = '<div class="libnav">' +
        '<div class="libnav-count"><span>بتشوف ' + AR(slice.length) + ' من أصل ' + AR(list.length) + '</span>' +
        '<span>· صفحة ' + AR(PAGE) + ' من ' + AR(pages) + '</span></div>' +
        '<div class="libnav-btns">' +
          '<button class="btn sm pgbtn" type="button" data-pg="first"' + (PAGE === 1 ? ' disabled' : '') + '>الأول ' + arrow(true, false) + '</button>' +
          '<button class="btn sm pgbtn" type="button" data-pg="prev"' + (PAGE === 1 ? ' disabled' : '') + '>السابق ' + arrow(false, false) + '</button>' +
          '<button class="btn sm pgbtn" type="button" data-pg="next"' + (PAGE === pages ? ' disabled' : '') + '>التالي ' + arrow(false, true) + '</button>' +
          '<button class="btn sm pgbtn" type="button" data-pg="last"' + (PAGE === pages ? ' disabled' : '') + '>الأخير ' + arrow(true, true) + '</button>' +
        '</div></div>';
    }

    pool.innerHTML = html + nav;
    countEl.textContent = AR(list.length) + ' مادة';

    pool.querySelectorAll('[data-pg]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.pg;
        PAGE = k === 'first' ? 1 : k === 'last' ? pages : k === 'prev' ? PAGE - 1 : PAGE + 1;
        paint();
        var n = pool.querySelector('.libnav');
        if (n) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    });
  }

  /* رابط من صفحة اليوم (sources.html#d3-goal2): نفلتر على اليوم ونوصل للمادة نفسها */
  function applyHash() {
    var m = (location.hash || '').match(/^#d(\d+)(?:-goal(\d+))?$/);
    if (!m) return false;
    var day = Number(m[1]), goal = m[2] ? Number(m[2]) : 0;
    if (!(day >= 1 && day <= 30)) return false;
    SEL.day = {}; SEL.day[day] = 1;
    var idx = -1;
    for (var i = 0; i < ITEMS.length; i++) {
      var it = ITEMS[i];
      if (it.day === day && (!goal || it.goal === goal)) { idx = i; break; }
    }
    PAGE = idx >= 0 ? Math.floor(idx / PER) + 1 : 1;
    syncChips();
    paint();
    if (typeof syncFiltBtn === 'function') syncFiltBtn();
    var el = goal ? document.getElementById('d' + day + '-goal' + goal) : null;
    if (el) el.scrollIntoView({ block: 'center' });
    return true;
  }

  q.addEventListener('input', function () { PAGE = 1; paint(); });

  /* زر «فلتر» على الموبايل: الفلاتر مقفولة افتراضيًا عشان أول مادة تبان من غير سكرول */
  var filtBtn = document.getElementById('filtBtn'), filters = document.getElementById('filters');
  function filtCount() {
    return Object.keys(SEL.day).length + Object.keys(SEL.kind).length + Object.keys(SEL.plat).length + (q.value.trim() ? 1 : 0);
  }
  /* بنغيّر النص وبنسيب الأيقونة مكانها — textContent لوحده بيمسح الـsvg اللي جوه الزرار */
  function setLabelKeepIcon(btn, txt) {
    if (!btn) return;
    var icon = btn.querySelector('svg');
    btn.textContent = txt;
    if (icon) btn.appendChild(icon);
  }
  function syncFiltBtn() {
    if (!filtBtn) return;
    var n = filtCount();
    setLabelKeepIcon(filtBtn, n ? 'فلتر · ' + AR(n) : 'فلتر');
    filtBtn.setAttribute('aria-expanded', filters.classList.contains('open') ? 'true' : 'false');
  }
  if (filtBtn && filters) {
    filtBtn.addEventListener('click', function () {
      filters.classList.toggle('open');
      syncFiltBtn();
    });
    syncFiltBtn();
  }
  window.addEventListener('hashchange', function () { applyHash(); });

  /* الفلاتر والمواد تترسم فوراً بالمنصات المتاحة في المواد، وبعدين نحدّث من قاعدة البيانات */
  function tagAndSort() {
    ITEMS.forEach(function (it) {
      it.plats = PLATS.indexOf(it.cat) > -1 ? [it.cat] : [];
    });
    ITEMS.sort(function (a, b) { return (a.day || 99) - (b.day || 99) || (a.goal || 0) - (b.goal || 0); });
  }

  PLATS = [];
  buildChips();
  syncChips();
  paint();

  (async function boot() {
    try {
      var lib = await DB.library();
      ITEMS = libToItems(lib);
      tagAndSort();
      paint();
    } catch (e) {}    try {
      var list = await DB.platforms();
      var names = (list || []).map(function (p) { return String(p.name || '').trim(); }).filter(Boolean);
      if (names.length) {
        var merged = names.slice();
        PLATS.forEach(function (p) { if (merged.indexOf(p) < 0) merged.push(p); });
        PLATS = merged;
        buildChips();
        syncChips();
        tagAndSort();
        paint();
      }
    } catch (e) {}

    applyHash();
  })();
})();
