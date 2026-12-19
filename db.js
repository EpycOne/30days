/* طبقة البيانات — الواجهة بتكلم window.DB بس، ومش عارفة أي مزوّد شغال وراها. */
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
    const pub = m => ({ id: m.id, name: m.name, doneCount: m.doneCount || 0, createdAt: m.createdAt, lastActive: m.lastActive });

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
      db.tasks = {};
      for (let i = 1; i <= 9; i++) {
        db.tasks[i] = { main: 'كمّل التحقق من الهوية على Outlier وابدأ اختبار اللغة العربية', sides: ['شوف فيديو شرح المنصة', 'اقرأ شروط الدفع على المنصة', 'اكتب ٣ ملاحظات عن أول تجربة'], updatedAt: now };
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
          createdAt: Date.now(), doneCount: 0, lastActive: Date.now(), needsPin: false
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
      async task(day) { const t = load().tasks[day]; return t ? { main: t.main || '', sides: t.sides || [] } : null; },
      async dayState(day) {
        const s = readSession(); if (!s) return { main: 'todo', sides: [] };
        const d = load().days[`${s.id}:${day}`];
        return d ? { main: d.main || 'todo', sides: d.sides || [] } : { main: 'todo', sides: [] };
      },
      async saveDay(day, main, sides) {
        const s = readSession(); if (!s) return { ok: false };
        const db = load(); const key = `${s.id}:${day}`;
        db.days[key] = { main, sides, updatedAt: Date.now() };
        const t = db.tasks[day] || { main: '', sides: [] };
        const wanted = (t.sides || []).filter(x => x && x.trim());
        const complete = main === 'done' && wanted.every((_, i) => sides[i] === 'done');
        const m = db.members.find(x => x.id === s.id);
        if (complete && m && (m.doneCount || 0) === day - 1) m.doneCount = day;
        if (m) m.lastActive = Date.now();
        save(db);
        return { ok: true, doneCount: m ? (m.doneCount || 0) : 0, completed: !!complete };
      },
      async members() {
        return load().members.map(pub).sort((a, b) => b.doneCount - a.doneCount);
      },
      async resources() { return load().resources || []; },
      admin: {
        async hasPin() { return !!load().admin; },
        async setPin(pin) { const db = load(); if (db.admin) return { ok: false }; db.admin = { pinHash: await sha256('admin:' + pin) }; save(db); return { ok: true }; },
        async login(pin) {
          const db = load(); if (!db.admin) return { ok: false };
          const h = await sha256('admin:' + pin);
          if (h !== db.admin.pinHash) return { ok: false };
          sessionStorage.setItem(ADMIN_SESSION, JSON.stringify({ pin }));
          return { ok: true };
        },
        pin() { try { return (JSON.parse(sessionStorage.getItem(ADMIN_SESSION)) || {}).pin; } catch (e) { return null; } },
        logout() { sessionStorage.removeItem(ADMIN_SESSION); },
        async tasks() { return load().tasks; },
        async saveTask(day, main, sides) {
          const db = load(); db.tasks[day] = { main, sides, updatedAt: Date.now() }; save(db);
          return { ok: true };
        },
        async members() { return load().members.map(pub).sort((a, b) => b.doneCount - a.doneCount); },
        async resetPin(id) {
          const db = load(); const m = db.members.find(x => x.id === id);
          if (!m) return { ok: false }; m.needsPin = true; save(db); return { ok: true };
        },
        demo: true
      },
      async _seed() {
        await seed();
        if (!readSession()) {
          const m = load().members[0];
          if (m) writeSession({ id: m.id, name: m.name, token: m.token });
        }
        sessionStorage.setItem(ADMIN_SESSION, JSON.stringify({ pin: '123456' }));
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

    return {
      async me() {
        const s = readSession(); if (!s || !s.token) return null;
        const r = await rpc('me', { p_token: s.token });
        return r && r.id ? r : null;
      },
      async join(name, pin) {
        const r = await rpc('join_member', { p_name: name.trim(), p_pin: pin });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed' };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: 0 } };
      },
      async login(name, pin) {
        const r = await rpc('login_member', { p_name: name.trim(), p_pin: pin });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed' };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: r.done_count || 0 } };
      },
      logout: async () => clearSession(),
      async task(day) { const r = await rpc('get_task', { p_token: token(), p_day: day }); return r && r.main !== undefined ? r : null; },
      async dayState(day) { const r = await rpc('get_day', { p_token: token(), p_day: day }); return r || { main: 'todo', sides: [] }; },
      async saveDay(day, main, sides) { return rpc('save_day', { p_token: token(), p_day: day, p_main: main, p_sides: sides }); },
      async members() { return (await rpc('group_progress', { p_token: token() })) || []; },
      async resources() { return (await rpc('list_resources', { p_token: token() })) || []; },
      admin: {
        async hasPin() { return !!(await rpc('admin_has_pin', {})); },
        async setPin(pin) { return rpc('admin_set_pin', { p_pin: pin }); },
        async login(pin) {
          const r = await rpc('admin_login', { p_pin: pin });
          if (r && r.ok) sessionStorage.setItem(ADMIN_SESSION, JSON.stringify({ pin }));
          return r || { ok: false };
        },
        pin() { try { return (JSON.parse(sessionStorage.getItem(ADMIN_SESSION)) || {}).pin; } catch (e) { return null; } },
        logout() { sessionStorage.removeItem(ADMIN_SESSION); },
        async tasks() { return (await rpc('admin_tasks', { p_pin: this.pin() })) || {}; },
        async saveTask(day, main, sides) { return rpc('admin_save_task', { p_pin: this.pin(), p_day: day, p_main: main, p_sides: sides }); },
        async members() { return (await rpc('admin_members', { p_pin: this.pin() })) || []; },
        async resetPin(id) { return rpc('admin_reset_pin', { p_pin: this.pin(), p_member_id: id }); }
      }
    };
  })();

  const provider = (CFG.provider === 'supabase' && CFG.supabase && CFG.supabase.url && CFG.supabase.anonKey) ? Supa : Local;
  provider.kind = provider === Supa ? 'supabase' : 'local';
  provider.DAYS = DAYS;
  return provider;
})();
