-- ============================================================
-- ٣٠ يوم فريلانس — Supabase schema
-- شغّل الملف ده مرة واحدة في SQL Editor بتاع المشروع.
-- كل الوصول بيمر من الدوال تحت (RPC)، والجداول نفسها مقفولة على anon.
-- ============================================================

create schema if not exists extensions;
-- pgcrypto في Supabase بيتحط في سكيما extensions، فكل دالة بتستخدمه لازم تلاقيه في search_path
create extension if not exists pgcrypto with schema extensions;

-- ---------- الجداول ----------
create table if not exists public.members (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  name_key        text not null unique,           -- الاسم بعد التنظيف (trim + lowercase)
  pin_hash        text not null,                  -- bcrypt من pgcrypto
  token           uuid not null unique default gen_random_uuid(),  -- مفتاح الجهاز
  created_at      timestamptz not null default now(),
  last_active     timestamptz,
  done_count      int  not null default 0 check (done_count between 0 and 30),
  is_admin        boolean not null default false, -- أول عضو يتسجل بيبقى أدمن
  needs_pin       boolean not null default false, -- الأدمن صفّر الرقم
  failed_attempts int  not null default 0,
  locked_until    timestamptz
);

create table if not exists public.day_tasks (
  day        int primary key check (day between 1 and 30),
  main       text not null default '',
  sides      text[] not null default '{}',
  -- مصادر الأهداف: مصفوفة موازية للأهداف، العنصر i بيخص الهدف i (أو null)
  -- الشكل: {"kind":"video|audio|text|image","url":"…","title":"…","body":"…"}
  goal_sources jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.progress (
  member_id   uuid not null references public.members(id) on delete cascade,
  day         int  not null check (day between 1 and 30),
  main_state  text not null default 'todo' check (main_state in ('todo','doing','done')),
  side_states text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (member_id, day)
);

create table if not exists public.resources (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('image','file','audio','video','link','text')),
  title      text not null,
  meta       text,                                   -- وصف قصير
  url        text,                                   -- مطلوب للفيديو واللينك (وبيتحسب للملفات المرفوعة)
  path       text,                                   -- مسار الملف جوه Storage
  body       text,                                   -- النص المكتوب
  day        int check (day between 1 and 30),       -- رقم اليوم (اختياري)
  topic      text,                                   -- الموضوع (اختياري)
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.app_config (
  key   text primary key,
  value jsonb not null
);

create index if not exists progress_member_idx on public.progress (member_id);

-- ---------- قفل الجداول ----------
-- مفيش أي policy: anon/authenticated مش هيقدروا يقرأوا أو يكتبوا مباشرة.
-- كل حاجة بتمر من الدوال تحت (security definer).
alter table public.members    enable row level security;
alter table public.day_tasks  enable row level security;
alter table public.progress   enable row level security;
alter table public.resources  enable row level security;
alter table public.app_config enable row level security;

revoke all on public.members, public.day_tasks, public.progress, public.resources, public.app_config from anon, authenticated;

-- ---------- مساعدات داخلية ----------
create or replace function public._mk(p text) returns text
language sql immutable as $$ select lower(btrim(regexp_replace(p, '\s+', ' ', 'g'))) $$;

-- وجود بس: بترجّع true/false ومش بترجّع أي صف (كانت قبل كده بترجّع العضو كامل بهاش الرقم)
create or replace function public._is_member(p_token uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.members where token = p_token)
$$;

-- ---------- العضو ----------
create or replace function public.join_member(p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k text; m public.members;
begin
  if length(btrim(p_name)) < 2 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if p_pin !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'bad_pin'); end if;
  k := public._mk(p_name);
  if exists (select 1 from public.members where name_key = k) then
    return jsonb_build_object('ok', false, 'error', 'name_taken');
  end if;
  insert into public.members (name, name_key, pin_hash, last_active, is_admin)
  values (btrim(p_name), k, crypt(p_pin, gen_salt('bf')), now(),
          not exists (select 1 from public.members))   -- أول عضو = أدمن
  returning * into m;
  return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token, 'isAdmin', m.is_admin);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'name_taken');
end $$;

create or replace function public.login_member(p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare m public.members;
begin
  select * into m from public.members where name_key = public._mk(p_name);
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if m.locked_until is not null and m.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  -- الأدمن صفّر الرقم: أول دخول بعدها بيحط رقم جديد
  if m.needs_pin then
    if p_pin !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'bad_pin'); end if;
    update public.members
       set pin_hash = crypt(p_pin, gen_salt('bf')), needs_pin = false,
           failed_attempts = 0, locked_until = null, last_active = now()
     where id = m.id
     returning * into m;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token, 'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  if m.pin_hash = crypt(p_pin, m.pin_hash) then
    update public.members set last_active = now(), failed_attempts = 0, locked_until = null where id = m.id;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token, 'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  update public.members
     set failed_attempts = m.failed_attempts + 1,
         locked_until = case when m.failed_attempts + 1 >= 5 then now() + interval '10 minutes' else m.locked_until end
   where id = m.id;
  return jsonb_build_object('ok', false, 'error', 'bad_pin');
end $$;

