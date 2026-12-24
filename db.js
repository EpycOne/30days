/* طبقة البيانات — الواجهة بتكلم window.DB بس، ومش عارفة أي مزوّد شغال وراها. */
/* ============================================================
   التصنيفات — المكان الوحيد اللي بتتعدل فيه.
   «عام» ثابت، وبعده أسامي المنصات. أي تعديل هنا بيظهر في لوحة
   الإدارة (قايمة التصنيف) وفي زراير المكتبة مع بعض.
   ============================================================ */
/* قايمة احتياطية بس: لو جدول المنصات لسه مش موجود في القاعدة، الواجهة
   بتقرا من هنا لحد ما الأدمن يضيف منصاته من لوحة الإدارة. */
window.CATEGORIES = [
  'عام',
  /* أسامي المنصات — بدايل مؤقتة، بتتبدل بالأسامي الحقيقية */
  'منصة ١',
  'منصة ٢',
  'منصة ٣'
];

window.DB = (() => {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const DAYS = 30;
  const SESSION = 'f30session';        // {id, name, token}
  const ADMIN_SESSION = 'f30admin';    // {pin}
  const LS = 'f30local';

  /* ---------- helpers ---------- */
  const readSession = () => { try { return JSON.parse(localStorage.getItem(SESSION)); } catch (e) { return null; } };
  const writeSession = s => localStorage.setItem(SESSION, JSON.stringify(s));
  const clearSession = () => localStorage.removeItem(SESSION);
  const normName = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
  async function sha256(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const rnd = () => {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
  };

  /* ================= local provider (demo / offline) ================= */
  const Local = (() => {
    function load() {
      try { return JSON.parse(localStorage.getItem(LS)) || { members: [], tasks: {}, days: {}, admin: null, resources: [] }; }
      catch (e) { return { members: [], tasks: {}, days: {}, admin: null, resources: [] }; }
    }
    const save = db => localStorage.setItem(LS, JSON.stringify(db));
    const pub = m => ({ id: m.id, name: m.name, doneCount: m.doneCount || 0, createdAt: m.createdAt, lastActive: m.lastActive, isAdmin: !!m.isAdmin });

    async function seed() {
      const db = load();
      if (db.members.length) return;
      const now = Date.now(), d = 864e5;
      const mk = (name, done, daysAgo) => ({
        id: 'm' + Math.random().toString(36).slice(2, 10), name, nameKey: normName(name),
        salt: 'demo', pinHash: 'demo', token: rnd(),
        createdAt: now - daysAgo * d, doneCount: done, lastActive: now - Math.random() * d, needsPin: false
      });
      db.members = [mk('أحمد', 6, 7), mk('محمود', 5, 7), mk('سارة', 7, 8), mk('كريم', 2, 7), mk('يوسف', 4, 6)];
      db.members[0].isAdmin = true;   // أول عضو = أدمن
      db.tasks = {};
      for (let i = 1; i <= 9; i++) {
        db.tasks[i] = { goals: ['كمّل التحقق من الهوية على Outlier وابدأ اختبار اللغة العربية', 'شوف فيديو شرح المنصة', 'اقرأ شروط الدفع على المنصة', 'اكتب ٣ ملاحظات عن أول تجربة'], updatedAt: now };
      }
      db.admin = { pinHash: await sha256('admin:' + '123456'), isDemo: true };
      save(db);
    }

    return {
      async me() {
        const s = readSession(); if (!s) return null;
        const m = load().members.find(x => x.id === s.id && x.token === s.token);
        return m ? pub(m) : null;
      },
      async join(name, pin) {
        const db = load();
        if (db.members.some(m => m.nameKey === normName(name))) return { ok: false, error: 'name_taken' };
        const salt = rnd();
        const m = {
          id: 'm' + Math.random().toString(36).slice(2, 10), name: name.trim(), nameKey: normName(name),
          salt, pinHash: await sha256(salt + ':' + pin), token: rnd(),
          createdAt: Date.now(), doneCount: 0, lastActive: Date.now(), needsPin: false,
          isAdmin: db.members.length === 0        // أول عضو يتسجل = أدمن
        };
        db.members.push(m); save(db);
        writeSession({ id: m.id, name: m.name, token: m.token });
        return { ok: true, member: pub(m) };
      },
      async login(name, pin) {
        const db = load();
        const m = db.members.find(x => x.nameKey === normName(name));
        if (!m) return { ok: false, error: 'not_found' };
        if (m.needsPin) {
          m.salt = rnd(); m.pinHash = await sha256(m.salt + ':' + pin); m.needsPin = false;
        } else if (await sha256(m.salt + ':' + pin) !== m.pinHash) {
          return { ok: false, error: 'bad_pin' };
        }
        m.lastActive = Date.now(); save(db);
        writeSession({ id: m.id, name: m.name, token: m.token });
        return { ok: true, member: pub(m) };
      },
      logout: async () => clearSession(),
      /* الهدف ومعاه مصدره: المصادر مصفوفة موازية للأهداف، والفلترة بتحصل
         للاتنين مع بعض عشان الترتيب ما يختلطش */
      async task(day) {
        const t = load().tasks[day];
        if (!t) return null;
        const src = Array.isArray(t.sources) ? t.sources : [];
        const goals = [], sources = [];
        (t.goals || []).forEach((g, i) => {
          const v = String(g || '').trim();
          if (v) { goals.push(v); sources.push(src[i] || null); }
        });
        return { goals, sources };
      },
      async dayState(day) {
        const s = readSession(); if (!s) return { states: [] };
        const d = load().days[`${s.id}:${day}`];
        return { states: (d && d.states) ? d.states.slice() : [] };
      },
      /* نفس شكل السيرفر: { "1": {states, status} } — عشان الديمو يبان زي الحقيقي */
      async allDayStates() {
        const s = readSession(); if (!s) return {};
        const db = load(); const out = {};
        for (let d = 1; d <= 30; d++) {
          const goals = (((db.tasks || {})[d] || {}).goals || []).map(x => String(x || '').trim()).filter(Boolean);
          const row = (db.days || {})[`${s.id}:${d}`];
          let st = (row && Array.isArray(row.states)) ? row.states.slice() : [];
          /* الحالات الناقصة بتتحسب «لسه»، زي السيرفر */
          if (goals.length > st.length) st = st.concat(new Array(goals.length - st.length).fill('todo'));
          const touched = st.some(v => v && v !== 'todo');
          out[d] = {
            states: touched ? st : [],
            status: !touched ? 'untouched' : (st.every(v => v === 'done') ? 'complete' : 'partial')
          };
        }
        return out;
      },
      async saveDay(day, states) {
        const s = readSession(); if (!s) return { ok: false };
        const db = load(); const key = `${s.id}:${day}`;
        const st = (states || []).slice();
        db.days[key] = { states: st, updatedAt: Date.now() };
        const t = db.tasks[day] || { goals: [] };
        const goals = (t.goals || []).map(x => String(x || '').trim()).filter(Boolean);
        const complete = goals.length > 0 && goals.every((_, i) => st[i] === 'done');
        const m = db.members.find(x => x.id === s.id);
        /* الأيام المكتملة = أطول سلسلة متتالية من أول يوم، مش عدّاد بيزيد لوحده */
        if (m) { m.doneCount = donePrefix(db, m.id); m.lastActive = Date.now(); }
        save(db);
        return { ok: true, doneCount: m ? (m.doneCount || 0) : 0, completed: !!complete };
      },
      /* تصفير اليوم عند العضو نفسه: حالاته بترجع «لسه»، وأهداف اليوم بتفضل زي ما هي */
      async resetDay(day) {
        const s = readSession(); if (!s) return { ok: false, error: 'no_session' };
        const db = load();
        const m = db.members.find(x => x.id === s.id);
        if (!m) return { ok: false, error: 'no_session' };
        db.days[`${m.id}:${day}`] = { states: [], updatedAt: Date.now() };
        m.doneCount = donePrefix(db, m.id);
        m.lastActive = Date.now();
        save(db);
        return { ok: true, day: day, doneCount: m.doneCount };
      },
      /* التقدم بالأيام: كام يوم كل أهدافه خلصت، من ٣٠ */
      async goalTotals() {
        const s = readSession(); if (!s) return { daysDone: 0, daysTotal: DAYS, totalGoals: 0, doneGoals: 0 };
        const db = load();
        let total = 0, done = 0, days = 0;
        Object.keys(db.tasks || {}).forEach(k => {
          const goals = ((db.tasks[k] || {}).goals || []).map(x => String(x || '').trim()).filter(Boolean);
          if (!goals.length) return;
          total += goals.length;
          const st = ((db.days || {})[`${s.id}:${k}`] || {}).states || [];
          let all = true;
          goals.forEach((_, i) => { if (st[i] === 'done') done++; else all = false; });
          if (all) days++;
        });
        return { daysDone: days, daysTotal: DAYS, totalGoals: total, doneGoals: done };
      },
      async members() {
        return load().members.map(pub).sort((a, b) => b.doneCount - a.doneCount);
      },
      async resources() { return load().resources || []; },
      /* المنصات: بيانات محفوظة زي أي حاجة تانية، مش قايمة في الكود */
      async platforms() {
        const db = load();
        if (!Array.isArray(db.platforms)) {
          db.platforms = [
            { id: 'p1', name: 'منصة ١' },
            { id: 'p2', name: 'منصة ٢' },
            { id: 'p3', name: 'منصة ٣' }
          ];
          save(db);
        }
        return db.platforms.map(p => ({ id: p.id, name: p.name }));
      },
      /* مصادر يوم واحد بس — نفس شكل صفوف المكتبة */
      async dayResources(day) {
        try {
          const r = await rpc('list_day_resources_v1', { p_token: token(), p_day: Number(day) });
          if (Array.isArray(r)) {
            return r.map(x => Object.assign({}, x, { category: x.category || 'عام' }))
              .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
          }
        } catch (e) { }
        return null;
      },
      async library() {
        /* قايمة مسطّحة: كل مصدر ومعاه تصنيفه الواحد */
        const db = load();
        return (db.resources || [])
          .map(r => Object.assign({}, r, { category: r.category || 'عام' }))
          .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
      },
      admin: {
        /* الأدمن بقى عضو عادي عليه صلاحية — بنتحقق من الجلسة مش من رقم منفصل */
        _me() {
          const db = load(), s = readSession();
          return (s && db.members.find(x => x.id === s.id && x.token === s.token)) || null;
        },
        async tasks() { const m = this._me(); return (m && m.isAdmin) ? load().tasks : {}; },
        async saveTask(day, goals, sources) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load();
          /* كل هدف ومصدره بيتقروا مع بعض قبل الفلترة، عشان الترتيب ما يختلطش */
          const g = [], s = [];
          (goals || []).forEach((x, i) => {
            const v = String(x || '').trim();
            if (!v) return;
            const src = (sources || [])[i];
            g.push(v); s.push((src && src.kind) ? src : null);
          });
          db.tasks[day] = { goals: g, sources: s, updatedAt: Date.now() };
          save(db);
          return { ok: true };
        },
        async members() {
          const m = this._me(); if (!m || !m.isAdmin) return [];
          return load().members.map(pub).sort((a, b) => b.doneCount - a.doneCount);
        },
        async resetPin(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); const t = db.members.find(x => x.id === id);
          if (!t) return { ok: false }; t.needsPin = true; save(db); return { ok: true };
        },
        async addPlatform(name) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.platforms = db.platforms || [];
          const n = String(name || '').trim();
          if (!n) return { ok: false, error: 'bad_name' };
          if (n === 'عام') return { ok: false, error: 'reserved' };
          if (db.platforms.some(p => String(p.name).trim().toLowerCase() === n.toLowerCase())) {
            return { ok: false, error: 'exists' };
          }
          const p = { id: 'p' + Math.random().toString(36).slice(2, 8), name: n };
          db.platforms.push(p); save(db);
          return { ok: true, id: p.id, name: p.name };
        },
        async deletePlatform(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load();
          const p = (db.platforms || []).find(x => x.id === id);
          if (!p) return { ok: false, error: 'not_found' };
          if (p.name === 'عام') return { ok: false, error: 'reserved' };
          const c = (db.resources || []).filter(r => (r.category || 'عام') === p.name).length;
          if (c > 0) return { ok: false, error: 'in_use', count: c, name: p.name };
          db.platforms = db.platforms.filter(x => x.id !== id);
          save(db);
          return { ok: true };
        },
        async saveResource(r) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.resources = db.resources || [];
          if (r.id) {
            const i = db.resources.findIndex(x => x.id === r.id);
            if (i < 0) return { ok: false, error: 'not_found' };
            db.resources[i] = Object.assign({}, db.resources[i], r);
          } else {
            r.id = 'r' + Math.random().toString(36).slice(2, 10);
            r.createdAt = Date.now();
            db.resources.push(r);
          }
          save(db); return { ok: true, id: r.id };
        },
        async renameMember(id, name) {
          try { return await rpc('admin_rename_member', { p_token: token(), p_id: id, p_name: name }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async setMemberDisabled(id, disabled) {
          try { return await rpc('admin_set_member_disabled', { p_token: token(), p_id: id, p_disabled: !!disabled }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async revokeSession(id) {
          return rpc('admin_revoke_session', { p_token: token(), p_id: id });
        },
        async deleteMember(id) {
          try { return await rpc('admin_delete_member', { p_token: token(), p_id: id }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async deleteResource(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); const it = (db.resources || []).find(x => x.id === id);
          db.resources = (db.resources || []).filter(x => x.id !== id);
          save(db); return { ok: true, path: it ? it.path : null };
        },
        /* في وضع التجربة: الملف بيتحول لـdata URL ويتخزن في المتصفح بس */
        async upload(file) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const url = await new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(fr.result); fr.onerror = rej;
            fr.readAsDataURL(file);
          });
          return { ok: true, path: 'local/' + (file.name || 'file'), url };
        },
        demo: true
      },
      async _seed() {
        await seed();
        if (!readSession()) {
          const m = load().members[0];
          if (m) writeSession({ id: m.id, name: m.name, token: m.token });
        }
      }
    };
  })();

  /* ================= supabase provider ================= */
  const Supa = (() => {
    const base = () => (CFG.supabase && CFG.supabase.url || '').replace(/\/$/, '');
    const key = () => (CFG.supabase && CFG.supabase.anonKey) || '';
    async function rpc(fn, args) {
      const res = await fetch(`${base()}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: {
          // المفتاح بيتبعت في apikey بس. لو اتبعت كمان في Authorization: Bearer
          // المنصة بتحاول تقراه كـJWT وترفض الطلب بـInvalid JWT (المفاتيح الجديدة مش JWT).
          'apikey': key(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(args || {})
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`rpc ${fn} failed: ${res.status} ${txt.slice(0, 200)}`);
      }
      return res.json();
    }
    const token = () => { const s = readSession(); return s ? s.token : null; };

    /* ---------- Storage ---------- */
    const encPath = p => String(p).split('/').map(encodeURIComponent).join('/');
    const publicUrl = p => `${base()}/storage/v1/object/public/resources/${encPath(p)}`;
    async function storageUpload(path, file) {
      const res = await fetch(`${base()}/storage/v1/object/resources/${encPath(path)}`, {
        method: 'POST',
        headers: {
          'apikey': key(),
          'x-upsert': 'false',
          'Content-Type': file.type || 'application/octet-stream'
        },
        body: file
      });
      if (!res.ok) {
        const txt = await res.text();
        return { ok: false, detail: res.status + ' ' + txt.slice(0, 200) };
      }
      return { ok: true };
    }
    async function storageDelete(paths) {
      const res = await fetch(`${base()}/storage/v1/object/resources`, {
        method: 'DELETE',
        headers: { 'apikey': key(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths })
      });
      return res.ok;
    }

    return {
      /* رابط الملف المرفوع في الستوريج (path لوحده مش رابط) */
      publicUrl,
      async me() {
        const s = readSession(); if (!s || !s.token) return null;
        const r = await rpc('me', { p_token: s.token });
        return r && r.id ? r : null;
      },
      async join(name, pin, code) {
        /* كود الدعوة بيتبعت دايماً، حتى لو فاضي — القاعدة هي اللي بتقرر
           تقبله أو ترفضه (bad_code)، ومفيش أي مسار تاني بيبعت من غير الكود. */
        const c = String(code == null ? '' : code).trim();
        const r = await rpc('join_member', { p_name: name.trim(), p_pin: pin, p_code: c });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed', retryAfter: (r && r.retry_after) || 0 };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: 0, isAdmin: !!r.isAdmin } };
      },
      async login(name, pin) {
        const r = await rpc('login_member', { p_name: name.trim(), p_pin: pin });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed', retryAfter: (r && r.retry_after) || 0 };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: r.done_count || 0, isAdmin: !!r.isAdmin } };
      },
      logout: async () => clearSession(),
      /* حسابي: تغيير الاسم والرقم السري — التحقق من الرقم القديم بيحصل على القاعدة */
      async account() { return rpc('my_account', { p_token: token() }); },
      /* علّم إن العضو شاف نافذة الترحيب — مرة واحدة في عمره */
      async seenWelcome() { return rpc('member_seen_welcome', { p_token: token() }); },
      async renameMe(name) { return rpc('member_rename', { p_token: token(), p_name: name }); },
      async changePin(oldPin, newPin) { return rpc('member_change_pin', { p_token: token(), p_old_pin: oldPin, p_new_pin: newPin }); },
      /* الشاشة الإجبارية: بتشتغل بس لما الرقم مؤقت، ومش محتاجة الرقم القديم */
      async setTempPin(newPin) { return rpc('member_set_temp_pin', { p_token: token(), p_new_pin: newPin }); },
      /* الأهداف: بنجرب دوال v2 الأول، ولو الـSQL لسه ما اتشغّلش بنرجع للقديمة */
      /* v3 بيرجّع الهدف ومعاه مصدره. لو الـSQL بتاع المصادر لسه ما اتشغّلش
         على القاعدة بنرجع لـv2 وبنعرض الأهداف لوحدها زي الأول. */
      async task(day) {
        const pair = (goals, src) => {
          const out = { goals: [], sources: [] };
          (goals || []).forEach((g, i) => {
            const v = String(g || '').trim();
            if (v) { out.goals.push(v); out.sources.push((Array.isArray(src) && src[i]) || null); }
          });
          return out;
        };
        try {
          const r = await rpc('get_task_v3', { p_token: token(), p_day: day });
          if (r && r.goals !== undefined) return pair(r.goals, r.sources);
        } catch (e) { }
        try {
          const r = await rpc('get_task_v2', { p_token: token(), p_day: day });
          if (r && r.goals !== undefined) return pair(r.goals, null);
        } catch (e) { }
        const r = await rpc('get_task', { p_token: token(), p_day: day });
        if (!r || r.main === undefined) return null;
        return pair([r.main, ...(r.sides || [])], null);
      },
      async dayState(day) {
        let v2 = null;
        try {
          const r = await rpc('get_day_v2', { p_token: token(), p_day: day });
          if (r && r.states !== undefined) v2 = (r.states || []).slice();
        } catch (e) { }
        if (v2 && v2.some(x => x && x !== 'todo')) return { states: v2 };
        /* لو العمود الجديد فاضي (يوم اتسجل قبل التحديث)، بنقرا الأعمدة القديمة
           عشان اليوم ما يظهرش كإنه «لسه» وهو مخلص */
        try {
          const o = await rpc('get_day', { p_token: token(), p_day: day });
          if (o && o.main !== undefined) {
            let sides = o.sides;
            if (typeof sides === 'string') { try { sides = JSON.parse(sides); } catch (e) { sides = []; } }
            const legacy = [o.main || 'todo', ...(Array.isArray(sides) ? sides : [])];
            if (legacy.some(x => x && x !== 'todo')) return { states: legacy };
          }
        } catch (e) { }
        return { states: v2 || [] };
      },
      /* الـ٣٠ يوم بنداء واحد: { "1": {states, status} } من get_days_v2 */
      async allDayStates() {
        const t = token(); if (!t) return {};
        try {
          const r = await rpc('get_days_v2', { p_token: t });
          if (r && typeof r === 'object' && !Array.isArray(r)) return r;
        } catch (e) { }
        /* احتياطي: لو الدالة لسه ما اتشغّلتش على القاعدة، القراءة الفردية القديمة */
        const days = []; for (let d = 1; d <= 30; d++) days.push(d);
        const res = await Promise.all(days.map(d => this.dayState(d).catch(() => null)));
        const out = {};
        days.forEach((d, i) => {
          const st = (res[i] && res[i].states) || [];
          const touched = st.some(v => v && v !== 'todo');
          out[d] = {
            states: touched ? st : [],
            status: !touched ? 'untouched' : (st.every(v => v === 'done') ? 'complete' : 'partial')
          };
        });
        return out;
      },
      async saveDay(day, states) {
        const st = (states || []).slice();
        try {
          return await rpc('save_day_v2', { p_token: token(), p_day: day, p_states: st });
        } catch (e) {
          return rpc('save_day', { p_token: token(), p_day: day, p_main: st[0] || 'todo', p_sides: st.slice(1) });
        }
      },
      /* تصفير اليوم عند العضو: محتاج دالة reset_day_v2 من ملف upgrade-v4 */
      async resetDay(day) {
        try { return await rpc('reset_day_v2', { p_token: token(), p_day: day }); }
        catch (e) { return { ok: false, error: 'needs_sql' }; }
      },
      /* التقدم بالأيام من الدالة نفسها — مفيش حساب محلي بديل */
      async goalTotals(days) {
        try {
          const args = { p_token: token() };
          if (days) args.p_days = days;
          const r = await rpc('progress_totals_v2', args);
          if (r && typeof r.daysDone === 'number') return r;
          return null;
        } catch (e) { return null; }
      },
      /* صفحة تقدمي في نداء واحد: العضو + الأيام + العدّاد + هدف اليوم */
      async progressPage(day) {
        const t = token(); if (!t) return null;
        try {
          const r = await rpc('progress_page_v2', { p_token: t, p_day: day || null });
          if (r && r.me) return r;
        } catch (e) { }
        return null;
      },
      async members() { return (await rpc('group_progress', { p_token: token() })) || []; },
      async resources() { return (await rpc('list_resources', { p_token: token() })) || []; },
      /* المنصات من القاعدة. لو الجدول لسه مش موجود بنرجع للقايمة الاحتياطية. */
      async platforms() {
        try {
          const r = await rpc('list_platforms', { p_token: token() });
          if (Array.isArray(r)) return r.map(x => ({ id: x.id, name: x.name }));
        } catch (e) { }
        return (window.CATEGORIES || ['عام']).filter(n => n !== 'عام').map((n, i) => ({ id: 'local' + i, name: n }));
      },
      /* مصادر يوم واحد بس — نفس شكل صفوف المكتبة */
      async dayResources(day) {
        try {
          const r = await rpc('list_day_resources_v1', { p_token: token(), p_day: Number(day) });
          if (Array.isArray(r)) {
            return r.map(x => Object.assign({}, x, { category: x.category || 'عام' }))
              .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
          }
        } catch (e) { }
        return null;
      },
      async library() {
        /* قايمة مسطّحة بالتصنيف. لو الدالة الجديدة لسه مش موجودة بنحوّل الشكل القديم. */
        try {
          const r = await rpc('list_library_v4', { p_token: token() });
          if (Array.isArray(r)) {
            return r.map(x => Object.assign({}, x, { category: x.category || 'عام' }))
              .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
          }
        } catch (e) { }
        try {
          const r = await rpc('list_library_v3', { p_token: token() });
          if (Array.isArray(r)) {
            /* الترتيب بتاريخ الإضافة، الأقدم الأول */
            return r.map(x => Object.assign({}, x, { category: x.category || 'عام' }))
              .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
          }
        } catch (e) { }
        try {
          const tree = await rpc('list_library_v2', { p_token: token() });
          if (Array.isArray(tree)) {
            const out = [];
            const walk = (nodes, catName) => (nodes || []).forEach(n => {
              const c = catName || n.name;
              (n.items || []).forEach(it => out.push(Object.assign({}, it, { category: c })));
              walk(n.children, n.children && n.children.length ? n.name : c);
            });
            walk(tree, null);
            return out;
          }
        } catch (e) { }
        const old = (await rpc('list_library', { p_token: token() })) || [];
        const flat = [];
        old.forEach(c => (c.subs || []).forEach(x => (x.items || []).forEach(it => flat.push(Object.assign({}, it, { category: x.name })))));
        return flat;
      },
      admin: {
        /* كل النداءات بتعدي بتوكن العضو نفسه؛ السيرفر بيتأكد إنه أدمن */
        async tasks() {
          try {
            const r = await rpc('admin_tasks_v3', { p_token: token() });
            if (r && typeof r === 'object') return r;
          } catch (e) { }
          try {
            const r = await rpc('admin_tasks_v2', { p_token: token() });
            if (r && typeof r === 'object') return r;
          } catch (e) { }
          const old = (await rpc('admin_tasks', { p_token: token() })) || {};
          const out = {};
          Object.keys(old).forEach(k => {
            const t = old[k] || {};
            out[k] = {
              goals: [t.main, ...(t.sides || [])].map(x => String(x || '').trim()).filter(Boolean),
              updatedAt: t.updatedAt
            };
          });
          return out;
        },
        async saveTask(day, goals, sources) {
          const g = [], s = [];
          (goals || []).forEach((x, i) => {
            const v = String(x || '').trim();
            if (!v) return;
            const src = (sources || [])[i];
            g.push(v); s.push((src && src.kind) ? src : null);
          });
          /* sources = null معناها «متلمسش goal_sources» — مش قايمة فاضية.
             اللوحة مش بتعرف المصادر (بقيت في المكتبة)، فبتبعت null. */
          const args = { p_token: token(), p_day: day, p_goals: g };
          if (sources !== null && sources !== undefined) args.p_sources = s;
          try {
            return await rpc('admin_save_task_v3', args);
          } catch (e) { }
          try {
            return await rpc('admin_save_task_v2', { p_token: token(), p_day: day, p_goals: g });
          } catch (e) {
            return rpc('admin_save_task', { p_token: token(), p_day: day, p_main: g[0] || '', p_sides: g.slice(1) });
          }
        },
        /* خطة اليوم كاملة: الأهداف + إعادة ترقيم المصادر في ترانزاكشن واحدة على السيرفر.
           لو الدالة الجديدة لسه مش موجودة: نحفظ الأهداف وبعدين نرقّم من نفس الدالة. */
        async applyPlan(day, goals, map) {
          const g = (goals || []).map(x => String(x || '').trim()).filter(Boolean);
          try {
            return await rpc('admin_apply_day_plan', { p_token: token(), p_day: day, p_goals: g, p_map: map || {} });
          } catch (e) {
            const r = await this.saveTask(day, g, null);
            if (!r || r.ok === false) return r;
            return Object.assign({}, r, { needs_sql: true });
          }
        },
        async members() { return (await rpc('admin_members', { p_token: token() })) || []; },
        async renameMember(id, name) {
          try { return await rpc('admin_rename_member', { p_token: token(), p_id: id, p_name: name }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async setMemberDisabled(id, disabled) {
          try { return await rpc('admin_set_member_disabled', { p_token: token(), p_id: id, p_disabled: !!disabled }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async deleteMember(id) {
          try { return await rpc('admin_delete_member', { p_token: token(), p_id: id }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        /* إلغاء جلسات عضو: بيلفّ التوكن على القاعدة فكل أجهزته تخرج */
        async revokeSession(id) { return rpc('admin_revoke_session', { p_token: token(), p_id: id }); },
        async resetPin(id) { return rpc('admin_reset_pin', { p_token: token(), p_member_id: id }); },
        /* فك القفل: بيرجّع {ok:true} وبيصفّر المحاولات. لو الدالة لسه مش على القاعدة النداء بيرمي خطأ. */
        async unlock(id) { return rpc('admin_unlock_member', { p_token: token(), p_member_id: id }); },
        /* سجل التدقيق: بيرجّع {ok:true, rows:[...]}. */
        async audit(limit) { return rpc('admin_audit', { p_token: token(), p_limit: limit || 300 }); },
        async addPlatform(name) {
          try { return await rpc('admin_add_platform', { p_token: token(), p_name: name }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async deletePlatform(id) {
          try { return await rpc('admin_delete_platform', { p_token: token(), p_id: id }); }
          catch (e) { return { ok: false, error: 'needs_sql' }; }
        },
        async saveResource(r) {
          /* مفيش حقل ترتيب خلاص: بنجرب الدالة الجديدة، ولو الـSQL لسه ما اتشغّلش بنرجع للقديمة */
          const args = {
            p_token: token(), p_id: r.id || null, p_category: r.category || 'عام',
            p_kind: r.kind, p_title: r.title,
            p_url: r.url || null, p_meta: r.meta || null, p_body: r.body || null,
            p_day: r.day || null, p_topic: r.topic || null, p_path: r.path || null
          };
          args.p_start_sec = (r.startSec === null || r.startSec === undefined || r.startSec === '') ? null : Number(r.startSec);
          args.p_end_sec = (r.endSec === null || r.endSec === undefined || r.endSec === '') ? null : Number(r.endSec);
          try { return await rpc('admin_save_resource_v5', args); }
          catch (e) { }
          try { return await rpc('admin_save_resource_v4', args); }
          catch (e) { return rpc('admin_save_resource_v3', Object.assign({ p_sort: 0 }, args)); }
        },
        /* رفع ملف: السيرفر بيدّي تصريح مسار (لو مش أدمن بيترفض)، وبعدها الملف بيترفع */
        async upload(file) {
          const r = await rpc('admin_new_upload_path', { p_token: token(), p_name: file.name || 'file' });
          if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed' };
          const up = await storageUpload(r.path, file);
          if (!up.ok) return { ok: false, error: 'upload_failed', detail: up.detail };
          return { ok: true, path: r.path, url: publicUrl(r.path) };
        },
        async deleteResource(id) {
          const r = await rpc('admin_delete_resource', { p_token: token(), p_id: id });
          if (r && r.ok && r.path) { try { await storageDelete([r.path]); } catch (e) { } }
          return r;
        }
      }
    };
  })();

  /* أطول سلسلة أيام مكتملة من اليوم الأول — بتتحسب من جديد بعد أي تغيير */
  function donePrefix(db, memberId) {
    let d = 1;
    for (; d <= 30; d++) {
      const t = (db.tasks || {})[d];
      const goals = ((t && t.goals) || []).map(x => String(x || '').trim()).filter(Boolean);
      if (!goals.length) break;
      const st = ((db.days || {})[memberId + ':' + d] || {}).states || [];
      let ok = true;
      goals.forEach((g, i) => { if (st[i] !== 'done') ok = false; });
      if (!ok) break;
    }
    return d - 1;
  }

  const provider = (CFG.provider === 'supabase' && CFG.supabase && CFG.supabase.url && CFG.supabase.anonKey) ? Supa : Local;
  provider.kind = provider === Supa ? 'supabase' : 'local';
  /* مسار الملف في الستوريج مش رابط — الواجهة بتحوّله برابط عام من هنا */
  if (!provider.publicUrl) provider.publicUrl = p => String(p || '');
  provider.DAYS = DAYS;
  return provider;
})();
