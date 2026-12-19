/* ٣٠ يوم فريلانس — الواجهة. كل البيانات بتيجي من window.DB (assets/db.js). */
(() => {
'use strict';

const DAYS = 30;
const AR = n => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.innerHTML = '<span></span>'; document.body.appendChild(t); }
  const s = t.firstChild;
  s.textContent = msg; s.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => s.classList.remove('on'), 2400);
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
async function renderHeader() {
  const slot = $('#userSlot');
  if (!slot) return;
  let me = null;
  try { me = await DB.me(); } catch (e) { me = null; }
  if (me) {
    slot.innerHTML = `<div class="member-chip"><span class="who">${esc(me.name)}</span><button class="out" id="logoutBtn">خروج</button></div>`;
    $('#logoutBtn').onclick = async () => { await DB.logout(); location.href = 'index.html'; };
  } else {
    slot.innerHTML = `<div class="head-actions">
      <button class="head-user ghost" id="hLogin" type="button">دخول</button>
      <a class="head-user" href="index.html?join=1" style="text-decoration:none">انضم</a>
    </div>`;
    $('#hLogin').onclick = () => openAuth('login');
  }
}

/* ---------- modal ---------- */
function modal(html) {
  let ov = $('#overlay');
  if (!ov) { ov = document.createElement('div'); ov.id = 'overlay'; ov.className = 'overlay'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  ov.hidden = false;
  return ov;
}
const closeModal = () => { const ov = $('#overlay'); if (ov) ov.hidden = true; };

function openAuth(mode = 'join') {
  const isJoin = mode === 'join';
  modal(`
    <h3>${isJoin ? 'انضم للمجموعة' : 'ادخل على حسابك'}</h3>
    <p class="sub">${isJoin
      ? 'اكتب اسمك واختار رقم سري من ٦ أرقام. الرقم ده بيفتح تقدمك من أي جهاز، فمتنساه.'
      : 'اكتب نفس الاسم والرقم السري اللي اخترتهم أول مرة.'}</p>
    <div class="field"><label>الاسم</label><input class="inp" id="jName" autocomplete="off" placeholder="مثال: أحمد"></div>
    <div class="field"><label>الرقم السري (٦ أرقام)</label>
      <div class="pinwrap">
        <input class="inp pin" id="jPin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="••••••" style="letter-spacing:10px;text-align:center;font-size:22px;direction:ltr">
        <button type="button" class="pinclear" id="jPinClear" aria-label="مسح الرقم">×</button>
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
  pinWire('#jPin', '#jPinClear');
  setTimeout(() => $('#jName').focus(), 60);
}

const ERRS = {
  name_taken: 'الاسم ده مستخدم بالفعل. لو ده انت، ادخل برقمك السري.',
  not_found: 'مفيش حد بالاسم ده. اتأكد من الاسم أو انضم.',
  bad_pin: 'الرقم السري غلط.',
  locked: 'جرّبت كتير. استنى ١٠ دقايق وجرب تاني.',
  failed: 'حصلت مشكلة، جرّب تاني.'
};

async function submitJoin() {
  const name = $('#jName').value.trim(), pin = $('#jPin').value.trim(), err = $('#jErr');
  err.textContent = '';
  if (name.length < 2) { err.textContent = 'اكتب اسمك (حرفين على الأقل).'; return; }
  if (!/^\d{6}$/.test(pin)) { err.textContent = 'الرقم السري لازم ٦ أرقام.'; return; }
  $('#jGo').disabled = true;
  try {
    const r = await DB.join(name, pin);
    if (!r.ok) { err.textContent = ERRS[r.error] || ERRS.failed; return; }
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
    if (!r.ok) { err.textContent = ERRS[r.error] || ERRS.failed; return; }
    closeModal(); location.href = 'progress.html';
  } catch (e) { err.textContent = ERRS.failed; }
  finally { $('#jGo').disabled = false; }
}

/* ---------- index ---------- */
async function pageIndex() {
  await renderHeader();
  const me = await DB.me().catch(() => null);
  const cta = $('#joinCta');
  if (cta) {
    if (me) {
      cta.innerHTML = `<div class="join"><h2 style="margin:0">أهلاً ${esc(me.name)}</h2>
        <p class="muted">صفحتك جاهزة. مهمة كل يوم ومتابعة تقدمك.</p>
        <div><a class="btn" href="progress.html">افتح صفحة تقدمي</a></div></div>`;
    } else {
      const b = $('#joinGo'), l = $('#joinLogin');
      if (b) b.onclick = () => openAuth('join');
      if (l) l.onclick = () => openAuth('login');
    }
  }
  const qs = new URLSearchParams(location.search);
  if (!me && qs.get('join')) openAuth('join');
  else if (!me && qs.get('login')) openAuth('login');
}

/* ---------- progress ---------- */
async function pageProgress() {
  await renderHeader();
  const me = await DB.me().catch(() => null);
  if (!me) { location.href = 'index.html?join=1'; return; }

  const doneCount = Math.min(me.doneCount || 0, DAYS);
  const finished = doneCount >= DAYS;
  const day = finished ? DAYS : doneCount + 1;

  $('#greet').textContent = 'أهلاً ' + me.name;
  $('#eyebrow').textContent = finished ? 'خلصت الـ٣٠ يوم' : `اليوم ${AR(day)} من ${AR(DAYS)}`;
  $('#doneLabel').textContent = `${AR(doneCount)} ${doneCount === 1 ? 'يوم خلصته' : 'أيام خلصتها'} من ${AR(DAYS)}`;
  $('#pct').textContent = `٪${AR(Math.round(doneCount / DAYS * 100))} من الطريق`;

  const segs = $('#segs');
  segs.innerHTML = '';
  for (let d = 1; d <= DAYS; d++) {
    const el = document.createElement('div');
    el.className = 'seg' + (d <= doneCount ? ' done' : (!finished && d === day ? ' now' : ''));
    segs.appendChild(el);
  }

  const host = $('#taskHost');
  if (finished) {
    host.innerHTML = `<div class="empty"><div class="ico">✓</div><b>كمّلت الـ٣٠ يوم</b><p>خلصت كل أيام المسار. تقدر ترجع تراجع أي يوم من الأيام اللي فاتت.</p></div>`;
    $('#sidesSection').hidden = true; return;
  }

  const task = await DB.task(day).catch(() => null);
  const sides = task ? (task.sides || []).map(x => (x || '').trim()).filter(Boolean) : [];
  const hasTask = task && ((task.main || '').trim() || sides.length);
  if (!hasTask) {
    host.innerHTML = `<div class="empty"><div class="ico">…</div><b>مهمة اليوم لسه ما اتكتبتش</b><p>المهمة بتتكتب من صفحة الإدارة. لما تنزل مهمة اليوم ${AR(day)} هتلاقيها هنا على طول.</p></div>`;
    $('#sidesSection').hidden = true; return;
  }

  const st = await DB.dayState(day).catch(() => ({ main: 'todo', sides: [] }));
  let cur = { main: st.main || 'todo', sides: sides.map((_, i) => (st.sides || [])[i] || 'todo') };

  host.innerHTML = `
    <div class="task">
      <span class="tag">المهمة الرئيسية</span>
      <h3>${esc(task.main || '')}</h3>
      <div class="states" data-main>
        ${STATES.map(s => `<button class="state ${s.c}" data-v="${s.k}" aria-pressed="${cur.main === s.k}">${s.t}</button>`).join('')}
      </div>
    </div>`;

  if (sides.length) {
    $('#sidesSection').hidden = false;
    $('#sidesList').innerHTML = sides.map((title, i) => `
      <div class="side-row">
        <div class="t"><b>${esc(title)}</b></div>
        <div class="pills" data-side="${i}">
          ${STATES.map(s => `<button class="pill ${s.c}" data-v="${s.k}" aria-pressed="${cur.sides[i] === s.k}">${s.t}</button>`).join('')}
        </div>
      </div>`).join('');
  } else { $('#sidesSection').hidden = true; }

  async function commit() {
    try {
      const r = await DB.saveDay(day, cur.main, cur.sides);
      if (r && r.completed && r.doneCount === day) {
        toast(r.doneCount >= DAYS ? 'خلصت الـ٣٠ يوم!' : `خلصت اليوم ${AR(day)}. بكرة نكمّل.`);
        setTimeout(() => location.reload(), 900);
      } else { toast('اتحفظ'); }
    } catch (e) { toast('مش اتحفظ، جرّب تاني'); }
  }

  $$('[data-main] .state', host).forEach(b => b.onclick = () => {
    cur.main = b.dataset.v;
    $$('[data-main] .state', host).forEach(x => x.setAttribute('aria-pressed', x === b));
    commit();
  });
  $$('.pills').forEach(g => {
    const i = +g.dataset.side;
    $$('button', g).forEach(b => b.onclick = () => {
      cur.sides[i] = b.dataset.v;
      $$('button', g).forEach(x => x.setAttribute('aria-pressed', x === b));
      commit();
    });
  });
}

/* ---------- group ---------- */
async function pageGroup() {
  await renderHeader();
  const host = $('#groupHost'), chips = $('#groupChips');
  let members = [];
  try { members = await DB.members(); } catch (e) { members = []; }
  members.sort((a, b) => (b.doneCount || 0) - (a.doneCount || 0));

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

  const rows = members.map(m => {
    const done = Math.min(m.doneCount || 0, DAYS), cur = done + 1;
    let cells = '';
    for (let d = 1; d <= DAYS; d++) {
      const c = d <= done ? 'done' : (d === cur && cur <= DAYS ? 'now' : '');
      cells += `<td><span class="dot ${c}"></span></td>`;
    }
    return `<tr><th>${esc(m.name)}<small class="ok">بدأ ${fmtDate(m.createdAt)}</small></th>${cells}</tr>`;
  }).join('');

  const cards = members.map(m => {
    const done = Math.min(m.doneCount || 0, DAYS), cur = done + 1;
    let strip = '';
    for (let d = 1; d <= DAYS; d++) {
      const c = d <= done ? 'done' : (d === cur && cur <= DAYS ? 'now' : '');
      strip += `<i class="${c}"></i>`;
    }
    const where = done >= DAYS ? 'خلص الـ٣٠ يوم' : `واقف عند اليوم ${AR(cur)}`;
    return `<div class="gcard"><div class="gcard-top"><b>${esc(m.name)}</b><span>${AR(done)} من ${AR(DAYS)}</span></div>
      <div class="strip">${strip}</div><div class="gcard-foot">${where} · بدأ ${fmtDate(m.createdAt)}</div></div>`;
  }).join('');

  host.innerHTML = `<div class="tbl-scroll"><table>${head}<tbody>${rows}</tbody></table></div><div class="gcards">${cards}</div>`;
}

/* ---------- library ---------- */
const KIND = { pdf: { t: 'PDF', c: 'pdf' }, audio: { t: 'صوت', c: 'audio' }, video: { t: 'فيديو', c: 'vid' }, link: { t: 'لينك', c: 'link' } };

async function pageLibrary() {
  await renderHeader();
  const host = $('#libHost');
  let items = [];
  try { items = await DB.resources(); } catch (e) { items = []; }
  if (!items.length) {
    host.innerHTML = `<div class="empty"><div class="ico">◫</div><b>مفيش مصادر لسه</b>
      <p>المصادر هتتضاف هنا أول ما تكون جاهزة: ملفات، تسجيلات صوت، فيديوهات، ولينكات.</p></div>`;
    return;
  }
  host.innerHTML = `<div class="res">${items.map(it => {
    const k = KIND[it.kind] || KIND.link;
    const act = it.kind === 'audio' ? 'اسمع' : it.kind === 'video' ? 'شغّل' : 'افتح';
    return `<a class="res-row" href="${esc(it.url)}" target="_blank" rel="noopener">
      <div class="res-ico ${k.c}">${k.t}</div>
      <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div>
      <span class="go">${act}</span></a>`;
  }).join('')}</div>`;
}

/* ---------- admin ---------- */
async function pageAdmin() {
  await renderHeader();
  const gate = $('#gate'), panel = $('#panel');
  const hasPin = await DB.admin.hasPin().catch(() => false);

  if (!hasPin || !DB.admin.pin()) {
    gate.hidden = false; panel.hidden = true;
    gate.innerHTML = `
      <div class="card" style="max-width:460px">
        <h2 style="margin-bottom:6px">${hasPin ? 'لوحة الإدارة' : 'أول مرة: اختار رقم سري للإدارة'}</h2>
        <p class="muted" style="font-size:14px;margin-bottom:16px">${hasPin
          ? 'اكتب رقمك السري عشان تدخل على المهام والمتابعة.'
          : 'الرقم ده بيفتح صفحة الإدارة انت بس. ٦ أرقام وانت اللي تختاره، ومحدش هيعرفه غيرك.'}</p>
        <div class="field"><label>الرقم السري (٦ أرقام)</label>
          <div class="pinwrap">
            <input class="inp pin" id="aPin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="••••••" style="letter-spacing:10px;text-align:center;font-size:22px;direction:ltr">
            <button type="button" class="pinclear" id="aPinClear" aria-label="مسح الرقم">×</button>
          </div></div>
        <div class="err" id="aErr"></div>
        <button class="btn" id="aGo">${hasPin ? 'ادخل' : 'احفظ الرقم وادخل'}</button>
      </div>`;
    pinWire('#aPin', '#aPinClear');
    $('#aGo').onclick = async () => {
      const pin = $('#aPin').value.trim(), err = $('#aErr');
      err.textContent = '';
      if (!/^\d{6}$/.test(pin)) { err.textContent = 'الرقم لازم ٦ أرقام.'; return; }
      $('#aGo').disabled = true;
      try {
        if (hasPin) {
          const r = await DB.admin.login(pin);
          if (!r.ok) { err.textContent = 'الرقم غلط.'; return; }
        } else {
          await DB.admin.setPin(pin);
          await DB.admin.login(pin);
        }
        gate.hidden = true; panel.hidden = false;
        adminPanel();
      } catch (e) { err.textContent = 'حصلت مشكلة، جرّب تاني.'; }
      finally { $('#aGo').disabled = false; }
    };
    return;
  }
  gate.hidden = true; panel.hidden = false;
  adminPanel();
}

async function adminPanel() {
  const tasks = await DB.admin.tasks().catch(() => ({}));
  let day = 1;
  const strip = $('#dayStrip');

  const paintStrip = () => {
    strip.innerHTML = '';
    for (let d = 1; d <= DAYS; d++) {
      const t = tasks[d];
      const filled = t && (((t.main || '').trim()) || (t.sides || []).some(x => x && x.trim()));
      const el = document.createElement('button');
      el.className = 'dchip' + (filled ? ' filled' : '') + (d === day ? ' on' : '');
      el.textContent = AR(d);
      el.onclick = async () => { await saveCurrent(); day = d; loadDay(); paintStrip(); };
      strip.appendChild(el);
    }
    $('#dayNow').textContent = AR(day);
  };
  const loadDay = () => {
    const t = tasks[day] || { main: '', sides: [] };
    $('#tMain').value = t.main || '';
    ['#tS1', '#tS2', '#tS3'].forEach((sel, i) => { $(sel).value = (t.sides || [])[i] || ''; });
    $('#savedAt').textContent = t.updatedAt ? 'آخر حفظ: ' + fmtWhen(t.updatedAt) : 'لسه ما اتحفظتش';
  };
  const saveCurrent = async () => {
    const sides = ['#tS1', '#tS2', '#tS3'].map(s => $(s).value.trim()).filter(Boolean);
    const data = { main: $('#tMain').value.trim(), sides, updatedAt: Date.now() };
    try { await DB.admin.saveTask(day, data.main, sides); } catch (e) { toast('مش اتحفظ، جرّب تاني'); return; }
    tasks[day] = data;
    paintStrip();
    $('#savedAt').textContent = 'آخر حفظ: ' + fmtWhen(data.updatedAt);
    toast('اتحفظ اليوم ' + AR(day));
  };

  $('#prevDay').onclick = async () => { if (day > 1) { await saveCurrent(); day--; loadDay(); paintStrip(); } };
  $('#nextDay').onclick = async () => { if (day < DAYS) { await saveCurrent(); day++; loadDay(); paintStrip(); } };
  $('#saveDay').onclick = saveCurrent;
  $('#clearDay').onclick = () => { $('#tMain').value = ''; ['#tS1', '#tS2', '#tS3'].forEach(s => $(s).value = ''); };

  paintStrip(); loadDay();
  renderMembers();

  const base = location.origin && location.origin.startsWith('http')
    ? location.origin + location.pathname.replace(/admin\.html$/, '')
    : 'epycone.github.io/30days/';
  const shown = base.replace(/^https?:\/\//, '').replace(/index\.html$/, '');
  $('#siteLink').textContent = shown;
  $('#copyLink').onclick = async () => {
    try { await navigator.clipboard.writeText(base); toast('اتنسخ'); }
    catch (e) { toast('انسخه من فوق'); }
  };
}

async function renderMembers() {
  const host = $('#membersHost');
  let members = [];
  try { members = await DB.admin.members(); } catch (e) { members = []; }
  if (!members.length) {
    host.innerHTML = `<div class="empty"><div class="ico">◔</div><b>مفيش حد سجل لسه</b><p>ابعت لينك الجروب للناس، وأول ما يسجلوا هيظهروا هنا.</p></div>`;
    return;
  }
  members.sort((a, b) => (b.doneCount || 0) - (a.doneCount || 0));
  const where = m => (m.doneCount || 0) >= DAYS ? 'خلص الـ٣٠ يوم' : `اليوم ${AR((m.doneCount || 0) + 1)}`;

  const rows = members.map(m => `<tr>
      <td><b>${esc(m.name)}</b></td>
      <td>${fmtDate(m.createdAt)}</td>
      <td>${where(m)}</td>
      <td>${fmtWhen(m.lastActive)}</td>
      <td><button class="btn ghost sm" data-reset="${m.id}">تصفير الرقم السري</button></td>
    </tr>`).join('');

  const cards = members.map(m => `<div class="acard">
      <div class="acard-top"><b>${esc(m.name)}</b><span class="badge-s ok">${where(m)}</span></div>
      <dl><dt>بدأ في</dt><dd>${fmtDate(m.createdAt)}</dd><dt>آخر تحديث</dt><dd>${fmtWhen(m.lastActive)}</dd></dl>
      <div style="margin-top:10px"><button class="btn ghost sm" data-reset="${m.id}">تصفير الرقم السري</button></div>
    </div>`).join('');

  host.innerHTML = `<div class="atable-wrap"><table class="atable">
      <thead><tr><th>العضو</th><th>بدأ في</th><th>واقف عند</th><th>آخر تحديث</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div><div class="acards">${cards}</div>`;

  $$('[data-reset]').forEach(b => b.onclick = async () => {
    const id = b.dataset.reset;
    const m = members.find(x => x.id === id);
    if (!confirm(`تصفير الرقم السري لـ ${m ? m.name : ''}؟ هيقدر يدخل بنفس الاسم ويختار رقم جديد.`)) return;
    try { await DB.admin.resetPin(id); toast('اتصفّر. قوله يدخل بنفس الاسم ويختار رقم جديد.'); }
    catch (e) { toast('مش حصل، جرّب تاني'); }
  });
}

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  const page = document.body.dataset.page;
  if (new URLSearchParams(location.search).get('demo') && DB._seed) { try { await DB._seed(); } catch (e) { } }
  try {
    if (page === 'index') await pageIndex();
    else if (page === 'progress') await pageProgress();
    else if (page === 'group') await pageGroup();
    else if (page === 'library') await pageLibrary();
    else if (page === 'admin') await pageAdmin();
  } catch (e) {
    console.error(e);
    const h = $('#taskHost') || $('#groupHost') || $('#libHost');
    if (h) h.innerHTML = `<div class="empty"><b>حصلت مشكلة في تحميل البيانات</b><p>جرّب تحدّث الصفحة.</p></div>`;
  }
});
})();