create or replace function public.me(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare m public.members;
begin
  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('id', m.id, 'name', m.name, 'doneCount', m.done_count,
                            'createdAt', m.created_at, 'lastActive', m.last_active,
                            'isAdmin', m.is_admin);
end $$;

create or replace function public.get_task(p_token uuid, p_day int)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare t public.day_tasks;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into t from public.day_tasks where day = p_day;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('main', t.main, 'sides', to_jsonb(t.sides));
end $$;

create or replace function public.get_day(p_token uuid, p_day int)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare m public.members; p public.progress;
begin
  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;
  select * into p from public.progress where member_id = m.id and day = p_day;
  if not found then return jsonb_build_object('main', 'todo', 'sides', '[]'::jsonb); end if;
  return jsonb_build_object('main', p.main_state, 'sides', to_jsonb(p.side_states));
end $$;

create or replace function public.save_day(p_token uuid, p_day int, p_main text, p_sides text[])
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; t public.day_tasks; i int; complete boolean := true; n int;
begin
  select * into m from public.members where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_session'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  insert into public.progress (member_id, day, main_state, side_states, updated_at)
  values (m.id, p_day, coalesce(p_main,'todo'), coalesce(p_sides, '{}'), now())
  on conflict (member_id, day) do update
    set main_state = excluded.main_state, side_states = excluded.side_states, updated_at = now();

  select * into t from public.day_tasks where day = p_day;
  complete := (coalesce(p_main,'todo') = 'done');
  if found then
    n := coalesce(array_length(t.sides, 1), 0);
    for i in 1..n loop
      if btrim(coalesce(t.sides[i], '')) <> '' then
        if coalesce(p_sides[i], 'todo') <> 'done' then complete := false; end if;
      end if;
    end loop;
  end if;

  if complete and m.done_count = p_day - 1 then
    update public.members set done_count = p_day, last_active = now() where id = m.id returning * into m;
  else
    update public.members set last_active = now() where id = m.id;
  end if;

  return jsonb_build_object('ok', true, 'completed', complete, 'doneCount', m.done_count);
end $$;

create or replace function public.group_progress(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'doneCount', done_count,
                                        'createdAt', created_at, 'lastActive', last_active)
                     order by done_count desc, created_at asc)
    from public.members
  ), '[]'::jsonb);
end $$;

create or replace function public.list_resources(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', id, 'kind', kind, 'title', title, 'meta', meta, 'url', url,
             'body', body, 'day', day, 'topic', topic, 'sort', sort,
             'createdAt', created_at) order by sort, created_at)
    from public.resources
  ), '[]'::jsonb);
end $$;

-- ---------- الأدمن (نفس حساب العضو، مش رقم منفصل) ----------
-- الأدمن عضو عادي عنده is_admin = true، وكل الدوال بتتحقق من التوكن بتاعه.
create or replace function public._is_admin(p_token uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.members where token = p_token and is_admin)
$$;

create or replace function public.admin_tasks(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(day::text, jsonb_build_object('main', main, 'sides', to_jsonb(sides), 'updatedAt', updated_at))
    from public.day_tasks
  ), '{}'::jsonb);
end $$;

create or replace function public.admin_save_task(p_token uuid, p_day int, p_main text, p_sides text[])
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;
  insert into public.day_tasks (day, main, sides, updated_at)
  values (p_day, coalesce(p_main,''), coalesce(p_sides,'{}'), now())
  on conflict (day) do update set main = excluded.main, sides = excluded.sides, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- ---------- مصادر الأهداف (v3): الهدف ومعاه مصدره ----------
create or replace function public.get_task_v3(p_token uuid, p_day int)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare t public.day_tasks; g jsonb;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into t from public.day_tasks where day = p_day;
  if not found then return '{}'::jsonb; end if;
  g := to_jsonb(t) -> 'goals';
  if g is null or jsonb_typeof(g) <> 'array' then
    g := jsonb_build_array(t.main) || to_jsonb(t.sides);
  end if;
  return jsonb_build_object('goals', g, 'sources', coalesce(to_jsonb(t) -> 'goal_sources', '[]'::jsonb));
end $$;

create or replace function public.admin_tasks_v3(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(day::text, jsonb_build_object(
             'goals', case
                        when jsonb_typeof(to_jsonb(t) -> 'goals') = 'array' then to_jsonb(t) -> 'goals'
                        else jsonb_build_array(t.main) || to_jsonb(t.sides)
                      end,
             'sources', coalesce(to_jsonb(t) -> 'goal_sources', '[]'::jsonb),
             'updatedAt', updated_at))
    from public.day_tasks t
  ), '{}'::jsonb);
end $$;

