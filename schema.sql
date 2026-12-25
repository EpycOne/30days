-- ============================================================
-- 30days — سكيما قاعدة البيانات الحقيقية (Supabase / Postgres 17.12)
-- اتولّدت بـ pg_dump --schema-only من القاعدة الشغالة نفسها، مش من الريبو.
-- التاريخ: 2026-12-22 (آخر مطابقة مع القاعدة: 2026-12-24)
-- ملاحظة: الملف ده سكيما بس (بدون داتا). بيشمل الجداول، الدوال، الفهارس،
--         الـtriggers، تشغيل RLS على كل الجداول، والصلاحيات (GRANT).
-- الاسترجاع: psql "<connection-string>" -f schema.sql  أو لصق في SQL Editor.
-- ============================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12 (Ubuntu 17.12-1~20261222.0711.g66ec6d9cefd.pgdg22.04+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: _audit_row(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._audit_row() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_old jsonb;
  v_new jsonb;
  v_pk text;
  v_mid uuid;
  v_changed text[];
begin
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old) - 'pin_hash' - 'token';
    v_new := to_jsonb(new) - 'pin_hash' - 'token';
    if v_old = v_new then return null; end if;                 -- مفيش تغيير حقيقي
    select array_agg(n.key order by n.key) into v_changed
      from jsonb_each(v_new) n
     where n.value is distinct from (v_old -> n.key);
    if v_changed is not null and v_changed = array['last_active'] then
      return null;                                             -- مجرد نبضة نشاط
    end if;
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old) - 'pin_hash' - 'token';
  else
    v_new := to_jsonb(new) - 'pin_hash' - 'token';
  end if;

  v_pk := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'day', v_old ->> 'day');
  begin
    v_mid := coalesce((v_new ->> 'member_id')::uuid, (v_old ->> 'member_id')::uuid,
                      case when tg_table_name = 'members' then coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid) end);
  exception when others then
    v_mid := null;
  end;

  insert into public.audit_log (tbl, op, row_pk, member_id, changed, old_row, new_row)
  values (tg_table_name, tg_op, v_pk, v_mid, v_changed, v_old, v_new);
  return null;
end $$;


