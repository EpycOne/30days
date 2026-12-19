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
const KIND = {
  image: { t: 'صورة',  c: 'img',   act: 'اعرض الصورة' },
  file:  { t: 'ملف',   c: 'pdf',   act: 'افتح الملف' },
  audio: { t: 'صوت',   c: 'audio', act: 'اسمع' },
  video: { t: 'فيديو', c: 'vid',   act: 'شغّل' },
  link:  { t: 'لينك',  c: 'link',  act: 'افتح' },
  text:  { t: 'نص',    c: 'txt',   act: '' }
};
const KIND_NAMES = [['all','الكل'],['image','صور'],['file','ملفات'],['audio','صوت'],['video','فيديو'],['link','لينكات'],['text','نصوص']];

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
  const badge = it.day ? `<span class="tag">اليوم ${AR(it.day)}</span>` : (it.topic ? `<span class="tag">${esc(it.topic)}</span>` : '');
  if (it.kind === 'text') {
    const body = String(it.body || '').split(/\n{2,}|\n/).filter(x => x.trim()).map(p => `<p>${esc(p)}</p>`).join('');
    return `<article class="res-text">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div>${badge}</div>
      <div class="res-body">${body}</div></article>`;
  }
  if (it.kind === 'image') {
    return `<article class="res-text full">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div>${badge}</div>
      <a class="res-img" href="${esc(it.url)}" target="_blank" rel="noopener">
        <img src="${esc(it.url)}" alt="${esc(it.title)}" loading="lazy"></a></article>`;
  }
  if (it.kind === 'file') {
    const pdf = isExt(it.url, /\.pdf$/);
    return `<article class="res-text full">
      <div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div>${badge}</div>
      <div class="file-actions">
        <a class="btn sm" href="${esc(it.url)}" target="_blank" rel="noopener">${pdf ? 'افتح الـPDF' : 'افتح الملف'}</a>
        <a class="btn ghost sm" href="${esc(it.url)}" download>تحميل</a>
        ${pdf ? `<button class="btn ghost sm" data-pdf="${esc(it.url)}">اعرض جوه الصفحة</button>` : ''}
      </div>
      <div class="pdf-slot"></div></article>`;
  }
  const emb = embedFor(it.kind, it.url);
  if (emb) {
    return `<article class="video">
      <div class="frame"><iframe src="${esc(emb)}" title="${esc(it.title)}" loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>
      <div class="meta"><b>${esc(it.title)}</b>${it.meta ? `<p>${esc(it.meta)}</p>` : ''}${badge}
        <a class="go" href="${esc(it.url)}" target="_blank" rel="noopener">افتح على ${/youtu/.test(it.url) ? 'يوتيوب' : 'الموقع'}</a></div></article>`;
  }
  if (it.kind === 'video' && isExt(it.url, /\.(mp4|webm|ogg|m4v)$/)) {
    return `<article class="video"><video controls preload="metadata" src="${esc(it.url)}"></video>
      <div class="meta"><b>${esc(it.title)}</b>${it.meta ? `<p>${esc(it.meta)}</p>` : ''}${badge}</div></article>`;
  }
  if (it.kind === 'audio' && isExt(it.url, /\.(mp3|m4a|aac|ogg|wav|opus)$/)) {
    return `<article class="res-text"><div class="res-text-head"><div class="res-ico ${k.c}">${k.t}</div>
        <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}</div>${badge}</div>
      <audio controls preload="none" src="${esc(it.url)}" style="width:100%;margin-top:10px"></audio>
      <div style="margin-top:8px"><a class="go" href="${esc(it.url)}" target="_blank" rel="noopener">افتح في تاب جديد</a></div></article>`;
  }
  return `<a class="res-row" href="${esc(it.url)}" target="_blank" rel="noopener">
    <div class="res-ico ${k.c}">${k.t}</div>
    <div class="t"><b>${esc(it.title)}</b>${it.meta ? `<span>${esc(it.meta)}</span>` : ''}${it.topic ? `<span>${esc(it.topic)}</span>` : ''}</div>
    ${it.day ? `<span class="tag">اليوم ${AR(it.day)}</span>` : ''}
    <span class="go">${k.act}</span></a>`;
}