create or replace function public.admin_save_task_v3(
  p_token uuid, p_day int, p_goals text[], p_sources jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare n int := coalesce(array_length(p_goals, 1), 0); s jsonb; miss int := 0; has_goals boolean;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;
  select coalesce(jsonb_agg(coalesce(p_sources -> (i - 1), 'null'::jsonb) order by i), '[]'::jsonb)
    into s from generate_series(1, n) i;
  /* كام هدف من غير مصدر؟ الحفظ مش بيقف عليها، بس بترجع في الرد */
  select count(*) into miss
    from generate_series(1, n) i
   where btrim(coalesce(p_goals[i], '')) <> ''
     and (
       coalesce(s -> (i - 1) ->> 'kind', '') = ''
       or (coalesce(s -> (i - 1) ->> 'url', '') = '' and coalesce(s -> (i - 1) ->> 'body', '') = '')
     );
  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'day_tasks' and column_name = 'goals'
  ) into has_goals;
  insert into public.day_tasks (day, goal_sources, updated_at)
  values (p_day, s, now())
  on conflict (day) do update set goal_sources = excluded.goal_sources, updated_at = now();
  if has_goals then
    execute 'update public.day_tasks set goals = $1, updated_at = now() where day = $2'
      using coalesce(p_goals, '{}'), p_day;
  else
    update public.day_tasks
       set main = coalesce(p_goals[1], ''), sides = coalesce(p_goals[2:], '{}'), updated_at = now()
     where day = p_day;
  end if;
  /* الحفظ مسموح: بنرجّع علامة sources_missing بدل ما نرفض،
     والواجهة بتعرض التحذير والعدّاد على أساسها. */
  return jsonb_build_object('ok', true, 'goals', n, 'sources', jsonb_array_length(s),
                            'missing', miss, 'sources_missing', miss > 0);
end $$;

create or replace function public.admin_members(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'doneCount', done_count,
                                        'createdAt', created_at, 'lastActive', last_active,
                                        'needsPin', needs_pin, 'isAdmin', is_admin)
                     order by done_count desc, created_at asc)
    from public.members
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_save_resource(
  p_token uuid, p_id uuid, p_kind text, p_title text, p_url text,
  p_meta text, p_body text, p_day int, p_topic text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r public.resources; k text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  k := coalesce(nullif(btrim(coalesce(p_kind,'')), ''), 'link');
  if k not in ('file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if k <> 'text' and length(btrim(coalesce(p_url,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  if k = 'text' and length(btrim(coalesce(p_body,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if p_id is null then
    insert into public.resources (kind, title, url, meta, body, day, topic)
    values (k, btrim(p_title), nullif(btrim(coalesce(p_url,'')), ''), nullif(btrim(coalesce(p_meta,'')), ''),
            case when k = 'text' then btrim(p_body) else null end,
            p_day, nullif(btrim(coalesce(p_topic,'')), ''))
    returning * into r;
  else
    update public.resources set
      kind  = k,
      title = btrim(p_title),
      url   = nullif(btrim(coalesce(p_url,'')), ''),
      meta  = nullif(btrim(coalesce(p_meta,'')), ''),
      body  = case when k = 'text' then btrim(p_body) else null end,
      day   = p_day,
      topic = nullif(btrim(coalesce(p_topic,'')), '')
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id);
end $$;

create or replace function public.admin_delete_resource(p_token uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from public.resources where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_reset_pin(p_token uuid, p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update public.members set needs_pin = true, failed_attempts = 0, locked_until = null where id = p_member_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- النبضة (تمنع توقف المشروع المجاني بعد أسبوع خمول) ----------
-- بترجع نسخة السكيما ووقت السيرفر وعدد صفوف الإعدادات بس. مفيش أي بيانات حساسة بترجع.
create or replace function public.ping()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  -- count على جدول صغير عشان النداء يبقى نشاط قاعدة بيانات حقيقي، مش رد ثابت
  select jsonb_build_object(
    'ok', true,
    'schema_version', '1.0',
    'server_time', now(),
    'config_rows', (select count(*) from public.app_config)
  );
$$;

-- ---------- قفل الدوال ----------
-- أي دالة جديدة بتاخد EXECUTE للـpublic تلقائيًا. بنقفل الكل الأول، وبعدين بنفتح اللي لازم بس.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- الدوال الداخلية (_mk, _is_member, _is_admin) بتفضل مقفولة على الكل.
drop function if exists public._member(uuid);

-- ---------- صلاحيات التنفيذ ----------
grant execute on function
  public.join_member(text, text),
  public.login_member(text, text),
  public.me(uuid),
  public.get_task(uuid, int),
  public.get_day(uuid, int),
  public.save_day(uuid, int, text, text[]),
  public.group_progress(uuid),
  public.list_resources(uuid),
  public.admin_tasks(uuid),
  public.admin_save_task(uuid, int, text, text[]),
  public.get_task_v3(uuid, int),
  public.admin_tasks_v3(uuid),
  public.admin_save_task_v3(uuid, int, text[], jsonb),
  public.admin_members(uuid),
  public.admin_reset_pin(uuid, uuid),
  public.admin_save_resource(uuid, uuid, text, text, text, text, text, int, text),
  public.admin_delete_resource(uuid, uuid)
to anon, authenticated;

-- النبضة: anon بس هو اللي ينفع يناديها
grant execute on function public.ping() to anon;

-- ============================================================
-- ملاحظة: بعد السكيما دي شغّل supabase/upgrade-resources.sql
-- (تصنيفات + عناوين فرعية + أنواع المصادر + رفع الملفات على Storage)
-- ============================================================
