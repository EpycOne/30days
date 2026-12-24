/* ٣٠ يوم فريلانس — الواجهة. كل البيانات بتيجي من window.DB (assets/db.js). */
(() => {
'use strict';

const DAYS = 30;
const AR = n => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* أي رابط جاي من المستخدم لازم http/https — غير كده ميتعرضش كلينك */
const safeUrl = u => { const v = String(u == null ? '' : u).trim(); return /^https?:\/\//i.test(v) ? v : ''; };

/* الفتح والقفل بالماوس/اللمس بس — إنتر والمسطرة على عناصر التوجل ميعملوش حاجة.
   إنتر جوه input/textarea بيفضل شغال (تأكيد تعديل اسم الهدف بالإنتر). */
(() => {
  const TOGGLE = '.src-h,[data-src-toggle],.ge-toggle,.filtbtn';
  const KEY = { Enter: 1, ' ': 1, Spacebar: 1 };
  document.addEventListener('keydown', ev => {
    if (!KEY[ev.key]) return;
    const t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return;
    if (!t.closest(TOGGLE)) return;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
})();

const STATES = [{ k: 'todo', t: 'لسه', c: 's0' }, { k: 'doing', t: 'شغال عليه', c: 's1' }, { k: 'done', t: 'خلص', c: 's2' }];

/* ---------- خانة الرقم السري ---------- */
const ARD = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
function pinWire(inputSel, clearSel) {
  const i = $(inputSel);
  if (!i) return;
  const clean = () => {
    const v = String(i.value).replace(/[٠-٩۰-۹]/g, d => ARD[d] || d).replace(/[^0-9]/g, '').slice(0, 6);
    if (i.value !== v) i.value = v;
  };
  i.addEventListener('input', clean);
  i.addEventListener('paste', () => setTimeout(clean, 0));
  const c = $(clearSel);
  if (c) c.onclick = () => { i.value = ''; i.focus(); };
}


/* ---------- ui ---------- */
/* رسائل الحالة: تلات مستويات — ok نجاح / warn حاجة ناقصة بس العملية مش فشلت / err فشل أو ممنوع */
const TOAST_ICONS = {
  ok: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5.4v8.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18.2" r="1.5" fill="currentColor"/></svg>',
  err: '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'
};
function toast(msg, level) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); t.setAttribute('aria-atomic', 'true'); t.innerHTML = '<span></span>'; document.body.appendChild(t); }
  const s = t.firstChild;
  const lv = level === 'warn' ? 'warn' : level === 'err' ? 'err' : 'ok';
  s.className = 'on ' + lv;
  s.innerHTML = TOAST_ICONS[lv] + '<span class="tm"></span>';
  s.querySelector('.tm').textContent = msg;
  clearTimeout(t._h); t._h = setTimeout(() => s.classList.remove('on'), 3600);   /* +50%: 2400 ← 3600 */
}
function fmtDate(ts) {
  try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(new Date(ts)); } catch (e) { return ''; }
}
function fmtWhen(ts) {
  if (!ts) return '—';
  const d = new Date(ts), now = new Date();
  const t = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit' }).format(d);
  if (d.toDateString() === now.toDateString()) return 'النهاردة ' + t;
  if (new Date(now.getTime() - 864e5).toDateString() === d.toDateString()) return 'إمبارح ' + t;
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(d);
}

/* ---------- header ---------- */
/* العضو بيتقرا مرة واحدة في الصفحة — كل نداء زيادة بياخد نص ثانية */
let ME_CACHE = null;
function paintUser(me) {
  const slot = $('#userSlot');
  if (!slot) return;
  slot.innerHTML = `<div class="member-chip"><span class="who">${esc(me.name)}</span><button class="out" id="accountBtn">حسابي</button><button class="out" id="logoutBtn">خروج</button></div>`;
  $('#accountBtn').onclick = () => openAccount();
  /* لو داخل برقم مؤقت: شاشة إجبارية على أي صفحة */
  pinGateCheck();
  $('#logoutBtn').onclick = () => askConfirm({
    title: 'تأكيد الخروج',
    detail: 'هتخرج من حسابك. تقدر تدخل تاني بنفس الاسم والرقم السري.',
    onOk: async () => { await DB.logout(); location.href = 'index.html'; }
  });
  // الأدمن بس هو اللي يشوف لينك لوحة الإدارة
  const nav = $('.nav');
  const onAdminPage = document.body.dataset.page === 'admin';
  if (me.isAdmin && !onAdminPage && nav && !nav.querySelector('a[href="admin.html"]')) {
    const a = document.createElement('a');
    a.href = 'admin.html';
    a.textContent = 'لوحة الإدارة';
    a.className = 'admin-link';
    nav.appendChild(a);
  }
}
function paintGuest() {
  const slot = $('#userSlot');
  if (!slot) return;
  slot.innerHTML = `<div class="head-actions">
      <button class="head-user ghost" id="hLogin" type="button">دخول</button>
      <a class="head-user" href="index.html?join=1" style="text-decoration:none">انضم</a>
    </div>`;
  $('#hLogin').onclick = () => openAuth('login');
}
/* الهيدر بيترسم فوراً من الجلسة المحفوظة، وبعدين يتأكد من السيرفر —
   كده ارتفاع الهيدر ما بيتغيّرش بعد التحميل والصفحة ما بتتزحزحش */
function cachedMe() {
  try {
    const s = JSON.parse(localStorage.getItem('f30session') || 'null');
    if (!s || !s.name) return null;
    return { id: s.id, name: s.name, isAdmin: localStorage.getItem('f30admin') === '1', _cached: true };
  } catch (e) { return null; }
}
async function renderHeader() {
  const slot = $('#userSlot');
  if (!slot) return;
  if (!ME_CACHE) {
    const c = cachedMe();
    if (c) { ME_CACHE = c; paintUser(c); }
  } else {
    paintUser(ME_CACHE);
  }
  let me = ME_CACHE;
  if (!me || me._cached) { try { me = await DB.me(); } catch (e) { me = me || null; } if (me) ME_CACHE = me; }
  if (me) {
    try { localStorage.setItem('f30admin', me.isAdmin ? '1' : '0'); } catch (e) {}
    paintUser(me);
  } else {
    try { localStorage.removeItem('f30admin'); } catch (e) {}
    paintGuest();
  }
}

/* ---------- حسابي: تغيير الاسم والرقم السري ---------- */
const ACC_ERR = {
  bad_pin: 'الرقم الحالي غلط.',
  bad_new: 'الرقم الجديد لازم ٦ أرقام.',
  name_taken: 'الاسم ده مستخدم بالفعل — جرّب اسم تاني.',
  bad_name: 'الاسم لازم يكون من حرفين لـ٢٤ حرف.',
  forbidden: 'مش عندك صلاحية.',
  not_found: 'الاسم أو الرقم السري غلط.',
  bad_login: 'الاسم أو الرقم السري غلط.',
  failed: 'مش حصل، جرّب تاني.'
};
const accMsg = e => ACC_ERR[e] || 'مش حصل، جرّب تاني.';

function openAccount(focusPin) {
  const s = (() => { try { return JSON.parse(localStorage.getItem('f30session') || '{}'); } catch (e) { return {}; } })();
  modal(`
    <h3 id="mTitle">حسابي</h3>
    <p class="sub">الاسم اللي بتظهر بيه في المجموعة، والرقم السري اللي بتدخل بيه.</p>

    <div class="field"><label>الاسم (٢٤ حرف كحد أقصى)</label>
      <input class="inp" id="acName" maxlength="24" autocomplete="off" value="${esc(s.name || '')}">
    </div>
    <div class="actions"><button class="btn" id="acNameSave" type="button">حفظ الاسم</button></div>

    <div style="height:1px;background:var(--line);margin:16px 0"></div>

    <div class="field"><label>الرقم السري الحالي</label>
      <input class="inp" id="acOld" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="••••••" style="letter-spacing:8px;text-align:center;direction:ltr">
    </div>
    <div class="field"><label>الرقم الجديد (٦ أرقام)</label>
      <input class="inp" id="acNew" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••••" style="letter-spacing:8px;text-align:center;direction:ltr">
    </div>
    <div class="field"><label>تأكيد الرقم الجديد</label>
      <input class="inp" id="acNew2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••••" style="letter-spacing:8px;text-align:center;direction:ltr">
    </div>
    <div class="err" id="acErr"></div>
    <div class="actions">
      <button class="btn" id="acPinSave" type="button">حفظ الرقم</button>
      <button class="btn ghost" id="acClose" type="button">إلغاء</button>
    </div>`);

  const err = $('#acErr');
  const digits = v => String(v || '').replace(/\D/g, '');
  $('#acClose').onclick = closeModal;

  /* زر حفظ الاسم: مقفول وباهت طول ما الاسم زي المحفوظ،
     وبيتفتح بلونه الأخضر أول ما الاسم يتغيّر فعلًا.
     والقاعدة كمان بترفض أي اسم فاضي (member_rename). */
  const nameInp = $('#acName');
  const nameBtn = $('#acNameSave');
  let storedName = String(s.name || '').trim();
  const nameNow = () => String(nameInp.value || '').trim();
  const syncNameBtn = () => {
    /* الزر بيولّع مع أي تغيير في الخانة زي ما هي — حتى مسافة في الآخر.
       التقصير و«مفيش تغيير» بيتقرروا وقت الحفظ بس. */
    const dirty = nameInp.value !== storedName;
    nameBtn.disabled = !dirty;
    nameBtn.classList.toggle('btn-armed', dirty);
    nameBtn.setAttribute('aria-disabled', dirty ? 'false' : 'true');
  };
  nameInp.addEventListener('input', syncNameBtn);
  syncNameBtn();

  nameBtn.onclick = async () => {
    const nm = nameNow();
    err.textContent = '';
    if (nm.length < 2) { err.textContent = 'اكتب اسمك (حرفين على الأقل).'; return; }
    if (nm.length > 24) { err.textContent = 'الاسم أقصى حاجة ٢٤ حرف.'; return; }
    if (nm === storedName) { nameInp.value = storedName; syncNameBtn(); return; } /* مفيش تغيير بعد التقصير: مفيش حفظ */
    nameBtn.disabled = true;
    const r = await DB.renameMe(nm).catch(() => null);
    if (!r || !r.ok) {
      err.textContent = r && r.error ? accMsg(r.error) : 'الحفظ لسه مش متفعّل على القاعدة.';
      syncNameBtn();
      return;
    }
    storedName = String(r.name || nm);
    nameInp.value = storedName;
    const ss = JSON.parse(localStorage.getItem('f30session') || '{}');
    ss.name = storedName;
    localStorage.setItem('f30session', JSON.stringify(ss));
    if (ME_CACHE) { ME_CACHE.name = storedName; paintUser(ME_CACHE); }
    const g = document.querySelector('#greet .who-name');
    if (g) g.textContent = storedName;
    toast('اتغيّر الاسم', 'ok');
    syncNameBtn(); /* بقى مطابق للمحفوظ ⇒ يرجع باهت ومقفول */
  };

  $('#acPinSave').onclick = async (ev) => {
    const btn = ev.currentTarget;
    const oldP = digits($('#acOld').value), newP = digits($('#acNew').value), newP2 = digits($('#acNew2').value);
    err.textContent = '';
    if (!/^\d{6}$/.test(oldP)) { err.textContent = 'اكتب رقمك السري الحالي (٦ أرقام).'; $('#acOld').focus(); return; }
    if (!/^\d{6}$/.test(newP)) { err.textContent = 'الرقم الجديد لازم ٦ أرقام.'; $('#acNew').focus(); return; }
    if (newP !== newP2) { err.textContent = 'الرقم الجديد وتأكيده مش زي بعض.'; $('#acNew2').focus(); return; }
    if (newP === oldP) { err.textContent = 'الرقم الجديد لازم يختلف عن القديم.'; return; }
    btn.disabled = true;
    const r = await DB.changePin(oldP, newP).catch(() => null);
    btn.disabled = false;
    if (r && r.ok) {
      try { sessionStorage.removeItem('f30pinbanner'); } catch (e) { }
      hideTempPinBanner();
      toast('اتغيّر الرقم السري', 'ok');
      closeModal();
      return;
    }
    err.textContent = r && r.error ? accMsg(r.error) : 'التغيير لسه مش متفعّل على القاعدة.';
  };

  if (focusPin) setTimeout(() => { const el = $('#acOld'); if (el) el.focus(); }, 80);
  else setTimeout(() => { const el = $('#acName'); if (el) { el.focus(); el.select(); } }, 80);
}

/* ---------- شاشة إجبارية للرقم المؤقت ----------
   العضو اللي دخل برقم مؤقت (بعد تصفير الأدمن) مايشوفش الموقع غير لما يحط رقم من عنده.
   مفيش إلغاء ولا إغلاق، والريفريش بيرجّعها تاني لأن الحالة جاية من القاعدة. */
function closePinGate() { const g = document.getElementById('pinGate'); if (g) g.remove(); }
function showPinGate() {
  if (document.getElementById('pinGate')) return;
  const d = document.createElement('div');
  d.id = 'pinGate';
  d.setAttribute('role', 'dialog');
  d.setAttribute('aria-modal', 'true');
  d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(8,11,15,.96);display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto';
  d.innerHTML = `<div style="width:100%;max-width:420px;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:22px">
      <h3 style="margin:0 0 8px;font-size:22px">الرقم اللي دخلت بيه مؤقت</h3>
      <p style="margin:0 0 16px;color:#c7d3de;line-height:1.85">حط رقم من عندك تكمل بيه.</p>
      <div class="field"><label>الرقم الجديد (٦ أرقام)</label>
        <input class="inp" id="pgNew" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••••" style="letter-spacing:10px;text-align:center;font-size:22px;direction:ltr">
      </div>
      <div class="field"><label>تأكيد الرقم الجديد</label>
        <input class="inp" id="pgNew2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••••" style="letter-spacing:10px;text-align:center;font-size:22px;direction:ltr">
      </div>
      <div class="err" id="pgErr"></div>
      <button class="btn" id="pgSave" type="button" style="width:100%;margin-top:6px">احفظ الرقم</button>
    </div>`;
  document.body.appendChild(d);
  document.body.classList.add('modal-open');
  const err = $('#pgErr');
  const digits = v => String(v || '').replace(/\D/g, '');
  const save = async () => {
    const a = digits($('#pgNew').value), b = digits($('#pgNew2').value);
    err.textContent = '';
    if (!/^\d{6}$/.test(a)) { err.textContent = 'الرقم الجديد لازم ٦ أرقام.'; $('#pgNew').focus(); return; }
    if (a !== b) { err.textContent = 'الرقم وتأكيده مش زي بعض.'; $('#pgNew2').focus(); return; }
    const btn = $('#pgSave');
    btn.disabled = true;
    const r = await DB.setTempPin(a).catch(() => null);
    btn.disabled = false;
    if (r && r.ok) { closePinGate(); document.body.classList.remove('modal-open'); toast('اتغيّر الرقم — احفظه', 'ok'); return; }
    err.textContent = r && r.error === 'bad_new' ? 'الرقم الجديد لازم ٦ أرقام.'
      : (r && r.error ? accMsg(r.error) : 'مش حصل، جرّب تاني.');
  };
  $('#pgSave').onclick = save;
  $('#pgNew2').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
  setTimeout(() => { const el = $('#pgNew'); if (el) el.focus(); }, 100);
}
window.__pinGate = () => showPinGate();   /* للاختبار من الكونسول */
async function pinGateCheck() {
  let acc = null;
  try { acc = await DB.account(); } catch (e) { acc = null; }
  if (acc && acc.ok && (acc.pin_temp || acc.needs_pin)) showPinGate();
  return acc;
}

/* ---------- جروب الواتس ----------
   اللينك والكود في مكان واحد. الزرار في الناف بار بيفتح نافذة فيها الكود. */
const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/FLtKuXYUNeB9yv6eIKuzXq?s=qt&p=a&iam=2';
const WHATSAPP_QR_SRC = '/30days/whatsapp-qr.png';
let waLastFocus = null;

function waModal() {
  let m = document.getElementById('waModal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'waModal';
  m.className = 'wam';
  m.hidden = true;
  m.innerHTML = '<div class="wam-box" role="dialog" aria-modal="true" aria-labelledby="waTitle">' +
    '<button class="wam-x" type="button" aria-label="إغلاق">×</button>' +
    '<h3 class="wam-title" id="waTitle">انضم لجروب الواتساب</h3>' +
    '<p class="wam-sub">صوّر الكود من الموبايل، أو دوس الزرار تحت</p>' +
    '<div class="wam-qr"><img src="' + WHATSAPP_QR_SRC + '" alt="كود QR لجروب الواتساب" width="240" height="240"></div>' +
    '<p class="wam-qrnote">صوّر الكود بكاميرا واتساب</p>' +
    '<div class="wam-or"><span>أو</span></div>' +
    '<a class="wam-btn" href="' + WHATSAPP_GROUP_URL + '" target="_blank" rel="noopener">افتح واتساب</a>' +
    '<div class="wam-linkrow"><p class="wam-link">' + WHATSAPP_GROUP_URL + '</p>' +
    '<button class="wam-copy" type="button">انسخ اللينك</button></div>' +
    '</div>';
  document.body.appendChild(m);

  m.querySelector('.wam-x').addEventListener('click', closeWaModal);

  const copyBtn = m.querySelector('.wam-copy');
  const linkEl = m.querySelector('.wam-link');
  copyBtn.addEventListener('click', () => {
    const done = () => {
      const icon = copyBtn.querySelector('svg');
      const old = copyBtn.textContent;
      const set = t => { copyBtn.textContent = t; if (icon) copyBtn.appendChild(icon); };
      set('تم النسخ');
      setTimeout(() => set(old), 2000);
    };
    const fallback = () => {
      const r = document.createRange();
      r.selectNodeContents(linkEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(WHATSAPP_GROUP_URL).then(done).catch(fallback);
    } else { fallback(); }
  });

  // فوكس جوه النافذة، ولفّ بيه جواها
  m.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...m.querySelectorAll('button, a[href]')].filter(el => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  return m;
}
function openWaModal() {
  const m = waModal();
  waLastFocus = document.activeElement;
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  const x = m.querySelector('.wam-x');
  if (x) x.focus();
}
function closeWaModal() {
  const m = document.getElementById('waModal');
  if (m) m.hidden = true;
  document.body.style.overflow = '';
  if (waLastFocus && waLastFocus.focus) waLastFocus.focus();
}
document.addEventListener('keydown', e => {
  const m = document.getElementById('waModal');
  if (e.key === 'Escape' && m && !m.hidden) closeWaModal();
});
function wireWhatsApp() {
  $$('.nav-wa').forEach(a => {
    a.href = WHATSAPP_GROUP_URL;
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener');
    a.addEventListener('click', e => { e.preventDefault(); openWaModal(); });
  });
}

/* ---------- modal ---------- */
/* مفيش قفل بالضغط على الخلفية في أي نافذة (قرار نور): الضغط بره النافذة مش بيقفلها
   عشان الفورم الناقص مايضيعش. القفل بـ✕ أو «إلغاء» أو زرار الحفظ/التأكيد، وEsc زي ما هو. */
function modal(html) {
  let ov = $('#overlay');
  if (!ov) { ov = document.createElement('div'); ov.id = 'overlay'; ov.className = 'overlay'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="mTitle"><button type="button" class="sheet-x" id="mClose" aria-label="اقفل">✕</button>${html}</div>`;
  ov.hidden = false;
  document.body.classList.add('modal-open');
  /* قفل النافذة بـEsc، وبالضغط على الخلفية، وبزرار ✕ — والتمرير وراها بيقف */
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
  document.addEventListener('keydown', onKey, true);
  const x = $('#mClose'); if (x) x.onclick = closeModal;
  ov._clean = () => {
    document.removeEventListener('keydown', onKey, true);
  };
  return ov;
}
/* حفظ موضع السكرول: بنسجّل المكان قبل أي حفظ أو نافذة تأكيد، وبنرجّعه بعد
   إعادة رسم الكروت — على الموبايل الصفحة كانت بتنزل تحت بعد التعديل. */
let __scrollY = null;
function rememberScroll() { __scrollY = window.scrollY; }
function restoreScroll() {
  const y = __scrollY; __scrollY = null;
  if (y == null) return;
  /* رجوع ناعم مش قفزة: smooth، وبنعيدها مرة بعد الرسم لو الطول اتغيّر */
  const go = () => {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const top = Math.min(y, max);
    try { window.scrollTo({ top: top, behavior: 'smooth' }); }
    catch (e) { window.scrollTo(0, top); }
  };
  requestAnimationFrame(go);
  setTimeout(go, 120);
}
const closeModal = () => {
  const ov = $('#overlay');
  if (ov) { killPlayers(ov); ov.hidden = true; if (ov._clean) ov._clean(); }
  document.body.classList.remove('modal-open');
};

/* ---------- فيديو الشرح (YouTube): صورة مصغّرة + زرار، والـiframe بيتحمّل بعد الدوس بس ---------- */
const YT_ID = 'KK0v5ZF5dog';
const YT_TITLE = 'شرح استخدام الموقع في دقيقة';
function ytPosterHtml(id) {
  return `<img src="https://i.ytimg.com/vi/${id}/maxresdefault.jpg" alt="${YT_TITLE}" width="1280" height="720" loading="lazy">
    <button class="ytplay" type="button" aria-label="شغّل فيديو الشرح"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>`;
}
function ytBoxMarkup(cls) {
  return `<div class="ytbox${cls ? ' ' + cls : ''}" data-yt="${YT_ID}">${ytPosterHtml(YT_ID)}</div>`;
}
/* المشغّل بيتمسح خالص لما النافذة تتقفل (✕ / Esc / ضغطة على الخلفية):
   بنفضّي الـsrc وبعدين بنشيل الـiframe، وبنرجّع الصورة المصغّرة مكانه.
   من غير ده كان الصوت بيفضل شغّال في الخلفية لحد ما الصفحة تتعمل refresh. */
function killPlayers(root) {
  if (!root) return;
  root.querySelectorAll('iframe').forEach(f => {
    try { f.src = 'about:blank'; } catch (e) { }
    f.remove();
  });
  root.querySelectorAll('[data-yt]').forEach(box => {
    if (!box.dataset.ytOn) return;
    delete box.dataset.ytOn;
    box.innerHTML = ytPosterHtml(box.dataset.yt || YT_ID);
  });
}
/* مفيش تشغيل تلقائي ومفيش صوت قبل ما المستخدم يدوس: الـiframe مايتخلقش غير بالدوسة */
function ytMount(box) {
  if (!box || box.dataset.ytOn) return;
  box.dataset.ytOn = '1';
  const id = box.dataset.yt || YT_ID;
  box.innerHTML = `<iframe class="ytframe" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&vq=hd1080" title="${YT_TITLE}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
}
function wireYt(root) {
  $$('[data-yt]', root || document).forEach(box => {
    if (box.dataset.ytWired) return;
    box.dataset.ytWired = '1';
    box.onclick = () => ytMount(box);
  });
}
/* نافذة الفيديو: عريضة على الديسكتوب (الفيديو يتعرض بجودة 720) وبتفضل معقولة على الموبايل */
function wideSheet() {
  const sh = document.querySelector('#overlay .sheet');
  if (sh) sh.classList.add('sheet-video');
}
function openHowTo() {
  modal(`<h3 id="mTitle">إزاي تستعمل الموقع؟</h3>
    <p class="sub">دقيقة واحدة تشرح الموقع من أول التسجيل لحد متابعة أهدافك اليومية.</p>
    ${ytBoxMarkup()}`);
  wideSheet();
  wireYt(document);
}
/* نافذة أول زيارة بعد التسجيل — مرة واحدة في عمر العضو، والحالة محفوظة على سجله
   في القاعدة (welcome_seen) مش على الجهاز، فمش هتظهر له على جهاز تاني. */
function maybeWelcome(me) {
  if (!me || !me.id || me.welcomeSeen) return;
  me.welcomeSeen = true;
  DB.seenWelcome().catch(() => { });
  modal(`<h3 id="mTitle">أهلاً بيك في الـ٣٠ يوم</h3>
    <p class="sub">فيديو دقيقة واحدة يوريك الموقع بيشتغل إزاي. تقدر تبدأ على طول، وتتفرج عليه بعدين من زرار «إزاي تستعمل الموقع؟».</p>
    ${ytBoxMarkup()}
    <div class="actions center">
      <button class="btn" id="wStart">ابدأ اليوم الأول</button>
    </div>`);
  wideSheet();
  wireYt(document);
  const st = $('#wStart');
  if (st) st.onclick = closeModal;
}

function openAuth(mode = 'join') {
  const isJoin = mode === 'join';
  modal(`
    <h3 id="mTitle">${isJoin ? 'انضم للمجموعة' : 'ادخل على حسابك'}</h3>
    <p class="sub">${isJoin
      ? 'اكتب اسمك واختار رقم سري من ٦ أرقام. الرقم ده بيفتح تقدمك من أي جهاز، فما تنساهوش.'
      : 'اكتب نفس الاسم والرقم السري اللي اخترتهم أول مرة.'}</p>
    <div class="field"><label>الاسم (٢٤ حرف كحد أقصى)</label><input class="inp" id="jName" autocomplete="off" maxlength="24" placeholder="مثال: أحمد"></div>
    ${isJoin ? `<div class="field"><label>كود الدعوة (لو الأدمن مفعّله)</label><input class="inp" id="jCode" autocomplete="off" placeholder="سيبه فاضي لو مفيش كود"></div>` : ''}
    <div class="field"><label>الرقم السري (٦ أرقام)</label>
      <div class="pinwrap">
        <input class="inp pin" id="jPin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="••••••" style="letter-spacing:10px;text-align:center;font-size:22px;direction:ltr">
        <button type="button" class="pinclear" id="jPinClear" aria-label="مسح الرقم">مسح${BICON.clear}</button>
      </div></div>
    <div class="err" id="jErr"></div>
    <div class="actions">
      <button class="btn" id="jGo">${isJoin ? 'انضم' : 'ادخل'}</button>
      <button class="btn ghost" id="jCancel">إلغاء</button>
    </div>
    <button class="link" id="jSwitch">${isJoin ? 'عندك حساب بالفعل؟ ادخل' : 'لسه مسجلتش؟ انضم'}</button>`);
  $('#jCancel').onclick = closeModal;
  $('#jSwitch').onclick = () => openAuth(isJoin ? 'login' : 'join');
  $('#jGo').onclick = () => (isJoin ? submitJoin() : submitLogin());
  $('#jPin').addEventListener('keydown', e => { if (e.key === 'Enter') (isJoin ? submitJoin() : submitLogin()); });
  $('#jName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); (isJoin ? submitJoin() : submitLogin()); } });
  const jc = $('#jCode');
  if (jc) jc.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submitJoin(); } });
  pinWire('#jPin', '#jPinClear');
  setTimeout(() => $('#jName').focus(), 60);
}

const ERRS = {
  name_taken: 'الاسم ده مستخدم بالفعل. لو ده انت، ادخل برقمك السري.',
  not_found: 'الاسم أو الرقم السري غلط. اتأكد منهم أو انضم.',
  bad_login: 'الاسم أو الرقم السري غلط. اتأكد منهم أو انضم.',
  bad_pin: 'الرقم السري غلط.',
  bad_code: 'كود الدعوة غلط. خده من أدمن المجموعة.',
  bad_name: 'الاسم لازم يكون من حرفين لـ٢٤ حرف.',
  too_many: 'التسجيل مقفول دلوقتي — جرّب تاني بعد شوية.',
  locked: 'جرّبت كتير. استنى ١٠ دقايق وجرب تاني.',
  disabled: 'حسابك متوقف. كلّم أدمن المجموعة عشان يرجّعه.',
  rate_limited: 'محاولات كتير من الجهاز ده. استنى شوية وجرّب تاني.',
  failed: 'حصلت مشكلة، جرّب تاني.'
};

/* رسالة خطأ الدخول: لو القاعدة رجّعت مدة انتظار بالثواني بنقولها بصراحة
   بدل رسالة عامة، عشان العضو يعرف يستنى قد إيه بالظبط */
function authErrText(r) {
  const s = Number((r && r.retryAfter) || 0);
  if (s > 0) {
    if (s <= 90) return `محاولات كتير. استنى ${AR(s)} ثانية وجرّب تاني.`;
    return `محاولات كتير. استنى ${AR(Math.ceil(s / 60))} دقيقة وجرّب تاني.`;
  }
  return ERRS[(r && r.error)] || ERRS.failed;
}

async function submitJoin() {
  const name = $('#jName').value.trim(), pin = $('#jPin').value.trim(), err = $('#jErr');
  const codeEl = $('#jCode');
  const code = codeEl ? codeEl.value.trim() : '';
  err.textContent = '';
  if (name.length < 2) { err.textContent = 'اكتب اسمك (حرفين على الأقل).'; return; }
  if (name.length > 24) { err.textContent = 'الاسم أقصى حاجة ٢٤ حرف.'; return; }
  if (!/^\d{6}$/.test(pin)) { err.textContent = 'الرقم السري لازم ٦ أرقام.'; return; }
  $('#jGo').disabled = true;
  try {
    const r = await DB.join(name, pin, code);
    if (!r.ok) { err.textContent = authErrText(r); return; }
    closeModal(); location.href = 'progress.html';
  } catch (e) { err.textContent = ERRS.failed; }
  finally { $('#jGo').disabled = false; }
}

async function submitLogin() {
  const name = $('#jName').value.trim(), pin = $('#jPin').value.trim(), err = $('#jErr');
  err.textContent = '';
  if (name.length < 2) { err.textContent = 'اكتب اسمك.'; return; }
  if (!/^\d{6}$/.test(pin)) { err.textContent = 'الرقم السري لازم ٦ أرقام.'; return; }
  $('#jGo').disabled = true;
  try {
    const r = await DB.login(name, pin);
    if (!r.ok) { err.textContent = authErrText(r); return; }
    closeModal(); location.href = 'progress.html';
  } catch (e) { err.textContent = ERRS.failed; }
  finally { $('#jGo').disabled = false; }
}

/* ---------- index ---------- */
async function pageIndex() {
  await renderHeader();
  wireYt(document);
  const me = await DB.me().catch(() => null);
  const cta = $('#joinCta');
  if (cta) {
    if (me) {
      /* العضو المسجّل مش محتاج ينضم تاني: شريط صغير مكان كارت الانضمام، والفيديو بيفتح في نافذة */
      cta.innerHTML = `<div class="howto-strip">
        <div class="howto-txt"><h2 class="journey-title">إزاي تستعمل الموقع؟</h2><p class="journey-sub">فيديو دقيقة واحدة يوريك الموقع من أول التسجيل لحد متابعة أهدافك اليومية.</p></div>
        <button class="btn" type="button" id="homeHowTo"><span>شوف الفيديو</span><svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>
      </div>`;
      const hh = $('#homeHowTo');
      if (hh) hh.onclick = openHowTo;
    } else {
      const b = $('#joinGo'), l = $('#joinLogin');
      if (b) b.onclick = () => openAuth('join');
      if (l) l.onclick = () => openAuth('login');
    }
  }
  /* أي زرار انضمام/تسجيل في صفحة التعريف بيظهر للزائر بس — العضو المسجّل داخل المجموعة خلاص */
  const bottomCta = document.querySelector('.join-cta');
  if (bottomCta) bottomCta.hidden = !!me;
  const qs = new URLSearchParams(location.search);
  if (!me && qs.get('join')) openAuth('join');
  else if (!me && qs.get('login')) {
    const note = $('#loginNotice');
    if (note) note.hidden = false;
    openAuth('login');
  }
}

/* ---------- progress ---------- */
async function pageProgress() {
  try { history.scrollRestoration = 'manual'; } catch (e) { }
  const fromHash = (location.hash || '').match(/^#d(\d+)$/);
  const wantDay = fromHash ? Math.min(Math.max(+fromHash[1], 1), DAYS) : null;
  /* نداء واحد بيجيب العضو وأيامه وعدّاد التقدم وهدف اليوم، والمكتبة بتتحمّل معاه بالتوازي */
  /* المكتبة بتتحمّل مع الصفحة (مصادر اليوم بتتجاب كمان في loadDay) */
  const [boot] = await Promise.all([
    DB.progressPage(wantDay).catch(() => null),
    loadLib()
  ]);
  if (boot && boot.me) ME_CACHE = boot.me;
  await renderHeader();
  const me = (boot && boot.me) || await DB.me().catch(() => null);
  if (!me) { location.href = 'index.html?login=1'; return; }
  const howBtn = $('#howToBtn');
  if (howBtn) howBtn.onclick = openHowTo;
  /* الترحيب بيظهر بعد ما الصفحة ترسم، ومش بيوقف حاجة */
  setTimeout(() => maybeWelcome(me), 700);

  const doneCount = Math.min(me.doneCount || 0, DAYS);
  const finished = doneCount >= DAYS;
  const currentDay = finished ? DAYS : doneCount + 1;

  /* علامة الصح بقت لكل يوم من حالته هو، مش من العدّاد المتصل:
     يوم خلص بالكامل بيفضل عليه ✓ حتى لو يوم قبله رجع «لسه».
     dayDone: d -> true / false / null (لسه مش معروف) */
  const dayDone = {};
  /* خريطة الأيام من نداء واحد (get_days_v2): d -> {states, status} */
  const dayMap = {};
  const isDone = d => dayDone[d] === true || (dayDone[d] == null && d <= doneCount);
  const statusOf = arr => {
    const st = arr || [];
    if (!st.some(v => v && v !== 'todo')) return 'untouched';
    return st.every(v => v === 'done') ? 'complete' : 'partial';
  };
  const statusDone = st => st === 'complete' ? true : (st === 'partial' ? false : null);

  /* اليوم المفتوح: افتراضيًا اللي العضو واقف عنده، وأي يوم من الشريط */
  let openDay = wantDay || currentDay;

  /* التقدم بالأيام: اليوم بيتقفل لما كل أهدافه تبقى «خلصته».
     الرقم بييجي من progress_totals_v2 في القاعدة، ومفيش حساب محلي بديل. */
  const totals = (boot && boot.totals) || await DB.goalTotals().catch(() => null);
  const daysDone = totals && typeof totals.daysDone === 'number' ? totals.daysDone : null;
  const daysTotal = (totals && typeof totals.daysTotal === 'number' && totals.daysTotal) ? totals.daysTotal : DAYS;

  $('#greet').innerHTML = 'أهلاً <span class="who-name">' + esc(me.name) + '</span>';
  /* العنوان بيتبع اليوم المفتوح، وبرقم اليوم بس */
  const paintEyebrow = () => { $('#eyebrow').textContent = `اليوم ${AR(openDay)}`; };
  paintEyebrow();
  if (daysDone === null) {
    $('#doneLabel').textContent = `— يوم خلصته من ${AR(daysTotal)}`;
    $('#pct').textContent = 'العدد مش متاح دلوقتي';
  } else {
    $('#doneLabel').textContent = `${AR(daysDone)} يوم خلصته من ${AR(daysTotal)}`;
    $('#pct').textContent = `${AR(Math.round(daysDone / daysTotal * 100))}٪ من الطريق`;
  }

  const segs = $('#segs');
  const paintStrip = () => {
    segs.innerHTML = '';
    for (let d = 1; d <= DAYS; d++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pday' + (isDone(d) ? ' done' : '') +
        (d === currentDay ? ' now' : '') + (d === openDay ? ' on' : '');
      b.innerHTML = `<svg class="pday-chk" viewBox="0 0 60 44" aria-hidden="true" focusable="false"><path d="M6 22 L20 36 L54 2"/></svg>` +
        `<span class="pday-box"><span class="pday-n">${AR(d)}</span></span>`;
      b.setAttribute('aria-current', d === openDay ? 'true' : 'false');
      b.setAttribute('aria-label', 'اليوم ' + AR(d) + (isDone(d) ? ' — خلص' : ''));
      if (isDone(d)) b.setAttribute('title', 'اليوم ' + AR(d) + ' خلص');
      b.onclick = () => {
        if (d === openDay) return;
        openDay = d;
        if (history.replaceState) history.replaceState(null, '', '#d' + d);
        paintStrip();
        paintEyebrow();
        loadDay(d);
      };
      segs.appendChild(b);
    }
  };

  /* الشريط كله من نداء واحد: بنقرا الـ٣٠ يوم مرة واحدة وبنرسم على أساسها */
  const refreshDone = async () => {
    try {
      const map = (boot && boot.days) || await DB.allDayStates();
      for (let d = 1; d <= DAYS; d++) {
        const e = map ? map[d] : null;
        if (e) { dayMap[d] = e; dayDone[d] = statusDone(e.status); }
        else dayDone[d] = null;
      }
      paintStrip();
    } catch (e) { }
  };

  /* حالة اليوم المفتوح من نفس النداء. لو الخريطة ما وصلتش بنرجع للقراءة الفردية */
  const stateFor = async (D) => {
    const e = dayMap[D];
    if (e && Array.isArray(e.states)) return { states: e.states };
    return DB.dayState(D);
  };

  /* البودكاست العامة لليوم — مش مربوطة بأي هدف */
  /* كل يوم من ١ لـ٣٠ ليه حلقة بودكاست في /audio/ep-dNN.mp3 */

  const host = $('#taskHost');

  /* نفس شكل DB.task بالظبط، عشان نداء الصفحة الأول يمشي على نفس المسار */
  const normTask = t => {
    if (!t) return null;
    const out = { goals: [], sources: [] };
    (t.goals || []).forEach((g, i) => {
      const v = String(g || '').trim();
      if (v) { out.goals.push(v); out.sources.push((Array.isArray(t.sources) && t.sources[i]) || null); }
    });
    return out;
  };

  /* أول ما الصفحة تفتح: نروح على نقطة العضو الحالية — أقرب هدف لسه مخلصوش
     (الشغال عليه الأول)، بسكرول ناعم وتمييز خفيف. مرة واحدة بس عند الفتح،
     مش لما العضو يتنقل بين الأيام بنفسه. */
  let focusedOnce = false;
  /* بنستنى ارتفاع اليوم يثبت (٣ فريمات من غير أي تغيير) قبل ما نسكرول:
     أي نمو في المحتوى بعد السكرول بيتسجل layout shift (CLS)، والسكرول نفسه لأ. */
  const whenHeightSettles = (el, maxMs) => new Promise(resolve => {
    const t0 = performance.now();
    let last = -1, steady = 0;
    const tick = () => {
      const h = el ? Math.round(el.getBoundingClientRect().height) : 0;
      if (h === last) steady++; else { steady = 0; last = h; }
      if (steady >= 3 || performance.now() - t0 > (maxMs || 1200)) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const focusCurrentGoal = async (states) => {
    const rows = $$('#goalRows .goal-row');
    if (!rows.length) return;
    const st = i => (states && states[i]) || 'todo';
    let idx = rows.findIndex((_, i) => st(i) === 'doing');
    if (idx < 0) idx = rows.findIndex((_, i) => st(i) !== 'done');
    if (idx < 0) return;
    const el = rows[idx];
    /* ننتظر استقرار الارتفاع قبل أي حساب للمواضع */
    await whenHeightSettles(document.querySelector('#taskSection') || (el && el.parentElement), 1200);
    if (!document.contains(el)) return;
    const head = document.querySelector('.site-head');
    const off = (head ? head.offsetHeight : 0) + 14;
    const smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const goTo = (top) => {
      window.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' });
      /* لو المتصفح مش بيعمل سكرول ناعم، منسيبش العضو فوق — ننزل على الهدف مباشرة */
      setTimeout(() => { if (window.scrollY < 4 && top > 40) window.scrollTo(0, top); }, 600);
    };
    /* الهدف الأول لسه مخلصوش؟ يبقى مانزلش عليه — نقف عند رأس «أهداف اليوم»
       عشان بلوك البودكاست اللي فوقه يبان تحته على طول. */
    if (st(0) !== 'done') {
      const th = document.querySelector('.task > .taskhead');
      if (th) {
        const top = Math.max(0, Math.round(th.getBoundingClientRect().top + window.scrollY - off));
        goTo(top);
        return;
      }
    }
    /* الهدف يتوسّط الشاشة تقريبًا، فيبان فوقه عنوان «أهداف اليوم» وتحته باقي الأهداف */
    const vh = window.innerHeight || 800;
    const rh = el.getBoundingClientRect().height || 90;
    const lead = Math.max(off, Math.round((vh - rh) / 2) - 30);
    const target = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - lead));
    goTo(target);
  };

  /* الرندر بياخد رقم اليوم مثبّت (D) مش المتغير المفتوح، عشان ما يحصلش خلط
     بين يوم ويوم لو اتنقلت بسرعة والرد لسه ما وصلش. */
  const loadDay = async (day) => {
    const D = day;
    host.innerHTML = '<p class="loading">بيحمّل…</p>';
    /* مصادر اليوم ده بس — مش المكتبة كلها */
    await ensureDaySources(D);
    const [task, st] = await Promise.all([
      (boot && boot.day === D && boot.task) ? Promise.resolve(normTask(boot.task)) : DB.task(D).catch(() => undefined),
      stateFor(D).catch(() => undefined)
    ]);
    if (D !== openDay) return;          /* اتنقلت ليوم تاني — الرندر الجديد هو اللي يكمل */

    const readOk = !!st;
    const goals = task ? (task.goals || []).map(x => String(x || '').trim()).filter(Boolean) : [];
    const sources = (task && task.sources) || [];
    const cur = goals.map((_, i) => (((st && st.states) || [])[i]) || 'todo');

    /* زرار التصفير مالوش علاقة بوجود أهداف: بيظهر لأي يوم ليه حالة عند العضو نفسه
       (خلص أو شغال عليه)، أو الشريط بيعتبره مخلص. اليوم اللي ملهوش أي حالة ملهوش زرار. */
    const ownStates = (st && st.states) || [];
    const hasOwnState = ownStates.some(v => v && v !== 'todo') || D <= doneCount;

    const head = `
        <div class="taskhead">
          <span class="tag">أهداف اليوم ${AR(D)}</span>
          <span class="taskhead-acts">
            ${D !== currentDay ? `<button class="btn ghost sm" id="backToday" type="button">ارجع لليوم ${AR(currentDay)}</button>` : ''}
            <button class="btn danger sm" id="resetMyDay" type="button">تصفير اليوم</button>
          </span>
        </div>
        ${D !== currentDay ? `<p class="quiet">${D < currentDay ? 'انت بتشوف يوم فات' : 'انت بتشوف يوم لسه جاي'}</p>` : ''}
        ${(finished && D === currentDay) ? `<p class="quiet">خلصت الـ٣٠ يوم. تقدر ترجع تراجع أي يوم من الشريط.</p>` : ''}`;

    /* مصادر على مستوى اليوم نفسه (مش تابعة لهدف) — زي حلقة البودكاست.
       بتتحفظ بـtopic = 'day' وبتتعرض فوق الأهداف. */
    const isEp = r => /(^|\/)ep-d\d+\.mp3$/i.test(String(r.url || r.path || ''));
    /* حلقة اليوم نفسها مش بتتعرض ككارت في صفحة اليوم — بلوك البودكاست القديم هو مكانها،
       وبنستخدم صفها في شريط العنوان بس */
    const epRow = LIB.find(r => Number(r.day) === Number(D) && String(r.topic || '') === 'day' && isEp(r));
    const dayRows = LIB.filter(r => Number(r.day) === Number(D) && String(r.topic || '') === 'day' && !isEp(r));
    const dayBlock = dayRows.length
      ? `<div class="daysrc" id="daySrcBlock">
           <div class="taskhead"><span class="tag">مصادر اليوم</span></div>
           ${dayRows.map((r, i) => (r.kind === 'audio' ? dayAudioCardHtml(r, i + 1) : srcPanelHtml(r, i + 1, ''))).join('')}
         </div>`
      : '';

    const podSrc = `audio/ep-d${String(D).padStart(2, '0')}.mp3`;
    /* «البودكاست» عنوان ثابت مش زرار — الكلمة + أيقونة الهيدفون، والمشغل اللي تحته بيتحكم في كل حاجة */
    /* سطر واحد فوق: [🎧 البودكاست · عنوان الحلقة] — وتحته المشغل بعرض البلوك */
    const podHost = `<div class="podblock">
           <div class="podrow">
             <span class="pod-title" style="display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;white-space:nowrap;color:var(--warn);font-weight:800;font-size:15px">البودكاست${BICON.pod}</span>
             ${epRow && epRow.title ? `<span class="podhead">${esc(epRow.title)}</span>` : ''}
           </div>
           <div class="podbox" id="podHost"><audio controls preload="metadata" src="${podSrc}"></audio></div>
         </div>`;

    const body = !readOk
      ? `<div class="empty"><div class="ico">!</div><b>مش قادر أقرا حالة اليوم ${AR(D)}</b><p>القراءة فشلت، ومفيش أي حاجة اتغيّرت. حدّث الصفحة وجرّب تاني.</p></div>`
      : (!goals.length
        ? `<div class="empty"><div class="ico">…</div><b>أهداف اليوم ${AR(D)} لسه ما اتكتبتش</b><p>الأهداف بتتكتب من صفحة الإدارة. لما تنزل أهداف اليوم ${AR(D)} هتلاقيها هنا على طول.</p></div>`
        : `<div class="goals" id="goalRows">
            ${goals.map((g, i) => `
              <div class="goal-row" data-g="${i}">
                <span class="gnum">${AR(i + 1)}</span>
                <div class="t">
                  <b>${esc(g)}</b>
                  <div class="pills" data-goal="${i}">
                    ${STATES.map(s => `<button type="button" class="pill ${s.c}" data-v="${s.k}" aria-pressed="${cur[i] === s.k}">${s.t}</button>`).join('')}
                  </div>
                  ${goalSources(D, i + 1, g)}
                </div>
              </div>`).join('')}
          </div>`);

    host.innerHTML = `
      <div class="task">
        ${head}
      ${podHost}
        ${dayBlock}
        ${body}
        <div class="taskacts"></div>
      </div>`;

    async function commit() {
      /* لو قراءة الحالة فشلت مبنكتبش حاجة: ممنوع نكتب «لسه» على يوم ما قارناهوش */
      if (!readOk) { toast('مش قادر أقرا حالة اليوم، حدّث الصفحة وجرّب تاني', 'err'); return; }
      try {
        const r = await DB.saveDay(D, cur);
        if (r && r.completed) {
          toast(D === currentDay
            ? (r.doneCount >= DAYS ? 'خلصت الـ٣٠ يوم!' : `خلصت اليوم ${AR(D)}. بكرة نكمّل.`)
            : `خلصت اليوم ${AR(D)}`, 'ok');
          setTimeout(() => location.reload(), 900);
        } else { toast('اتحفظ', 'ok'); }
      } catch (e) { toast('مش اتحفظ، جرّب تاني', 'err'); }
    }

    if (readOk) {
      $$('.pills', host).forEach(g => {
        const i = +g.dataset.goal;
        $$('button', g).forEach(b => b.onclick = () => {
          cur[i] = b.dataset.v;
          $$('button', g).forEach(x => x.setAttribute('aria-pressed', x === b));
          dayMap[openDay] = { states: cur.slice(), status: statusOf(cur) };
          dayDone[openDay] = statusDone(dayMap[openDay].status);
          paintStrip();
          commit();
        });
      });
    }

    /* مصدر نصّي: الزرار بيفتح النص ويقفله في نفس المكان */
    $$('[data-src-toggle]', host).forEach(b => b.onclick = () => {
      const t = b.closest('.t');
      const box = t && t.querySelector('.gsrc-body');
      if (!box) return;
      box.hidden = !box.hidden;
      b.textContent = box.hidden ? 'اقرا النص' : 'اقفل النص';
      b.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
    });

    /* البودكاست: بيشتغل في نفس الصفحة — مفيش أي انتقال لصفحة تانية */
    /* العنوان ثابت — مفيش أي أكشن هنا، المشغل نفسه هو اللي بيتحكم */

    const back = $('#backToday');
    if (back) back.onclick = () => {
      openDay = currentDay;
      if (history.replaceState) history.replaceState(null, '', '#d' + openDay);
      paintStrip(); paintEyebrow(); loadDay(openDay);
    };

    /* تصفير اليوم: نافذة تأكيد واحدة */
    const btn = $('#resetMyDay');
    if (btn) btn.onclick = () => askConfirm({
      title: 'تأكيد تصفير اليوم',
      detail: 'حالة اليوم هترجع «لسه» عندك انت بس',
      onOk: async () => {
        const r = await DB.resetDay(D).catch(() => null);
        if (!r || !r.ok) {
          toast(r && r.error === 'needs_sql' ? 'محتاج تشغّل ملف upgrade-v4 الأول' : 'مش اتصفّر، جرّب تاني', r && r.error === 'needs_sql' ? 'warn' : 'err');
          return;
        }
        toast('اليوم ' + AR(D) + ' رجع «لسه»', 'ok');
        setTimeout(() => location.reload(), 800);
      }
    });

    /* أول فتحة للصفحة: ننط على نقطة العضو، إلا لو هو جاي على يوم محدد باللينك */
    if (!focusedOnce) {
      focusedOnce = true;
      if (!wantDay && readOk) focusCurrentGoal(cur);   /* السكرول في نفس فريم الرند: قبل أول paint للمحتوى */
    }
  };

  paintStrip();
  await refreshDone();
  loadDay(openDay);
}

/* ---------- مقاطع فيديو المكتبة: نافذة بمشغّل مضمّن بيبدأ ويقف على المقطع ---------- */
function ytIdFromUrl(u) {
  const m = String(u || '').match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
function clipEmbedUrl(id, start, end) {
  const p = new URLSearchParams({ autoplay: '1', rel: '0', modestbranding: '1', vq: 'hd1080', hl: 'ar', cc_lang_pref: 'ar', playsinline: '1' });
  if (start !== null && start !== undefined && start !== '') p.set('start', String(start));
  if (end !== null && end !== undefined && end !== '') p.set('end', String(end));
  return `https://www.youtube-nocookie.com/embed/${id}?${p.toString()}`;
}
function clipNum(x) {
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}
function clipBtn(v) {
  const s0 = clipNum(v.startSec), e0 = clipNum(v.endSec);
  return `<button class="btn vid-btn" type="button" data-clip-id="${esc(ytIdFromUrl(v.url))}" data-clip-start="${s0 === null ? '' : s0}" data-clip-end="${e0 === null ? '' : e0}" data-clip-title="${esc(v.title || '')}" data-clip-goal="${esc(v.goal || '')}" data-clip-meta="${esc(v.meta || '')}">افتح الفيديو${BICON.play}</button>`;
}
function openClip(v) {
  const id = v.id || ytIdFromUrl(v.url);
  if (!id) { toast('اللينك ده مش فيديو يوتيوب', 'warn'); return; }
  const s0 = clipNum(v.startSec), e0 = clipNum(v.endSec);
  const start = s0;
  const end = (e0 !== null && (start === null || e0 > start)) ? e0 : null;
  const goalName = String(v.goal || '').trim();
  /* زي نافذة الشرح: صورة الفيديو الأول وزرار تشغيل، والمشغّل مايتحمّلش غير بالدوسة */
  modal(`<div class="clip-h" id="mTitle">
      ${goalName ? `<b class="clip-goal">${esc(goalName)}</b>` : ''}
      <span class="clip-title">${esc(v.title || 'فيديو')}</span>
    </div>
    <div class="ytbox clip-poster">
      <img src="https://i.ytimg.com/vi/${esc(id)}/maxresdefault.jpg" alt="${esc(v.title || 'فيديو')}" width="1280" height="720" loading="eager">
      <button class="ytplay" type="button" aria-label="شغّل الفيديو"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>
    </div>`);
  wideSheet();
  const pbox = document.querySelector('#overlay .clip-poster');
  if (pbox) {
    /* مش كل فيديو له صورة maxres — نرجع للصورة العادية */
    const pimg = pbox.querySelector('img');
    if (pimg) pimg.onerror = () => { pimg.onerror = null; pimg.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; };
    pbox.onclick = () => {
      if (pbox.dataset.playing) return;
      pbox.dataset.playing = '1';
      pbox.innerHTML = `<iframe class="ytframe" src="${esc(clipEmbedUrl(id, start, end))}" title="${esc(v.title || 'فيديو')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    };
  }
}
/* أي كارت فيديو في الموقع بيفتح النافذة دي */
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-clip-id]');
  if (!b) return;
  ev.preventDefault();
  openClip({
    id: b.dataset.clipId, title: b.dataset.clipTitle || '', meta: b.dataset.clipMeta || '',
    goal: b.dataset.clipGoal || '', startSec: b.dataset.clipStart, endSec: b.dataset.clipEnd
  });
});

/* فتح وقفل صندوق المصدر: من شريط العنوان أو السهم بس — الدوس جوه المحتوى ميعملش حاجة */
/* تشغيل الفيديو مكانه جوه الصف — نفس المقاس وبيانات المقطع، من غير أي نافذة */
document.addEventListener('click', ev => {
  const box = ev.target.closest && ev.target.closest('[data-src-play]');
  if (!box || box.dataset.playing) return;
  const id = box.dataset.yt || '';
  if (!id) return;
  /* فيديو واحد بس شغال في الصفحة كلها */
  document.querySelectorAll('[data-src-play][data-playing]').forEach(b => { if (b !== box) resetPlayBox(b); });
  box.dataset.playing = '1';
  const start = clipNum(box.dataset.start), end = clipNum(box.dataset.end);
  box.innerHTML = `<iframe class="ytframe" src="${esc(clipEmbedUrl(id, start, end))}" title="${esc(box.dataset.title || 'فيديو')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  /* الـiframe بياخد الفوكس، وأول كليك على الصفحة بعد كده بيتاكل.
     لما الماوس يخرج من صندوق الفيديو بنرجّع الفوكس للصفحة على طول. */
  const ifr = box.querySelector('iframe');
  if (ifr) {
    ifr.addEventListener('mouseleave', () => { try { window.focus(); } catch (e) { } });
  }
});

/* الفيديو بيتقفل لما يخرج من الشاشة: مفيش iframe شغال وأنت بتقرا مصدر تاني */
function resetOffscreenPlayers() {
  const vh = window.innerHeight || 0;
  document.querySelectorAll('[data-src-play][data-playing]').forEach(b => {
    const r = b.getBoundingClientRect();
    const seen = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    if (seen < Math.min(r.height * 0.35, 120)) resetPlayBox(b);
  });
}
window.addEventListener('scroll', resetOffscreenPlayers, { passive: true });
window.addEventListener('resize', resetOffscreenPlayers);

document.addEventListener('click', ev => {
  const h = ev.target.closest && ev.target.closest('.src-h');
  if (!h) return;
  const id = h.getAttribute('aria-controls') || '';
  const box = id ? document.getElementById(id) : null;
  const open = h.getAttribute('aria-expanded') === 'true';
  h.setAttribute('aria-expanded', open ? 'false' : 'true');
  if (box) { box.hidden = open; if (open) resetInlinePlayer(box); }
  const key = h.getAttribute('data-src-id') || '';
  if (key) { if (open) SRC_OPEN.delete(key); else SRC_OPEN.add(key); }
});

/* ---------- group ---------- */
async function pageGroup() {
  await renderHeader();
  const host = $('#groupHost'), chips = $('#groupChips');
  let members = [], loadFailed = false;
  try { members = await DB.members(); } catch (e) { members = []; loadFailed = true; }
  if (loadFailed) {
    chips.innerHTML = '';
    host.innerHTML = `<div class="empty"><div class="ico">!</div><b>مش قادر أجيب بيانات المجموعة</b><p>اتأكد من النت وجرّب تحديث الصفحة.</p><button class="btn" type="button" data-reload>حدّث الصفحة</button></div>`;
    { const rb = host.querySelector('[data-reload]'); if (rb) rb.onclick = () => location.reload(); }
    return;
  }
  /* الحساب المعطّل مش بيظهر في صفحة المجموعة خالص — الفلترة على حالة الحساب
     نفسها (disabled) قبل أي رسم، مش إخفاء بصري */
  members = members.filter(m => !m.disabled);
  /* الترتيب: الأدمن مثبّت الأول في الوضعين. «الافتراضي» = الأقدم انضمامًا،
     و«التقدم» = الأكتر تقدمًا الأول (والأقدم انضمامًا بيفصل في التعادل). */
  const byJoin = (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
  const sorters = {
    def: (a, b) => (Number(!!b.isAdmin) - Number(!!a.isAdmin)) || byJoin(a, b),
    progress: (a, b) => (Number(!!b.isAdmin) - Number(!!a.isAdmin)) || ((b.doneCount || 0) - (a.doneCount || 0)) || byJoin(a, b)
  };
  /* الترقيم: ٥ أعضاء في الصفحة — نفس رقم مكتبة المصادر ولوحة الإدارة */
  const GPER = 5;
  let gPage = 1;
  let sortMode = 'def';
  members.sort(sorters[sortMode]);

  if (!members.length) {
    chips.innerHTML = '';
    host.innerHTML = `<div class="empty"><div class="ico">◔</div><b>مفيش حد سجل لسه</b><p>أول ما حد يدوس «انضم» ويكتب اسمه، هيظهر هنا بتقدمه.</p></div>`;
    return;
  }
  const avg = members.reduce((a, m) => a + (m.doneCount || 0), 0) / members.length;
  chips.innerHTML = `
    <div class="chip"><b>${AR(members.length)}</b><span>${members.length === 1 ? 'عضو مسجل' : 'أعضاء مسجلين'}</span></div>
    <div class="chip"><b>${AR(Math.round(avg * 10) / 10)}</b><span>متوسط الأيام المكتملة</span></div>`;

  let head = '<thead><tr><th>العضو</th>';
  for (let d = 1; d <= DAYS; d++) head += `<th>${AR(d)}</th>`;
  head += '</tr></thead>';

  const paintMembers = () => {
  const pages = Math.max(1, Math.ceil(members.length / GPER));
  gPage = Math.min(Math.max(1, gPage), pages);
  const view = members.slice((gPage - 1) * GPER, gPage * GPER);
  const rows = view.map(m => {
    const done = Math.min(m.doneCount || 0, DAYS), cur = done + 1;
    let cells = '';
    for (let d = 1; d <= DAYS; d++) {
      const c = d <= done ? 'done' : (d === cur && cur <= DAYS ? 'now' : '');
      cells += `<td><span class="dot ${c}"></span></td>`;
    }
    return `<tr><th><span class="who-name">${esc(m.name)}</span><small class="ok">بدأ ${fmtDate(m.createdAt)}</small></th>${cells}</tr>`;
  }).join('');

  const cards = view.map(m => {
    const done = Math.min(m.doneCount || 0, DAYS), cur = done + 1;
    let strip = '';
    for (let d = 1; d <= DAYS; d++) {
      const c = d <= done ? 'done' : (d === cur && cur <= DAYS ? 'now' : '');
      strip += `<i class="${c}"></i>`;
    }
    const where = done >= DAYS ? 'خلص الـ٣٠ يوم' : `واقف عند اليوم ${AR(cur)}`;
    return `<div class="gcard"><div class="gcard-top"><b class="who-name">${esc(m.name)}</b><span>${AR(done)} من ${AR(DAYS)}</span></div>
      <div class="strip">${strip}</div><div class="gcard-foot">${where} · بدأ ${fmtDate(m.createdAt)}</div></div>`;
  }).join('');

  host.innerHTML = `<div class="tbl-scroll"><table>${head}<tbody>${rows}</tbody></table></div><div class="gcards">${cards}</div>`
    + libNavHtml(view.length, members.length, gPage, pages, 'gp-nav');
  $$('[data-pg]', host).forEach(b => b.onclick = () => {
    const a = b.dataset.pg;
    gPage = a === 'first' ? 1 : a === 'last' ? pages : a === 'prev' ? gPage - 1 : gPage + 1;
    paintMembers();
    const nav = host.querySelector('.libnav');
    if (nav) nav.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  };

  paintMembers();

  /* زراير الترتيب: الافتراضي (محدد من الأول) والتقدم */
  $$('[data-gsort]').forEach(b => {
    b.onclick = () => {
      const mode = b.dataset.gsort === 'progress' ? 'progress' : 'def';
      if (mode === sortMode) return;
      sortMode = mode;
      gPage = 1;
      members.sort(sorters[sortMode]);
      $$('[data-gsort]').forEach(x => {
        const on = x === b;
        x.classList.toggle('on', on);
        x.classList.toggle('ghost', !on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      paintMembers();
    };
  });
}

/* ---------- library ---------- */
const KIND = {
  image: { t: 'صورة',  c: 'img',   act: 'اعرض الصورة' },
  file:  { t: 'ملف',   c: 'pdf',   act: 'افتح الملف' },
  audio: { t: 'صوت',   c: 'audio', act: 'اسمع' },
  video: { t: 'فيديو', c: 'vid',   act: 'شغّل' },
  link:  { t: 'لينك',  c: 'link',  act: 'افتح' },
  text:  { t: 'نص',    c: 'txt',   act: '' }
};
const KIND_NAMES = [['all','الكل'],['image','صور'],['video','فيديو'],['audio','صوت'],['file','ملفات'],['link','لينكات'],['text','نصوص']];

/* مصدر الهدف: سطر صغير تحت نص الهدف — نوع المصدر + زرار بيفتحه.
   الهدف اللي ملهوش مصدر ما بيطلعش له سطر خالص. */
const SRC_KIND = {
  video: { t: 'فيديو', c: 'vid',   act: 'اتفرج' },
  audio: { t: 'صوت',   c: 'audio', act: 'اسمع' },
  image: { t: 'صورة',  c: 'img',   act: 'شوف الصورة' },
  text:  { t: 'نص',    c: 'txt',   act: 'اقرا النص' },
  link:  { t: 'لينك',  c: 'link',  act: 'افتح اللينك' }
};
/* الأيام اللي ليها صفحة مصادر تعلّم مربوطة (أول ٣ أيام) — عدد المصادر لكل هدف */
const STUDY = { 1: [2, 1, 1], 2: [1, 1, 1], 3: [2, 1, 1] };
const SRC_PENDING = '<div class="gsrc gsrc-pend"><span class="gsrc-k pend">المصدر</span><span class="gsrc-t">المصدر بيتجهز</span></div>';
function hasSource(s) {
  if (s && s.kind === 'library') return !!s.count;
  return !!(s && s.kind && (String(s.url || '').trim() || String(s.body || '').trim()));
}
function goalSource(s, D, i) {
  const n = libFor(D, i + 1).length;
  if (n) {
    return `<a class="gsrc gsrc-link" href="sources.html#d${D}-goal${i + 1}">` +
      `<span class="gsrc-k link">مصادر التعلّم</span><span class="gsrc-t">${AR(n)} ${n === 1 ? 'مصدر' : 'مصادر'}</span></a>`;
  }
  if (!hasSource(s)) return SRC_PENDING;
  const k = SRC_KIND[s.kind] || SRC_KIND.link;
  const url = safeUrl(s.url);
  const body = String(s.body || '').trim();
  if (!url && !body) return SRC_PENDING;
  const title = s.title ? `<span class="gsrc-t">${esc(s.title)}</span>` : '';
  const ctrl = url
    ? `<a class="gsrc-open" href="${esc(url)}" target="_blank" rel="noopener">${k.act}</a>`
    : `<button class="gsrc-open" type="button" data-src-toggle aria-expanded="false">${k.act}</button>`;
  const text = (!url && body)
    ? `<div class="gsrc-body" hidden>${body.split(/\n+/).filter(x => x.trim()).map(p => `<p>${esc(p)}</p>`).join('')}</div>`
    : '';
  return `<div class="gsrc"><span class="gsrc-k ${k.c}">${k.t}</span>${title}${ctrl}</div>${text}`;
}


/* مادة الهدف: صوت/فيديو/نص — كلها بتشتغل جوه الصفحة، ومفيش لينك بيطلّع العضو بره. */
/* كل المصادر بقت من قاعدة البيانات (نفس اللي لوحة الإدارة بتقرا منه) */
let LIB = [];
/* الأيام اللي مصادرها اتحمّلت لوحدها (صفحة اليوم ما بتحمّلش المكتبة كلها) */
const LIB_DAYS = new Set();
async function ensureDaySources(day) {
  const d = Number(day);
  if (!d || LIB_DAYS.has(d)) return;
  try {
    const rows = await DB.dayResources(d);
    if (!Array.isArray(rows)) return;
    LIB = LIB.filter(r => Number(r.day) !== d).concat(rows);
    LIB_DAYS.add(d);
  } catch (e) { }
}
async function loadLib() {
  LIB_DAYS.clear();
  try { LIB = (await DB.library()) || []; } catch (e) { LIB = []; }
  /* قايمة «اختار من المكتبة» بتتبني من libItems، فلازم تتحدّث مع كل تحميل
     عشان المصدر الجديد أو المنسوخ يبان فيها على طول من غير reload */
  try { libItems = LIB.slice(); window.__libItems = libItems; } catch (e) {}
}
/* بعد أي تعديل/حذف: نقرأ المكتبة من الداتابيز تاني ونرسم المكتبة وصفوف الأهداف
   من البيانات الجديدة — من غير كده الشاشة كانت تفضل على القيم القديمة */
async function reloadLibViews() {
  await loadLib();
  try { libItems = LIB.slice(); window.__libItems = libItems; } catch (e) {}
  if (typeof window.__libPaint === 'function') window.__libPaint();
  if (typeof window.__goalsRepaint === 'function') window.__goalsRepaint();
}
function libFor(D, g) {
  const key = 'g' + g;
  return LIB.filter(r => Number(r.day) === Number(D) && String(r.topic || '') === key);
}
function materialFor(D, g) {
  const t = libFor(D, g).find(r => r.kind === 'text');
  if (!t) return null;
  return {
    kind: 'text', title: t.title || '',
    text: t.body || '',
    org: String(t.meta || '').replace(/^الجهة:\s*/, ''),
    mins: ''
  };
}
function videosFor(D, g) {
  return libFor(D, g).filter(r => r.kind === 'video').map(r => ({
    day: Number(r.day), goal: Number(g), title: r.title || '', url: r.url || '',
    channel: String(r.meta || '').split(' · ')[0] || '', meta: r.meta || '', why: r.body || '',
    startSec: (r.startSec === null || r.startSec === undefined) ? null : r.startSec,
    endSec: (r.endSec === null || r.endSec === undefined) ? null : r.endSec
  }));
}
function goalVideos(D, g, startN) {
  const list = videosFor(D, g);
  if (!list.length) return '';
  const cards = list.map((v, i) => {
    const meta = esc(dedupeMeta(v.meta) || v.channel || '');
    return `<div class="mat">
      <div class="mat-h"><span class="mat-n">${AR((startN || 2) + i)}</span><span class="mat-k vid">فيديو</span><span class="mat-k yt">YouTube</span><span class="mat-t">${esc(v.title)}</span></div>
      <p class="vid-meta">${meta}</p>
      ${whyLine(v.why)}
      <div class="vid-act">
        ${clipBtn(v)}
      </div>
    </div>`;
  }).join('');
  return `<div class="vids">${cards}</div>`;
}

/* كل مصادر الهدف زي ما هي مسجلة في المكتبة: النص الأول وبعده الفيديوهات/الصور */
/* المصادر كلها مقفولة افتراضيًا، والفتح من شريط العنوان أو السهم بس.
   اللي فاتح بيفضل فاتح لو الصفحة أعادت الرسم (تغيير حالة الهدف مثلًا). */
const SRC_OPEN = new Set();
/* أهداف اليوم في لوحة الإدارة: مفتوح/مقفول بيفضل زي ما هو لحد الريفريش */
const GE_OPEN = new Set();
const SRC_KIND_META = {
  video: { label: 'فيديو', cls: 'vid', yt: true },
  text:  { label: 'نص',    cls: 'txt' },
  image: { label: 'صورة',  cls: 'img' },
  audio: { label: 'صوت',   cls: 'audio' },
  file:  { label: 'ملف',   cls: 'pdf' },
  link:  { label: 'لينك',  cls: 'link' }
};
let srcSeq = 0;

/* سطر البيانات اللي بيبان في الصف المقفول */
function srcMetaLine(r) {
  const raw = String(r.meta || '').replace(/^الجهة:\s*/, '').trim();
  if (!raw) return '';
  if (r.kind === 'video') return dedupeMeta(raw) || String(raw).split(' · ')[0] || '';
  return dedupeMeta(raw);
}

/* نص المصدر: فقرات ونقط ومراجع، زي ما هو مكتوب */
function srcTextHtml(r) {
  const raw = String(r.body || '').trim();
  if (!raw) return '';
  const out = [];
  let ul = null;
  const flush = () => { if (ul) { out.push('<ul class="src-ul">' + ul.join('') + '</ul>'); ul = null; } };
  raw.split(/\r?\n/).forEach(line => {
    const t = line.trim();
    if (!t) { flush(); return; }
    if (/^[•\u2022]\s*/.test(t)) {
      if (!ul) ul = [];
      ul.push('<li>' + esc(t.replace(/^[•\u2022]\s*/, '')) + '</li>');
      return;
    }
    flush();
    if (/^المصادر:?$/.test(t)) { out.push('<p class="src-refs-h">' + esc(t) + '</p>'); return; }
    if (/^-\s+/.test(t)) { out.push('<p class="src-ref">' + esc(t.replace(/^-\s+/, '')) + '</p>'); return; }
    out.push('<p>' + esc(t) + '</p>');
  });
  flush();
  return '<div class="mat-body">' + out.join('') + '</div>';
}

/* محتوى المصدر — بيظهر بس لما الصندوق يتفتح */
function srcBodyHtml(r, goalTitle) {
  if (r.kind === 'video') {
    const id = ytIdFromUrl(r.url);
    const s0 = (r.startSec === null || r.startSec === undefined) ? '' : r.startSec;
    const e0 = (r.endSec === null || r.endSec === undefined) ? '' : r.endSec;
    /* الفيديو بيشتغل جوه الصف نفسه — مفيش نافذة منبثقة في أي يوم */
    const poster = id ? `<div class="ytbox src-poster" data-src-play data-yt="${esc(id)}" data-start="${esc(s0)}" data-end="${esc(e0)}" data-title="${esc(r.title || '')}">${ytPosterHtml(id, r.title)}</div>` : '';
    return whyLine(r.body) + poster;
  }
  if (r.kind === 'image') {
    const src = mediaUrl(r);
    return src ? `<img class="mat-img" src="${esc(src)}" alt="${esc(r.title || '')}" loading="lazy">` : '';
  }
  if (r.kind === 'audio') {
    const src = mediaUrl(r);
    return src ? `<audio controls preload="metadata" src="${esc(src)}" style="width:100%;margin-top:10px"></audio>` : '';
  }
  if (r.kind === 'file') {
    const src = mediaUrl(r);
    const pdf = /\.pdf(\?|$)/i.test(src);
    return src ? `<div class="vid-act"><a class="btn sm" href="${esc(src)}" target="_blank" rel="noopener">${pdf ? 'افتح الـPDF' : 'افتح الملف'}</a><a class="btn ghost sm" href="${esc(src)}" download>تحميل</a></div>` : '';
  }
  if (r.kind === 'link') {
    const u = String(r.url || '').trim();
    const descTxt = String(r.body || '').trim();
    /* وصف اللينك بنفس حجم ولون وخط متن مصدر النص (.mat-body) */
    const desc = descTxt ? `<div class="mat-body"><p>${esc(descTxt)}</p></div>` : '';
    const btn = u ? `<div class="vid-act"><a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">افتح اللينك</a></div>` : '';
    return desc + btn;
  }
  return srcTextHtml(r);
}

/* صورة الفيديو وزرار التشغيل — نفس الشكل اللي كان في النافذة */
function ytPosterHtml(id, title) {
  return `<img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="${esc(title || 'فيديو')}" loading="lazy">
        <button class="ytplay" type="button" aria-label="شغّل الفيديو"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>`;
}

/* إرجاع صندوق الفيديو لصورته — بيتنادى لما الصف يتقفل أو لما فيديو تاني يشتغل */
function resetPlayBox(b) {
  if (!b || !b.dataset.playing) return;
  delete b.dataset.playing;
  b.innerHTML = ytPosterHtml(b.dataset.yt || '', b.dataset.title || '');
}
function resetInlinePlayer(panel) {
  if (!panel) return;
  panel.querySelectorAll('[data-src-play][data-playing]').forEach(resetPlayBox);
}

/* مصدر صوتي على مستوى اليوم (البودكاست / الرحلة): كارت مفتوح على طول —
   مفيش سهم ولا زرار فتح وقفل، لأن ده أول حاجة العضو بيسمعها في اليوم */
function dayAudioCardHtml(r, n) {
  const k = SRC_KIND_META[r.kind] || SRC_KIND_META.text;
  const meta = srcMetaLine(r);
  const desc = String(r.body || '').trim();
  return `<div class="mat src is-open">
      <div class="src-h is-static">
        <span class="mat-n">${AR(n)}</span>
        <span class="mat-k ${k.cls}">${k.label}</span>
        <span class="mat-t">${esc(r.title || '')}</span>
        ${meta ? `<span class="src-meta">${esc(meta)}</span>` : ''}
      </div>
      <div class="src-c">${desc ? `<p class="vid-why">${esc(desc)}</p>` : ''}${srcBodyHtml(r, '')}</div>
    </div>`;
}

function srcPanelHtml(r, n, goalTitle) {
  const k = SRC_KIND_META[r.kind] || SRC_KIND_META.text;
  const key = String(r.id || ('x' + (++srcSeq)));
  const cid = 'srcc-' + key;
  const meta = srcMetaLine(r);
  const open = SRC_OPEN.has(key);
  return `<div class="mat src">
      <button class="src-h" type="button" data-src-id="${esc(key)}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="${esc(cid)}">
        <span class="src-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>
        <span class="mat-n">${AR(n)}</span>
        <span class="mat-k ${k.cls}">${k.label}</span>${k.yt ? '<span class="mat-k yt">YouTube</span>' : ''}
        <span class="mat-t">${esc(r.title || '')}</span>
        ${meta ? `<span class="src-meta">${esc(meta)}</span>` : ''}
      </button>
      <div class="src-c" id="${esc(cid)}"${open ? '' : ' hidden'}>${srcBodyHtml(r, goalTitle)}</div>
    </div>`;
}

function goalSources(D, g, goalTitle) {
  const list = libFor(D, g);
  if (!list.length) return SRC_PENDING;
  /* الترتيب جوه الهدف: النصوص الأول، بعدين الصور، بعدين الفيديوهات وباقي الأنواع */
  const ordered = list.filter(r => r.kind === 'text')
    .concat(list.filter(r => r.kind === 'image'))
    .concat(list.filter(r => r.kind !== 'text' && r.kind !== 'image'));
  return ordered.map((r, i) => srcPanelHtml(r, i + 1, goalTitle)).join('');
}

/* الوصف المخزّن فيه سجلات متكررة — بنعرضه مرة واحدة */
function dedupeMeta(v) {
  const t = String(v || '').trim();
  if (!t) return '';
  const parts = t.split(/\s*·\s*/).filter(x => x.trim());
  const half = Math.floor(parts.length / 2);
  if (parts.length > 1 && parts.length % 2 === 0) {
    const a = parts.slice(0, half).join(' · '), b = parts.slice(half).join(' · ');
    if (a === b) return AR(a);
  }
  const out = [];
  parts.forEach(x => { if (/^الجهة:?$/.test(x.trim())) return; if (!out.includes(x)) out.push(x); });
  /* أرقام الوصف كلها عربية-هندية زي باقي الموقع (توقيتات الفيديوهات مثلًا) */
  return AR(out.join(' · '));
}

/* رابط المادة: الرابط المباشر لو موجود، وإلا رابط الملف العام في الستوريج */
function mediaUrl(r) {
  const u = String((r && r.url) || '').trim();
  if (u) return u;
  const p = String((r && r.path) || '').trim();
  return p ? DB.publicUrl(p) : '';
}

/* سطر «ليه» تحت الفيديو: بيظهر بس لو فيه نص فعلاً */
function whyLine(why) {
  const t = String(why || '').trim();
  return t ? `<p class="vid-why">ليه: ${esc(t)}</p>` : '';
}

function goalMaterial(D, g, n) {
  const m = materialFor(D, g);
  if (!m) return SRC_PENDING;
  const title = m.title ? `<span class="mat-t">${esc(m.title)}</span>` : '';
  const mins = m.mins ? `<span class="mat-mins">${esc(m.mins)}</span>` : '';
  let head = '', media = '';
  if (m.kind === 'image') {
    head = `<span class="mat-k img">صورة</span>`;
    media = m.src ? `<img class="mat-img" src="${esc(m.src)}" alt="${esc(m.title || '')}" loading="lazy">` : '';
  } else {
    head = `<span class="mat-k txt">نص</span>`;
  }
  /* النص: accordion، وفوقه وتحتيه سطر الجهة */
  let textBlock = '';
  if (String(m.text || '').trim()) {
    const org = esc(m.org || '');
    const line = `<p class="mat-org">النص ده منقول من المصدر الرسمي: ${org}</p>`;
    const body = String(m.text).split(/\n+/).filter(x => x.trim()).map(x => `<p>${esc(x)}</p>`).join('');
    textBlock = `<div class="mat-open">${line}<div class="mat-body">${body}</div></div>`;
  }
  const num = n ? `<span class="mat-n">${AR(n)}</span>` : '';
  return `<div class="mat"><div class="mat-h">${num}${head}${title}${mins}</div>${media}${textBlock}</div>`;
}

function ytId(u) {
  try {
    const url = new URL(u), h = url.hostname.replace(/^www\./, '');
    if (h === 'youtu.be') return url.pathname.slice(1).split('/')[0] || null;
    if (h === 'youtube.com' || h === 'm.youtube.com') {
      if (url.searchParams.get('v')) return url.searchParams.get('v');
      const m = url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,})/);
      if (m) return m[1];
    }
  } catch (e) { }
  return null;
}
function vimeoId(u) {
  try {
    const url = new URL(u), h = url.hostname.replace(/^www\./, '');
    if (h === 'vimeo.com' || h === 'player.vimeo.com') {
      const m = url.pathname.match(/(\d{5,})/);
      return m ? m[1] : null;
    }
  } catch (e) { }
  return null;
}
function driveId(u) {
  const m = String(u || '').match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]{10,})/);
  return m ? m[1] : null;
}
const isExt = (u, re) => re.test(String(u || '').split('?')[0].toLowerCase());

function embedFor(kind, url) {
  if (kind !== 'video') return null;
  const y = ytId(url); if (y) return 'https://www.youtube.com/embed/' + y;
  const v = vimeoId(url); if (v) return 'https://player.vimeo.com/video/' + v;
  const d = driveId(url); if (d) return 'https://drive.google.com/file/d/' + d + '/preview';
  return null;
}

function libCard(it) {
  const k = KIND[it.kind] || KIND.link;
  if (it.kind === 'text') {
    const body = String(it.body || '').split(/\n{2,}|\n/).filter(x => x.trim()).map(p => `<p>${esc(p)}</p>`).join('');
    return `<article class="res-text">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div></div>
      <div class="res-body">${body}</div></article>`;
  }
  if (it.kind === 'image') {
    const u = mediaUrl(it);
    return `<article class="res-text full">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div></div>
      <a class="res-img" href="${esc(u)}" target="_blank" rel="noopener">
        <img src="${esc(u)}" alt="${esc(it.title)}" loading="lazy"></a></article>`;
  }
  if (it.kind === 'file') {
    const u = mediaUrl(it);
    const pdf = isExt(u, /\.pdf$/);
    return `<article class="res-text full">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div></div>
      <div class="file-actions">
        <a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">${pdf ? 'افتح الـPDF' : 'افتح الملف'}</a>
        <a class="btn ghost sm" href="${esc(u)}" download>تحميل</a>
        ${pdf ? `<button class="btn ghost sm" data-pdf="${esc(u)}">اعرض جوه الصفحة</button>` : ''}
      </div>
      <div class="pdf-slot"></div></article>`;
  }
  const emb = embedFor(it.kind, it.url);
  if (emb) {
    return `<article class="video">
      <div class="frame"><iframe src="${esc(emb)}" title="${esc(it.title)}" loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>
      <div class="meta"><b>${esc(it.title)}</b>${it.meta ? `<p>${esc(it.meta)}</p>` : ''}
        <a class="go" href="${esc(safeUrl(it.url) || '#')}" target="_blank" rel="noopener">افتح على ${/youtu/.test(it.url) ? 'يوتيوب' : 'الموقع'}</a></div></article>`;
  }
  if (it.kind === 'video' && isExt(it.url, /\.(mp4|webm|ogg|m4v)$/)) {
    return `<article class="video"><video controls preload="metadata" src="${esc(safeUrl(it.url))}"></video>
      <div class="meta"><b>${esc(it.title)}</b>${it.meta ? `<p>${esc(it.meta)}</p>` : ''}</div></article>`;
  }
  if (it.kind === 'audio' && isExt(mediaUrl(it), /\.(mp3|m4a|aac|ogg|wav|opus)$/)) {
    const u = mediaUrl(it);
    return `<article class="res-text"><div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div></div>
      <audio controls preload="none" src="${esc(u)}" style="width:100%;margin-top:10px"></audio>
      <div style="margin-top:8px"><a class="go" href="${esc(u)}" target="_blank" rel="noopener">افتح في تاب جديد</a></div></article>`;
  }
  return `<a class="res-row" href="${esc(safeUrl(it.url) || '#')}" target="_blank" rel="noopener">
    <div class="res-ico ${k.c}">${k.t}</div>
    <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}${it.topic ? `<span>${esc(it.topic)}</span>` : ''}</div>
    <span class="go">${k.act}</span></a>`;
}

/* عدّ المصادر بالعربي الصح: ١ مصدر واحد، ٢ مصدرين، ٣–١٠ مصادر، ١١+ مصدر */
/* عدّاد المصادر جنب كل منصة — من نفس قايمة المكتبة اللي الفلتر بيقرا منها */
function platCountsFrom(items) {
  /* آخر قراية سليمة للمكتبة هي المرجع. قراية فاضية أو فاشلة ما بتصفّرش الأرقام */
  if (!Array.isArray(items) || !items.length) return;
  const map = {};
  items.forEach(it => { const c = it.category || 'عام'; map[c] = (map[c] || 0) + 1; });
  window.__platCounts = map;
  applyPlatCounts();
}

function applyPlatCounts() {
  const host = $('#platList'), map = window.__platCounts;
  if (!host || !map) return;
  $$('.plat-row[data-plat]', host).forEach(row => {
    const b = row.querySelector('b'), meta = row.querySelector('.plat-meta');
    if (!b || !meta) return;
    const n = map[b.textContent.trim()] || 0;
    meta.textContent = n ? srcCount(n) : 'مفيش مصادر';
  });
}

function srcCount(n) {
  const a = Number(n) || 0;
  if (a === 1) return 'مصدر واحد';
  if (a === 2) return 'مصدرين';
  if (a >= 3 && a <= 10) return AR(a) + ' مصادر';
  return AR(a) + ' مصدر';
}

/* ---------- المكتبة ---------- */
/* التصنيفات بقت من جدول المنصات. «عام» ثابت وقدّام الكل دايمًا. */
let CATS = ['عام'];
async function loadCats() {
  let names = [];
  try { names = (await DB.platforms()).map(p => String(p.name || '').trim()).filter(Boolean); } catch (e) { names = []; }
  CATS = ['عام'];
  names.forEach(n => { if (n !== 'عام' && !CATS.includes(n)) CATS.push(n); });
  return CATS;
}
function libCats() { return CATS; }

async function pageLibrary() {
  await renderHeader();
  const host = $('#libHost');
  const me = await DB.me().catch(() => null);
  let items = [];
  try { items = await DB.library(); } catch (e) { items = []; }

  if (!me) {
    host.innerHTML = `<div class="empty"><div class="ico">◫</div><b>سجّل دخولك الأول</b>
      <p>المكتبة لأعضاء المجموعة. ادخل باسمك ورقمك السري وهتلاقي كل مصادر التعلّم هنا.</p>
      <div style="margin-top:16px"><a class="btn" href="index.html?login=1">دخول</a></div></div>`;
    return;
  }

  await loadCats();

  if (!items.length) {
    host.innerHTML = `<div class="empty"><div class="ico">◫</div><b>مفيش مصادر لسه</b>
      <p>كل مصدر بيتحط تحت تصنيف واحد: «عام» أو منصة. أول ما الأدمن يضيف مصادر هتلاقيها هنا.</p></div>`;
    return;
  }

  host.innerHTML = `
    <div class="search"><span class="muted" style="font-size:16px">⌕</span>
      <input id="libQ" type="search" placeholder="دوّر في كل المكتبة…" autocomplete="off"></div>
    <div class="catbar" id="libCats"></div>
    <div class="kindrow"><span class="chiphint">نوع الملف</span>
      <div class="catbar" id="libKinds"></div></div>
    <div id="libTree"></div>`;

  const treeHost = $('#libTree');

  /* كل التصنيفات اللي في القايمة + أي تصنيف قديم موجود في البيانات */
  const order = libCats().slice();
  items.forEach(it => { const c = it.category || 'عام'; if (!order.includes(c)) order.push(c); });

  /* اختيار متعدد: مجموعة تصنيفات ومجموعة أنواع. المجموعة الفاضية = مفيش قيد منها */
  const st = { q: '', cats: new Set(), kinds: new Set(), page: 1 };
  const PER = 5;

  const chip = (attr, val, label, on) =>
    `<button class="chip${on ? ' on' : ''}" ${attr}="${esc(val)}" type="button" aria-pressed="${on}">${on ? '<i>✓</i>' : ''}${esc(label)}</button>`;

  const match = it => {
    if (st.cats.size && !st.cats.has(it.category || 'عام')) return false;
    if (st.kinds.size && !st.kinds.has(it.kind)) return false;
    const term = st.q.trim().toLowerCase();
    if (!term) return true;
    return [it.title, it.meta, it.body].some(x => String(x || '').toLowerCase().includes(term));
  };

  const paint = () => {
    /* قايمة مسطّحة بترتيب التصنيفات، وبعدين ٥ في الصفحة */
    const flat = [];
    order.forEach(cat => {
      items.filter(it => (it.category || 'عام') === cat).filter(match).forEach(it => flat.push(it));
    });
    const pages = Math.max(1, Math.ceil(flat.length / PER));
    if (st.page > pages) st.page = pages;
    if (st.page < 1) st.page = 1;
    const start = (st.page - 1) * PER;
    const slice = flat.slice(start, start + PER);

    let out = '';
    order.forEach(cat => {
      const rows = slice.filter(it => (it.category || 'عام') === cat);
      if (!rows.length) return;
      out += `<section class="lib-cat">
        <h3 class="lib-cat-h">${esc(cat)}</h3>
        <div class="res">${rows.map(libCard).join('')}</div></section>`;
    });

    /* نفس تنقّل اللوحة: كلام + سهم على اتجاهه، أخضر، في النص */
    const arwR = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl ? '<path d="M9 5l7 7-7 7"/><path d="M4 5l7 7-7 7"/>' : '<path d="M9 5l7 7-7 7"/>'}</svg>`;
    const arwL = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl ? '<path d="M15 5l-7 7 7 7"/><path d="M20 5l-7 7 7 7"/>' : '<path d="M15 5l-7 7 7 7"/>'}</svg>`;

    const pager = flat.length ? `
      <div class="libnav">
        <div class="libnav-count">
          <span>بتشوف ${AR(slice.length)} من أصل ${AR(flat.length)}</span>
          <span>· صفحة ${AR(st.page)} من ${AR(pages)}</span>
        </div>
        <div class="libnav-btns">
          <button class="btn sm pgbtn" type="button" data-pg="first" ${st.page === 1 ? 'disabled' : ''}>الأول ${arwR(true)}</button>
          <button class="btn sm pgbtn" type="button" data-pg="prev" ${st.page === 1 ? 'disabled' : ''}>السابق ${arwR(false)}</button>
          <button class="btn sm pgbtn" type="button" data-pg="next" ${st.page === pages ? 'disabled' : ''}>التالي ${arwL(false)}</button>
          <button class="btn sm pgbtn" type="button" data-pg="last" ${st.page === pages ? 'disabled' : ''}>الأخير ${arwL(true)}</button>
        </div>
      </div>` : '';

    treeHost.innerHTML = (out || `<div class="empty"><b>مفيش نتايج</b><p>جرّب كلمة تانية أو غيّر الفلاتر.</p></div>`) + pager;
    $$('[data-pg]', treeHost).forEach(b => b.onclick = () => {
      const k = b.dataset.pg;
      st.page = k === 'first' ? 1 : k === 'last' ? pages : k === 'prev' ? st.page - 1 : st.page + 1;
      paint();
      const nav = treeHost.querySelector('.libnav');
      if (nav) nav.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    $$('[data-pdf]', treeHost).forEach(b => b.onclick = () => {
      const slot = b.closest('.res-text').querySelector('.pdf-slot');
      if (slot.querySelector('iframe')) { slot.innerHTML = ''; setBtnLabel(b, 'اعرض جوه الصفحة'); return; }
      slot.innerHTML = `<div class="pdf-frame"><iframe src="${b.dataset.pdf}#view=FitH" title="PDF" loading="lazy"></iframe></div>`;
      setBtnLabel(b, 'اقفل العارض');
    });
  };

  /* «الكل» بيبان مختار لما مفيش أي حاجة مختارة، ودوسه بيمسح الاختيارات والبحث */
  const paintChips = () => {
    const none = !st.cats.size && !st.kinds.size && !st.q.trim();
    $('#libCats').innerHTML =
      `<button class="chip all${none ? ' on' : ''}" id="chipAll" type="button">الكل</button>` +
      order.map(c => chip('data-cat', c, c, st.cats.has(c))).join('');
    $('#libKinds').innerHTML =
      KIND_NAMES.filter(k => k[0] !== 'all').map(k => chip('data-kind', k[0], k[1], st.kinds.has(k[0]))).join('');

    $('#chipAll').onclick = () => {
      st.cats.clear(); st.kinds.clear(); st.q = ''; st.page = 1;
      const q = $('#libQ'); if (q) q.value = '';
      paintChips(); paint();
    };
    $$('[data-cat]', $('#libCats')).forEach(b => b.onclick = () => {
      const c = b.dataset.cat;
      if (st.cats.has(c)) st.cats.delete(c); else st.cats.add(c);
      st.page = 1; paintChips(); paint();
    });
    $$('[data-kind]', $('#libKinds')).forEach(b => b.onclick = () => {
      const k = b.dataset.kind;
      if (st.kinds.has(k)) st.kinds.delete(k); else st.kinds.add(k);
      st.page = 1; paintChips(); paint();
    });
  };

  paintChips(); paint();
  $('#libQ').addEventListener('input', e => { st.q = e.target.value; paintChips(); paint(); });
}

async function pageAdmin() {
  await renderHeader();
  const gate = $('#gate'), panel = $('#panel');
  const me = await DB.me().catch(() => null);

  // مش مسجل خالص
  if (!me) { location.href = 'index.html?login=1'; return; }

  // عضو عادي: صفحة واضحة من غير أي بيانات
  if (!me.isAdmin) {
    gate.hidden = false; panel.hidden = true;
    // نخفي أدوات الصفحة نفسها (النافبار وشارة الإدارة) عن غير الأدمن
    document.querySelectorAll('.nav, .adminbadge').forEach(el => { el.hidden = true; });
    gate.innerHTML = `
      <div class="card" style="max-width:520px">
        <h2 style="margin-bottom:8px">مش عندك صلاحية</h2>
        <p class="muted" style="font-size:15px;line-height:1.9;margin-bottom:16px">
          الصفحة دي للإدارة بس. انت مسجل باسم «${esc(me.name)}» وبتشوف تقدمك من صفحتك.
        </p>
        <a class="btn ghost" href="progress.html">ارجع لتقدمي</a>
      </div>`;
    return;
  }

  gate.hidden = true; panel.hidden = false;
  wireAdminSectionNav();
  adminPanel();
}

/* التنقل بين أقسام لوحة الإدارة: المحدد بيتحرك مع القسم اللي في الشاشة، وبيتغيّر فوراً بالضغط */
/* ارتفاع الهيدر الثابت الحقيقي — بيتقاس وقت الحاجة مش رقم ثابت، لأنه بيتغيّر مع العرض ولف الأزرار */
function adminHeadHeight() {
  const head = document.querySelector('.site-head');
  return head ? head.offsetHeight : 0;
}
function adminHeadSync() {
  document.documentElement.style.setProperty('--head-h', adminHeadHeight() + 'px');
  return adminHeadHeight();
}
/* أي حاجة بتقرّب قسم للشاشة بتعدي من هنا عشان الهيدر ما يغطّيهوش */
function adminScrollTo(el) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - adminHeadSync() - 14;
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function wireAdminSectionNav() {
  const nav = document.querySelector('.nav');
  if (!nav || document.body.dataset.page !== 'admin') return;
  const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
  if (!links.length) return;
  const secs = links.map(a => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
  if (!secs.length) return;

  const setOn = id => links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
  links.forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href').slice(1);
    const sec = document.getElementById(id);
    setOn(id);
    if (!sec) return;
    e.preventDefault();
    adminScrollTo(sec);
    if (history.replaceState) history.replaceState(null, '', '#' + id);
  }));

  const update = () => {
    const offset = adminHeadHeight() + 24;
    const y = window.scrollY + offset;
    let cur = secs[0];
    secs.forEach(sec => { if (sec.offsetTop <= y) cur = sec; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8) cur = secs[secs.length - 1];
    setOn(cur.id);
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', () => { adminHeadSync(); update(); });
  window.addEventListener('load', () => { adminHeadSync(); update(); });
  adminHeadSync();
  update();
}

async function adminPanel() {
  await loadLib();
  const tasks = await DB.admin.tasks().catch(() => ({}));
  /* اليوم اللي الصفحة بتفتح عليه: ?day=NN أو #dNN، وإلا الأول */
  let day = (() => {
    const q = Number(new URLSearchParams(location.search).get('day'));
    const h = (location.hash || '').match(/^#d(\d+)$/);
    const n = (Number.isFinite(q) && q > 0) ? q : (h ? Number(h[1]) : 1);
    return Math.min(DAYS, Math.max(1, Math.round(n) || 1));
  })();
  const strip = $('#dayStrip');

  /* محرّر الأهداف: صفوف مفتوحة، بتزيد وتقل، والترتيب هو ترتيب الكتابة.
     كل هدف ليه مصدر اختياري (نوعه ولينكه أو نصه) بيتخزن في مصفوفة موازية
     للأهداف، فالربط بينهم بالترتيب مش بالكود. */
  const SRC_KINDS = [['', 'بدون مصدر'], ['video', 'فيديو'], ['audio', 'صوت'], ['text', 'نص'], ['image', 'صورة'], ['link', 'لينك']];
  const SRC_CATS = () => (typeof libCats === 'function' ? libCats() : ['عام']);
  /* مصدر جديد لسه ما اتحفظش: بيتسجل في المكتبة وقت حفظ اليوم، مربوط بالهدف ده */
  const addStaged = (row) => {
    const host = row.querySelector('[data-staged]');
    if (!host) return;
    const box = document.createElement('div');
    box.className = 'ge-new';
    box.innerHTML = `
      <div class="ge-new-h"><b>إضافة مصدر للهدف</b></div>
      <div class="field"><label>المصدر</label>
        <select class="inp" data-n-mode>
          <option value="new">مصدر جديد أكتبه هنا</option>
          <option value="lib">مصدر موجود في المكتبة</option>
        </select>
      </div>
      <div class="field" data-n-pickwrap hidden><label>اختار من المكتبة</label>
        <select class="inp" data-n-pick></select>
        <div class="linkhint" data-n-hint hidden></div>
      </div>
      <div class="rgrid">
        <div class="field"><label>عنوان المصدر</label><input class="inp" data-n-title placeholder="اسم المصدر"></div>
        <div class="field"><label>النوع</label>
          <select class="inp" data-n-kind>
            <option value="text">نص</option>
            <option value="video">فيديو</option>
            <option value="image">صورة</option>
          </select>
        </div>
        <div class="field"><label>التصنيف</label><select class="inp" data-n-cat>${SRC_CATS().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
      </div>
      <div class="field" data-n-urlwrap><label>الرابط</label><input class="inp" data-n-url dir="ltr" placeholder="https://..."></div>
      <div class="field" data-n-bodywrap hidden><label>النص</label><textarea class="inp" data-n-body rows="4" placeholder="اكتب النص هنا…"></textarea></div>
      <div class="ge-new-acts">
        <button type="button" class="btn sm" data-stage-save>حفظ المصدر</button>
        <button type="button" class="btn ghost sm" data-stage-cancel>إلغاء</button>
      </div>`;
    host.appendChild(box);
    const kind = box.querySelector('[data-n-kind]');
    const sync = () => {
      const k = kind.value;
      box.querySelector('[data-n-urlwrap]').hidden = k === 'text';
      box.querySelector('[data-n-bodywrap]').hidden = k !== 'text';
    };
    kind.onchange = sync; sync();

    /* الاختيار من المكتبة: لو المصدر مربوط بيوم/هدف تاني بنسأل: تنقله ولا تنسخه؟ */
    const mode = box.querySelector('[data-n-mode]');
    const pickWrap = box.querySelector('[data-n-pickwrap]');
    const pick = box.querySelector('[data-n-pick]');
    const hint = box.querySelector('[data-n-hint]');
    const newWrap = box.querySelector('[data-n-newwrap]');
    const fillPick = () => {
      const rows = (libItems || []).map(it => {
        const g = String(it.topic || '').replace(/^g/, '');
        const where = it.day ? `اليوم ${AR(it.day)}${g ? ' · هدف ' + AR(g) : ''}` : 'مش مربوط بيوم';
        return `<option value="${esc(it.id)}">${esc(it.title || it.kind)} — ${where}</option>`;
      }).join('');
      pick.innerHTML = rows || '<option value="">المكتبة فاضية</option>';
    };
    const syncPick = () => {
      const it = (libItems || []).find(x => x.id === pick.value);
      box.dataset.act = '';
      hint.hidden = false;
      if (!it) { hint.textContent = 'المكتبة فاضية — ضيف مصدر جديد بدل كده.'; return; }
      const g = String(it.topic || '').replace(/^g/, '');
      const sameDay = Number(it.day) === Number(day);
      const targetIdx = [...document.querySelectorAll('.goal-edit')].indexOf(row) + 1;
      const sameGoal = g && Number(g) === targetIdx;
      if (sameDay && sameGoal) {
        hint.innerHTML = `المصدر ده مربوط بالهدف ده بالفعل — مفيش حاجة تتعمل.`;
        return;
      }
      const where = it.day ? `اليوم ${AR(it.day)}${g ? ' هدف ' + AR(g) : ''}` : 'مش مربوط بأي يوم';
      hint.innerHTML = `مربوط بالفعل بـ${where} — تحب تنقله هنا ولا تنسخه؟` +
        `<div class="linkhint-btns"><button type="button" class="btn sm" data-act="move">انقله هنا</button>` +
        `<button type="button" class="btn ghost sm" data-act="copy">انسخه هنا</button></div>`;
      hint.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
        box.dataset.act = b.dataset.act;
        hint.querySelectorAll('[data-act]').forEach(x => x.classList.toggle('on', x === b));
      });
    };
    mode.onchange = () => {
      const fromLib = mode.value === 'lib';
      pickWrap.hidden = !fromLib;
      box.querySelectorAll('[data-n-title]').forEach(e => e.closest('.field').hidden = fromLib);
      box.querySelectorAll('[data-n-kind]').forEach(e => e.closest('.field').hidden = fromLib);
      box.querySelectorAll('[data-n-cat]').forEach(e => e.closest('.field').hidden = fromLib);
      box.querySelector('[data-n-urlwrap]').hidden = fromLib || kind.value === 'text';
      box.querySelector('[data-n-bodywrap]').hidden = fromLib || kind.value !== 'text';
      if (fromLib) { fillPick(); syncPick(); }
    };
    pick.onchange = syncPick;
    box.querySelector('[data-stage-cancel]').onclick = () => box.remove();
    box.querySelector('[data-stage-save]').onclick = () => saveStage(box, row);
  };

  /* حفظ المصدر من جوّه البلوك: بيتسجّل في المكتبة مربوط بالهدف على طول،
     من غير ما يستنى «حفظ اليوم». */
  const saveStage = async (box, row) => {
    rememberScroll();
    const gi = [...document.querySelectorAll('.goal-edit')].indexOf(row) + 1;
    if (!gi) { toast('مش عارف الهدف، حدّث الصفحة', 'err'); return; }
    const btn = box.querySelector('[data-stage-save]');
    if (btn) btn.disabled = true;
    /* الهدف الجديد نفسه لازم يتحفظ الأول، وإلا المصدر يبقى مربوط بهدف مش موجود */
    const goals = readGoals();
    const savedTask = await DB.admin.saveTask(day, goals, null).catch(() => null);
    if (!savedTask || savedTask.ok === false) {
      if (btn) btn.disabled = false;
      toast('مش اتحفظ الهدف، جرّب تاني', 'err');
      return;
    }
    tasks[day] = Object.assign({}, tasks[day] || {}, { goals, sources: goals.map(() => null) });
    const mode = (box.querySelector('[data-n-mode]') || {}).value || 'new';
    let res = null;
    if (mode === 'lib') {
      const it = (libItems || []).find(x => x.id === (box.querySelector('[data-n-pick]') || {}).value);
      if (!it) { if (btn) btn.disabled = false; toast('اختار مصدر من المكتبة الأول', 'warn'); return; }
      if (!box.dataset.act) { if (btn) btn.disabled = false; toast('قول تنقله هنا ولا تنسخه', 'warn'); return; }
      const base = {
        category: it.category || 'عام', kind: it.kind || 'text', title: it.title || '',
        url: it.url || '', meta: it.meta || '', body: it.body || '', path: it.path || null,
        day: day, topic: 'g' + gi
      };
      res = await DB.admin.saveResource(box.dataset.act === 'move'
        ? Object.assign({ id: it.id }, base)
        : Object.assign({ id: null }, base)).catch(() => null);
    } else {
      const title = String((box.querySelector('[data-n-title]') || {}).value || '').trim();
      const kind = (box.querySelector('[data-n-kind]') || {}).value || 'text';
      const cat = (box.querySelector('[data-n-cat]') || {}).value || 'عام';
      const url = String((box.querySelector('[data-n-url]') || {}).value || '').trim();
      const body = String((box.querySelector('[data-n-body]') || {}).value || '').trim();
      if (!title) { if (btn) btn.disabled = false; toast('اكتب اسم المصدر', 'warn'); return; }
      if (kind !== 'text' && !url) { if (btn) btn.disabled = false; toast('حط رابط المصدر', 'warn'); return; }
      if (kind === 'text' && !body) { if (btn) btn.disabled = false; toast('اكتب نص المصدر', 'warn'); return; }
      res = await DB.admin.saveResource({
        id: null, category: cat, kind, title,
        url: kind === 'text' ? '' : url, meta: '', body: kind === 'text' ? body : '',
        day: day, topic: 'g' + gi, path: null
      }).catch(() => null);
    }
    if (btn) btn.disabled = false;
    if (!(res && res.ok)) { toast('مش اتحفظ، جرّب تاني', 'err'); return; }
    await loadLib();
    paintGoals(readGoals(), []);
    toast('اتحفظ المصدر', 'ok');
  };

  const stagedOf = (row) => [...row.querySelectorAll('.ge-new')].map(box => {
    const mode = (box.querySelector('[data-n-mode]') || {}).value || 'new';
    if (mode === 'lib') {
      const it = (libItems || []).find(x => x.id === (box.querySelector('[data-n-pick]') || {}).value);
      return it ? { mode: 'lib', id: it.id, act: box.dataset.act || '', item: it } : null;
    }
    return {
      mode: 'new',
      title: String((box.querySelector('[data-n-title]') || {}).value || '').trim(),
      kind: (box.querySelector('[data-n-kind]') || {}).value || 'text',
      cat: (box.querySelector('[data-n-cat]') || {}).value || 'عام',
      url: String((box.querySelector('[data-n-url]') || {}).value || '').trim(),
      body: String((box.querySelector('[data-n-body]') || {}).value || '').trim()
    };
  }).filter(x => x && (x.mode === 'lib' || x.title));

  /* الهدف بقى بيتكست في سطرين لو طويل — بنظبّط ارتفاعه على محتواه */
  const fitGoalBoxes = (root) => {
    $$('[data-goal]', root || document).forEach(el => {
      if (el.tagName !== 'TEXTAREA') return;
      el.style.height = 'auto';
      el.style.height = Math.max(24, el.scrollHeight) + 'px';
    });
  };
  const paintGoalsRaw = (goals, sources) => {
    const box = $('#goalsEdit');
    if (!box) return;
    const rows = (goals && goals.length) ? goals : [''];
    box.innerHTML = rows.map((g, i) => {
      const lib = libFor(day, i + 1);
      const n = lib.length;
      /* نفس ترتيب صفحة العضو: النص الأول وبعده الفيديوهات، وكل نوع بترتيب المكتبة */
      const ordered = lib.filter(r => r.kind === 'text').concat(lib.filter(r => r.kind !== 'text'));
      const srcLine = n
        ? `<span class="ge-src-ok">${AR(n)} ${n === 1 ? 'مصدر' : 'مصادر'} في المكتبة:</span>` +
          `<ol class="ge-src-list">${ordered.map(r => `<li data-lib="${esc(r.id)}"><span class="li-t">${esc(r.title || r.kind)}</span><span class="li-acts"><button type="button" class="btn ghost sm xs" data-edit-lib="${esc(r.id)}">تعديل</button><button type="button" class="btn ghost sm xs" data-del-lib="${esc(r.id)}" title="احذف المصدر">حذف</button></span></li>`).join('')}</ol>`
        : `<span class="gsrc-miss" data-miss>مفيش مصادر لسه</span>`;
      const hint = n ? `${AR(n)} ${n === 1 ? 'مصدر' : 'مصادر'} في المكتبة` : 'مفيش مصادر لسه';
      const open = GE_OPEN.has(day + ':' + i);
      return `
      <div class="goal-edit${n ? '' : ' miss'}${open ? ' open' : ''}" data-i="${i}">
        <div class="ge-head">
          <button class="ge-toggle" type="button" aria-expanded="${open ? 'true' : 'false'}" aria-controls="gebody-${i}">
            <span class="src-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>
            <span class="gnum">${AR(i + 1)}</span>
          </button>
          <span class="ge-titlewrap">
            <textarea class="ge-name" data-goal rows="1" readonly tabindex="-1" spellcheck="false" aria-label="عنوان الهدف ${AR(i + 1)}">${esc(g)}</textarea>
            <span class="ge-hint">${esc(hint)}</span>
          </span>
          <span class="gsrc-miss" data-miss ${n ? 'hidden' : ''}>مصدر ناقص</span>
          <span class="goal-acts" data-acts>
            <button class="btn ghost sm" type="button" data-edit-goal>تعديل</button>
            <button class="btn ghost sm" type="button" data-del-goal>حذف</button>
          </span>
        </div>
        <div class="ge-main" id="gebody-${i}"${open ? '' : ' hidden'}>
          <div class="ge-src ge-src-lib">${srcLine}</div>
          <div class="ge-staged" data-staged></div>
          <div class="ge-srcadd">
            <button class="btn ghost add-src-big" type="button" data-add-src>+ ضيف مصدر للهدف ده</button>
          </div>
        </div>
      </div>`;
    }).join('');

    fitGoalBoxes(box);
    /* الاسم بياخد ارتفاعه الطبيعي — الـtextarea مقفول على سطر واحد في القالب */
    $$('.ge-name', box).forEach(t => { t.style.height = 'auto'; t.style.height = Math.max(24, t.scrollHeight) + 'px'; });

    /* الاسم نفسه ما بياخدش فوكس ولا كيريت — عشان يبقى شكله نص عادي */
    $$('.ge-name', box).forEach(t => t.addEventListener('mousedown', ev => { if (t.readOnly) ev.preventDefault(); }));

    /* فتح وقفل الهدف: من شريط العنوان أو السهم بس — الدوس على الاسم أو أزرار التعديل ميعملش حاجة */
    const toggleGoalRow = (row) => {
      if (!row) return;
      const btn = row.querySelector('.ge-toggle');
      const body = row.querySelector('.ge-main');
      if (!btn || !body) return;
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      body.hidden = open;
      row.classList.toggle('open', !open);
      const key = day + ':' + row.dataset.i;
      if (open) GE_OPEN.delete(key); else GE_OPEN.add(key);
    };
    $$('.ge-head', box).forEach(h => h.addEventListener('click', ev => {
      const row = h.closest('.goal-edit');
      if (!row || row.dataset.editing === '1') return;
      if (ev.target.closest('.goal-acts') || ev.target.closest('.ge-edit-acts')) return;
      if (ev.target.closest('.gsrc-miss')) return;   /* شارة التحذير مش زرار */
      toggleGoalRow(row);
    }));

    /* ---------- الهدف: فورم بينزل تحت الهدف، تأكيد أو إلغاء، وحذف ---------- */
    const savedGoals = () => ((tasks[day] || {}).goals || []).slice();
    /* تعديل الاسم في مكانه: الاسم نفسه يتحول لخانة كتابة، وتعديل/حذف يختفوا ويظهر ✓ و✕ */
    $$('[data-edit-goal]', box).forEach(b => b.onclick = () => {
      const row = b.closest('.goal-edit');
      if (!row || row.dataset.editing === '1') return;
      const nameEl = row.querySelector('[data-goal]');
      const acts = row.querySelector('[data-acts]');
      if (!nameEl || !acts) return;
      const i = Number(row.dataset.i);
      const prev = nameEl.value;
      row.dataset.editing = '1';
      nameEl.readOnly = false;
      nameEl.classList.add('editing');
      nameEl.style.pointerEvents = 'auto';
      acts.hidden = true;
      const actsBox = document.createElement('span');
      actsBox.className = 'ge-edit-acts';
      actsBox.innerHTML = '<button class="btn sm" type="button" data-g-save title="تأكيد" aria-label="تأكيد">✓</button>' +
        '<button class="btn ghost sm" type="button" data-g-cancel title="إلغاء" aria-label="إلغاء">✕</button>';
      acts.parentNode.insertBefore(actsBox, acts);
      const sizeName = () => { nameEl.style.height = 'auto'; nameEl.style.height = Math.max(24, nameEl.scrollHeight) + 'px'; };
      sizeName();
      nameEl.focus();
      try { nameEl.select(); } catch (e) {}
      const finish = () => {
        actsBox.remove();
        acts.hidden = false;
        row.dataset.editing = '';
        nameEl.readOnly = true;
        nameEl.classList.remove('editing');
        nameEl.style.pointerEvents = '';
        nameEl.onkeydown = null;
        sizeName();
      };
      const cancel = () => { nameEl.value = prev; finish(); };
      const save = async () => {
        const val = String(nameEl.value || '').trim();
        if (!val) { nameEl.focus(); toast('اكتب نص الهدف الأول', 'warn'); return; }
        const goals = savedGoals();
        if (val === (goals[i] || '')) { finish(); return; }
        const saveBtn = actsBox.querySelector('[data-g-save]');
        saveBtn.disabled = true;
        const next = goals.slice();
        next[i] = val;
        const r = await DB.admin.saveTask(day, next, null).catch(() => null);
        saveBtn.disabled = false;
        if (!r || r.ok === false) { toast('مش اتحفظ، جرّب تاني', 'err'); return; }
        tasks[day] = Object.assign({}, tasks[day] || {}, { goals: next, updatedAt: Date.now() });
        toast('اتحفظ الهدف', 'ok');
        finish();
        paintGoals(next, (tasks[day].sources || []).slice());
      };
      actsBox.querySelector('[data-g-save]').onclick = save;
      actsBox.querySelector('[data-g-cancel]').onclick = cancel;
      nameEl.onkeydown = (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); save(); }
        else if (ev.key === 'Escape') { ev.preventDefault(); cancel(); }
      };
    });
    /* حذف الهدف: هدف عليه مصادر مايتحذفش — لازم مصادره تتشال الأول */
    $$('[data-del-goal]', box).forEach(b => b.onclick = () => {
      const idx = Number(b.closest('.goal-edit').dataset.i);
      const tied = libFor(day, idx + 1);
      if (tied.length) {
        toast(`الهدف ده عليه ${AR(tied.length)} ${tied.length === 1 ? 'مصدر' : 'مصادر'} — احذف مصادره الأول وبعدين احذفه`, 'warn');
        return;
      }
      askDelete(b, () => removeGoal(idx), { title: 'تأكيد حذف الهدف', detail: 'الهدف ملهوش مصادر — مفيش رجوع بعد الحذف' });
    });
    $$('[data-add-src]', box).forEach(b => b.onclick = () => addStaged(b.closest('.goal-edit')));

    /* ---------- المصدر: «تعديل» بيفتح فورم المصدر زي الأول، والرجوع بعد الحفظ/الإلغاء ---------- */
    $$('[data-edit-lib]', box).forEach(b => b.onclick = () => {
      if (typeof window.__adminEditResource === 'function') window.__adminEditResource(b.dataset.editLib);
      else toast('مش قادر أفتح المصدر — حدّث الصفحة', 'err');
    });
    $$('[data-del-lib]', box).forEach(b => b.onclick = () => askDelete(b, async () => {
      rememberScroll();
      const r = await DB.admin.deleteResource(b.dataset.delLib).catch(() => null);
      if (r && r.ok) { toast('اتحذف المصدر', 'ok'); await reloadLibViews(); }
      else toast('مش اتحذف، جرّب تاني', 'err');
    }, { title: 'تأكيد حذف المصدر', detail: 'هيتحذف من المكتبة نهائي' }));
    refreshRowState();
  };
  const paintGoals = (goals, sources) => { paintGoalsRaw(goals, sources); restoreScroll(); };
  /* القراءة بتربط كل هدف بمصدره قبل أي فلترة، عشان الترتيب ما يختلطش */
  const readRows = () => $$('.goal-edit', $('#goalsEdit')).map(row => {
    const val = sel => { const el = row.querySelector(sel); return el ? String(el.value || '').trim() : ''; };
    /* المصادر بقت في المكتبة بس — مفيش تعديل مصدر من هنا */
    const src = null;
    const staged = row.querySelectorAll('.ge-new').length > 0;
    return { goal: val('[data-goal]'), src, staged };
  }).filter(r => r.goal);
  window.__goalsRepaint = () => paintGoals(readGoals(), []);
  const readGoals = () => readRows().map(r => r.goal);
  const readSources = () => readRows().map(r => r.src);

  /* حذف هدف: الأهداف بتتحفظ الأول، وبعدها المصادر بتترقّم من جديد — في نداء واحد
     على السيرفر (ترانزاكشن واحدة). لو النداء فشل مفيش حاجة بتتغيّر ومبنقولش «خلص». */
  const removeGoal = async (idx) => {
    rememberScroll();
    /* الصفوف في الشاشة هي المرجع — لو فيه صف فاضي القايمة المفلترة كانت بتزحلق الأرقام
       والزرار مايعملش حاجة */
    const allRows = $$('.goal-edit', $('#goalsEdit'));
    if (idx < 0 || idx >= allRows.length) return;
    const tied = libFor(day, idx + 1);
    if (tied.length) {
      toast(`الهدف ده عليه ${AR(tied.length)} ${tied.length === 1 ? 'مصدر' : 'مصادر'} — احذف مصادره الأول وبعدين احذفه`, 'warn');
      return;
    }
    const goals = [], map = {};
    let blocked = 0;
    allRows.forEach((row, i) => {
      if (i === idx) return;
      const g = String((row.querySelector('[data-goal]') || {}).value || '').trim();
      const oldN = i + 1;
      if (!g) { if (libFor(day, oldN).length) blocked++; return; }
      goals.push(g);
      const newN = goals.length;
      if (oldN !== newN) map[String(oldN)] = newN;
    });
    if (blocked) { toast(`فيه ${AR(blocked)} هدف فاضي وعليه مصادر — احذف مصادره الأول`, 'warn'); return; }
    const saved = await DB.admin.applyPlan(day, goals, map).catch(() => null);
    if (!saved || saved.ok === false) { toast('مش اتحذف، جرّب تاني', 'err'); return; }
    await loadLib();
    tasks[day] = Object.assign({}, tasks[day] || {}, { goals, sources: goals.map(() => null) });
    paintGoals(goals, []);
    paintStrip();
    $('#savedAt').textContent = 'آخر حفظ: ' + fmtWhen(Date.now());
    toast('اتحذف الهدف' + (Object.keys(map).length ? ' ومصادر الأهداف اللي بعده اتظبطت' : ''), 'ok');
  };


  /* المصدر بقى إلزامي: الصف الناقص بيبان أحمر، وفوق الشاشة عدّادين —
     واحد لليوم المفتوح وواحد إجمالي على الـ٣٠ يوم. */
  const barTotal = $('#srcTotal'), barMiss = $('#srcMissing');
  const rowSource = row => {
    const i = Number(row.dataset.i) + 1;
    const lib = libFor(day, i);
    return lib.length ? { kind: 'library', count: lib.length } : null;
  };
  /* عدد الأهداف الناقصة مصدر: بنقراه من الصفوف نفسها (rowSource) مش من readRows
     لأن readRows مابترجّعش مصدر — كان بيعدّ كل الأهداف ناقصة */
  const missingCount = () => $$('.goal-edit', $('#goalsEdit')).filter(row => {
    const goal = String((row.querySelector('[data-goal]') || {}).value || '').trim();
    if (!goal) return false;
    return !hasSource(rowSource(row)) && row.querySelectorAll('.ge-new').length === 0;
  }).length;
  const paintBar = (rows) => {
    const list = rows || readRows();
    const miss = list.filter(r => !hasSource(r.src)).length;
    if (barMiss) {
      barMiss.textContent = miss
        ? `${AR(miss)} ${miss === 1 ? 'هدف' : 'أهداف'} من غير مصدر`
        : 'كل أهداف اليوم ليها مصادر';
      barMiss.classList.toggle('bad', miss > 0);
      barMiss.classList.toggle('ok', miss === 0);
    }
    let goals = 0, sources = 0;
    for (let d = 1; d <= DAYS; d++) {
      if (d === day) { goals += list.length; sources += list.filter(r => hasSource(r.src)).length; continue; }
      const t = tasks[d] || {};
      const g = (t.goals || []).map(x => String(x || '').trim()).filter(Boolean);
      goals += g.length;
      sources += g.filter((_, i) => libFor(d, i + 1).length > 0).length;
    }
    if (barTotal) barTotal.textContent = `${AR(goals)} هدف / ${srcCount(sources)}`;
  };
  /* بيتنادى مع أي كتابة: بيعلّم الصفوف الناقصة من غير ما يعيد رسم الحقول */
  const refreshRowState = () => {
    const rows = [];
    $$('.goal-edit', $('#goalsEdit')).forEach(row => {
      const goal = String((row.querySelector('[data-goal]') || {}).value || '').trim();
      const src = rowSource(row);
      /* مصدر متجهّز في الصف (لسه ما اتحفظش) كفاية عشان الصف ما يبقاش «ناقص» */
      const staged = row.querySelectorAll('.ge-new').length > 0;
      const ok = hasSource(src) || staged || !goal;
      row.classList.toggle('miss', !ok);
      const chip = row.querySelector('[data-miss]');
      if (chip) chip.hidden = ok;
      if (goal) rows.push({ goal, src: ok ? src : null });
    });
    paintBar(rows);
  };

  /* زرار السابق/التالي بيتعطّل على أول وآخر يوم — نفس الدالة بتتنادى مع أي رسم للشريط */
  const syncNav = () => {
    const p = $('#prevDay'), n = $('#nextDay');
    if (p) { p.disabled = day <= 1; p.setAttribute('aria-disabled', day <= 1 ? 'true' : 'false'); }
    if (n) { n.disabled = day >= DAYS; n.setAttribute('aria-disabled', day >= DAYS ? 'true' : 'false'); }
  };
  /* على الموبايل الشريط بيسكرول: بنقرّب مربع اليوم المختار للوسط من غير ما نلمس سكرول الصفحة */
  const centerChip = () => {
    const chip = strip.querySelector('.dchip.on');
    if (!chip) return;
    if (strip.scrollWidth <= strip.clientWidth + 1) return;
    const cr = chip.getBoundingClientRect(), sr = strip.getBoundingClientRect();
    if (cr.left >= sr.left && cr.right <= sr.right) return;
    const before = strip.scrollLeft;
    strip.scrollLeft = before + ((cr.left - sr.left) - (sr.width - cr.width) / 2);
    if (strip.scrollLeft === before) strip.scrollLeft = before - ((cr.left - sr.left) - (sr.width - cr.width) / 2);
  };
  const paintStrip = () => {
    strip.innerHTML = '';
    for (let d = 1; d <= DAYS; d++) {
      const t = tasks[d];
      const filled = t && (t.goals || []).some(x => x && String(x).trim());
      const el = document.createElement('button');
      el.className = 'dchip' + (filled ? ' filled' : '') + (d === day ? ' on' : '');
      el.textContent = AR(d);
      el.onclick = () => goDay(d);
      strip.appendChild(el);
    }
    $('#dayNow').textContent = AR(day);
    syncNav();
    centerChip();
  };
  const loadDay = () => {
    const t = tasks[day] || { goals: [], sources: [] };
    /* مصادر اليوم لازم تكون مصفوفة — لو رجعت أوبجكت (زي {} في يوم ٣٠)
       كانت .slice() بترمي استثناء والمحرر بيفضل على أهداف اليوم اللي قبله */
    const srcs = Array.isArray(t.sources) ? t.sources.slice() : [];
    paintGoals((t.goals || []).slice(), srcs);
    $('#savedAt').textContent = t.updatedAt ? 'آخر حفظ: ' + fmtWhen(t.updatedAt) : 'لسه ما اتحفظتش';
  };
  /* الحفظ مسموح دايمًا. لو فيه هدف من غير مصدر بنسأل مرة واحدة بس،
     وبعد الحفظ التحذير الأحمر والعدّاد بيفضلوا زي ما هم. */
  const doSave = async () => {
    /* الأهداف بترقم من جديد بعد أي صف فاضي، والمصادر لازم تتحرك معاها.
       هدف عليه مصادر واتفرّغ نصه = مرفوض، زي قاعدة الحذف بالظبط. */
    const rowEls = $$('.goal-edit', $('#goalsEdit'));
    const goals = [], map = {};
    let cleared = 0;
    rowEls.forEach((row, i) => {
      const goalTxt = String((row.querySelector('[data-goal]') || {}).value || '').trim();
      const oldN = Number(row.dataset.i) + 1;
      if (!goalTxt) { if (libFor(day, oldN).length) cleared++; return; }
      goals.push(goalTxt);
      const newN = goals.length;
      if (oldN !== newN) map[String(oldN)] = newN;
    });
    if (cleared) {
      toast(`فيه ${AR(cleared)} هدف عليه مصادر وفاضي — احذف مصادره الأول أو اكتب الهدف تاني`, 'warn');
      refreshRowState();
      return false;
    }
    const missing = missingCount();
    const data = { goals, sources: goals.map(() => null), updatedAt: Date.now() };
    let r = null;
    try { r = await DB.admin.applyPlan(day, goals, map); } catch (e) { toast('مش اتحفظ، جرّب تاني', 'err'); return false; }
    if (r && r.ok === false) { refreshRowState(); toast('مش اتحفظ، جرّب تاني', 'err'); return false; }
    const moved = Object.keys(map).length > 0;
    /* المصادر اللي اتضافت من صفوف الأهداف: بتتسجل في المكتبة مربوطة باليوم ورقم الهدف.
       الصفوف الفاضية أو اللي اتشالت قبل الحفظ مش بتسجّل حاجة. */
    let added = 0, failed = 0;
    let gi = 0;
    for (const row of $$('.goal-edit', $('#goalsEdit'))) {
      const goalTxt = String((row.querySelector('[data-goal]') || {}).value || '').trim();
      if (!goalTxt) continue;
      gi++;
      for (const st of stagedOf(row)) {
        if (st.mode === 'lib') {
          /* مصدر موجود: بننفّذ قراره بس (نقل أو نسخ). من غير قرار مفيش تغيير */
          if (!st.act) continue;
          const it = st.item;
          const base = {
            category: it.category || 'عام', kind: it.kind || 'text', title: it.title || '',
            url: it.url || '', meta: it.meta || '', body: it.body || '', path: it.path || null,
            day: day, topic: 'g' + gi
          };
          const res = await DB.admin.saveResource(st.act === 'move'
            ? Object.assign({ id: it.id }, base)
            : Object.assign({ id: null }, base)).catch(() => null);
          if (res && res.ok) added++; else failed++;
          continue;
        }
        const res = await DB.admin.saveResource({
          id: null, category: st.cat, kind: st.kind, title: st.title,
          url: st.kind === 'text' ? '' : st.url, meta: '', body: st.kind === 'text' ? st.body : '',
          day: day, topic: 'g' + gi, path: null
        }).catch(() => null);
        if (res && res.ok) added++; else failed++;
      }
    }
    if (added || moved) {
      await loadLib();
      paintGoals(goals, []);
    }
    tasks[day] = data;
    paintStrip();
    $('#savedAt').textContent = 'آخر حفظ: ' + fmtWhen(data.updatedAt);
    refreshRowState();
    toast(added
      ? `اتحفظ اليوم ${AR(day)} + ${AR(added)} ${added === 1 ? 'مصدر جديد' : 'مصادر جديدة'}${failed ? ` (${AR(failed)} فشل)` : ''}`
      : (missing
        ? `اتحفظ اليوم ${AR(day)} — فيه ${AR(missing)} ${missing === 1 ? 'هدف' : 'أهداف'} من غير مصدر`
        : 'اتحفظ اليوم ' + AR(day)), added || !missing ? 'ok' : 'warn');
    return true;
  };
  const saveCurrent = async () => {
    rememberScroll();
    const missing = missingCount();
    if (missing) {
      refreshRowState();
      askConfirm({
        title: 'تأكيد الحفظ',
        detail: `فيه ${AR(missing)} ${missing === 1 ? 'هدف' : 'أهداف'} من غير مصدر — تحب تحفظ برضه؟`,
        onOk: () => { doSave(); }
      });
      return false;
    }
    return doSave();
  };
  /* التنقل بين الأيام مفتوح دايمًا: اللي في الشاشة بيتحفظ كمسودة في الذاكرة
     (من غير كتابة في القاعدة) لحد ما الأدمن يحفظ بنفسه. */
  const stashDay = () => {
    const rows = readRows();
    const prev = tasks[day] || {};
    tasks[day] = { goals: rows.map(r => r.goal), sources: rows.map(r => r.src), updatedAt: prev.updatedAt };
  };
  const goDay = (d) => {
    if (!d || d === day || d < 1 || d > DAYS) return;
    stashDay();
    day = d; loadDay(); paintStrip();
  };

  ['input', 'change'].forEach(ev => $('#goalsEdit').addEventListener(ev, refreshRowState));

  /* «ضيف هدف» بقى بانل مستقل زي بلوك المصدر: حقل واحد + حفظ + إلغاء.
     الحفظ بيكتب الهدف في القاعدة على طول، والإلغاء بيقفل من غير أي كتابة. */
  const addGoalBox = $('#addGoalBox'), addGoalName = $('#addGoalName');
  if (addGoalName) addGoalName.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const b = $('#addGoalSave'); if (b) b.click(); }
    if (e.key === 'Escape') { const b = $('#addGoalCancel'); if (b) b.click(); }
  });
  $('#addGoal').onclick = () => {
    if (!addGoalBox) return;
    addGoalBox.hidden = false;
    if (addGoalName) { addGoalName.value = ''; addGoalName.focus(); }
  };
  const closeAddGoal = () => {
    if (!addGoalBox) return;
    addGoalBox.hidden = true;
    if (addGoalName) addGoalName.value = '';
  };
  if ($('#addGoalCancel')) $('#addGoalCancel').onclick = closeAddGoal;
  if ($('#addGoalSave')) $('#addGoalSave').onclick = async () => {
    rememberScroll();
    const name = String((addGoalName || {}).value || '').trim();
    if (!name) { if (addGoalName) addGoalName.focus(); return; }
    /* لو فيه مصدر متجهّز في صف لسه ما اتحفظش، الحفظ هنا هيرسم الصفوف من جديد ويضيعه */
    if ($$('.ge-new', $('#goalsEdit')).length) { toast('فيه مصدر لسه ما اتحفظش — دوس «حفظ اليوم» الأول', 'warn'); return; }
    const goals = readGoals().concat([name]);
    const btn = $('#addGoalSave'); if (btn) btn.disabled = true;
    try {
      const r = await DB.admin.saveTask(day, goals, null).catch(() => null);
      if (!r || r.ok === false) { toast('مش اتحفظ، جرّب تاني', 'err'); return; }
      tasks[day] = Object.assign({}, tasks[day] || {}, { goals, sources: goals.map(() => null), updatedAt: Date.now() });
      closeAddGoal();
      paintGoals(goals, goals.map(() => null));
        paintStrip();
      $('#savedAt').textContent = 'آخر حفظ: ' + fmtWhen(Date.now());
      refreshRowState();
      toast('اتضاف الهدف ' + AR(goals.length), 'ok');
    } finally { if (btn) btn.disabled = false; }
  };

  $('#prevDay').onclick = () => goDay(day - 1);
  $('#nextDay').onclick = () => goDay(day + 1);

  paintStrip(); loadDay();
  renderMembers();
  await loadCats();
  wireResources();
  wirePlatforms();

  const base = location.origin && location.origin.startsWith('http')
    ? location.origin + location.pathname.replace(/admin\.html$/, '')
    : 'epycone.github.io/30days/';
  const shown = base.replace(/index\.html$/, '');   /* اللينك كامل بالـhttps */
  $('#siteLink').textContent = shown;
  $('#copyLink').onclick = async () => {
    try { await navigator.clipboard.writeText(base); toast('اتنسخ', 'ok'); }
    catch (e) { toast('انسخه من فوق', 'warn'); }
  };
}

/* ---------- إدارة المكتبة (تصنيفات ← عناوين فرعية ← مصادر) ---------- */
/* تأكيد الحذف بخطوتين على الزرار نفسه — أوضح من نافذة confirm وبتشتغل على الموبايل */

/* ===== أيقونات الزراير: كلمة + رمز على شمالها (RTL) ===== */
const BICON = {
  del: '<svg class="bi bi-del" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  edit: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4.2L19 9.2 14.8 5 4 15.8V20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.4 6.4l4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  add: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  save: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cancel: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/></svg>',
  reset: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19 4.5V9h-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  on: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M7.5 7.2a7 7 0 1 0 9 0" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>',
  off: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" opacity=".75"/><path d="M7.5 7.2a7 7 0 1 0 9 0" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" opacity=".75"/><path d="M4 20L20 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  copy: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15 6.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  eraser: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.2 4.6l4.2 4.2a2 2 0 0 1 0 2.8l-6.6 6.6H8.4l-3.9-3.9a2 2 0 0 1 0-2.8l8-8a2 2 0 0 1 2.7 0z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 9.2l6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4.5 20h15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  out: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M17 8.5l3.5 3.5L17 15.5M20.5 12H11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  up: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  prev: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5L9 12l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5L15 12l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  file: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M8 8.5L12 4.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 16v2.5A1.5 1.5 0 0 0 6.5 20h11A1.5 1.5 0 0 0 19 18.5V16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  clear: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l6-6 5 5-6 6H6a2 2 0 0 1-2-2v-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 6.5l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  play: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5l10 6.5-10 6.5v-13z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  circle: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  half: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4.8a7.2 7.2 0 0 1 0 14.4z" fill="currentColor"/></svg>',
  filter: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  home: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.2L12 4.5l8 6.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 10.5V19h11v-8.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
  book: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h5.2a2 2 0 0 1 2 2V19a1.8 1.8 0 0 0-1.8-1.8H5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M19 5.5h-5.2a2 2 0 0 0-2 2V19a1.8 1.8 0 0 1 1.8-1.8H19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  user: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.4" r="3.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4.8 19.5c0-3.4 3.2-5.9 7.2-5.9s7.2 2.5 7.2 5.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  unlock: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.6" y="10.6" width="14.8" height="9.6" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.2 10.6V7.9a3.8 3.8 0 0 1 7.2-1.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="15.4" r="1.4" fill="currentColor"/></svg>',
  pause: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.5" width="3.6" height="13" rx="1.4" fill="currentColor"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1.4" fill="currentColor"/></svg>',
  dl: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v8.5M8 9.5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 15.5V18a1.6 1.6 0 0 0 1.6 1.6h10.8A1.6 1.6 0 0 0 19 18v-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  view: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 12S6.2 5.6 12 5.6 21.4 12 21.4 12 17.8 18.4 12 18.4 2.6 12 2.6 12z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
  ext: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 5l-8 8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  first: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 6.5L11.5 12 17 17.5M12 6.5L6.5 12 12 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  login: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5H8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M11 12h8.5M16.5 8.5L20 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  join: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4.5 19.5c0-3 2.5-5.2 5.5-5.2s5.5 2.2 5.5 5.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18 7.5v5M15.5 10h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pod: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13a7 7 0 0 1 14 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><rect x="3" y="13" width="3.6" height="6.4" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="17.4" y="13" width="3.6" height="6.4" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
  last: '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6.5L12.5 12 7 17.5M12 6.5L17.5 12 12 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
/* أيقونة يوتيوب لزراير «شاهد على يوتيوب» */
const ICON_YT = '<svg class="bi bi-yt" viewBox="0 0 24 24" aria-hidden="true">' +
  '<rect x="2.6" y="5.4" width="18.8" height="13.2" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
  '<path d="M10.4 9.1l4.8 2.9-4.8 2.9V9.1z" fill="currentColor"/></svg>';
function btnIconFor(txt) {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length < 2) return '';
  if (/^مسح/.test(t)) return BICON.eraser;
  if (/^حذف/.test(t)) return BICON.del;
  if (/^تعديل/.test(t)) return BICON.edit;
  if (/^تصفير/.test(t)) return BICON.reset;
  if (/^(تنشيط|رجّعه|رجعه)/.test(t)) return BICON.on;
  if (/^(تعطيل|عطّل|عطل)/.test(t)) return BICON.off;
  if (/^فك القفل/.test(t)) return BICON.unlock;
  if (/^(أنهِ الجلسات|انه الجلسات|أنهي الجلسات|انهي الجلسات)/.test(t)) return BICON.out;
  if (/^حسابي/.test(t)) return BICON.user;
  if (/^لسه$/.test(t)) return BICON.circle;
  if (/^شغال عليه/.test(t)) return BICON.half;
  if (/^خلص$/.test(t)) return BICON.save;
  if (/^فلتر/.test(t)) return BICON.filter;
  if (/^ارجع للرئيسية/.test(t)) return BICON.home;
  if (/^مصادر التعلّم/.test(t)) return BICON.book;
  if (/^(حفظ|احفظ|أيوه، احفظ|تأكيد|أكد|موافق|تمام)/.test(t)) return BICON.save;
  if (/^(حدّث|حدث|تحديث)/.test(t)) return BICON.reset;
  if (/^(تحميل|نزّل|نزل)/.test(t)) return BICON.dl;
  if (/^(اعرض جوه الصفحة|اقفل العارض)/.test(t)) return BICON.view;
  if (/^(وقّف|اوقف|إيقاف|ايقاف)/.test(t)) return BICON.pause;
  if (/^(انقله هنا|انقلها هنا)/.test(t)) return BICON.next;
  if (/^صفحة تقدمي/.test(t)) return BICON.next;
  if (/^[٠-٩0-9]+\s*دقيقة/.test(t)) return BICON.play;
  if (/^(اتنسخ|انسخه بإيدك)/.test(t)) return BICON.copy;
  if (/^ترجيع الحساب/.test(t)) return BICON.on;
  if (/^(ضيف|إضافة|اضافة|\+)/.test(t)) return BICON.add;
  if (/^(إلغاء|الغاء)/.test(t)) return BICON.cancel;
  if (/^مسح/.test(t)) return BICON.clear;
  if (/^(انسخ)/.test(t)) return BICON.copy;
  if (/^(خروج)/.test(t)) return BICON.out;
  if (/^(السابق)/.test(t)) return BICON.prev;
  if (/^(التالي)/.test(t)) return BICON.next;
  if (/^(ارجع لفوق|فوق)$/.test(t)) return BICON.up;
  if (/^(اختار ملف|ارفع ملف)/.test(t)) return BICON.file;
  if (/^(الأول|اول)/.test(t)) return BICON.first;
  if (/^(الأخير|اخير)/.test(t)) return BICON.last;
  if (/^افتح الفيديو/.test(t)) return BICON.play;
  if (/^(شوف|افتح)/.test(t)) return BICON.ext;
  if (/^ارجع/.test(t)) return BICON.prev;
  if (/^البودكاست/.test(t)) return BICON.pod;
  if (/^(دخول|ادخل)/.test(t) || /ادخل$/.test(t)) return BICON.login;
  if (/^انضم/.test(t) || /انضم$/.test(t) || /^لسه مسجلتش/.test(t)) return BICON.join;
  if (/^(تغيير الاسم|غيّر)/.test(t)) return BICON.edit;
  return '';
}
/* بيغيّر كلام الزرار وبيرجّع أيقونته — textContent لوحده بيمسح الأيقونة */
function setBtnLabel(el, txt) {
  if (!el) return;
  el.textContent = txt;
  delete el.dataset.iconized;
  decorateBtn(el);
}
function decorateBtn(el) {
  if (!el || el.dataset.iconized === '1') return;
  if (el.querySelector('svg')) { el.dataset.iconized = '1'; return; }
  const raw = (el.textContent || '').trim();
  const icon = btnIconFor(raw);
  if (!icon) return;
  el.dataset.iconized = '1';
  el.insertAdjacentHTML('beforeend', icon);
}
function decorateAllButtons(root) {
  (root || document).querySelectorAll('button, .btn, a.btn').forEach(decorateBtn);
}

/* ---------- نافذة تأكيد واحدة لكل الموقع ---------- */
let cfRun = null;
function cfEsc(e) { if (e.key === 'Escape') { e.stopPropagation(); cfClose(); } }
/* حبس التركيز جوه نافذة التأكيد: Tab بيلف بين أزرارها ومش بيخرج للصفحة اللي وراها */
function cfTrap(e) {
  if (e.key !== 'Tab') return;
  const back = document.getElementById('cfBack');
  if (!back || back.hidden) return;
  const f = [...back.querySelectorAll('button, [href], input, select, textarea')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (!back.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
function cfClose() {
  const back = document.getElementById('cfBack');
  if (back) back.hidden = true;
  cfRun = null;
  document.removeEventListener('keydown', cfTrap, true);
  document.removeEventListener('keydown', cfEsc, true);
  restoreScroll();
  document.body.classList.remove('cf-open');
}
function cfHost() {
  let back = document.getElementById('cfBack');
  if (back) return back;
  back = document.createElement('div');
  back.id = 'cfBack';
  back.className = 'cf-back';
  back.hidden = true;
  back.innerHTML = '<div class="cf-card" role="dialog" aria-modal="true" aria-labelledby="cfTitle">' +
    '<div class="cf-t" id="cfTitle"></div>' +
    '<div class="cf-d" id="cfDetail"></div>' +
    '<div class="cf-btns">' +
      '<button type="button" class="btn danger" id="cfOk">تأكيد</button>' +
      '<button type="button" class="btn ghost" id="cfNo">إلغاء</button>' +
    '</div></div>';
  document.body.appendChild(back);
  back.querySelector('#cfNo').onclick = cfClose;
  /* Enter = تأكيد، Esc = إلغاء (Esc متظبط في cfEsc) */
  back.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const a = document.activeElement;
    if (a && a.tagName === 'BUTTON') return;   /* Enter على زرار بيدوس الزرار نفسه */
    e.preventDefault();
    const ok = document.getElementById('cfOk');
    if (ok) ok.click();
  });
  back.querySelector('#cfOk').onclick = () => {
    const run = cfRun;
    cfClose();
    if (run) run();
  };
  return back;
}
/* askConfirm({title, detail, onOk}) — العنوان بيوصف الفعل، والتفصيل سطر تحت */
function askConfirm(opts) {
  const o = opts || {};
  const back = cfHost();
  document.getElementById('cfTitle').textContent = o.title || 'تأكيد';
  const d = document.getElementById('cfDetail');
  d.textContent = o.detail || '';
  d.hidden = !o.detail;
  cfRun = o.onOk || null;
  rememberScroll();
  back.hidden = false;
  document.body.classList.add('cf-open');
  document.addEventListener('keydown', cfTrap, true);
  document.addEventListener('keydown', cfEsc, true);
  const card = back.querySelector('.cf-card');
  if (card) { card.setAttribute('tabindex', '-1'); setTimeout(() => card.focus(), 30); }
}
/* توافق مع النداءات القديمة: askDelete(زر, تنفيذ, نص أو {title, detail}) */
function askDelete(btn, run, opts) {
  const o = typeof opts === 'string' ? { detail: opts } : (opts || {});
  askConfirm(Object.assign({ title: 'تأكيد الحذف', onOk: run }, o));
}

let editingRes = null, editingPath = null, editingUrl = null, editingTopic = null, editingDay = null, libItems = [];
/* فلتر مكتبة الأدمن: kinds مجموعة أنواع (مالتي سيلكت)، ومجموعة فاضية = «الكل» */
const libF = { cat: '', kinds: new Set(), page: 1 };

function catOptions(selected) {
  return libCats().map(c =>
    `<option value="${esc(c)}" ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

/* أيقونات SVG inline — بنفس حجم خط الزرار وبلون النص */
const ICON_EDIT = '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M4 20h4.2L19 9.2 14.8 5 4 15.8V20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
  '<path d="M13.4 6.4l4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_DEL = '<svg class="bi bi-del" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

function resRowHtml(it) {
  const k = KIND[it.kind] || KIND.link;
  const cat = it.category || 'عام';
  const bits = [it.meta].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
  return `<div class="res-row" data-res="${it.id}">
    <div class="res-ico ${k.c}">${k.t}</div>
    <div class="t"><b>${esc(it.title)}</b>${bits}<span class="res-tag">${esc(cat)}</span></div>
    <button class="btn ghost sm" data-edit="${it.id}"><span>تعديل</span>${ICON_EDIT}</button>
    <button class="btn ghost sm" data-del="${it.id}"><span>حذف</span>${ICON_DEL}</button>
  </div>`;
}

let refreshResources = async () => {};

async function wireResources() {
  const host = $('#libAdmin'), err = $('#rErr'), kindSel = $('#rKind');
  if (!host) return;

  const isFileKind = k => k === 'image' || k === 'file' || k === 'audio';
  /* خانة النص بتطول على قد المحتوى كله — مفيش سكرول جوّاها */
  const growBody = () => {
    const el = $('#rBody'); if (!el) return;
    el.style.overflow = 'hidden';
    el.style.height = 'auto';
    el.style.height = Math.max(120, el.scrollHeight + 2) + 'px';
  };
  const syncKind = () => {
    const k = kindSel.value;
    $('#rUrlWrap').hidden = isFileKind(k) || k === 'text';
    $('#rBodyWrap').hidden = k !== 'text';
    $('#rFileWrap').hidden = !isFileKind(k);
    /* حقول المقطع (بداية/نهاية بالثواني) للفيديو بس */
    const cw = $('#rClipWrap'); if (cw) cw.hidden = k !== 'video';
    if (k === 'text') growBody();
  };
  kindSel.onchange = syncKind;
  { const b = $('#rBody'); if (b) b.addEventListener('input', growBody); }

  /* اليوم والهدف: المصدر لازم يتسجل تحت يوم وهدف عشان يظهر في صفحة العضو */
  let tasksCache = {};
  const daySel = $('#rDay'), goalSel = $('#rGoal'), dayErr = $('#rDayErr');
  const goalsOf = d => {
    const t = tasksCache[String(d)] || tasksCache[d] || {};
    return (t.goals || []).map(x => String(x || '').trim()).filter(Boolean);
  };
  const fillDays = () => {
    if (!daySel || daySel.options.length) return;
    let html = '';
    for (let d = 1; d <= DAYS; d++) html += `<option value="${d}">${AR(d)}</option>`;
    daySel.innerHTML = html;
    daySel.value = '1';
  };
  const fillGoals = (d, selectedIdx) => {
    if (!goalSel) return;
    const goals = goalsOf(d);
    if (dayErr) {
      if (!goals.length) {
        dayErr.hidden = false;
        dayErr.textContent = `اليوم ${AR(d)} مفيهوش أهداف لسه — اكتب أهدافه الأول من «أهداف اليوم» فوق، وبعدين ارجع ضيف المصدر.`;
      } else { dayErr.hidden = true; dayErr.textContent = ''; }
    }
    goalSel.innerHTML = goals.length
      ? goals.map((g, i) => `<option value="${i + 1}">${AR(i + 1)} — ${esc(g)}</option>`).join('')
      : `<option value="">مفيش أهداف</option>`;
    if (selectedIdx && goals[selectedIdx - 1]) goalSel.value = String(selectedIdx);
  };
  if (daySel) daySel.onchange = () => fillGoals(daySel.value, null);

  const reset = (keepCat) => {
    editingRes = null; editingPath = null; editingUrl = null; editingTopic = null; editingDay = null;
    ['rTitle', 'rUrl', 'rMeta', 'rBody', 'rSort', 'rStart', 'rEnd'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    const fi = $('#rFile'); if (fi) fi.value = '';
    const fn = $('#rFileName'); if (fn) { fn.textContent = 'مفيش ملف مختار'; fn.classList.remove('has'); }
    const cat = $('#rCat');
    if (cat && !keepCat) cat.value = cat.options[0] ? cat.options[0].value : '';
    kindSel.value = 'text'; syncKind();
    if (daySel) { daySel.value = '1'; fillGoals(1, null); }
    setBtnLabel($('#rSave'), 'إضافة المصدر');
    setBtnLabel($('#rCancel'), 'مسح الحقول');
    const head = $('#resFormHead'); if (head) head.textContent = 'إضافة / تعديل مصدر';
    growBody();
    err.textContent = '';
  };

  /* fetchFresh=false معناها: الفلتر/الصفحة بس اتغيروا — بنعيد الرسم من اللي في الذاكرة
     بدل ما ننزّل المكتبة كلها (٩٤ كيلو) من السيرفر مع كل دوسة */
  let libLoaded = false;
  const paint = async (fetchFresh = true) => {
    if (fetchFresh || !libLoaded) {
      libItems = await DB.library().catch(() => libItems || []);
      libLoaded = true;
    }
    if (!Object.keys(tasksCache).length) {
      tasksCache = await DB.admin.tasks().catch(() => ({}));
      fillDays();
      if (daySel) fillGoals(daySel.value || 1, null);
    }

    /* قايمة التصنيف في الفورم — من نفس القايمة اللي المكتبة بتقرا منها */
    const cat = $('#rCat');
    if (cat) {
      const keep = cat.value;
      cat.innerHTML = catOptions(keep);
      if (!cat.value && cat.options.length) cat.value = cat.options[0].value;
    }

    window.__libItems = libItems;
    platCountsFrom(libItems);

    if (!libItems.length) {
      host.innerHTML = `<div class="empty"><b>مفيش مصادر لسه</b><p>ضيف أول مصدر من الفورم اللي تحت.</p></div>`;
      return;
    }

    /* فلتر النوع بس + تنقّل. التصنيف بقى وسم جوه الكارت مش تقسيم */
    const KIND_AR = { text: 'نص', video: 'فيديو', audio: 'صوت', image: 'صورة', file: 'ملف', link: 'لينك' };
    /* فلتر النوع بياخد أنواعه من نفس قايمة «النوع» في الفورم — نفس الترتيب المطلوب
       (الكل، نص، صورة، فيديو، ملف، لينك) وبعدهم أي نوع تاني بنفس ترتيبه في القايمة */
    const KIND_ORDER = ['text', 'image', 'video', 'file', 'link'];
    const kindOpts = (() => {
      const sel = $('#rKind');
      const all = sel ? [...sel.options].map(o => ({ k: o.value, t: (o.textContent || '').trim() || KIND_AR[o.value] || o.value })) : [];
      if (!all.length) return KIND_ORDER.map(k => ({ k, t: KIND_AR[k] || k }));
      const known = KIND_ORDER.map(k => all.find(o => o.k === k)).filter(Boolean);
      const rest = all.filter(o => !KIND_ORDER.includes(o.k));
      return known.concat(rest);
    })();

    /* اتحاد الأنواع المختارة: مفيش اختيار = كل حاجة */
    const filtered = libItems.filter(it => (!libF.kinds.size || libF.kinds.has(it.kind || 'link')));
    const per = 5;
    const pages = Math.max(1, Math.ceil(filtered.length / per));
    if (libF.page > pages) libF.page = pages;
    if (libF.page < 1) libF.page = 1;
    const page = libF.page;
    const slice = filtered.slice((page - 1) * per, page * per);

    const fbar = `<div class="libf-adm">
      <div class="chips-row"><span class="lbl">النوع</span>
        <button type="button" class="chip${libF.kinds.size ? '' : ' on'}" data-lf-kind="" aria-pressed="${libF.kinds.size ? 'false' : 'true'}">الكل</button>
        ${kindOpts.map(o => `<button type="button" class="chip${libF.kinds.has(o.k) ? ' on' : ''}" data-lf-kind="${esc(o.k)}" aria-pressed="${libF.kinds.has(o.k) ? 'true' : 'false'}">${esc(o.t)}</button>`).join('')}
      </div>
    </div>`;

    /* أسهم بتشاور على اتجاه كل زرار (الصفحة RTL: الأول/السابق لليمين) */
    const arw = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl
      ? '<path d="M9 5l7 7-7 7"/><path d="M4 5l7 7-7 7"/>'
      : '<path d="M9 5l7 7-7 7"/>'}</svg>`;
    const arwL = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl
      ? '<path d="M15 5l-7 7 7 7"/><path d="M20 5l-7 7 7 7"/>'
      : '<path d="M15 5l-7 7 7 7"/>'}</svg>`;

    const pager = libNavHtml(slice.length, filtered.length, page, pages);

    if (!filtered.length) {
      host.innerHTML = fbar + `<div class="empty"><b>مفيش نتايج للفلتر ده</b><p>جرّب نوع تاني.</p></div>` + pager;
    } else {
      host.innerHTML = fbar + `<div class="res">${slice.map(resRowHtml).join('')}</div>` + pager;
    }

    /* كل دوسة بتضيف/تشيل نوع، والرسم من الذاكرة (paint(false)) من غير أي نداء سيرفر */
    $$('[data-lf-kind]', host).forEach(b => b.onclick = () => {
      const k = b.dataset.lfKind || '';
      if (!k) libF.kinds.clear();                        /* «الكل» بيلغي كل الاختيارات */
      else if (libF.kinds.has(k)) libF.kinds.delete(k);  /* شيل النوع */
      else libF.kinds.add(k);                            /* ضيف النوع */
      libF.page = 1;                                     /* آخر اختيار فاضي = «الكل» تلقائيًا */
      paint(false);
    });
    $$('[data-pg]', host).forEach(b => b.onclick = () => {
      const a = b.dataset.pg;
      if (a === 'first') libF.page = 1;
      else if (a === 'prev') libF.page = Math.max(1, libF.page - 1);
      else if (a === 'next') libF.page = Math.min(pages, libF.page + 1);
      else libF.page = pages;
      paint(false);
    });

    const openEdit = (id) => {
      const it = libItems.find(x => x.id === id);
      if (!it) return;
      editingRes = it.id;
      $('#rTitle').value = it.title || '';
      kindSel.value = it.kind || 'link';
      $('#rUrl').value = it.url || '';
      $('#rMeta').value = it.meta || '';
      /* المقطع المحفوظ بيتفتح في الحقلين زي ما هو */
      if ($('#rStart')) $('#rStart').value = (it.startSec === null || it.startSec === undefined) ? '' : it.startSec;
      if ($('#rEnd')) $('#rEnd').value = (it.endSec === null || it.endSec === undefined) ? '' : it.endSec;
      $('#rBody').value = it.body || '';
      /* اليوم والهدف بقوا حقول في الفورم: بنفتحهم على المسجّل للمصدر */
      const gIdx = (() => { const m = String(it.topic || '').match(/^g(\d+)$/); return m ? Number(m[1]) : null; })();
      if (daySel && it.day) { daySel.value = String(it.day); fillGoals(it.day, gIdx); }
      if ($('#rCat')) $('#rCat').value = it.category || (libCats()[0] || 'عام');
      editingPath = it.path || null; editingUrl = it.url || null;
      const fi = $('#rFile'); if (fi) fi.value = '';
      const fn = $('#rFileName'); if (fn) { fn.textContent = it.path ? 'الملف الحالي محفوظ — اختار ملف تاني لو عايز تبدله' : 'مفيش ملف مختار'; fn.classList.toggle('has', !!it.path); }
      syncKind();
      setBtnLabel($('#rSave'), 'تأكيد التعديل');
      setBtnLabel($('#rCancel'), 'إلغاء');
      const head = $('#resFormHead'); if (head) head.textContent = 'إضافة / تعديل مصدر';
      growBody();
      err.textContent = '';
      rememberScroll();
      const formCard = $('#resForm') || $('#rTitle');
      adminScrollTo(formCard);
      /* الفورم كان بعيد في آخر الصفحة — بعد الترتيب بقى تحت الأهداف، وبنبرزه عشان يبان على طول */
      if (formCard && formCard.classList) {
        formCard.classList.remove('flash');
        void formCard.offsetWidth;
        formCard.classList.add('flash');
        clearTimeout(window.__resFlashT);
        window.__resFlashT = setTimeout(() => formCard.classList.remove('flash'), 1900);
      }
    };
    window.__adminEditResource = openEdit;
    $$('[data-edit]', host).forEach(b => b.onclick = () => openEdit(b.dataset.edit));

    $$('[data-del]', host).forEach(b => b.onclick = () => askDelete(b, async () => {
      const r = await DB.admin.deleteResource(b.dataset.del).catch(() => null);
      if (r && r.ok) { toast('اتحذف المصدر', 'ok'); if (editingRes === b.dataset.del) reset(); await reloadLibViews(); }
      else toast('مش اتحذف، جرّب تاني', 'err');
    }, { title: 'تأكيد حذف المصدر', detail: 'هيتحذف من المكتبة نهائي' }));
  };

  $('#rFileBtn').onclick = () => $('#rFile').click();
  /* Enter في حقول المصدر = حفظ. الـtextarea مستثناة (سطر جديد عادي). */
  ['rTitle', 'rMeta', 'rUrl', 'rStart', 'rEnd'].forEach(id => {
    const el = $('#' + id);
    if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#rSave'); if (b) b.click(); } });
  });
  $('#rFile').onchange = () => {
    const f = $('#rFile').files[0];
    const fn = $('#rFileName');
    if (fn) { fn.textContent = f ? `${f.name} — ${AR((f.size / 1048576).toFixed(1))} ميجا` : 'مفيش ملف مختار'; fn.classList.toggle('has', !!f); }
    err.textContent = '';
  };

  $('#rCancel').onclick = () => { reset(); restoreScroll(); };
  $('#rSave').onclick = async () => {
    const kind = kindSel.value;
    const fileKind = isFileKind(kind);
    const category = $('#rCat') ? $('#rCat').value : '';
    const dayVal = daySel ? Number(daySel.value) : null;
    const goalIdx = goalSel ? Number(goalSel.value) : null;
    const r = {
      id: editingRes,
      category,
      kind,
      title: $('#rTitle').value.trim(),
      url: $('#rUrl').value.trim(),
      meta: $('#rMeta').value.trim(),
      body: $('#rBody').value.trim(),
      topic: goalIdx ? 'g' + goalIdx : null,
      day: dayVal,
      path: editingPath || null,
      startSec: $('#rStart') && $('#rStart').value.trim() !== '' ? Number($('#rStart').value) : null,
      endSec: $('#rEnd') && $('#rEnd').value.trim() !== '' ? Number($('#rEnd').value) : null
    };
    err.textContent = '';
    if (!dayVal) { err.textContent = 'اختار اليوم.'; return; }
    if (!goalsOf(dayVal).length) { err.textContent = `اليوم ${AR(dayVal)} مفيهوش أهداف — اكتب أهدافه الأول.`; return; }
    if (!goalIdx) { err.textContent = 'اختار الهدف اللي المصدر بتاعه.'; return; }
    if (!category) { err.textContent = 'اختار التصنيف.'; return; }
    if (!r.title) { err.textContent = 'اكتب اسم المصدر.'; return; }
    if (kind === 'text' && !r.body) { err.textContent = 'اكتب النص.'; return; }
    /* المقطع: أرقام ثواني، والنهاية بعد البداية */
    if (kind === 'video') {
      if ((r.startSec !== null && (!Number.isFinite(r.startSec) || r.startSec < 0)) || (r.endSec !== null && (!Number.isFinite(r.endSec) || r.endSec < 0))) {
        err.textContent = 'البداية والنهاية بالثواني (أرقام موجبة).'; return;
      }
      if (r.startSec !== null && r.endSec !== null && r.endSec <= r.startSec) {
        err.textContent = 'نهاية المقطع لازم تكون بعد بدايته.'; return;
      }
    }
    if (!fileKind && kind !== 'text' && !r.url) { err.textContent = 'اكتب الرابط.'; return; }
    /* الرابط لازم http/https — javascript: و data: مرفوضين من الأصل */
    if (!fileKind && kind !== 'text' && r.url && !/^https?:\/\//i.test(String(r.url).trim())) {
      err.textContent = 'الرابط لازم يبدأ بـ http:// أو https://';
      return;
    }

    let file = null;
    if (fileKind) {
      file = $('#rFile').files[0] || null;
      if (!file && !editingPath) { err.textContent = 'اختار الملف الأول.'; return; }
      if (file && file.size > 20971520) { err.textContent = 'أقصى حجم للملف ٢٠ ميجا.'; return; }
    }

    $('#rSave').disabled = true;
    try {
      if (file) {
        err.textContent = 'بيرفع الملف…';
        const up = await DB.admin.upload(file);
        if (!up || !up.ok) {
          err.textContent = up && up.error === 'forbidden' ? 'مش عندك صلاحية.' : 'الرفع فشل، جرّب تاني.';
          return;
        }
        r.path = up.path; r.url = up.url;
      }
      if (kind === 'text') { r.path = null; r.url = null; }
      if (!fileKind && kind !== 'text') { r.path = null; }
      err.textContent = '';
      const res = await DB.admin.saveResource(r).catch(() => null);
      if (res && res.ok) {
        const wasEdit = !!editingRes;
        toast(wasEdit ? 'اتحفظ التعديل' : 'اتضاف المصدر', 'ok');
        reset(true);
        restoreScroll();
        await reloadLibViews();
      }
      else err.textContent = res && res.error === 'forbidden' ? 'مش عندك صلاحية.' : 'مش اتحفظ، جرّب تاني.';
    } catch (e) { err.textContent = 'مش اتحفظ، جرّب تاني.'; }
    finally { $('#rSave').disabled = false; }
  };

  refreshResources = paint;
  /* بعد أي تعديل/حذف: reloadLibViews بيقرأ المكتبة من الداتابيز قبلها، فالرسم بيعيد
     استخدام البيانات الجديدة من غير طلب شبكة تاني */
  window.__libPaint = () => paint(false);
  syncKind();
  paint();
}

/* ---------- المنصات: بقت بيانات بيديرها الأدمن ---------- */
async function wirePlatforms() {
  const host = $('#platList');
  if (!host) return;
  const err = $('#platErr');

  const paint = async () => {
    const list = await DB.platforms().catch(() => []);
    /* نفس القايمة اللي المكتبة قرأتها. لو لسه ما وصلتش بنستنى ونقرا تاني
       عشان العدّاد ما يطلعش صفر وهو فيه مصادر */
    let items = Array.isArray(window.__libItems) ? window.__libItems : await DB.library().catch(() => null);
    if (!Array.isArray(items) || !items.length) {
      await new Promise(r => setTimeout(r, 1200));
      items = Array.isArray(window.__libItems) ? window.__libItems : await DB.library().catch(() => []);
    }
    if (Array.isArray(items) && items.length) platCountsFrom(items);
    const count = name => {
      const map = window.__platCounts;
      if (map && Object.prototype.hasOwnProperty.call(map, name)) return map[name];
      return null;
    };

    host.innerHTML = `
      <div class="plat-row fixed">
        <b>عام</b>
        <span class="plat-meta">ثابت — مش بيتحذف</span>
      </div>` +
      (list.length ? (() => {
        const perP = 5;
        const pagesP = Math.max(1, Math.ceil(list.length / perP));
        if (window.__platPage > pagesP) window.__platPage = pagesP;
        if (!window.__platPage || window.__platPage < 1) window.__platPage = 1;
        const pageP = window.__platPage;
        const sliceP = list.slice((pageP - 1) * perP, pageP * perP);
        return sliceP.map(p => `
        <div class="plat-row" data-plat="${p.id}">
          <b>${esc(p.name)}</b>
          <span class="plat-meta">${count(p.name) === null ? '…' : (count(p.name) ? srcCount(count(p.name)) : 'مفيش مصادر')}</span>
          <button class="btn ghost sm" data-del-plat="${p.id}" type="button">حذف</button>
        </div>`).join('') +
          libNavHtml(sliceP.length, list.length, pageP, pagesP);
      })()
        : `<div class="empty" style="padding:16px"><b>مفيش منصات لسه</b><p>ضيف أول منصة من فوق.</p></div>`);

    applyPlatCounts();
    /* ترقيم المنصات — ٥ في الصفحة */
    if (host.querySelector('.libnav')) {
      const pagesP = Math.max(1, Math.ceil(list.length / 5));
      wirePager(host, window.__platPage || 1, pagesP, p => { window.__platPage = p; paint(); });
    }

    $$('[data-del-plat]', host).forEach(b => b.onclick = () => askDelete(b, async () => {
      const r = await DB.admin.deletePlatform(b.dataset.delPlat).catch(() => null);
      if (r && r.ok) {
        toast('اتحذفت المنصة', 'ok');
        await loadCats(); await paint(); await refreshResources();
        return;
      }
      const e = (r && r.error) || 'failed';
      err.textContent = e === 'in_use'
        ? `مش هينفع تحذف «${(r && r.name) || ''}» — المنصة دي عليها ${srcCount(r.count)}. احذفهم الأول أو انقلهم لمنصة تانية.`
        : e === 'reserved' ? '«عام» ثابت ومش بيتحذف.'
          : e === 'needs_sql' ? 'محتاج تشغّل ملف upgrade-v4 الأول.'
            : 'مش اتحذفت، جرّب تاني.';
    }, { title: 'تأكيد حذف المنصة', detail: 'المنصة هتتشال من القايمة' }));
  };

  $('#platAdd').onclick = async () => {
    const input = $('#platName');
    const name = input.value.trim();
    err.textContent = '';
    if (!name) { err.textContent = 'اكتب اسم المنصة.'; return; }
    const r = await DB.admin.addPlatform(name).catch(() => null);
    if (r && r.ok) {
      input.value = '';
      toast('اتضافت «' + r.name + '»', 'ok');
      await loadCats(); await paint(); await refreshResources();
      return;
    }
    const e = (r && r.error) || 'failed';
    err.textContent = e === 'exists' ? 'المنصة دي موجودة بالفعل.'
      : e === 'reserved' ? '«عام» موجود دايمًا، مش محتاج تضيفه.'
        : e === 'needs_sql' ? 'محتاج تشغّل ملف upgrade-v4 الأول.'
          : 'مش اتضافت، جرّب تاني.';
  };
  $('#platName').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('#platAdd').click(); }
  });

  await paint();
}

/* الرقم المؤقت بيظهر مرة واحدة: نافذة بأرقام واضحة + نسخ */
function showTempPin(name, pin) {
  const nm = String(name || '').trim() || 'العضو';
  const msg = 'أهلاً ' + nm + ' \u{1F44B}\n' +
    'ده رقم سري مؤقت لحسابك على «٣٠ يوم فريلانس»: ' + pin + '\n' +
    'ادخل بيه من نفس اسمك، والموقع هيطلب منك تحط رقم جديد على طول.\n' +
    'الرقم ده للدخول بس، فغيّره أول ما تدخل.';
  modal(`
    <h3 id="mTitle">استرجاع PIN</h3>
    <p class="sub">الرقم المؤقت لـ<b>${esc(nm)}</b>. بيظهر مرة واحدة بس — انسخه أو ابعت الرسالة دلوقتي.</p>
    <div style="direction:ltr;text-align:center;letter-spacing:10px;font-size:40px;font-weight:800;padding:18px 12px;border-radius:14px;background:#161b22;border:1px solid #2a3240;margin:6px 0 10px">${esc(pin)}</div>
    <div class="actions">
      <button class="btn" id="pinCopy" type="button">انسخ الرقم</button>
      <button class="btn ghost" id="pinClose" type="button">تمام</button>
    </div>
    <label class="sub" for="pinMsg" style="display:block;margin:16px 0 6px">رسالة جاهزة تبعتها للعضو</label>
    <textarea id="pinMsg" class="inp" rows="4" readonly style="width:100%;resize:vertical;line-height:1.9;font-size:15px">${esc(msg)}</textarea>
    <div class="actions" style="margin-top:8px">
      <button class="btn" id="pinMsgCopy" type="button">انسخ الرسالة</button>
    </div>`);
  const cp = $('#pinCopy'), cl = $('#pinClose'), mc = $('#pinMsgCopy'), ta = $('#pinMsg');
  if (cl) cl.onclick = closeModal;
  /* نسخ: المحاولة الأولى بالـclipboard API، ولو مش متاح أو اترفض بنحدد النص ونجرب الأمر القديم */
  const copyText = async (text, btn, okLabel) => {
    let done = false;
    try { await navigator.clipboard.writeText(text); done = true; } catch (e) { done = false; }
    if (!done) {
      try {
        const t = document.createElement('textarea');
        t.value = text;
        t.setAttribute('readonly', '');
        t.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(t);
        t.select();
        t.setSelectionRange(0, t.value.length);
        done = document.execCommand('copy');
        t.remove();
      } catch (e2) { done = false; }
    }
    if (done) { if (btn) setBtnLabel(btn, okLabel); return; }
    if (ta) { ta.focus(); ta.select(); }
    if (btn) setBtnLabel(btn, 'اتحدد — انسخه بإيدك');
  };
  if (cp) cp.onclick = () => copyText(String(pin), cp, 'اتنسخ ✓');
  if (mc) mc.onclick = () => copyText(msg, mc, 'اتنسخت ✓');
}

/* ---------- ترقيم الصفحات (نفس شكل ترقيم المكتبة بالظبط) ---------- */
const PG_ARW = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl ? '<path d="M9 5l7 7-7 7"/><path d="M4 5l7 7-7 7"/>' : '<path d="M9 5l7 7-7 7"/>'}</svg>`;
const PG_ARWL = dbl => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${dbl ? '<path d="M15 5l-7 7 7 7"/><path d="M20 5l-7 7 7 7"/>' : '<path d="M15 5l-7 7 7 7"/>'}</svg>`;
/* ترقيم زي مكتبة المصادر بالحرف: سطر العدّاد فوق، وأربع زراير تحته في النص.
   نفس الشكل مستخدم في صفحة المجموعة ولوحة الإدارة (الأعضاء والمنصات). */
function libNavHtml(shown, total, page, pages, cls) {
  return `<div class="libnav${cls ? ' ' + cls : ''}">
      <div class="libnav-count">
        <span>بتشوف ${AR(shown)} من أصل ${AR(total)}</span>
        <span>· صفحة ${AR(page)} من ${AR(pages)}</span>
      </div>
      <div class="libnav-btns">
        <button class="btn sm pgbtn" type="button" data-pg="first" ${page === 1 ? 'disabled' : ''}>الأول ${PG_ARW(true)}</button>
        <button class="btn sm pgbtn" type="button" data-pg="prev" ${page === 1 ? 'disabled' : ''}>السابق ${PG_ARW(false)}</button>
        <button class="btn sm pgbtn" type="button" data-pg="next" ${page === pages ? 'disabled' : ''}>التالي ${PG_ARWL(false)}</button>
        <button class="btn sm pgbtn" type="button" data-pg="last" ${page === pages ? 'disabled' : ''}>الأخير ${PG_ARWL(true)}</button>
      </div>
    </div>`;
}
function wirePager(root, page, pages, go) {
  $$('[data-pg]', root).forEach(b => b.onclick = () => {
    const a = b.dataset.pg;
    if (a === 'first') go(1);
    else if (a === 'prev') go(Math.max(1, page - 1));
    else if (a === 'next') go(Math.min(pages, page + 1));
    else go(pages);
  });
}

async function renderMembers() {
  const host = $('#membersHost');
  let members = [];
  try { members = await DB.admin.members(); } catch (e) { members = []; }
  if (!members.length) {
    host.innerHTML = `<div class="empty"><div class="ico">◔</div><b>مفيش حد سجل لسه</b><p>ابعت لينك الانضمام للناس، وأول ما يسجلوا هيظهروا هنا.</p></div>`;
    return;
  }
  /* نفس ترتيب صفحة الأعضاء بالظبط: الأدمن الأول، وبعده الأقدم انضمامًا */
  members.sort((a, b) => (Number(!!b.isAdmin) - Number(!!a.isAdmin)) || (new Date(a.createdAt || 0) - new Date(b.createdAt || 0)));
  const where = m => (m.doneCount || 0) >= DAYS ? 'خلص الـ٣٠ يوم' : `اليوم ${AR((m.doneCount || 0) + 1)}`;

  /* ٥ أعضاء في الصفحة — الأعضاء هتكتر */
  const per = 5;
  const pages = Math.max(1, Math.ceil(members.length / per));
  if (window.__memPage > pages) window.__memPage = pages;
  if (!window.__memPage || window.__memPage < 1) window.__memPage = 1;
  const page = window.__memPage;
  const view = members.slice((page - 1) * per, page * per);

  const rows = view.map(m => `<tr${m.disabled ? ' class="is-off"' : ''}>
      <td><b class="who-name">${esc(m.name)}</b>${m.isAdmin ? ' <span class="badge-s ok">أدمن</span>' : ''}</td>
      <td>${m.disabled ? '<span class="badge-s off">معطّل</span>' : '<span class="badge-s ok">نشط</span>'}</td>
      <td>${fmtDate(m.createdAt)}</td>
      <td>${where(m)}</td>
      <td>${fmtWhen(m.lastActive)}</td>
      <td class="macts">
        <button class="btn ghost sm" data-rename="${m.id}">تغيير الاسم</button>
        <button class="btn ghost sm ${m.disabled ? 'btn-green' : ''}" data-toggle="${m.id}">${m.disabled ? 'ترجيع الحساب' : 'تعطيل'}</button>
        <button class="btn ghost sm" data-unlock="${m.id}">فك القفل</button>
        <button class="btn ghost sm" data-revoke="${m.id}">أنهِ الجلسات</button>
        <button class="btn ghost sm btn-warn" data-reset="${m.id}">استرجاع PIN</button>
        <button class="btn ghost sm btn-red" data-del="${m.id}">حذف</button>
      </td>
    </tr>`).join('');

  const cards = view.map(m => `<div class="acard">
      <div class="acard-top"><b class="who-name">${esc(m.name)}</b><span class="badge-s ${m.disabled ? 'off' : 'ok'}">${m.disabled ? 'معطّل' : where(m)}</span></div>
      <dl><dt>بدأ في</dt><dd>${fmtDate(m.createdAt)}</dd><dt>آخر تحديث</dt><dd>${fmtWhen(m.lastActive)}</dd></dl>
      <div class="macts">
        <button class="btn ghost sm" data-rename="${m.id}">تغيير الاسم</button>
        <button class="btn ghost sm ${m.disabled ? 'btn-green' : ''}" data-toggle="${m.id}">${m.disabled ? 'تنشيط' : 'تعطيل'}</button>
        <button class="btn ghost sm" data-unlock="${m.id}">فك القفل</button>
        <button class="btn ghost sm" data-revoke="${m.id}">أنهِ الجلسات</button>
        <button class="btn ghost sm btn-warn" data-reset="${m.id}">استرجاع PIN</button>
        <button class="btn ghost sm btn-red" data-del="${m.id}">حذف</button>
      </div>
    </div>`).join('');

  host.innerHTML = `<div class="atable-wrap"><table class="atable">
      <thead><tr><th>العضو</th><th>حالة الحساب</th><th>بدأ في</th><th>واقف عند</th><th>آخر دخول</th><th>التحكمات</th></tr></thead>
      <tbody>${rows}</tbody></table></div><div class="acards">${cards}</div>` +
    libNavHtml(view.length, members.length, page, pages);
  wirePager(host, page, pages, p => { window.__memPage = p; renderMembers(); });

  /* تغيير الاسم بحقل جوه الصف نفسه — من غير نوافذ المتصفح */
  $$('[data-rename]').forEach(b => b.onclick = () => {
    const id = b.dataset.rename;
    const m = members.find(x => x.id === id);
    const td = b.closest('td') || b.closest('.macts');
    if (!td || td.querySelector('.renbar')) return;
    const bar = document.createElement('span');
    bar.className = 'renbar';
    bar.innerHTML = `<input class="inp" data-rename-in maxlength="24" value="${esc(m ? m.name : '')}" placeholder="الاسم الجديد">
      <button type="button" class="btn sm" data-rename-ok>حفظ</button>
      <button type="button" class="btn ghost sm" data-rename-no>إلغاء</button>`;
    td.appendChild(bar);
    const inp = bar.querySelector('[data-rename-in]');
    if (inp) inp.focus();
    const close = () => { if (bar.isConnected) bar.remove(); };
    bar.querySelector('[data-rename-no]').onclick = close;
    const submit = async () => {
      const nm = String(inp.value || '').trim();
      if (nm.length > 24) { toast('الاسم أقصى حاجة ٢٤ حرف', 'warn'); return; }
      if (!nm || (m && nm === m.name)) { close(); return; }
      const ok = bar.querySelector('[data-rename-ok]');
      ok.disabled = true;
      const r = await DB.admin.renameMember(id, nm).catch(() => null);
      ok.disabled = false;
      if (r && r.ok) { toast('اتغيّر الاسم', 'ok'); close(); await adminPanel(); }
      else toast('مش حصل: ' + (r && r.error === 'name_taken' ? 'الاسم مستخدم بالفعل' : 'جرّب تاني'), 'err');
    };
    bar.querySelector('[data-rename-ok]').onclick = submit;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') close(); });
  });
  const errMsg = e => e === 'forbidden' ? 'مش عندك صلاحية.'
    : e === 'needs_sql' ? 'محتاج تشغّل سكريبت الداتابيز (upgrade-members.sql) الأول.'
      : e === 'not_found' ? 'العضو مش موجود — حدّث الصفحة.'
        : e === 'bad_pin' ? 'الرقم لازم ٦ أرقام.'
          : e === 'bad_code' ? 'الكود مش مقبول.'
            : e === 'too_many' ? 'الحد الأقصى للتسجيل في الساعة اتعدّى.'
              : 'مش حصل، جرّب تاني.';
  $$('[data-toggle]').forEach(b => b.onclick = () => {
    const mm = members.find(x => x.id === b.dataset.toggle);
    const willOff = !(mm && mm.disabled);
    askDelete(b, async () => {
    const id = b.dataset.toggle;
    const m = members.find(x => x.id === id);
    const off = !(m && m.disabled);
    b.disabled = true;
    const r = await DB.admin.setMemberDisabled(id, off).catch(() => null);
    b.disabled = false;
    if (r && r.ok) { toast(off ? 'اتعطّل الحساب' : 'رجع الحساب يشتغل', 'ok'); await adminPanel(); }
    else toast('مش حصل: ' + errMsg(r && r.error), 'err');
    }, { title: willOff ? 'تأكيد التعطيل' : 'تأكيد التنشيط',
         detail: willOff ? 'الحساب مش هيعرف يدخل لحد ما ترجّعه' : 'الحساب هيرجع يدخل عادي' });
  });
  /* فك القفل: بيصفّر المحاولات وبيشيل قفل الـ١٠ دقايق عن العضو */
  $$('[data-unlock]').forEach(b => b.onclick = async () => {
    const id = b.dataset.unlock;
    const m = members.find(x => x.id === id);
    b.disabled = true;
    const r = await DB.admin.unlock(id).catch(() => null);
    b.disabled = false;
    if (r && r.ok) { toast('اتفك القفل' + (m ? ' عن ' + m.name : ''), 'ok'); return; }
    if (r && r.error) { toast('مش حصل: ' + errMsg(r.error), 'err'); return; }
    toast('فك القفل لسه مش متفعّل على القاعدة — نفّذ 03-admin-unlock-and-pin.sql الأول.', 'warn');
  });
  /* إلغاء الجلسات: بيلفّ توكن العضو فكل أجهزته تخرج، وبيدخل تاني بالاسم والرقم */
  $$('[data-revoke]').forEach(b => b.onclick = () => askDelete(b, async () => {
    const id = b.dataset.revoke;
    const m = members.find(x => x.id === id);
    b.disabled = true;
    const r = await DB.admin.revokeSession(id).catch(() => null);
    b.disabled = false;
    if (r && r.ok) { toast('اتلغت جلسات ' + (m ? m.name : 'العضو') + ' — لازم يدخل تاني', 'ok'); return; }
    toast('مش حصل: ' + errMsg(r && r.error), 'err');
  }, { title: 'تأكيد إلغاء الجلسات', detail: 'كل الأجهزة اللي داخلة بالحساب ده هتخرج، وهو هيدخل تاني بنفس الاسم والرقم السري' }));

  $$('[data-del]').forEach(b => b.onclick = () => askDelete(b, async () => {
    const id = b.dataset.del;
    const m = members.find(x => x.id === id);
    b.disabled = true;
    const r = await DB.admin.deleteMember(id).catch(() => null);
    b.disabled = false;
    if (r && r.ok) { toast('اتحذف ' + (m ? m.name : ''), 'ok'); await adminPanel(); }
    else toast('مش حصل: ' + errMsg(r && r.error), 'err');
  }, { title: 'تأكيد حذف العضو', detail: 'سجل العضو وتقدّمه هيتشالوا نهائي' }));
  $$('[data-reset]').forEach(b => b.onclick = () => askDelete(b, async () => {
    const id = b.dataset.reset;
    const m = members.find(x => x.id === id);
    b.disabled = true;
    const r = await DB.admin.resetPin(id).catch(() => null);
    b.disabled = false;
    /* النسخة الجديدة من الدالة بترجّع رقم مؤقت في الرد — بنعرضه مرة واحدة هنا */
    if (r && r.ok && r.pin) { showTempPin(m ? m.name : '', r.pin); return; }
    if (r && r.ok) { toast('اتصفّر. قوله يدخل بنفس الاسم ويختار رقم جديد.', 'ok'); return; }
    if (r && r.error) { toast('مش حصل: ' + errMsg(r.error), 'err'); return; }
    toast('التصفير لسه مش متفعّل على القاعدة — نفّذ 03-admin-unlock-and-pin.sql الأول.', 'warn');
  }, { title: 'تأكيد تصفير الرقم السري', detail: 'الرقم القديم هيتلغى، وهتاخد رقم مؤقت جديد وتقوله للعضو' }));
}

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  const page = document.body.dataset.page;
  decorateAllButtons(document);
  try {
    new MutationObserver(muts => {
      muts.forEach(m => m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches('button, .btn, a.btn')) decorateBtn(n);
        if (n.querySelectorAll) decorateAllButtons(n);
      }));
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {}
  wireWhatsApp();
  if (new URLSearchParams(location.search).get('demo') && DB._seed) { try { await DB._seed(); } catch (e) { } }
  try {
    if (page === 'index') await pageIndex();
    else if (page === 'progress') await pageProgress();
    else if (page === 'group') await pageGroup();
    else if (page === 'sources') await renderHeader();   /* صفحة المصادر عندها سكربتها */
    else if (page === 'library') await pageLibrary();
    else if (page === 'admin') await pageAdmin();
  } catch (e) {
    console.error(e);
    const h = $('#taskHost') || $('#groupHost') || $('#libHost');
    if (h) h.innerHTML = `<div class="empty"><b>حصلت مشكلة في تحميل البيانات</b><p>جرّب تحدّث الصفحة.</p></div>`;
  }
});
})();

/* مستوى الصوت جلوبال: أي تغيير في أي مشغل بيتحفظ وبيتطبّق على كل المشغلات */
(function globalVolume() {
  var KEY = 'f30vol';
  function stored() {
    var v = parseFloat(localStorage.getItem(KEY));
    return (v >= 0 && v <= 1) ? v : 1;
  }
  var applying = false;
  function applyAll(v) {
    applying = true;
    document.querySelectorAll('audio,video').forEach(function (m) {
      try { if (Math.abs(m.volume - v) > 0.001) m.volume = v; } catch (e) { }
    });
    applying = false;
  }
  document.addEventListener('volumechange', function (e) {
    var t = e.target;
    if (!t || (t.tagName !== 'AUDIO' && t.tagName !== 'VIDEO')) return;
    if (applying) return;
    try { localStorage.setItem(KEY, String(t.volume)); } catch (err) { }
    applyAll(t.volume);
  }, true);
  function scan() { applyAll(stored()); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  setInterval(scan, 1500);
  window.__applyVolume = scan;
})();


/* زرار «ارجع لفوق» — جلوبال على كل الصفحات */
(function initBackToTop() {
  function mount() {
    if (document.getElementById('toTop')) return;
    const b = document.createElement('button');
    b.id = 'toTop';
    b.type = 'button';
    b.setAttribute('aria-label', 'ارجع لفوق');
    b.innerHTML = '<span>لفوق</span>' +
      '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    b.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    document.body.appendChild(b);
    /* يظهر مع أي سكرول ولو بسيط، ويختفي بس عند أول الصفحة تماماً */
    const onScroll = () => { b.classList.toggle('show', window.scrollY > 2); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