/* ---------- شجرة المكتبة ---------- */
function treeWalk(nodes, fn, depth, path, rootName, firstChild) {
  (nodes || []).forEach(n => {
    const p = path.concat([n.name]);
    const root = depth === 0 ? n.name : rootName;
    const first = depth === 0 ? '' : (depth === 1 ? n.name : firstChild);
    fn(n, depth, p, root, first);
    treeWalk(n.children || [], fn, depth + 1, p, root, first);
  });
}

async function pageLibrary() {
  await renderHeader();
  const host = $('#libHost');
  const me = await DB.me().catch(() => null);
  let tree = [];
  try { tree = await DB.library(); } catch (e) { tree = []; }

  if (!me) {
    host.innerHTML = `<div class="empty"><div class="ico">◫</div><b>سجّل دخولك الأول</b>
      <p>المكتبة لأعضاء المجموعة. ادخل باسمك ورقمك السري وهتلاقي كل المصادر هنا.</p>
      <div style="margin-top:16px"><a class="btn" href="index.html?login=1">دخول</a></div></div>`;
    return;
  }

  /* كل مصدر معاه العقدة بتاعته والمسار بتاعه من الجذر */
  const flat = [];
  treeWalk(tree, (n, d, path, root, first) => (n.items || []).forEach(it =>
    flat.push({ it, node: n, depth: d, path, root, first })), 0, [], '', '');

  if (!flat.length) {
    host.innerHTML = `<div class="empty"><div class="ico">◫</div><b>مفيش مصادر لسه</b>
      <p>المكتبة هتتقسم تصنيفات وعناوين فرعية، وتحت كل عنوان المصادر: صور، ملفات، صوت، فيديو، ولينكات.</p></div>`;
    return;
  }

  host.innerHTML = `
    <div class="search"><span class="muted" style="font-size:16px">⌕</span>
      <input id="libQ" type="search" placeholder="دوّر في كل المكتبة…" autocomplete="off"></div>
    <div class="libfilters" id="libFilters"></div>
    <div id="libTree"></div>`;

  const treeHost = $('#libTree');

  /* القوايم بتتبني من اللي موجود فعلاً في المكتبة */
  const kinds = [...new Set(flat.map(x => x.it.kind))].filter(k => KIND[k]);
  const days = [...new Set(flat.map(x => x.it.day).filter(d => d !== null && d !== undefined && d !== ''))]
    .map(Number).sort((a, b) => a - b);
  const subs = [...new Set(flat.map(x => x.first).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const cats = [...new Set(flat.map(x => x.root).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));

  const sel = (id, label, all, opts) => `<label class="lf"><span>${label}</span>
    <select class="inp lfsel" id="${id}"><option value="">${all}</option>${opts}</select></label>`;

  $('#libFilters').innerHTML =
    sel('fKind', 'نوع الملف', 'كل الأنواع', kinds.map(k => `<option value="${k}">${KIND[k].t}</option>`).join('')) +
    sel('fDay', 'اليوم', 'كل الأيام', days.map(d => `<option value="${d}">اليوم ${AR(d)}</option>`).join('')) +
    sel('fSub', 'المنصة', 'كل المنصات', subs.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')) +
    sel('fCat', 'الموضوع', 'كل المواضيع', cats.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')) +
    `<button class="btn ghost sm lfall" id="fAll" type="button">الكل</button>`;

  const st = { q: '', kind: '', day: '', sub: '', cat: '' };

  const match = row => {
    const it = row.it;
    if (st.kind && it.kind !== st.kind) return false;
    if (st.day && String(it.day) !== st.day) return false;
    if (st.sub && row.first !== st.sub) return false;
    if (st.cat && row.root !== st.cat) return false;
    const term = st.q.trim().toLowerCase();
    if (!term) return true;
    return [it.title, it.meta, it.topic, it.body].some(x => String(x || '').toLowerCase().includes(term));
  };

  const paint = () => {
    let out = '';
    tree.forEach(rootNode => {
      if (st.cat && rootNode.name !== st.cat) return;
      const rows = flat.filter(r => r.root === rootNode.name && match(r));
      if (!rows.length) return;
      const byNode = new Map();
      rows.forEach(r => {
        if (!byNode.has(r.node.id)) byNode.set(r.node.id, { depth: r.depth, path: r.path, items: [] });
        byNode.get(r.node.id).items.push(r.it);
      });
      const blocks = [...byNode.values()]
        .sort((a, b) => a.path.join(' ').localeCompare(b.path.join(' '), 'ar'))
        .map(b => {
          /* المسار من بعد الجذر: المستوى التاني ← التالت ← الرابع */
          const label = b.depth === 0 ? '' : b.path.slice(1).join(' › ');
          return `<div class="lib-sub">
            ${label ? `<h4 class="lib-sub-h">${esc(label)}</h4>` : ''}
            <div class="res">${b.items.map(it => libCard(it)).join('')}</div></div>`;
        }).join('');
      out += `<section class="lib-cat"><h3 class="lib-cat-h">${esc(rootNode.name)}</h3>${blocks}</section>`;
    });
    treeHost.innerHTML = out || `<div class="empty"><b>مفيش نتايج</b><p>جرّب كلمة تانية أو غيّر الفلاتر.</p></div>`;
    $$('[data-pdf]', treeHost).forEach(b => b.onclick = () => {
      const slot = b.closest('.res-text').querySelector('.pdf-slot');
      if (slot.querySelector('iframe')) { slot.innerHTML = ''; b.textContent = 'اعرض جوه الصفحة'; return; }
      slot.innerHTML = `<div class="pdf-frame"><iframe src="${b.dataset.pdf}#view=FitH" title="PDF" loading="lazy"></iframe></div>`;
      b.textContent = 'اقفل العارض';
    });
  };

  paint();
  $('#libQ').addEventListener('input', e => { st.q = e.target.value; paint(); });
  const bind = (id, key) => { const el = $('#' + id); if (el) el.onchange = () => { st[key] = el.value; paint(); }; };
  bind('fKind', 'kind'); bind('fDay', 'day'); bind('fSub', 'sub'); bind('fCat', 'cat');
  $('#fAll').onclick = () => {
    st.kind = st.day = st.sub = st.cat = '';
    ['fKind', 'fDay', 'fSub', 'fCat'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    paint();
  };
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
  wireResources();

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

/* ---------- إدارة المكتبة (تصنيفات ← عناوين فرعية ← مصادر) ---------- */
/* تأكيد الحذف بخطوتين على الزرار نفسه — أوضح من نافذة confirm وبتشتغل على الموبايل */
function askDelete(btn, run) {
  if (btn.dataset.armed === '1') { btn.dataset.armed = ''; run(); return; }
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = 'تأكيد الحذف؟';
  btn.classList.add('danger');
  setTimeout(() => {
    if (!btn.isConnected) return;
    btn.dataset.armed = ''; btn.textContent = old; btn.classList.remove('danger');
  }, 4000);
}

let editingRes = null, editingPath = null, editingUrl = null, libTreeCache = [];
let openNodes = new Set();      /* العقد المفتوحة في الشجرة */
let renamingNode = null;        /* العقدة اللي بنعدّل اسمها دلوقتي */
let treeInited = false;         /* فتحنا أول مستويين مرة واحدة */

const MAX_DEPTH = 4;

function nodeDepth(tree, id) {
  let found = -1;
  const walk = (nodes, d) => (nodes || []).forEach(n => {
    if (n.id === id) found = d;
    walk(n.children, d + 1);
  });
  walk(tree, 0);
  return found;
}

function nodeOptions(tree, selected) {
  const out = [];
  const walk = (nodes, d, path) => (nodes || []).forEach(n => {
    const p = path.concat([n.name]);
    const pad = '&nbsp;&nbsp;'.repeat(d) + (d ? '↳ ' : '');
    out.push(`<option value="${n.id}" ${n.id === selected ? 'selected' : ''}>${pad}${esc(p.join(' › '))}</option>`);
    walk(n.children, d + 1, p);
  });
  walk(tree, 0, []);
  return out.join('');
}

function resRowHtml(it) {
  const k = KIND[it.kind] || KIND.link;
  const bits = [it.meta, it.topic, it.day ? 'اليوم ' + AR(it.day) : ''].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
  return `<div class="res-row" data-res="${it.id}">
    <div class="res-ico ${k.c}">${k.t}</div>
    <div class="t"><b>${esc(it.title)}</b>${bits}</div>
    <button class="btn ghost sm" data-edit="${it.id}">تعديل</button>
    <button class="btn ghost sm" data-del="${it.id}">حذف</button>
  </div>`;
}

/* الشجرة المحفوظة: كل صف فيه +/− لو عنده فروع، وإزاحة لكل مستوى */
function treeHtml(nodes, depth) {
  return (nodes || []).map(n => {
    const kids = n.children || [], items = n.items || [];
    const open = openNodes.has(n.id);
    const hasKids = kids.length > 0;
    const tog = hasKids
      ? `<button class="tgl" data-tgl="${n.id}" aria-expanded="${open}" title="${open ? 'اقفل' : 'افتح'}">${open ? '−' : '+'}</button>`
      : `<span class="tgl sp" aria-hidden="true"></span>`;
    const nameHtml = renamingNode === n.id
      ? `<input class="inp sm tnode-name" data-nameinput value="${esc(n.name)}" aria-label="اسم التصنيف">
         <button class="btn sm" data-rensave>حفظ</button>
         <button class="btn ghost sm" data-rencancel>إلغاء</button>`
      : `<span class="tname">${esc(n.name)}</span>
         <span class="tmeta">${items.length ? items.length + ' مصدر' : ''}${items.length && hasKids ? ' · ' : ''}${hasKids ? kids.length + ' فرعي' : ''}</span>
         <span class="tacts">
           <button class="btn ghost sm" data-addres>ضيف مصدر</button>
           <button class="btn ghost sm" data-ren>تعديل</button>
           <button class="btn ghost sm" data-del>حذف</button>
         </span>`;
    return `<li class="tnode" data-node="${n.id}">
      <div class="trow" style="--d:${depth}">${tog}${nameHtml}</div>
      ${!hasKids && items.length ? `<div class="tkids flat" style="--d:${depth + 1}">${items.map(resRowHtml).join('')}</div>` : ''}
      ${hasKids ? `<ul class="tkids" style="--d:${depth + 1}" ${open ? '' : 'hidden'}>
        ${items.length ? `<li class="titems">${items.map(resRowHtml).join('')}</li>` : ''}
        ${treeHtml(kids, depth + 1)}
      </ul>` : ''}
    </li>`;
  }).join('');
}

async function wireResources() {
  const host = $('#libAdmin'), err = $('#rErr'), kindSel = $('#rKind');
  if (!host) return;

  const isFileKind = k => k === 'image' || k === 'file' || k === 'audio';
  const syncKind = () => {
    const k = kindSel.value;
    $('#rUrlWrap').hidden = isFileKind(k) || k === 'text';
    $('#rBodyWrap').hidden = k !== 'text';
    $('#rFileWrap').hidden = !isFileKind(k);
  };
  kindSel.onchange = syncKind;

  const reset = (keepNode) => {
    editingRes = null; editingPath = null; editingUrl = null;
    ['rTitle', 'rUrl', 'rMeta', 'rBody', 'rDay', 'rTopic', 'rSort'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    const fi = $('#rFile'); if (fi) fi.value = '';
    const fn = $('#rFileName'); if (fn) fn.textContent = '';
    const sub = $('#rSub'); if (sub && !keepNode) sub.value = '';
    kindSel.value = 'image'; syncKind();
    $('#rSave').textContent = 'إضافة المصدر';
    $('#rCancel').hidden = false;
    $('#rCancel').textContent = 'إلغاء';
    err.textContent = '';
  };

  const paint = async () => {
    libTreeCache = await DB.library().catch(() => []);

    /* قايمة «المكان في الشجرة» في فورم المصدر */
    const sub = $('#rSub');
    const keep = sub ? sub.value : '';
    if (sub) sub.innerHTML = `<option value="">— اختار المكان في الشجرة —</option>` + nodeOptions(libTreeCache, keep);

    /* قايمة «يتضاف تحت» في بلوك الإضافة */
    const par = $('#nodeParent');
    if (par) {
      const keepP = par.value;
      par.innerHTML = `<option value="">— تصنيف رئيسي (المستوى ١) —</option>` + nodeOptions(libTreeCache, keepP);
      par.value = keepP && [...par.options].some(o => o.value === keepP) ? keepP : '';
    }

    if (!libTreeCache.length) {
      host.innerHTML = `<div class="empty"><b>مفيش تصنيفات لسه</b><p>ابدأ من البلوك اللي فوق: اكتب اسم التصنيف الرئيسي واضغط «ضيف».</p></div>`;
      return;
    }

    /* أول مرة: بنفتح المستوى الأول والتاني عشان الشجرة تبان من غير ما تدوس حاجة */
    if (!treeInited) {
      treeInited = true;
      const openTop = (nodes, d) => (nodes || []).forEach(n => {
        if (d < 2) openNodes.add(n.id);
        openTop(n.children, d + 1);
      });
      openTop(libTreeCache, 0);
    }

    host.innerHTML = `<ul class="tree">${treeHtml(libTreeCache, 0)}</ul>`;

    /* ---- فتح/قفل ---- */
    $$('[data-tgl]', host).forEach(b => b.onclick = () => {
      const id = b.dataset.tgl;
      if (openNodes.has(id)) openNodes.delete(id); else openNodes.add(id);
      paint();
    });

    /* ---- تعديل الاسم ---- */
    $$('[data-ren]', host).forEach(b => b.onclick = () => {
      renamingNode = b.closest('.tnode').dataset.node;
      paint();
    });
    $$('[data-rencancel]', host).forEach(b => b.onclick = () => { renamingNode = null; paint(); });
    $$('[data-rensave]', host).forEach(b => b.onclick = async () => {
      const li = b.closest('.tnode');
      const id = li.dataset.node;
      const val = $('[data-nameinput]', li).value.trim();
      if (!val) { toast('اكتب الاسم'); return; }
      const r = await DB.admin.saveNode({ id, name: val }).catch(() => null);
      if (r && r.ok) { renamingNode = null; toast('اتحفظ'); paint(); } else toast('مش اتحفظ');
    });
    const nameInput = $('[data-nameinput]', host);
    if (nameInput) {
      nameInput.focus();
      nameInput.onkeydown = e => { if (e.key === 'Enter') { const b = $('[data-rensave]', nameInput.closest('.tnode')); if (b) b.click(); } };
    }

    /* ---- حذف عقدة (بكل اللي تحتها) ---- */
    $$('[data-del]', host).forEach(b => {
      if (b.dataset.del) return;   /* دي بتاعة المصادر */
      b.onclick = () => askDelete(b, async () => {
        const id = b.closest('.tnode').dataset.node;
        const r = await DB.admin.deleteNode(id).catch(() => null);
        if (r && r.ok) { toast('اتحذف'); if (editingRes) reset(); paint(); } else toast('مش اتحذف');
      });
    });

    /* ---- ضيف مصدر هنا ---- */
    $$('[data-addres]', host).forEach(b => b.onclick = () => {
      const id = b.closest('.tnode').dataset.node;
      reset(true);
      if ($('#rSub')) $('#rSub').value = id;
      adminScrollTo($('#resources'));
      $('#rTitle').focus();
    });

    /* ---- مصادر: تعديل/حذف ---- */
    $$('[data-edit]', host).forEach(b => b.onclick = () => {
      let it = null, nodeId = null;
      const walk = (nodes) => (nodes || []).forEach(n => {
        (n.items || []).forEach(x => { if (x.id === b.dataset.edit) { it = x; nodeId = n.id; } });
        walk(n.children);
      });
      walk(libTreeCache);
      if (!it) return;
      editingRes = it.id;
      $('#rTitle').value = it.title || '';
      kindSel.value = it.kind || 'link';
      $('#rUrl').value = it.url || '';
      $('#rMeta').value = it.meta || '';
      $('#rBody').value = it.body || '';
      $('#rDay').value = it.day || '';
      $('#rTopic').value = it.topic || '';
      $('#rSort').value = it.sort || '';
      $('#rSub').value = nodeId || '';
      editingPath = it.path || null; editingUrl = it.url || null;
      const fi = $('#rFile'); if (fi) fi.value = '';
      const fn = $('#rFileName'); if (fn) fn.textContent = it.path ? 'الملف الحالي محفوظ — اختار ملف تاني لو عايز تبدله' : '';
      syncKind();
      $('#rSave').textContent = 'حفظ التعديل';
      $('#rCancel').hidden = false;
      $('#rCancel').textContent = 'إلغاء التعديل';
      err.textContent = '';
      adminScrollTo($('#resources'));
    });

    $$('[data-del]', host).forEach(b => {
      if (!b.dataset.del) return;
      b.onclick = () => askDelete(b, async () => {
        const r = await DB.admin.deleteResource(b.dataset.del).catch(() => null);
        if (r && r.ok) { toast('اتحذف المصدر'); if (editingRes === b.dataset.del) reset(); paint(); }
        else toast('مش اتحذف، جرّب تاني');
      });
    });
  };

  /* ---- بلوك الإضافة ---- */
  const addNode = async () => {
    const name = $('#nodeName').value.trim();
    const parentId = $('#nodeParent').value || null;
    $('#nodeErr').textContent = '';
    if (!name) { $('#nodeErr').textContent = 'اكتب الاسم الأول.'; return; }
    if (parentId) {
      const d = nodeDepth(libTreeCache, parentId);   /* 0 = المستوى الأول */
      if (d >= MAX_DEPTH - 1) {
        $('#nodeErr').textContent = 'مش هينفع: أقصى عمق ٤ مستويات. العقدة اللي اخترتها في المستوى الرابع، فأي حاجة تحتها هتبقى الخامس. اختار عقدة أعلى.';
        return;
      }
    }
    const r = await DB.admin.saveNode({ parentId, name }).catch(() => null);
    if (r && r.ok) {
      $('#nodeName').value = '';
      if (parentId) openNodes.add(parentId);
      toast('اتضاف');
      paint();
    } else if (r && r.error === 'max_depth') {
      $('#nodeErr').textContent = 'مش هينفع: أقصى عمق ٤ مستويات.';
    } else {
      $('#nodeErr').textContent = 'مش اتحفظ، جرّب تاني.';
    }
  };
  if ($('#nodeAdd')) $('#nodeAdd').onclick = addNode;

  $('#rFile').onchange = () => {
    const f = $('#rFile').files[0];
    $('#rFileName').textContent = f ? `${f.name} — ${(f.size / 1048576).toFixed(1)} ميجا` : '';
    err.textContent = '';
  };

  $('#rCancel').onclick = () => reset();
  $('#rSave').onclick = async () => {
    const kind = kindSel.value;
    const fileKind = isFileKind(kind);
    const subId = $('#rSub').value;
    const r = {
      id: editingRes,
      nodeId: subId || null,
      kind,
      title: $('#rTitle').value.trim(),
      url: $('#rUrl').value.trim(),
      meta: $('#rMeta').value.trim(),
      body: $('#rBody').value.trim(),
      topic: $('#rTopic').value.trim(),
      day: $('#rDay').value ? Number($('#rDay').value) : null,
      sort: Number($('#rSort').value) || 0,
      path: editingPath || null
    };
    err.textContent = '';
    if (!subId) { err.textContent = 'اختار التصنيف والعنوان الفرعي.'; return; }
    if (!r.title) { err.textContent = 'اكتب اسم المصدر.'; return; }
    if (r.day && (r.day < 1 || r.day > 30)) { err.textContent = 'رقم اليوم من ١ لـ٣٠.'; return; }
    if (kind === 'text' && !r.body) { err.textContent = 'اكتب النص.'; return; }
    if (!fileKind && kind !== 'text' && !r.url) { err.textContent = 'اكتب الرابط.'; return; }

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
      if (res && res.ok) { toast(editingRes ? 'اتحفظ التعديل' : 'اتضاف المصدر'); reset(true); paint(); }
      else err.textContent = res && res.error === 'forbidden' ? 'مش عندك صلاحية.' : 'مش اتحفظ، جرّب تاني.';
    } catch (e) { err.textContent = 'مش اتحفظ، جرّب تاني.'; }
    finally { $('#rSave').disabled = false; }
  };

  syncKind();
  paint();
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
