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
      async library() {
        /* شجرة: عقدة ← عقدة ← ... (٤ مستويات) وكل عقدة ممكن يكون فيها مصادر */
        const db = load();
        const items = db.resources || [];
        const nodes = db.nodes || [];
        const build = parentId => nodes
          .filter(n => (n.parentId || null) === (parentId || null))
          .sort((a, b) => ((a.sort || 0) - (b.sort || 0)) || String(a.name).localeCompare(String(b.name), 'ar'))
          .map(n => ({
            id: n.id, name: n.name, sort: n.sort || 0, parentId: n.parentId || null,
            items: items.filter(r => (r.nodeId || r.subcategoryId) === n.id).sort((a, b) => (a.sort || 0) - (b.sort || 0)),
            children: build(n.id)
          }));
        return build(null);
      },
      admin: {
        /* الأدمن بقى عضو عادي عليه صلاحية — بنتحقق من الجلسة مش من رقم منفصل */
        _me() {
          const db = load(), s = readSession();
          return (s && db.members.find(x => x.id === s.id && x.token === s.token)) || null;
        },
        async tasks() { const m = this._me(); return (m && m.isAdmin) ? load().tasks : {}; },
        async saveTask(day, main, sides) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.tasks[day] = { main, sides, updatedAt: Date.now() }; save(db);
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
        /* ---- شجرة التصنيفات (٤ مستويات كحد أقصى) ---- */
        _depth(id) {
          const db = load(); let d = 0, cur = (db.nodes || []).find(x => x.id === id);
          while (cur && d < 20) { d++; cur = (db.nodes || []).find(x => x.id === cur.parentId); }
          return d;
        },
        async saveNode(n) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const name = String(n.name || '').trim();
          if (!name) return { ok: false, error: 'bad_name' };
          const db = load(); db.nodes = db.nodes || [];
          if (n.parentId) {
            if (!db.nodes.some(x => x.id === n.parentId)) return { ok: false, error: 'bad_parent' };
            if (this._depth(n.parentId) >= 4) return { ok: false, error: 'max_depth' };
          }
          if (n.id) {
            const i = db.nodes.findIndex(x => x.id === n.id);
            if (i < 0) return { ok: false, error: 'not_found' };
            db.nodes[i] = Object.assign({}, db.nodes[i], {
              name, sort: Number(n.sort) || 0,
              parentId: n.parentId || db.nodes[i].parentId || null
            });
            save(db); return { ok: true, id: n.id, depth: this._depth(n.id) };
          }
          const id = 'n' + Math.random().toString(36).slice(2, 10);
          db.nodes.push({ id, parentId: n.parentId || null, name, sort: Number(n.sort) || 0 });
          save(db); return { ok: true, id, depth: this._depth(id) };
        },
        async deleteNode(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.nodes = db.nodes || []; db.resources = db.resources || [];
          const ids = [id]; let grew = true;
          while (grew) {
            grew = false;
            db.nodes.forEach(n => { if (n.parentId && ids.includes(n.parentId) && !ids.includes(n.id)) { ids.push(n.id); grew = true; } });
          }
          const paths = db.resources.filter(r => ids.includes(r.nodeId || r.subcategoryId)).map(r => r.path).filter(Boolean);
          db.resources = db.resources.filter(r => !ids.includes(r.nodeId || r.subcategoryId));
          db.nodes = db.nodes.filter(n => !ids.includes(n.id));
          save(db); return { ok: true, paths };
        },
        async saveCategory(c) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          if (!String(c.name || '').trim()) return { ok: false, error: 'bad_name' };
          const db = load(); db.cats = db.cats || [];
          if (c.id) {
            const i = db.cats.findIndex(x => x.id === c.id); if (i < 0) return { ok: false, error: 'not_found' };
            db.cats[i] = { id: c.id, name: c.name.trim(), sort: Number(c.sort) || 0 };
          } else {
            const id = 'c' + Math.random().toString(36).slice(2, 10);
            db.cats.push({ id, name: c.name.trim(), sort: Number(c.sort) || 0 });
            save(db); return { ok: true, id };
          }
          save(db); return { ok: true, id: c.id };
        },
        async deleteCategory(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.cats = db.cats || []; db.subs = db.subs || []; db.resources = db.resources || [];
          const subIds = db.subs.filter(s => s.categoryId === id).map(s => s.id);
          const paths = db.resources.filter(r => subIds.includes(r.subcategoryId)).map(r => r.path).filter(Boolean);
          db.subs = db.subs.filter(s => s.categoryId !== id);
          db.resources = db.resources.filter(r => !subIds.includes(r.subcategoryId));
          db.cats = db.cats.filter(c => c.id !== id);
          save(db); return { ok: true, paths };
        },
        async saveSub(x) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          if (!String(x.name || '').trim()) return { ok: false, error: 'bad_name' };
          const db = load(); db.subs = db.subs || [];
          if (x.id) {
            const i = db.subs.findIndex(y => y.id === x.id); if (i < 0) return { ok: false, error: 'not_found' };
            db.subs[i] = { id: x.id, categoryId: x.categoryId || db.subs[i].categoryId, name: x.name.trim(), sort: Number(x.sort) || 0 };
          } else {
            const id = 's' + Math.random().toString(36).slice(2, 10);
            db.subs.push({ id, categoryId: x.categoryId, name: x.name.trim(), sort: Number(x.sort) || 0 });
            save(db); return { ok: true, id };
          }
          save(db); return { ok: true, id: x.id };
        },
        async deleteSub(id) {
          const m = this._me(); if (!m || !m.isAdmin) return { ok: false, error: 'forbidden' };
          const db = load(); db.subs = db.subs || []; db.resources = db.resources || [];
          const paths = db.resources.filter(r => r.subcategoryId === id).map(r => r.path).filter(Boolean);
          db.resources = db.resources.filter(r => r.subcategoryId !== id);
          db.subs = db.subs.filter(s => s.id !== id);
          save(db); return { ok: true, paths };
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
            r.sort = Number(r.sort) || 0;
            db.resources.push(r);
          }
          save(db); return { ok: true, id: r.id };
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
      async me() {
        const s = readSession(); if (!s || !s.token) return null;
        const r = await rpc('me', { p_token: s.token });
        return r && r.id ? r : null;
      },
      async join(name, pin) {
        const r = await rpc('join_member', { p_name: name.trim(), p_pin: pin });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed' };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: 0, isAdmin: !!r.isAdmin } };
      },
      async login(name, pin) {
        const r = await rpc('login_member', { p_name: name.trim(), p_pin: pin });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'failed' };
        writeSession({ id: r.id, name: r.name, token: r.token });
        return { ok: true, member: { id: r.id, name: r.name, doneCount: r.done_count || 0, isAdmin: !!r.isAdmin } };
      },
      logout: async () => clearSession(),
      async task(day) { const r = await rpc('get_task', { p_token: token(), p_day: day }); return r && r.main !== undefined ? r : null; },
      async dayState(day) { const r = await rpc('get_day', { p_token: token(), p_day: day }); return r || { main: 'todo', sides: [] }; },
      async saveDay(day, main, sides) { return rpc('save_day', { p_token: token(), p_day: day, p_main: main, p_sides: sides }); },
      async members() { return (await rpc('group_progress', { p_token: token() })) || []; },
      async resources() { return (await rpc('list_resources', { p_token: token() })) || []; },
      async library() {
        /* الشجرة الجديدة. لو الـSQL الجديد ما اتشغلش بعد، بنرجع للشكل القديم ونحوّله. */
        try {
          const r = await rpc('list_library_v2', { p_token: token() });
          if (Array.isArray(r)) return r;
        } catch (e) { }
        const old = (await rpc('list_library', { p_token: token() })) || [];
        return old.map(c => ({
          id: c.id, name: c.name, sort: c.sort, parentId: null, items: [],
          children: (c.subs || []).map(x => ({ id: x.id, name: x.name, sort: x.sort, parentId: c.id, children: [], items: x.items || [] }))
        }));
      },
      admin: {
        /* كل النداءات بتعدي بتوكن العضو نفسه؛ السيرفر بيتأكد إنه أدمن */
        async tasks() { return (await rpc('admin_tasks', { p_token: token() })) || {}; },
        async saveTask(day, main, sides) { return rpc('admin_save_task', { p_token: token(), p_day: day, p_main: main, p_sides: sides }); },
        async members() { return (await rpc('admin_members', { p_token: token() })) || []; },
        async resetPin(id) { return rpc('admin_reset_pin', { p_token: token(), p_member_id: id }); },
        async saveNode(n) {
          return rpc('admin_save_node', {
            p_token: token(), p_id: n.id || null, p_parent_id: n.parentId || null,
            p_name: n.name, p_sort: Number(n.sort) || 0
          });
        },
        async deleteNode(id) {
          const r = await rpc('admin_delete_node', { p_token: token(), p_id: id });
          if (r && r.ok && r.paths && r.paths.length) { try { await storageDelete(r.paths); } catch (e) { } }
          return r;
        },
        async saveCategory(c) {
          return rpc('admin_save_category', { p_token: token(), p_id: c.id || null, p_name: c.name, p_sort: Number(c.sort) || 0 });
        },
        async deleteCategory(id) {
          const r = await rpc('admin_delete_category', { p_token: token(), p_id: id });
          if (r && r.ok && r.paths && r.paths.length) { try { await storageDelete(r.paths); } catch (e) { } }
          return r;
        },
        async saveSub(x) {
          return rpc('admin_save_subcategory', {
            p_token: token(), p_id: x.id || null, p_category_id: x.categoryId || null,
            p_name: x.name, p_sort: Number(x.sort) || 0
          });
        },
        async deleteSub(id) {
          const r = await rpc('admin_delete_subcategory', { p_token: token(), p_id: id });
          if (r && r.ok && r.paths && r.paths.length) { try { await storageDelete(r.paths); } catch (e) { } }
          return r;
        },
        async saveResource(r) {
          return rpc('admin_save_resource_v2', {
            p_token: token(), p_id: r.id || null, p_node_id: r.nodeId || null,
            p_kind: r.kind, p_title: r.title,
            p_url: r.url || null, p_meta: r.meta || null, p_body: r.body || null,
            p_day: r.day || null, p_topic: r.topic || null, p_path: r.path || null,
            p_sort: Number(r.sort) || 0
          });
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

  const provider = (CFG.provider === 'supabase' && CFG.supabase && CFG.supabase.url && CFG.supabase.anonKey) ? Supa : Local;
  provider.kind = provider === Supa ? 'supabase' : 'local';
  provider.DAYS = DAYS;
  return provider;
})();
