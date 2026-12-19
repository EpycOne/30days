-- ============================================================
-- ترقية قاعدة 30days: حساب واحد للعضو والأدمن
-- بدل ما كان فيه رقم إدارة منفصل، الأدمن بقى عضو عادي عنده is_admin.
-- شغّل الملف ده مرة واحدة في SQL Editor. آمن لو اتشغّل أكتر من مرة.
-- ============================================================

-- ١) عمود الصلاحية
alter table public.members add column if not exists is_admin boolean not null default false;

-- ٢) لو فيه أعضاء ومفيش أدمن، أول واحد اتسجل يبقى أدمن
update public.members set is_admin = true
 where id = (select id from public.members order by created_at asc limit 1)
   and not exists (select 1 from public.members where is_admin);

-- ٣) الانضمام: أول عضو = أدمن، والرد بيقول هو أدمن ولا لأ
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

-- ٤) الدخول: الرد بيقول هو أدمن ولا لأ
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

-- ٥) me: بيرجّع isAdmin كمان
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

-- ٦) دوال الأدمن بالتوكن (مش برقم منفصل)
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

create or replace function public.admin_reset_pin(p_token uuid, p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update public.members set needs_pin = true, failed_attempts = 0, locked_until = null where id = p_member_id;
  return jsonb_build_object('ok', true);
end $$;

-- ٧) شيل دوال رقم الإدارة القديمة خلاص
drop function if exists public.admin_has_pin();
drop function if exists public.admin_set_pin(text);
drop function if exists public.admin_login(text);
drop function if exists public.admin_tasks(text);
drop function if exists public.admin_save_task(text, int, text, text[]);
drop function if exists public.admin_members(text);
drop function if exists public.admin_reset_pin(text, uuid);
drop function if exists public._admin_ok(text);

-- ٨) امسح رقم الأدمن القديم من الإعدادات
delete from public.app_config where key = 'admin';

-- ٩) اقفل كل الدوال، وبعدها افتح اللي لازم بس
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
  public.admin_members(uuid),
  public.admin_reset_pin(uuid, uuid)
to anon, authenticated;

-- النبضة: anon بس هو اللي ينفع يناديها
grant execute on function public.ping() to anon;

-- ١٠) تأكيد: لازم تشوف أعضاءك، وواحد منهم is_admin = true
select name, is_admin, created_at from public.members order by created_at;