--
-- Name: _done_prefix(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._done_prefix(p_member uuid) RETURNS integer
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare d int := 1; i int; t public.day_tasks; st text[]; n int;
begin
  loop
    exit when d > 30;
    select * into t from public.day_tasks where day = d;
    exit when not found;
    n := coalesce(array_length(t.goals, 1), 0);
    exit when n = 0;
    select p.goal_states into st from public.progress p where p.member_id = p_member and p.day = d;
    st := coalesce(st, '{}');
    for i in 1..n loop
      if coalesce(st[i], 'todo') <> 'done' then return d - 1; end if;
    end loop;
    d := d + 1;
  end loop;
  return d - 1;
end $$;


--
-- Name: _is_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._is_admin(p_token uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select exists (select 1 from public.members where token = p_token and is_admin)
$$;


--
-- Name: _is_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._is_member(p_token uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
  select exists (select 1 from public.members where token = p_token)
$$;


--
-- Name: _mk(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._mk(p text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$ select lower(btrim(regexp_replace(p, '\s+', ' ', 'g'))) $$;


--
-- Name: _node_depth(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._node_depth(p_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with recursive up as (
    select id, parent_id, 1 as lvl from public.resource_nodes where id = p_id
    union all
    select n.id, n.parent_id, up.lvl + 1
      from public.resource_nodes n join up on n.id = up.parent_id
     where up.lvl < 50
  ) select coalesce(max(lvl), 0) from up;
$$;


--
-- Name: _node_json(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._node_json(p_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'id', n.id, 'name', n.name, 'sort', n.sort, 'parentId', n.parent_id,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'kind', r.kind, 'title', r.title, 'meta', r.meta,
               'url', r.url, 'path', r.path, 'body', r.body, 'day', r.day,
               'topic', r.topic, 'sort', r.sort, 'createdAt', r.created_at)
             order by r.sort, r.created_at)
      from public.resources r where r.node_id = n.id
    ), '[]'::jsonb),
    'children', coalesce((
      select jsonb_agg(public._node_json(c.id) order by c.sort, c.name)
      from public.resource_nodes c where c.parent_id = n.id
    ), '[]'::jsonb)
  )
  from public.resource_nodes n where n.id = p_id;
$$;


--
-- Name: _safe_file_name(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._safe_file_name(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select coalesce(nullif(regexp_replace(coalesce(p_name,''), '[^A-Za-z0-9._-]', '_', 'g'), ''), 'file');
$$;


--
-- Name: admin_add_platform(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_add_platform(p_token uuid, p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n text := btrim(coalesce(p_name, '')); r public.platforms;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if length(n) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if lower(n) = lower('عام') then return jsonb_build_object('ok', false, 'error', 'reserved'); end if;
  if exists (select 1 from public.platforms p where lower(btrim(p.name)) = lower(n)) then
    return jsonb_build_object('ok', false, 'error', 'exists');
  end if;
  insert into public.platforms (name) values (n) returning * into r;
  return jsonb_build_object('ok', true, 'id', r.id, 'name', r.name);
end $$;


--
-- Name: admin_apply_day_plan(uuid, integer, text[], jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_apply_day_plan(p_token uuid, p_day integer, p_goals text[], p_map jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  n int := coalesce(array_length(p_goals, 1), 0);
  has_goals boolean;
  moved int := 0;
  dropped int := 0;
  c int := 0;
  k text;
  v int;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day is null or p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'day_tasks' and column_name = 'goals'
  ) into has_goals;

  insert into public.day_tasks (day, updated_at) values (p_day, now())
  on conflict (day) do update set updated_at = now();

  if has_goals then
    update public.day_tasks set goals = coalesce(p_goals, '{}'), updated_at = now() where day = p_day;
  else
    update public.day_tasks
       set main = coalesce(p_goals[1], ''), sides = coalesce(p_goals[2:], '{}'), updated_at = now()
     where day = p_day;
  end if;

  if p_map is not null and jsonb_typeof(p_map) = 'object' and p_map <> '{}'::jsonb then
    /* الأول لمناطق مؤقتة: مفيش تصادم أرقام مهما كانت الخريطة */
    update public.resources set topic = 't' || topic
     where day = p_day and topic ~ '^g[0-9]+$';

    for k, v in select key, (value #>> '{}')::int from jsonb_each(p_map) loop
      if v is null or v < 1 then
        delete from public.resources where day = p_day and topic = 'tg' || k;
        get diagnostics c = row_count; dropped := dropped + c;
      else
        update public.resources set topic = 'g' || v where day = p_day and topic = 'tg' || k;
        get diagnostics c = row_count; moved := moved + c;
      end if;
    end loop;

    /* أي مادة ملهاش مفتاح في الخريطة ترجع لرقمها زي ما كان */
    update public.resources set topic = substring(topic from 2)
     where day = p_day and topic ~ '^tg[0-9]+$';
  end if;

  return jsonb_build_object('ok', true, 'goals', n, 'moved', moved, 'deleted', dropped);
end $_$;


--
-- Name: admin_audit(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_audit(p_token uuid, p_limit integer DEFAULT 200) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  return jsonb_build_object('ok', true, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
      'at', a.at, 'tbl', a.tbl, 'op', a.op, 'pk', a.row_pk,
      'member', a.member_id, 'changed', a.changed,
      'old', a.old_row, 'new', a.new_row) order by a.at desc)
    from (select * from public.audit_log order by at desc limit greatest(1, least(coalesce(p_limit,200), 1000)) ) a
  ), '[]'::jsonb));
end $$;


--
-- Name: admin_delete_category(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_category(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_paths text[];
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select array_agg(r.path) into v_paths
    from public.resources r
    join public.subcategories s on s.id = r.subcategory_id
   where s.category_id = p_id and r.path is not null;
  delete from public.categories where id = p_id;
  if v_paths is not null then
    insert into public.upload_tickets (path, mode)
      select unnest(v_paths), 'del'
      on conflict (path) do update set mode = 'del', created_at = now();
  end if;
  return jsonb_build_object('ok', true, 'paths', coalesce(to_jsonb(v_paths), '[]'::jsonb));
end $$;


--
-- Name: admin_delete_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_member(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
                                                                                                                                                                                                                                               begin
                                                                                                                                                                                                                                                 if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
                                                                                                                                                                                                                                                   if exists (select 1 from public.members where id = p_id and is_admin) then
                                                                                                                                                                                                                                                       return jsonb_build_object('ok', false, 'error', 'is_admin');
                                                                                                                                                                                                                                                         end if;
                                                                                                                                                                                                                                                           delete from public.progress where member_id = p_id;
                                                                                                                                                                                                                                                             delete from public.members where id = p_id;
                                                                                                                                                                                                                                                               return jsonb_build_object('ok', true);
                                                                                                                                                                                                                                                               end $$;


--
-- Name: admin_delete_node(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_node(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_ids uuid[]; v_paths text[];
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;

  with recursive sub as (
    select id from public.resource_nodes where id = p_id
    union all
    select n.id from public.resource_nodes n join sub on n.parent_id = sub.id
  ) select array_agg(id) into v_ids from sub;

  select array_agg(path) into v_paths
    from public.resources where node_id = any(v_ids) and path is not null;

  delete from public.resource_nodes where id = p_id;

  if v_paths is not null then
    insert into public.upload_tickets (path, mode)
      select unnest(v_paths), 'del'
      on conflict (path) do update set mode = 'del', created_at = now();
  end if;
  return jsonb_build_object('ok', true, 'paths', coalesce(to_jsonb(v_paths), '[]'::jsonb));
end $$;


--
-- Name: admin_delete_platform(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_platform(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n text; c int := 0;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select p.name into n from public.platforms p where p.id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if lower(btrim(n)) = lower(btrim('عام')) then return jsonb_build_object('ok', false, 'error', 'reserved'); end if;

  select count(*) into c from public.resources r where lower(btrim(coalesce(r.category, 'عام'))) = lower(btrim(n));
  if c > 0 then
    return jsonb_build_object('ok', false, 'error', 'in_use', 'count', c, 'name', n);
  end if;

  delete from public.platforms where id = p_id;
  return jsonb_build_object('ok', true);
end $$;


--
-- Name: admin_delete_resource(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_resource(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_path text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from public.resources where id = p_id returning path into v_path;
  if v_path is not null then
    delete from public.upload_tickets where path = v_path;
    insert into public.upload_tickets (path, mode) values (v_path, 'del');
  end if;
  return jsonb_build_object('ok', true, 'path', v_path);
end $$;


--
-- Name: admin_delete_subcategory(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_subcategory(p_token uuid, p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_paths text[];
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select array_agg(path) into v_paths from public.resources where subcategory_id = p_id and path is not null;
  delete from public.subcategories where id = p_id;
  if v_paths is not null then
    insert into public.upload_tickets (path, mode)
      select unnest(v_paths), 'del'
      on conflict (path) do update set mode = 'del', created_at = now();
  end if;
  return jsonb_build_object('ok', true, 'paths', coalesce(to_jsonb(v_paths), '[]'::jsonb));
end $$;


--
-- Name: admin_export(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_export(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v jsonb;
  x jsonb;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;

  v := jsonb_build_object('ok', true, 'exported_at', now());

  v := v || jsonb_build_object('members', coalesce((
        select jsonb_agg(to_jsonb(m) - 'pin_hash' - 'token' order by m.created_at)
        from public.members m), '[]'::jsonb));

  v := v || jsonb_build_object('progress', coalesce((
        select jsonb_agg(to_jsonb(p) order by p.member_id, p.day)
        from public.progress p), '[]'::jsonb));

  v := v || jsonb_build_object('day_tasks', coalesce((
        select jsonb_agg(to_jsonb(t) order by t.day)
        from public.day_tasks t), '[]'::jsonb));

  v := v || jsonb_build_object('resources', coalesce((
        select jsonb_agg(to_jsonb(r) order by r.created_at)
        from public.resources r), '[]'::jsonb));

  if to_regclass('public.platforms') is not null then
    execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.platforms t' into x;
    v := v || jsonb_build_object('platforms', x);
  end if;

  if to_regclass('public.categories') is not null then
    execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.categories t' into x;
    v := v || jsonb_build_object('categories', x);
  end if;

  if to_regclass('public.subcategories') is not null then
    execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.subcategories t' into x;
    v := v || jsonb_build_object('subcategories', x);
  end if;

  return v;
end $$;


--
-- Name: admin_members(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_members(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
                                                                     begin
                                                                       if not public._is_admin(p_token) then return '[]'::jsonb; end if;
                                                                         return coalesce((
                                                                             select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'doneCount', done_count,
                                                                                                                     'createdAt', created_at, 'lastActive', last_active,
                                                                                                                                                             'needsPin', needs_pin, 'isAdmin', is_admin, 'disabled', disabled)
                                                                                                                                                                                  order by done_count desc, created_at asc)
                                                                                                                                                                                      from public.members
                                                                                                                                                                                        ), '[]'::jsonb);
                                                                                                                                                                                        end $$;


--
-- Name: admin_new_upload_path(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_new_upload_path(p_token uuid, p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare v_path text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from public.upload_tickets where created_at < now() - interval '1 day';
  v_path := gen_random_uuid()::text || '/' || public._safe_file_name(p_name);
  insert into public.upload_tickets (path, mode) values (v_path, 'up');
  return jsonb_build_object('ok', true, 'path', v_path);
end $$;


--
-- Name: admin_purge_audit(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_purge_audit(p_token uuid, p_days integer DEFAULT 90) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare n int;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from public.audit_log where at < now() - (greatest(coalesce(p_days,90), 7) || ' days')::interval;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'deleted', n);
end $$;


--
-- Name: admin_rename_member(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_rename_member(p_token uuid, p_id uuid, p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
                                                                                                                                                                                        declare nm text; nk text;
                                                                                                                                                                                        begin
                                                                                                                                                                                          if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
                                                                                                                                                                                            nm := btrim(coalesce(p_name, ''));
                                                                                                                                                                                              if length(nm) < 2 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
                                                                                                                                                                                                nk := public._mk(nm);
                                                                                                                                                                                                  if exists (select 1 from public.members where name_key = nk and id <> p_id) then
                                                                                                                                                                                                      return jsonb_build_object('ok', false, 'error', 'name_taken');
                                                                                                                                                                                                        end if;
                                                                                                                                                                                                          update public.members set name = nm, name_key = nk where id = p_id;
                                                                                                                                                                                                            return jsonb_build_object('ok', true);
                                                                                                                                                                                                            end $$;


--
-- Name: admin_reset_pin(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION public.admin_reset_pin(p_token uuid, p_member_id uuid, p_new_pin text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_pin text; m public.members;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_new_pin is null then
    v_pin := lpad((floor(random()*1000000))::int::text, 6, '0');
  else
    if p_new_pin !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'bad_pin'); end if;
    v_pin := p_new_pin;
  end if;
  -- تصفير الرقم السري بيقتل أي جلسة قديمة فورًا: توكن جديد وصلاحية منتهية.
  -- العضو بيدخل بالرقم الجديد، وlogin_member هي اللي بتدّيه جلسة سارية.
  update public.members
     set pin_hash = crypt(v_pin, gen_salt('bf')),
         needs_pin = false,
         pin_temp = true,
         token = gen_random_uuid(),
         token_expires_at = now(),
         failed_attempts = 0,
         locked_until = null
   where id = p_member_id
   returning * into m;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'pin', v_pin);
end $function$;


--
-- Name: admin_save_node(uuid, uuid, uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_node(p_token uuid, p_id uuid, p_parent_id uuid, p_name text, p_sort integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.resource_nodes; d int;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if length(btrim(coalesce(p_name, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;

  if p_parent_id is not null then
    if not exists (select 1 from public.resource_nodes where id = p_parent_id) then
      return jsonb_build_object('ok', false, 'error', 'bad_parent');
    end if;
    /* الأب ما يكونش هو نفسه ولا من نسله — وإلا الشجرة تلفّ على نفسها */
    if p_id is not null then
      if p_parent_id = p_id then return jsonb_build_object('ok', false, 'error', 'cycle'); end if;
      if exists (
        with recursive up as (
          select id, parent_id from public.resource_nodes where id = p_parent_id
          union all
          select n.id, n.parent_id from public.resource_nodes n join up on n.id = up.parent_id
           where up.parent_id is not null
        ) select 1 from up where id = p_id
      ) then return jsonb_build_object('ok', false, 'error', 'cycle'); end if;
    end if;
    d := public._node_depth(p_parent_id);
    if d >= 4 then return jsonb_build_object('ok', false, 'error', 'max_depth'); end if;
  end if;

  if p_id is null then
    insert into public.resource_nodes (parent_id, name, sort)
      values (p_parent_id, btrim(p_name), coalesce(p_sort, 0))
      returning * into r;
  else
    update public.resource_nodes
       set name = btrim(p_name),
           sort = coalesce(p_sort, sort),
           parent_id = coalesce(p_parent_id, parent_id)
     where id = p_id
     returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'depth', public._node_depth(r.id));
end $$;


--
-- Name: admin_save_resource(uuid, uuid, uuid, text, text, text, text, text, integer, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_resource(p_token uuid, p_id uuid, p_subcategory_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare r public.resources; k text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  k := coalesce(nullif(btrim(coalesce(p_kind,'')), ''), 'link');
  if k not in ('image','file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if k in ('image','file','audio') then
    if length(btrim(coalesce(p_path,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_file'); end if;
  elsif k = 'text' then
    if length(btrim(coalesce(p_body,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  else
    if length(btrim(coalesce(p_url,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  end if;

  if p_id is null then
    insert into public.resources (subcategory_id, kind, title, url, path, meta, body, day, topic, sort)
    values (p_subcategory_id, k, btrim(p_title),
            nullif(btrim(coalesce(p_url,'')), ''), nullif(btrim(coalesce(p_path,'')), ''),
            nullif(btrim(coalesce(p_meta,'')), ''),
            case when k = 'text' then btrim(p_body) else null end,
            p_day, nullif(btrim(coalesce(p_topic,'')), ''), coalesce(p_sort, 0))
    returning * into r;
  else
    update public.resources set
      subcategory_id = coalesce(p_subcategory_id, subcategory_id),
      kind  = k,
      title = btrim(p_title),
      url   = nullif(btrim(coalesce(p_url,'')), ''),
      path  = nullif(btrim(coalesce(p_path,'')), ''),
      meta  = nullif(btrim(coalesce(p_meta,'')), ''),
      body  = case when k = 'text' then btrim(p_body) else null end,
      day   = p_day,
      topic = nullif(btrim(coalesce(p_topic,'')), ''),
      sort  = coalesce(p_sort, sort)
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'path', r.path);
end $$;


--
-- Name: admin_save_resource_v2(uuid, uuid, uuid, text, text, text, text, text, integer, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_resource_v2(p_token uuid, p_id uuid, p_node_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.resources; k text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  k := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'link');
  if k not in ('image','file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if k in ('image','file','audio') then
    if length(btrim(coalesce(p_path, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_file'); end if;
  elsif k = 'text' then
    if length(btrim(coalesce(p_body, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  else
    if length(btrim(coalesce(p_url, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  end if;

  if p_id is null then
    insert into public.resources (node_id, kind, title, url, path, meta, body, day, topic, sort)
    values (p_node_id, k, btrim(p_title),
            nullif(btrim(coalesce(p_url, '')), ''), nullif(btrim(coalesce(p_path, '')), ''),
            nullif(btrim(coalesce(p_meta, '')), ''),
            case when k = 'text' then btrim(p_body) else null end,
            p_day, nullif(btrim(coalesce(p_topic, '')), ''), coalesce(p_sort, 0))
    returning * into r;
  else
    update public.resources set
      node_id = coalesce(p_node_id, node_id),
      kind  = k,
      title = btrim(p_title),
      url   = nullif(btrim(coalesce(p_url, '')), ''),
      path  = nullif(btrim(coalesce(p_path, '')), ''),
      meta  = nullif(btrim(coalesce(p_meta, '')), ''),
      body  = case when k = 'text' then btrim(p_body) else null end,
      day   = p_day,
      topic = nullif(btrim(coalesce(p_topic, '')), ''),
      sort  = coalesce(p_sort, sort)
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'path', r.path);
end $$;


--
-- Name: admin_save_resource_v3(uuid, uuid, text, text, text, text, text, text, integer, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_resource_v3(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.resources; k text; c text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  c := coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'عام');
  k := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'link');
  if k not in ('image','file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if k in ('image','file','audio') then
    if length(btrim(coalesce(p_path, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_file'); end if;
  elsif k = 'text' then
    if length(btrim(coalesce(p_body, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  else
    if length(btrim(coalesce(p_url, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  end if;

  if p_id is null then
    insert into public.resources (category, kind, title, url, path, meta, body, day, topic, sort)
    values (c, k, btrim(p_title),
            nullif(btrim(coalesce(p_url, '')), ''), nullif(btrim(coalesce(p_path, '')), ''),
            nullif(btrim(coalesce(p_meta, '')), ''),
            case when k = 'text' then btrim(p_body) else null end,
            p_day, nullif(btrim(coalesce(p_topic, '')), ''), coalesce(p_sort, 0))
    returning * into r;
  else
    update public.resources set
      category = c,
      kind  = k,
      title = btrim(p_title),
      url   = nullif(btrim(coalesce(p_url, '')), ''),
      path  = nullif(btrim(coalesce(p_path, '')), ''),
      meta  = nullif(btrim(coalesce(p_meta, '')), ''),
      body  = case when k = 'text' then btrim(p_body) else null end,
      day   = p_day,
      topic = nullif(btrim(coalesce(p_topic, '')), ''),
      sort  = coalesce(p_sort, sort)
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'path', r.path);
end $$;


--
-- Name: admin_save_resource_v4(uuid, uuid, text, text, text, text, text, text, integer, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_resource_v4(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.resources; k text; c text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  c := coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'عام');
  k := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'link');
  if k not in ('image','file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if k in ('image','file','audio') then
    if length(btrim(coalesce(p_path, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_file'); end if;
  elsif k = 'text' then
    if length(btrim(coalesce(p_body, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  else
    if length(btrim(coalesce(p_url, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  end if;

  if p_id is null then
    insert into public.resources (category, kind, title, url, path, meta, body, day, topic, sort)
    values (c, k, btrim(p_title),
            nullif(btrim(coalesce(p_url, '')), ''), nullif(btrim(coalesce(p_path, '')), ''),
            nullif(btrim(coalesce(p_meta, '')), ''),
            case when k = 'text' then btrim(p_body) else null end,
            p_day, nullif(btrim(coalesce(p_topic, '')), ''), 0)
    returning * into r;
  else
    update public.resources set
      category = c,
      kind  = k,
      title = btrim(p_title),
      url   = nullif(btrim(coalesce(p_url, '')), ''),
      path  = nullif(btrim(coalesce(p_path, '')), ''),
      meta  = nullif(btrim(coalesce(p_meta, '')), ''),
      body  = case when k = 'text' then btrim(p_body) else null end,
      day   = p_day,
      topic = nullif(btrim(coalesce(p_topic, '')), ''),
      sort  = 0
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'path', r.path);
end $$;


--
-- Name: admin_save_subcategory(uuid, uuid, uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_subcategory(p_token uuid, p_id uuid, p_category_id uuid, p_name text, p_sort integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare r public.subcategories;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if length(btrim(coalesce(p_name,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if p_id is null then
    if p_category_id is null then return jsonb_build_object('ok', false, 'error', 'bad_category'); end if;
    insert into public.subcategories (category_id, name, sort)
      values (p_category_id, btrim(p_name), coalesce(p_sort, 0)) returning * into r;
  else
    update public.subcategories
       set name = btrim(p_name), sort = coalesce(p_sort, 0),
           category_id = coalesce(p_category_id, category_id)
     where id = p_id returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id);
end $$;


--
-- Name: admin_save_task(uuid, integer, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_task(p_token uuid, p_day integer, p_main text, p_sides text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;
  insert into public.day_tasks (day, main, sides, updated_at)
  values (p_day, coalesce(p_main,''), coalesce(p_sides,'{}'), now())
  on conflict (day) do update set main = excluded.main, sides = excluded.sides, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;


--
-- Name: admin_save_task_v2(uuid, integer, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_task_v2(p_token uuid, p_day integer, p_goals text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare g text[];
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  select coalesce(array_agg(btrim(u.x) order by u.ord), '{}') into g
    from unnest(coalesce(p_goals, '{}')) with ordinality as u(x, ord)
   where btrim(coalesce(u.x, '')) <> '';

  insert into public.day_tasks (day, goals, updated_at)
  values (p_day, g, now())
  on conflict (day) do update set goals = excluded.goals, updated_at = now();

  -- الأعمدة القديمة بتتحدّث كمان للتوافق
  update public.day_tasks
     set main  = coalesce(g[1], ''),
         sides = coalesce(g[2:], '{}')
   where day = p_day;

  return jsonb_build_object('ok', true, 'count', coalesce(array_length(g, 1), 0));
end $$;


--
-- Name: admin_save_task_v3(uuid, integer, text[], jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_save_task_v3(p_token uuid, p_day integer, p_goals text[], p_sources jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  n int := coalesce(array_length(p_goals, 1), 0);
  s jsonb;
  miss int := 0;
  has_goals boolean;
  touch_sources boolean;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  /* بنكتب goal_sources بس لو الأدمن بعت مصادر حقيقية.
     null أو قايمة كلها null = «متلمسهاش»: الحفظ من اللوحة مش بيعرف المصادر،
     وكان بيبعت goals.map(()=>null) فالعمود كان بيتفضّى مع أول حفظ. */
  touch_sources := p_sources is not null
    and jsonb_typeof(p_sources) = 'array'
    and exists (select 1 from jsonb_array_elements(p_sources) e where e <> 'null'::jsonb);

  select coalesce(jsonb_agg(coalesce(p_sources -> (i - 1), 'null'::jsonb) order by i), '[]'::jsonb)
    into s
    from generate_series(1, n) i;

  if touch_sources then
    select count(*) into miss
      from generate_series(1, n) i
     where btrim(coalesce(p_goals[i], '')) <> ''
       and (
         coalesce(s -> (i - 1) ->> 'kind', '') = ''
         or (coalesce(s -> (i - 1) ->> 'url', '') = '' and coalesce(s -> (i - 1) ->> 'body', '') = '')
       );
  end if;

  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'day_tasks' and column_name = 'goals'
  ) into has_goals;

  insert into public.day_tasks (day, goal_sources, updated_at)
  values (p_day, case when touch_sources then s else '[]'::jsonb end, now())
  on conflict (day) do update
    set goal_sources = case when touch_sources then excluded.goal_sources else public.day_tasks.goal_sources end,
        updated_at = now();

  if has_goals then
    execute 'update public.day_tasks set goals = $1, updated_at = now() where day = $2'
      using coalesce(p_goals, '{}'), p_day;
  else
    update public.day_tasks
       set main = coalesce(p_goals[1], ''), sides = coalesce(p_goals[2:], '{}'), updated_at = now()
     where day = p_day;
  end if;

  return jsonb_build_object('ok', true, 'goals', n,
                            'sources', case when touch_sources then jsonb_array_length(s) else null end,
                            'missing', miss, 'sources_missing', miss > 0,
                            'sources_touched', touch_sources);
end $_$;


--
-- Name: admin_set_join_cap(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_join_cap(p_token uuid, p_per_hour integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_per_hour is null or p_per_hour < 1 or p_per_hour > 500 then
    return jsonb_build_object('ok', false, 'error', 'bad_value');
  end if;
  insert into public.app_config (key, value) values ('join_hourly_cap', to_jsonb(p_per_hour))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'cap', p_per_hour);
end $$;


--
-- Name: admin_set_join_code(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_join_code(p_token uuid, p_code text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_code is null or btrim(p_code) = '' then
    delete from public.app_config where key = 'join_code';   -- رجوع للتسجيل المفتوح
    return jsonb_build_object('ok', true, 'code', null);
  end if;
  insert into public.app_config (key, value) values ('join_code', to_jsonb(btrim(p_code)))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'code', btrim(p_code));
end $$;


--
-- Name: admin_set_member_disabled(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_member_disabled(p_token uuid, p_id uuid, p_disabled boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
                                                                                                                                                                                                            begin
                                                                                                                                                                                                              if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
                                                                                                                                                                                                                if p_disabled and exists (select 1 from public.members where id = p_id and is_admin) then
                                                                                                                                                                                                                    return jsonb_build_object('ok', false, 'error', 'is_admin');
                                                                                                                                                                                                                      end if;
                                                                                                                                                                                                                        update public.members set disabled = coalesce(p_disabled, false),
                                                                                                                                                                                                                                 failed_attempts = case when coalesce(p_disabled,false) then failed_attempts else 0 end,
                                                                                                                                                                                                                                          locked_until = case when coalesce(p_disabled,false) then locked_until else null end
                                                                                                                                                                                                                                             where id = p_id;
                                                                                                                                                                                                                                               return jsonb_build_object('ok', true);
                                                                                                                                                                                                                                               end $$;


--
-- Name: admin_tasks(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_tasks(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_admin(p_token) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(day::text, jsonb_build_object('main', main, 'sides', to_jsonb(sides), 'updatedAt', updated_at))
    from public.day_tasks
  ), '{}'::jsonb);
end $$;


--
-- Name: admin_tasks_v2(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_tasks_v2(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_admin(p_token) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(day::text, jsonb_build_object('goals', to_jsonb(coalesce(goals, '{}')), 'updatedAt', updated_at))
    from public.day_tasks
  ), '{}'::jsonb);
end $$;


--
-- Name: admin_tasks_v3(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION public.admin_tasks_v3(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  if not public._is_admin(p_token) then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(day::text, jsonb_build_object(
             'goals', case
                        when jsonb_typeof(to_jsonb(t) -> 'goals') = 'array' then to_jsonb(t) -> 'goals'
                        else jsonb_build_array(t.main) || to_jsonb(t.sides)
                      end,
             -- goal_sources لازم يرجّع مصفوفة دايمًا: لو العمود اتخزن {} أو null
             -- الكلاينت كان بيعمل .slice() على أوبجكت ويرمي استثناء، فالواجهة
             -- كانت بتفضل على أهداف اليوم اللي قبلها (باج يوم ٣٠)
             'sources', case
                          when jsonb_typeof(to_jsonb(t) -> 'goal_sources') = 'array' then to_jsonb(t) -> 'goal_sources'
                          else '[]'::jsonb
                        end,
             'updatedAt', updated_at))
    from public.day_tasks t
  ), '{}'::jsonb);
end $function$;


--
-- Name: admin_unlock_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_unlock_member(p_token uuid, p_member_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update public.members
     set failed_attempts = 0, locked_until = null
   where id = p_member_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;


--
-- Name: get_day(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_day(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare m public.members; p public.progress;
begin
  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;
  select * into p from public.progress where member_id = m.id and day = p_day;
  if not found then return jsonb_build_object('main', 'todo', 'sides', '[]'::jsonb); end if;
  return jsonb_build_object('main', p.main_state, 'sides', to_jsonb(p.side_states));
end $$;


--
-- Name: get_day_v2(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_day_v2(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare m public.members; p public.progress;
begin
  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;
  select * into p from public.progress where member_id = m.id and day = p_day;
  if not found then return jsonb_build_object('states', '[]'::jsonb); end if;
  return jsonb_build_object('states', to_jsonb(coalesce(p.goal_states, '{}')));
end $$;


--
-- Name: get_days_v2(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_days_v2(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  m   public.members;
  pr  public.progress;
  t   public.day_tasks;
  d   int;
  gc  int;     -- عدد أهداف اليوم
  st  jsonb;   -- حالات العضو في اليوم (goal_states)
  lg  jsonb;   -- نفس الحالات من الأعمدة القديمة
  res jsonb := '{}'::jsonb;
begin
  -- حماية: لو العمود مش موجود الدالة توقف بدل ما ترجّع كل يوم «نصّه»
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'progress'
                    and column_name = 'goal_states') then
    raise exception 'progress.goal_states مش موجود — شغّل upgrade-v3 الأول';
  end if;

  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;

  for d in 1..30 loop
    -- عدد أهداف اليوم: من عمود goals لو موجود، وإلا main + sides
    gc := 0;
    select * into t from public.day_tasks where day = d;
    if found then
      if to_jsonb(t) ? 'goals' then
        gc := jsonb_array_length(coalesce(to_jsonb(t) -> 'goals', '[]'::jsonb));
      else
        gc := (case when btrim(coalesce(t.main, '')) <> '' then 1 else 0 end)
              + coalesce((select count(*) from unnest(coalesce(t.sides, '{}'::text[])) s
                           where btrim(s) <> ''), 0);
      end if;
    end if;

    select * into pr from public.progress where member_id = m.id and day = d;

    -- مفيش صف خالص = اليوم ما اتلمسش
    if not found then
      res := res || jsonb_build_object(d::text,
               jsonb_build_object('states', '[]'::jsonb, 'status', 'untouched'));
      continue;
    end if;

    st := to_jsonb(pr) -> 'goal_states';

    -- مفيش حالة حقيقية في العمود الجديد: بنجرب الشكل القديم (main_state + side_states).
    -- «todo» و الفاضي مش حالة، فلو مفيش حاجة حقيقية اليوم بيبقى ما اتلمسش.
    if st is null or jsonb_array_length(st) = 0
       or not exists (select 1 from jsonb_array_elements_text(st) x where x <> 'todo' and x <> '') then
      lg := jsonb_build_array(coalesce(pr.main_state, 'todo'))
            || to_jsonb(coalesce(pr.side_states, '{}'::text[]));
      if exists (select 1 from jsonb_array_elements_text(lg) x where x <> 'todo' and x <> '') then
        st := lg;
      else
        st := '[]'::jsonb;
      end if;
    end if;

    -- صف موجود من غير أي حالة = اليوم ما اتلمسش
    if jsonb_array_length(st) = 0 then
      res := res || jsonb_build_object(d::text,
               jsonb_build_object('states', '[]'::jsonb, 'status', 'untouched'));
      continue;
    end if;

    -- الحالات الناقصة (أهداف اتضافت بعد ما اليوم اتسجل) بتتحسب «لسه»، مش «خلص»
    if gc > jsonb_array_length(st) then
      st := st || coalesce((select jsonb_agg('todo'::text)
                             from generate_series(1, gc - jsonb_array_length(st))), '[]'::jsonb);
    end if;

    res := res || jsonb_build_object(d::text, jsonb_build_object(
      'states', st,
      'status', case
        when exists (select 1 from jsonb_array_elements_text(st) x where x <> 'done') then 'partial'
        else 'complete'
      end));
  end loop;

  return res;
end $$;


--
-- Name: get_task(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_task(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare t public.day_tasks;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into t from public.day_tasks where day = p_day;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('main', t.main, 'sides', to_jsonb(t.sides));
end $$;


--
-- Name: get_task_v2(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_task_v2(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare t public.day_tasks;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into t from public.day_tasks where day = p_day;
  if not found then return '{}'::jsonb; end if;
  return jsonb_build_object('goals', to_jsonb(coalesce(t.goals, '{}')));
end $$;


--
-- Name: get_task_v3(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_task_v3(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare t public.day_tasks; g jsonb; s jsonb;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into t from public.day_tasks where day = p_day;
  if not found then return '{}'::jsonb; end if;

  /* الأهداف: عمود goals لو موجود، وإلا العمودين القديمين main + sides */
  g := to_jsonb(t) -> 'goals';
  if g is null or jsonb_typeof(g) <> 'array' then
    g := jsonb_build_array(t.main) || to_jsonb(t.sides);
  end if;
  s := coalesce(to_jsonb(t) -> 'goal_sources', '[]'::jsonb);

  return jsonb_build_object('goals', g, 'sources', s);
end $$;


--
-- Name: group_progress(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.group_progress(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'doneCount', done_count,
                                        'createdAt', created_at, 'lastActive', last_active)
                     order by done_count desc, created_at asc)
    from public.members
    where not coalesce(disabled, false)
  ), '[]'::jsonb);
end $$;


--
-- Name: join_member(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.join_member(p_name text, p_pin text, p_code text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $_$
declare
  k text;
  m public.members;
  v_name text := btrim(coalesce(p_name, ''));
  v_code text;
  v_cap int;
  v_recent int;
begin
  -- (١) كود الدعوة — بيتقرأ من app_config تحت المفتاح join_code
  select nullif(btrim(coalesce((value #>> '{}'), '')), '') into v_code
    from public.app_config where key = 'join_code';
  if v_code is not null and btrim(coalesce(p_code, '')) <> v_code then
    return jsonb_build_object('ok', false, 'error', 'bad_code');
  end if;

  -- (٣) طول الاسم
  if char_length(v_name) < 2 or char_length(v_name) > 24 then
    return jsonb_build_object('ok', false, 'error', 'bad_name');
  end if;
  if p_pin !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'bad_pin'); end if;

  -- (٢) حد التسجيل في الساعة — افتراضي ٢٠، وتقدر تغيّره من app_config
  select coalesce((select (value #>> '{}')::int from public.app_config where key = 'join_hourly_cap'), 20)
    into v_cap;
  select count(*) into v_recent from public.members where created_at > now() - interval '1 hour';
  if v_recent >= coalesce(v_cap, 20) then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  k := public._mk(v_name);
  if exists (select 1 from public.members where name_key = k) then
    return jsonb_build_object('ok', false, 'error', 'name_taken');
  end if;

  insert into public.members (name, name_key, pin_hash, last_active, is_admin)
  values (v_name, k, crypt(p_pin, gen_salt('bf')), now(),
          not exists (select 1 from public.members))          -- أول عضو = أدمن
  returning * into m;

  return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token, 'isAdmin', m.is_admin);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'name_taken');
end $_$;


--
-- Name: list_library(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_library(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(cat order by (cat->>'sort')::int, cat->>'name')
    from (
      select jsonb_build_object(
        'id', c.id, 'name', c.name, 'sort', c.sort,
        'subs', coalesce((
          select jsonb_agg(sub order by (sub->>'sort')::int, sub->>'name')
          from (
            select jsonb_build_object(
              'id', s.id, 'name', s.name, 'sort', s.sort,
              'items', coalesce((
                select jsonb_agg(jsonb_build_object(
                         'id', r.id, 'kind', r.kind, 'title', r.title, 'meta', r.meta,
                         'url', r.url, 'path', r.path, 'body', r.body, 'day', r.day,
                         'topic', r.topic, 'sort', r.sort, 'createdAt', r.created_at)
                       order by r.sort, r.created_at)
                from public.resources r where r.subcategory_id = s.id
              ), '[]'::jsonb)
            ) as sub
            from public.subcategories s where s.category_id = c.id
          ) t
        ), '[]'::jsonb)
      ) as cat
      from public.categories c
    ) cc
  ), '[]'::jsonb);
end $$;


--
-- Name: list_library_v2(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_library_v2(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public._node_json(n.id) order by n.sort, n.name)
    from public.resource_nodes n where n.parent_id is null
  ), '[]'::jsonb);
end $$;


--
-- Name: list_library_v3(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_library_v3(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'category', coalesce(r.category, 'عام'),
             'kind', r.kind, 'title', r.title, 'meta', r.meta,
             'url', r.url, 'path', r.path, 'body', r.body,
             'day', r.day, 'topic', r.topic, 'sort', 0, 'createdAt', r.created_at)
           order by coalesce(r.category, 'عام'), r.created_at, r.id)
    from public.resources r
  ), '[]'::jsonb);
end $$;


--
-- Name: list_platforms(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_platforms(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.created_at, p.id)
    from public.platforms p
  ), '[]'::jsonb);
end $$;


--
-- Name: list_resources(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_resources(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'meta', meta, 'url', url) order by sort, created_at)
    from public.resources
  ), '[]'::jsonb);
end $$;


--
-- Name: login_member(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION public.login_member(p_name text, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  m public.members;
  v_ip text := coalesce(public._client_ip(), 'unknown');
  v_key text := public._mk(p_name);
  v_fails int := 0;
  v_last timestamptz;
  v_wait int;
  v_all_fails int := 0;
begin
  select * into m from public.members where name_key = v_key;

  -- مش موجود: نفس الرد بالظبط زي الـPIN الغلط (مافيش تعداد أسماء)،
  -- وبنعدّ المحاولة برضه عشان تخمين الأسماء نفسه يتقيّد.
  if not found then
    insert into public.login_attempts (ip, name_key) values (v_ip, v_key);
    return jsonb_build_object('ok', false, 'error', 'bad_login');
  end if;

  -- قفل قصير ومحدود (٥ دقايق كحد أقصى) ومحدش يقدر يوصله بمحاولات قليلة
  if m.locked_until is not null and m.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'retry_after', ceil(extract(epoch from (m.locked_until - now())))::int);
  end if;

  if m.disabled then
    return jsonb_build_object('ok', false, 'error', 'disabled');
  end if;

  -- ١) تقييد لكل (جهاز + اسم): محاولات الجهاز ده على الاسم ده بس.
  --    عضو تاني بيدخل من نفس الشبكة مش بيتأثر، وصاحب الحساب مش بيتقفل بسبب حد تاني.
  select count(*), max(at) into v_fails, v_last
    from public.login_attempts
   where ip = v_ip and name_key = v_key and at > now() - interval '15 minutes';

  if v_fails >= 3 and v_last is not null then
    v_wait := least(120, power(2, v_fails - 2)::int);   -- ٣ → ٢ث، ٤ → ٤ث، ٥ → ٨ث … لحد ١٢٠ث
    if now() - v_last < make_interval(secs => v_wait) then
      return jsonb_build_object('ok', false, 'error', 'rate_limited',
        'retry_after', ceil(extract(epoch from (make_interval(secs => v_wait) - (now() - v_last))))::int);
    end if;
  end if;

  -- ٢) حماية من التخمين الموزّع: عدّاد لكل الأجهزة على نفس الاسم،
  --    ولو وصل ٣٠ فشل في ربع ساعة، قفل ٥ دقايق بس (الأدمن بيفكّه زي ما هو).
  select count(*) into v_all_fails
    from public.login_attempts
   where name_key = v_key and at > now() - interval '15 minutes';
  if v_all_fails >= 30 then
    update public.members set locked_until = now() + interval '5 minutes' where id = m.id;
    return jsonb_build_object('ok', false, 'error', 'locked', 'retry_after', 300);
  end if;

  -- أول دخول بعد تصفير الأدمن: العضو بيحط رقمه بنفسه
  if m.needs_pin then
    if p_pin !~ '^[0-9]{6}$' then
      insert into public.login_attempts (ip, name_key) values (v_ip, v_key);
      return jsonb_build_object('ok', false, 'error', 'bad_login');
    end if;
    update public.members
       set pin_hash = crypt(p_pin, gen_salt('bf')),
           needs_pin = false,
           token = gen_random_uuid(),
           token_expires_at = now() + interval '90 days',
           failed_attempts = 0,
           locked_until = null,
           last_active = now()
     where id = m.id
     returning * into m;
    delete from public.login_attempts where ip = v_ip and name_key = v_key;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token,
                              'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  if m.pin_hash = crypt(p_pin, m.pin_hash) then
    -- جلسة جديدة كل دخول ناجح: توكن جديد وصلاحية ٩٠ يوم من دلوقتي.
    -- من غير ده، admin_revoke_session (اللي بتحط token_expires_at = now())
    -- كانت بتسيب العضو بتوكن منتهي للأبد → me() بترجّع {} → gate.js بيرجّعه للدخول في لوب.
    update public.members
       set token = gen_random_uuid(),
           token_expires_at = now() + interval '90 days',
           last_active = now(), failed_attempts = 0, locked_until = null
     where id = m.id
     returning * into m;
    -- دخول صحيح = المحاولات الفاشلة بتتصفّر فورًا للجهاز ده
    delete from public.login_attempts where ip = v_ip and name_key = v_key;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token,
                              'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  -- محاولة فاشلة: نسجّلها بالجهاز والاسم، ونزوّد العدّاد القديم للمعلومة بس
  insert into public.login_attempts (ip, name_key) values (v_ip, v_key);
  update public.members
     set failed_attempts = m.failed_attempts + 1
   where id = m.id;

  return jsonb_build_object('ok', false, 'error', 'bad_login');
end $function$;



--
-- Name: progress_page_v2(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.progress_page_v2(p_token uuid, p_day integer DEFAULT NULL::integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  m public.members;
  d jsonb;
  k text;
  done int := 0;
  dd int;
begin
  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into m from public.members where token = p_token;
  if not found then return '{}'::jsonb; end if;

  /* نداء واحد للأيام، والعدّاد بيتحسب من نفس النتيجة */
  d := public.get_days_v2(p_token);
  if d is not null and jsonb_typeof(d) = 'object' then
    for k in select jsonb_object_keys(d) loop
      if (d -> k ->> 'status') = 'complete' then done := done + 1; end if;
    end loop;
  end if;

  dd := coalesce(p_day, m.done_count + 1);
  if dd < 1 then dd := 1; end if;
  if dd > 30 then dd := 30; end if;

  return jsonb_build_object(
    'me', jsonb_build_object('id', m.id, 'name', m.name, 'doneCount', m.done_count,
                             'createdAt', m.created_at, 'lastActive', m.last_active,
                             'isAdmin', m.is_admin),
    'days', coalesce(d, '{}'::jsonb),
    'totals', jsonb_build_object('ok', true, 'daysDone', done, 'daysTotal', 30),
    'day', dd,
    'task', public.get_task_v3(p_token, dd)
  );
end $$;


--
-- Name: progress_totals_v2(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.progress_totals_v2(p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  d      jsonb;
    k      text;
      done   int := 0;
        total  int := 30;
        begin
          if not public._is_member(p_token) then
              return jsonb_build_object('ok', false, 'error', 'no_session');
                end if;

                  /* حالات الأيام بتيجي من get_days_v2 — نفس المصدر اللي الصفحة بتقرا منه،
                       فمفيش حسابين مختلفين لنفس الحاجة. اليوم اللي كل أهدافه «خلصته» = complete. */
                         d := public.get_days_v2(p_token);

                           if d is not null and jsonb_typeof(d) = 'object' then
                               for k in select jsonb_object_keys(d) loop
                                     if (d -> k ->> 'status') = 'complete' then
                                             done := done + 1;
                                                   end if;
                                                       end loop;
                                                         end if;

                                                           return jsonb_build_object('ok', true, 'daysDone', done, 'daysTotal', total);
                                                           end $$;


--
-- Name: FUNCTION progress_totals_v2(p_token uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.progress_totals_v2(p_token uuid) IS 'التقدم بالأيام: عدد الأيام اللي كل أهدافها done، من 30. بيرجع {daysDone, daysTotal}.';


--
-- Name: progress_totals_v2(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.progress_totals_v2(p_token uuid, p_days jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare
  d jsonb;
  k text;
  done int := 0;
  total int := 30;
begin
  if not public._is_member(p_token) then
    return jsonb_build_object('ok', false, 'error', 'no_session');
  end if;

  d := coalesce(p_days, public.get_days_v2(p_token));

  if d is not null and jsonb_typeof(d) = 'object' then
    for k in select jsonb_object_keys(d) loop
      if (d -> k ->> 'status') = 'complete' then done := done + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'daysDone', done, 'daysTotal', total);
end $$;


--
-- Name: reset_day_v2(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reset_day_v2(p_token uuid, p_day integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare m public.members; n int := 0; c int := 0;
begin
  select * into m from public.members where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_session'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  update public.progress
     set goal_states = '{}', main_state = 'todo', side_states = '{}', updated_at = now()
   where member_id = m.id and day = p_day;
  get diagnostics n = row_count;

  update public.members
     set done_count = public._done_prefix(m.id), last_active = now()
   where id = m.id
   returning done_count into c;

  return jsonb_build_object('ok', true, 'day', p_day, 'cleared', n, 'doneCount', c);
end $$;


--
-- Name: resource_delete_allowed(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resource_delete_allowed(p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.upload_tickets
                  where path = p_name and mode = 'del'
                    and created_at > now() - interval '2 hours');
$$;


--
-- Name: resource_nodes_depth_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resource_nodes_depth_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if new.parent_id is null then return new; end if;
  if public._node_depth(new.parent_id) >= 4 then
    raise exception 'max_depth_reached';
  end if;
  return new;
end $$;


--
-- Name: resource_upload_allowed(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resource_upload_allowed(p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.upload_tickets
                  where path = p_name and mode = 'up'
                    and created_at > now() - interval '2 hours');
$$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: save_day(uuid, integer, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_day(p_token uuid, p_day integer, p_main text, p_sides text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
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


--
-- Name: save_day_v2(uuid, integer, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_day_v2(p_token uuid, p_day integer, p_states text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
declare m public.members; t public.day_tasks; i int; n int; complete boolean := false;
begin
  select * into m from public.members where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_session'); end if;
  if p_day < 1 or p_day > 30 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  insert into public.progress (member_id, day, goal_states, updated_at)
  values (m.id, p_day, coalesce(p_states, '{}'), now())
  on conflict (member_id, day) do update
    set goal_states = excluded.goal_states, updated_at = now();

  -- بنحدّث الأعمدة القديمة كمان، عشان أي نسخة قديمة من الموقع تفضل شغالة
  update public.progress
     set main_state  = coalesce(p_states[1], 'todo'),
         side_states = coalesce(p_states[2:], '{}')
   where member_id = m.id and day = p_day;

  select * into t from public.day_tasks where day = p_day;
  if found then
    n := coalesce(array_length(t.goals, 1), 0);
    complete := n > 0;
    for i in 1..n loop
      if btrim(coalesce(t.goals[i], '')) <> '' then
        if coalesce(p_states[i], 'todo') <> 'done' then complete := false; end if;
      end if;
    end loop;
  end if;

  update public.members
     set done_count = public._done_prefix(m.id), last_active = now()
   where id = m.id
   returning * into m;

  return jsonb_build_object('ok', true, 'completed', complete, 'doneCount', m.done_count);
end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: app_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_config (
    key text NOT NULL,
    value jsonb NOT NULL
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    tbl text NOT NULL,
    op text NOT NULL,
    row_pk text,
    member_id uuid,
    changed text[],
    old_row jsonb,
    new_row jsonb,
    CONSTRAINT audit_log_op_check CHECK ((op = ANY (ARRAY['INSERT'::text, 'UPDATE'::text, 'DELETE'::text])))
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: day_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.day_tasks (
    day integer NOT NULL,
    main text DEFAULT ''::text NOT NULL,
    sides text[] DEFAULT '{}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    goals text[],
    goal_sources jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT day_tasks_day_check CHECK (((day >= 1) AND (day <= 30)))
);


--
-- Name: members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_key text NOT NULL,
    pin_hash text NOT NULL,
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_active timestamp with time zone,
    done_count integer DEFAULT 0 NOT NULL,
    needs_pin boolean DEFAULT false NOT NULL,
    failed_attempts integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    is_admin boolean DEFAULT false NOT NULL,
    disabled boolean DEFAULT false NOT NULL,
    pin_temp boolean DEFAULT false NOT NULL,
    CONSTRAINT members_done_count_check CHECK (((done_count >= 0) AND (done_count <= 30))),
    token_expires_at timestamp with time zone DEFAULT (now() + '90 days'::interval),
    welcome_seen boolean DEFAULT false NOT NULL
);


--
-- Name: platforms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platforms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.progress (
    member_id uuid NOT NULL,
    day integer NOT NULL,
    main_state text DEFAULT 'todo'::text NOT NULL,
    side_states text[] DEFAULT '{}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    goal_states text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT progress_day_check CHECK (((day >= 1) AND (day <= 30))),
    CONSTRAINT progress_main_state_check CHECK ((main_state = ANY (ARRAY['todo'::text, 'doing'::text, 'done'::text])))
);


--
-- Name: resource_nodes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_nodes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_id uuid,
    name text NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    meta text,
    url text,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    body text,
    day integer,
    topic text,
    path text,
    subcategory_id uuid,
    node_id uuid,
    category text DEFAULT 'عام'::text,
    CONSTRAINT resources_day_range CHECK (((day IS NULL) OR ((day >= 1) AND (day <= 30)))),
    CONSTRAINT resources_kind_check CHECK ((kind = ANY (ARRAY['image'::text, 'file'::text, 'audio'::text, 'video'::text, 'link'::text, 'text'::text]))),
    start_sec integer,
    end_sec integer
);


--
-- Name: subcategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subcategories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    name text NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: upload_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.upload_tickets (
    path text NOT NULL,
    mode text DEFAULT 'up'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT upload_tickets_mode_check CHECK ((mode = ANY (ARRAY['up'::text, 'del'::text])))
);


--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Name: app_config app_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_config
    ADD CONSTRAINT app_config_pkey PRIMARY KEY (key);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: day_tasks day_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.day_tasks
    ADD CONSTRAINT day_tasks_pkey PRIMARY KEY (day);


--
-- Name: members members_name_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.members
    ADD CONSTRAINT members_name_key_key UNIQUE (name_key);


--
-- Name: members members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.members
    ADD CONSTRAINT members_pkey PRIMARY KEY (id);


--
-- Name: members members_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.members
    ADD CONSTRAINT members_token_key UNIQUE (token);


--
-- Name: platforms platforms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platforms
    ADD CONSTRAINT platforms_pkey PRIMARY KEY (id);


--
-- Name: progress progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress
    ADD CONSTRAINT progress_pkey PRIMARY KEY (member_id, day);


--
-- Name: resource_nodes resource_nodes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_nodes
    ADD CONSTRAINT resource_nodes_pkey PRIMARY KEY (id);


--
-- Name: resources resources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_pkey PRIMARY KEY (id);


--
-- Name: subcategories subcategories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategories
    ADD CONSTRAINT subcategories_pkey PRIMARY KEY (id);


--
-- Name: upload_tickets upload_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.upload_tickets
    ADD CONSTRAINT upload_tickets_pkey PRIMARY KEY (path);


--
-- Name: audit_log_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_at_idx ON public.audit_log USING btree (at DESC);


--
-- Name: audit_log_member_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_member_idx ON public.audit_log USING btree (member_id, at DESC);


--
-- Name: audit_log_tbl_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_tbl_idx ON public.audit_log USING btree (tbl, at DESC);


--
-- Name: platforms_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX platforms_name_key ON public.platforms USING btree (lower(btrim(name)));


--
-- Name: progress_member_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX progress_member_idx ON public.progress USING btree (member_id);


--
-- Name: resource_nodes_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX resource_nodes_parent_idx ON public.resource_nodes USING btree (parent_id);


--
-- Name: resources_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX resources_category_idx ON public.resources USING btree (category);


--
-- Name: resources_node_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX resources_node_idx ON public.resources USING btree (node_id);


--
-- Name: resources_sub_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX resources_sub_idx ON public.resources USING btree (subcategory_id);


--
-- Name: subcategories_cat_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subcategories_cat_idx ON public.subcategories USING btree (category_id);


--
-- Name: day_tasks audit_day_tasks; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_day_tasks AFTER INSERT OR DELETE OR UPDATE ON public.day_tasks FOR EACH ROW EXECUTE FUNCTION public._audit_row();


--
-- Name: members audit_members; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_members AFTER INSERT OR DELETE OR UPDATE ON public.members FOR EACH ROW EXECUTE FUNCTION public._audit_row();


--
-- Name: platforms audit_platforms; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_platforms AFTER INSERT OR DELETE OR UPDATE ON public.platforms FOR EACH ROW EXECUTE FUNCTION public._audit_row();


--
-- Name: progress audit_progress; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_progress AFTER INSERT OR DELETE OR UPDATE ON public.progress FOR EACH ROW EXECUTE FUNCTION public._audit_row();


--
-- Name: resources audit_resources; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_resources AFTER INSERT OR DELETE OR UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public._audit_row();


--
-- Name: resource_nodes resource_nodes_depth; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER resource_nodes_depth BEFORE INSERT OR UPDATE OF parent_id ON public.resource_nodes FOR EACH ROW EXECUTE FUNCTION public.resource_nodes_depth_guard();


--
-- Name: progress progress_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress
    ADD CONSTRAINT progress_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.members(id) ON DELETE CASCADE;


--
-- Name: resource_nodes resource_nodes_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_nodes
    ADD CONSTRAINT resource_nodes_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.resource_nodes(id) ON DELETE CASCADE;


--
-- Name: resources resources_node_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_node_id_fkey FOREIGN KEY (node_id) REFERENCES public.resource_nodes(id) ON DELETE CASCADE;


--
-- Name: resources resources_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.subcategories(id) ON DELETE CASCADE;


--
-- Name: subcategories subcategories_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subcategories
    ADD CONSTRAINT subcategories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: app_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: day_tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.day_tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

--
-- Name: platforms; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platforms ENABLE ROW LEVEL SECURITY;

--
-- Name: progress; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.progress ENABLE ROW LEVEL SECURITY;

--
-- Name: resource_nodes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.resource_nodes ENABLE ROW LEVEL SECURITY;

--
-- Name: resources; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;

--
-- Name: subcategories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subcategories ENABLE ROW LEVEL SECURITY;

--
-- Name: upload_tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.upload_tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION _audit_row(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._audit_row() FROM PUBLIC;


--
-- Name: FUNCTION _is_admin(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_admin(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION _is_member(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_member(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION _mk(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._mk(p text) FROM PUBLIC;


--
-- Name: FUNCTION _node_depth(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._node_depth(p_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION _node_json(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._node_json(p_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION _safe_file_name(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._safe_file_name(p_name text) FROM PUBLIC;


--
-- Name: FUNCTION admin_add_platform(p_token uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_add_platform(p_token uuid, p_name text) TO anon;
GRANT ALL ON FUNCTION public.admin_add_platform(p_token uuid, p_name text) TO authenticated;


--
-- Name: FUNCTION admin_apply_day_plan(p_token uuid, p_day integer, p_goals text[], p_map jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_apply_day_plan(p_token uuid, p_day integer, p_goals text[], p_map jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_apply_day_plan(p_token uuid, p_day integer, p_goals text[], p_map jsonb) TO anon;
GRANT ALL ON FUNCTION public.admin_apply_day_plan(p_token uuid, p_day integer, p_goals text[], p_map jsonb) TO authenticated;


--
-- Name: FUNCTION admin_audit(p_token uuid, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_audit(p_token uuid, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_audit(p_token uuid, p_limit integer) TO anon;
GRANT ALL ON FUNCTION public.admin_audit(p_token uuid, p_limit integer) TO authenticated;


--
-- Name: FUNCTION admin_delete_category(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_delete_category(p_token uuid, p_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION admin_delete_member(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_delete_member(p_token uuid, p_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_delete_member(p_token uuid, p_id uuid) TO authenticated;


--
-- Name: FUNCTION admin_delete_node(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_delete_node(p_token uuid, p_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_delete_node(p_token uuid, p_id uuid) TO authenticated;


--
-- Name: FUNCTION admin_delete_platform(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_delete_platform(p_token uuid, p_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_delete_platform(p_token uuid, p_id uuid) TO authenticated;


--
-- Name: FUNCTION admin_delete_resource(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_delete_resource(p_token uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_delete_resource(p_token uuid, p_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_delete_resource(p_token uuid, p_id uuid) TO authenticated;


--
-- Name: FUNCTION admin_delete_subcategory(p_token uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_delete_subcategory(p_token uuid, p_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION admin_export(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_export(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_export(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_export(p_token uuid) TO authenticated;


--
-- Name: FUNCTION admin_members(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_members(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_members(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_members(p_token uuid) TO authenticated;


--
-- Name: FUNCTION admin_new_upload_path(p_token uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_new_upload_path(p_token uuid, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_new_upload_path(p_token uuid, p_name text) TO anon;
GRANT ALL ON FUNCTION public.admin_new_upload_path(p_token uuid, p_name text) TO authenticated;


--
-- Name: FUNCTION admin_purge_audit(p_token uuid, p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_purge_audit(p_token uuid, p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_purge_audit(p_token uuid, p_days integer) TO anon;
GRANT ALL ON FUNCTION public.admin_purge_audit(p_token uuid, p_days integer) TO authenticated;


--
-- Name: FUNCTION admin_rename_member(p_token uuid, p_id uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_rename_member(p_token uuid, p_id uuid, p_name text) TO anon;
GRANT ALL ON FUNCTION public.admin_rename_member(p_token uuid, p_id uuid, p_name text) TO authenticated;


--
-- Name: FUNCTION admin_reset_pin(p_token uuid, p_member_id uuid, p_new_pin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_reset_pin(p_token uuid, p_member_id uuid, p_new_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_reset_pin(p_token uuid, p_member_id uuid, p_new_pin text) TO anon;
GRANT ALL ON FUNCTION public.admin_reset_pin(p_token uuid, p_member_id uuid, p_new_pin text) TO authenticated;


--
-- Name: FUNCTION admin_save_category(p_token uuid, p_id uuid, p_name text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_category(p_token uuid, p_id uuid, p_name text, p_sort integer) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_node(p_token uuid, p_id uuid, p_parent_id uuid, p_name text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_save_node(p_token uuid, p_id uuid, p_parent_id uuid, p_name text, p_sort integer) TO anon;
GRANT ALL ON FUNCTION public.admin_save_node(p_token uuid, p_id uuid, p_parent_id uuid, p_name text, p_sort integer) TO authenticated;


--
-- Name: FUNCTION admin_save_resource(p_token uuid, p_id uuid, p_subcategory_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_resource(p_token uuid, p_id uuid, p_subcategory_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_resource_v2(p_token uuid, p_id uuid, p_node_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_resource_v2(p_token uuid, p_id uuid, p_node_id uuid, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_resource_v3(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_save_resource_v3(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) TO anon;
GRANT ALL ON FUNCTION public.admin_save_resource_v3(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_sort integer) TO authenticated;


--
-- Name: FUNCTION admin_save_resource_v4(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_save_resource_v4(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text) TO anon;
GRANT ALL ON FUNCTION public.admin_save_resource_v4(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text) TO authenticated;


--
-- Name: FUNCTION admin_save_subcategory(p_token uuid, p_id uuid, p_category_id uuid, p_name text, p_sort integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_subcategory(p_token uuid, p_id uuid, p_category_id uuid, p_name text, p_sort integer) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_task(p_token uuid, p_day integer, p_main text, p_sides text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_task(p_token uuid, p_day integer, p_main text, p_sides text[]) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_task_v2(p_token uuid, p_day integer, p_goals text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_save_task_v2(p_token uuid, p_day integer, p_goals text[]) FROM PUBLIC;


--
-- Name: FUNCTION admin_save_task_v3(p_token uuid, p_day integer, p_goals text[], p_sources jsonb); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_save_task_v3(p_token uuid, p_day integer, p_goals text[], p_sources jsonb) TO anon;
GRANT ALL ON FUNCTION public.admin_save_task_v3(p_token uuid, p_day integer, p_goals text[], p_sources jsonb) TO authenticated;


--
-- Name: FUNCTION admin_set_join_cap(p_token uuid, p_per_hour integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_join_cap(p_token uuid, p_per_hour integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_join_cap(p_token uuid, p_per_hour integer) TO anon;
GRANT ALL ON FUNCTION public.admin_set_join_cap(p_token uuid, p_per_hour integer) TO authenticated;


--
-- Name: FUNCTION admin_set_join_code(p_token uuid, p_code text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_join_code(p_token uuid, p_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_join_code(p_token uuid, p_code text) TO anon;
GRANT ALL ON FUNCTION public.admin_set_join_code(p_token uuid, p_code text) TO authenticated;


--
-- Name: FUNCTION admin_set_member_disabled(p_token uuid, p_id uuid, p_disabled boolean); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_set_member_disabled(p_token uuid, p_id uuid, p_disabled boolean) TO anon;
GRANT ALL ON FUNCTION public.admin_set_member_disabled(p_token uuid, p_id uuid, p_disabled boolean) TO authenticated;


--
-- Name: FUNCTION admin_tasks(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_tasks(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION admin_tasks_v2(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_tasks_v2(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION admin_tasks_v3(p_token uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.admin_tasks_v3(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_tasks_v3(p_token uuid) TO authenticated;


--
-- Name: FUNCTION admin_unlock_member(p_token uuid, p_member_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_unlock_member(p_token uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_unlock_member(p_token uuid, p_member_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_unlock_member(p_token uuid, p_member_id uuid) TO authenticated;


--
-- Name: FUNCTION get_day(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_day(p_token uuid, p_day integer) FROM PUBLIC;


--
-- Name: FUNCTION get_day_v2(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_day_v2(p_token uuid, p_day integer) TO anon;
GRANT ALL ON FUNCTION public.get_day_v2(p_token uuid, p_day integer) TO authenticated;


--
-- Name: FUNCTION get_days_v2(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_days_v2(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_days_v2(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.get_days_v2(p_token uuid) TO authenticated;


--
-- Name: FUNCTION get_task(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_task(p_token uuid, p_day integer) FROM PUBLIC;


--
-- Name: FUNCTION get_task_v2(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_task_v2(p_token uuid, p_day integer) FROM PUBLIC;


--
-- Name: FUNCTION get_task_v3(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.get_task_v3(p_token uuid, p_day integer) TO anon;
GRANT ALL ON FUNCTION public.get_task_v3(p_token uuid, p_day integer) TO authenticated;


--
-- Name: FUNCTION group_progress(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.group_progress(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.group_progress(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.group_progress(p_token uuid) TO authenticated;


--
-- Name: FUNCTION join_member(p_name text, p_pin text, p_code text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.join_member(p_name text, p_pin text, p_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.join_member(p_name text, p_pin text, p_code text) TO anon;
GRANT ALL ON FUNCTION public.join_member(p_name text, p_pin text, p_code text) TO authenticated;


--
-- Name: FUNCTION list_library(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.list_library(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION list_library_v2(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.list_library_v2(p_token uuid) FROM PUBLIC;


--
-- Name: FUNCTION list_library_v3(p_token uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.list_library_v3(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.list_library_v3(p_token uuid) TO authenticated;


--
-- Name: FUNCTION list_platforms(p_token uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.list_platforms(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.list_platforms(p_token uuid) TO authenticated;


--
-- Name: FUNCTION list_resources(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.list_resources(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_resources(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.list_resources(p_token uuid) TO authenticated;


--
-- Name: FUNCTION login_member(p_name text, p_pin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.login_member(p_name text, p_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.login_member(p_name text, p_pin text) TO anon;
GRANT ALL ON FUNCTION public.login_member(p_name text, p_pin text) TO authenticated;


--
-- Name: FUNCTION me(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.me(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.me(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.me(p_token uuid) TO authenticated;


--
-- Name: FUNCTION member_change_pin(p_token uuid, p_old_pin text, p_new_pin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_change_pin(p_token uuid, p_old_pin text, p_new_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_change_pin(p_token uuid, p_old_pin text, p_new_pin text) TO anon;
GRANT ALL ON FUNCTION public.member_change_pin(p_token uuid, p_old_pin text, p_new_pin text) TO authenticated;


--
-- Name: FUNCTION member_rename(p_token uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_rename(p_token uuid, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_rename(p_token uuid, p_name text) TO anon;
GRANT ALL ON FUNCTION public.member_rename(p_token uuid, p_name text) TO authenticated;


--
-- Name: FUNCTION member_set_temp_pin(p_token uuid, p_new_pin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_set_temp_pin(p_token uuid, p_new_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_set_temp_pin(p_token uuid, p_new_pin text) TO anon;
GRANT ALL ON FUNCTION public.member_set_temp_pin(p_token uuid, p_new_pin text) TO authenticated;


--
-- Name: FUNCTION my_account(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_account(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_account(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.my_account(p_token uuid) TO authenticated;


--
-- Name: FUNCTION ping(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ping() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ping() TO anon;


--
-- Name: FUNCTION progress_page_v2(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.progress_page_v2(p_token uuid, p_day integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_page_v2(p_token uuid, p_day integer) TO anon;
GRANT ALL ON FUNCTION public.progress_page_v2(p_token uuid, p_day integer) TO authenticated;


--
-- Name: FUNCTION progress_totals_v2(p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.progress_totals_v2(p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_totals_v2(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.progress_totals_v2(p_token uuid) TO authenticated;


--
-- Name: FUNCTION progress_totals_v2(p_token uuid, p_days jsonb); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.progress_totals_v2(p_token uuid, p_days jsonb) TO anon;
GRANT ALL ON FUNCTION public.progress_totals_v2(p_token uuid, p_days jsonb) TO authenticated;


--
-- Name: FUNCTION reset_day_v2(p_token uuid, p_day integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reset_day_v2(p_token uuid, p_day integer) TO anon;
GRANT ALL ON FUNCTION public.reset_day_v2(p_token uuid, p_day integer) TO authenticated;


--
-- Name: FUNCTION resource_delete_allowed(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.resource_delete_allowed(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.resource_delete_allowed(p_name text) TO anon;
GRANT ALL ON FUNCTION public.resource_delete_allowed(p_name text) TO authenticated;


--
-- Name: FUNCTION resource_upload_allowed(p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.resource_upload_allowed(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.resource_upload_allowed(p_name text) TO anon;
GRANT ALL ON FUNCTION public.resource_upload_allowed(p_name text) TO authenticated;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;


--
-- Name: FUNCTION save_day(p_token uuid, p_day integer, p_main text, p_sides text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_day(p_token uuid, p_day integer, p_main text, p_sides text[]) FROM PUBLIC;


--
-- Name: FUNCTION save_day_v2(p_token uuid, p_day integer, p_states text[]); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.save_day_v2(p_token uuid, p_day integer, p_states text[]) TO anon;
GRANT ALL ON FUNCTION public.save_day_v2(p_token uuid, p_day integer, p_states text[]) TO authenticated;


--
-- Name: TABLE app_config; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.app_config TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.audit_log TO service_role;


--
-- Name: TABLE categories; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.categories TO service_role;


--
-- Name: TABLE day_tasks; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.day_tasks TO service_role;


--
-- Name: TABLE members; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.members TO service_role;


--
-- Name: TABLE platforms; Type: ACL; Schema: public; Owner: -
--

GRANT MAINTAIN ON TABLE public.platforms TO anon;
GRANT MAINTAIN ON TABLE public.platforms TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.platforms TO service_role;


--
-- Name: TABLE progress; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.progress TO service_role;


--
-- Name: TABLE resource_nodes; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.resource_nodes TO service_role;


--
-- Name: TABLE resources; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.resources TO service_role;


--
-- Name: TABLE subcategories; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.subcategories TO service_role;


--
-- Name: TABLE upload_tickets; Type: ACL; Schema: public; Owner: -
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.upload_tickets TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

-- ============================================================
-- تحديث 2026-12-24: مطابقة القاعدة الشغالة
--   (كان ناقص من الدامب: جدول login_attempts، ودوال متحدّثة/جديدة،
--    وعمودين في members وعمودين في resources)
--   واتحدّثت كمان (٢٤ ديسمبر، مساءً): login_member (تقييد المحاولات لكل جهاز+اسم
--   مع تأخير متزايد، وقفل ٥ دقايق كحد أقصى) وadmin_reset_pin (بقى يقتل الجلسة
--   القديمة بتوكن جديد وصلاحية منتهية)، وlogin_attempts.name_key + فهارسه.
--   ملاحظة: جدول resources_bak_20261224 كان نسخة احتياطية مؤقتة قبل تعديل
--   نصوص «CrowdGen → Appen Experts» — اتمسح في ٢٥ ديسمبر ٢٠٢٦ بعد ما اتحقّق
--   إن النسخة الاحتياطية المجدولة اشتغلت، فمش جزء من السكيما.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.login_attempts (
    id bigint NOT NULL,
    ip text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    name_key text
);
ALTER TABLE public.login_attempts OWNER TO postgres;
CREATE SEQUENCE IF NOT EXISTS public.login_attempts_id_seq
    START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
ALTER SEQUENCE public.login_attempts_id_seq OWNED BY public.login_attempts.id;
ALTER TABLE ONLY public.login_attempts ALTER COLUMN id SET DEFAULT nextval('public.login_attempts_id_seq'::regclass);
ALTER TABLE ONLY public.login_attempts ADD CONSTRAINT login_attempts_pkey PRIMARY KEY (id);
CREATE INDEX IF NOT EXISTS login_attempts_ip_at_idx ON public.login_attempts USING btree (ip, at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_ip_name_at_idx ON public.login_attempts USING btree (ip, name_key, at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_name_at_idx ON public.login_attempts USING btree (name_key, at DESC);
ALTER TABLE public.login_attempts ADD COLUMN IF NOT EXISTS name_key text;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.login_attempts TO service_role;

-- أعمدة ناقصة (لو الدامب القديم اتشغّل على قاعدة فاضية)
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS token_expires_at timestamp with time zone DEFAULT (now() + '90 days'::interval);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS welcome_seen boolean DEFAULT false NOT NULL;
ALTER TABLE public.resources ADD COLUMN IF NOT EXISTS start_sec integer;
ALTER TABLE public.resources ADD COLUMN IF NOT EXISTS end_sec integer;

-- admin_revoke_session
CREATE OR REPLACE FUNCTION public.admin_revoke_session(p_token uuid, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  if not public._is_admin(p_token) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  update public.members
     set token = gen_random_uuid(),
         token_expires_at = now()
   where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $function$;
GRANT ALL ON FUNCTION public.admin_revoke_session(p_token uuid, p_id uuid) TO anon;
GRANT ALL ON FUNCTION public.admin_revoke_session(p_token uuid, p_id uuid) TO authenticated;

-- admin_save_resource_v5
CREATE OR REPLACE FUNCTION public.admin_save_resource_v5(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_start_sec integer, p_end_sec integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.resources; k text; c text; s int; e int;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  c := coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'عام');
  k := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'link');
  if k not in ('image','file','audio','video','link','text') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if length(btrim(coalesce(p_title, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_title'); end if;
  if p_day is not null and (p_day < 1 or p_day > 30) then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;

  if k in ('image','file','audio') then
    if length(btrim(coalesce(p_path, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_file'); end if;
  elsif k = 'text' then
    if length(btrim(coalesce(p_body, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_body'); end if;
  else
    if length(btrim(coalesce(p_url, ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_url'); end if;
  end if;

  /* البداية والنهاية للفيديو بس، وبالثواني، والنهاية لازم تكون بعد البداية */
  s := null; e := null;
  if k = 'video' then
    if p_start_sec is not null and p_start_sec < 0 then return jsonb_build_object('ok', false, 'error', 'bad_start'); end if;
    if p_end_sec is not null and p_end_sec < 0 then return jsonb_build_object('ok', false, 'error', 'bad_end'); end if;
    s := coalesce(p_start_sec, 0);
    e := p_end_sec;
    if e is not null and e <= s then return jsonb_build_object('ok', false, 'error', 'end_before_start'); end if;
  end if;

  if p_id is null then
    insert into public.resources (category, kind, title, url, path, meta, body, day, topic, sort, start_sec, end_sec)
    values (c, k, btrim(p_title),
      nullif(btrim(coalesce(p_url, '')), ''), nullif(btrim(coalesce(p_path, '')), ''),
      nullif(btrim(coalesce(p_meta, '')), ''),
      case when k = 'text' then btrim(p_body) else null end,
      p_day, nullif(btrim(coalesce(p_topic, '')), ''), 0, s, e)
    returning * into r;
  else
    update public.resources set
      category = c,
      kind = k,
      title = btrim(p_title),
      url = nullif(btrim(coalesce(p_url, '')), ''),
      path = nullif(btrim(coalesce(p_path, '')), ''),
      meta = nullif(btrim(coalesce(p_meta, '')), ''),
      body = case when k = 'text' then btrim(p_body) else null end,
      day = p_day,
      topic = nullif(btrim(coalesce(p_topic, '')), ''),
      sort = 0,
      start_sec = s,
      end_sec = e
    where id = p_id
    returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'path', r.path);
end $function$;
GRANT ALL ON FUNCTION public.admin_save_resource_v5(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_start_sec integer, p_end_sec integer) TO anon;
GRANT ALL ON FUNCTION public.admin_save_resource_v5(p_token uuid, p_id uuid, p_category text, p_kind text, p_title text, p_url text, p_meta text, p_body text, p_day integer, p_topic text, p_path text, p_start_sec integer, p_end_sec integer) TO authenticated;

-- list_day_resources_v1
CREATE OR REPLACE FUNCTION public.list_day_resources_v1(p_token uuid, p_day integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id,
             'category', coalesce(r.category, 'عام'),
             'kind', r.kind,
             'title', r.title,
             'meta', r.meta,
             'url', r.url,
             'path', r.path,
             'body', r.body,
             'day', r.day,
             'topic', r.topic,
             'sort', 0,
             'createdAt', r.created_at,
             'startSec', nullif(to_jsonb(r)->>'start_sec','')::int,
             'endSec', nullif(to_jsonb(r)->>'end_sec','')::int
           ) order by r.created_at, r.id)
    from public.resources r
    where r.day = p_day
  ), '[]'::jsonb);
end $function$;
GRANT ALL ON FUNCTION public.list_day_resources_v1(p_token uuid, p_day integer) TO anon;
GRANT ALL ON FUNCTION public.list_day_resources_v1(p_token uuid, p_day integer) TO authenticated;

-- list_library_v4
CREATE OR REPLACE FUNCTION public.list_library_v4(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public._is_member(p_token) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'category', coalesce(r.category, 'عام'),
      'kind', r.kind, 'title', r.title, 'meta', r.meta,
      'url', r.url, 'path', r.path, 'body', r.body,
      'day', r.day, 'topic', r.topic, 'sort', 0, 'createdAt', r.created_at,
      'startSec', r.start_sec, 'endSec', r.end_sec)
      order by coalesce(r.category, 'عام'), r.created_at, r.id)
    from public.resources r
  ), '[]'::jsonb);
end $function$;
GRANT ALL ON FUNCTION public.list_library_v4(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.list_library_v4(p_token uuid) TO authenticated;

-- member_seen_welcome
CREATE OR REPLACE FUNCTION public.member_seen_welcome(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare m public.members;
begin

  if not public._is_member(p_token) then return '{}'::jsonb; end if;
  select * into m from public.members where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_session'); end if;
  if m.token_expires_at is not null and m.token_expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'no_session');
  end if;
  update public.members set welcome_seen = true where id = m.id;
  return jsonb_build_object('ok', true);
end $function$;
GRANT ALL ON FUNCTION public.member_seen_welcome(p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.member_seen_welcome(p_token uuid) TO authenticated;

-- _client_ip
CREATE OR REPLACE FUNCTION public._client_ip()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$
  select coalesce(
    nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'unknown'
  );
$function$;

-- login_member (النسخة الحقيقية بعد إصلاح تجديد التوكن)
GRANT ALL ON FUNCTION public.login_member(p_name text, p_pin text) TO anon;
GRANT ALL ON FUNCTION public.login_member(p_name text, p_pin text) TO authenticated;
