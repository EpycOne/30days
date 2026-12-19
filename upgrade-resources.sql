-- ============================================================
-- ترقية: مكتبة المصادر — تصنيفات ← عناوين فرعية ← مصادر + رفع الملفات على Storage
-- شغّل الملف ده مرة واحدة في SQL Editor. آمن لو اتشغّل أكتر من مرة.
-- ============================================================

-- ---------- ١) التصنيفات ----------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.subcategories (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  name        text not null,
  sort        int  not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists subcategories_cat_idx on public.subcategories(category_id);

alter table public.categories    enable row level security;
alter table public.subcategories enable row level security;
revoke all on public.categories, public.subcategories from anon, authenticated;

-- ---------- ٢) جدول المصادر ----------
-- الأنواع: صورة / ملف (PDF وغيره) / صوت / فيديو (لينك) / لينك / نص
alter table public.resources drop constraint if exists resources_kind_check;
alter table public.resources add constraint resources_kind_check
  check (kind in ('image','file','audio','video','link','text'));

alter table public.resources alter column url drop not null;
alter table public.resources add column if not exists body  text;
alter table public.resources add column if not exists day   int;
alter table public.resources add column if not exists topic text;
alter table public.resources add column if not exists path  text;   -- مسار الملف جوه Storage
alter table public.resources add column if not exists subcategory_id uuid
  references public.subcategories(id) on delete cascade;
create index if not exists resources_sub_idx on public.resources(subcategory_id);

-- ---------- ٣) تصاريح الرفع ----------
-- Supabase Storage مبيعرفش يقرا توكن العضو بتاعنا (التحقق عندنا مش Supabase Auth)،
-- فبنعمل تصريح مؤقت: الأدمن بس هو اللي يقدر يستخرجه من الدالة admin_new_upload_path،
-- وسياسة الرفع بتسمح بالمسار ده لو عنده تصريح ساري. من غير تصريح مفيش رفع خالص.
create table if not exists public.upload_tickets (
  path       text primary key,
  mode       text not null default 'up' check (mode in ('up','del')),
  created_at timestamptz not null default now()
);
alter table public.upload_tickets enable row level security;
revoke all on public.upload_tickets from anon, authenticated;

create or replace function public._safe_file_name(p_name text)
returns text language sql immutable as $$
  select coalesce(nullif(regexp_replace(coalesce(p_name,''), '[^A-Za-z0-9._-]', '_', 'g'), ''), 'file');
$$;

create or replace function public.resource_upload_allowed(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.upload_tickets
                  where path = p_name and mode = 'up'
                    and created_at > now() - interval '2 hours');
$$;

create or replace function public.resource_delete_allowed(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.upload_tickets
                  where path = p_name and mode = 'del'
                    and created_at > now() - interval '2 hours');
$$;

create or replace function public.admin_new_upload_path(p_token uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_path text;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from public.upload_tickets where created_at < now() - interval '1 day';
  v_path := gen_random_uuid()::text || '/' || public._safe_file_name(p_name);
  insert into public.upload_tickets (path, mode) values (v_path, 'up');
  return jsonb_build_object('ok', true, 'path', v_path);
end $$;

-- ---------- ٤) قراءة المكتبة (شجرة: تصنيف ← عنوان فرعي ← مصادر) ----------
create or replace function public.list_library(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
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

-- ---------- ٥) التصنيفات: إضافة/تعديل/حذف (أدمن بس) ----------
create or replace function public.admin_save_category(p_token uuid, p_id uuid, p_name text, p_sort int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r public.categories;
begin
  if not public._is_admin(p_token) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if length(btrim(coalesce(p_name,''))) = 0 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if p_id is null then
    insert into public.categories (name, sort) values (btrim(p_name), coalesce(p_sort, 0)) returning * into r;
  else
    update public.categories set name = btrim(p_name), sort = coalesce(p_sort, 0) where id = p_id returning * into r;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id);
end $$;

create or replace function public.admin_delete_category(p_token uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

-- ---------- ٦) العناوين الفرعية: إضافة/تعديل/حذف (أدمن بس) ----------
create or replace function public.admin_save_subcategory(
  p_token uuid, p_id uuid, p_category_id uuid, p_name text, p_sort int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

create or replace function public.admin_delete_subcategory(p_token uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

-- ---------- ٧) المصادر: إضافة/تعديل/حذف (أدمن بس) ----------
drop function if exists public.admin_save_resource(uuid, uuid, text, text, text, text, text, int, text);

create or replace function public.admin_save_resource(
  p_token uuid, p_id uuid, p_subcategory_id uuid, p_kind text, p_title text, p_url text,
  p_meta text, p_body text, p_day int, p_topic text, p_path text, p_sort int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

create or replace function public.admin_delete_resource(p_token uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

-- ---------- ٨) باكت Storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resources', 'resources', true, 20971520, array[
  'image/png','image/jpeg','image/webp','image/gif','image/avif','image/heic','image/heif',
  'application/pdf',
  'audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/x-wav','audio/webm','audio/opus','audio/x-m4a',
  'text/plain',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip','application/octet-stream'
])
on conflict (id) do update
  set public = true, file_size_limit = 20971520, allowed_mime_types = excluded.allowed_mime_types;

-- الرفع والحذف بتصريح بس — مفيش أي وصول عام للكتابة
drop policy if exists "resources upload by ticket" on storage.objects;
create policy "resources upload by ticket" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'resources' and public.resource_upload_allowed(name));

drop policy if exists "resources delete by ticket" on storage.objects;
create policy "resources delete by ticket" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'resources' and public.resource_delete_allowed(name));

-- ---------- ٩) الصلاحيات ----------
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
  public.list_library(uuid),
  public.list_resources(uuid),
  public.admin_tasks(uuid),
  public.admin_save_task(uuid, int, text, text[]),
  public.admin_members(uuid),
  public.admin_reset_pin(uuid, uuid),
  public.admin_save_category(uuid, uuid, text, int),
  public.admin_delete_category(uuid, uuid),
  public.admin_save_subcategory(uuid, uuid, uuid, text, int),
  public.admin_delete_subcategory(uuid, uuid),
  public.admin_save_resource(uuid, uuid, uuid, text, text, text, text, text, int, text, text, int),
  public.admin_delete_resource(uuid, uuid),
  public.admin_new_upload_path(uuid, text),
  public.resource_upload_allowed(text),
  public.resource_delete_allowed(text)
to anon, authenticated;

grant execute on function public.ping() to anon;

-- ---------- ١٠) حساب اختبار الإيجنت ----------
-- السطر ده بيرقّي حساب اختبار واحد بس (اللي الإيجنت بيسجل بيه) عشان يتقدر يتجرب
-- الرفع من صفحة الإدارة على الموقع الحقيقي. بيتشال في سطر التنظيف اللي هيتبعت بعد الاختبار.
update public.members set is_admin = true where name = 'اختبار المصادر';

-- ---------- تأكيد ----------
select (select count(*) from public.categories)    as categories,
       (select count(*) from public.subcategories) as subcategories,
       (select count(*) from public.resources)     as resources,
       (select count(*) from public.upload_tickets) as tickets,
       (select count(*) from storage.buckets where id = 'resources') as bucket;
