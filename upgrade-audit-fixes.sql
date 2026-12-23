-- ============================================================
-- إصلاحات مراجعة ٢٠٢٦-١٢-٢٣
-- ١) تعطيل العضو يبطّل جلسته فورًا (_is_member / _is_admin)
-- ٢) دالة مصادر اليوم الواحد (بدل تحميل المكتبة كلها في صفحة اليوم)
-- ٣) توحيد رسالة الخطأ في login_member (منع تعداد الأسماء)
-- التنفيذ: الصق الملف كله في SQL Editor في Supabase وشغّله مرة واحدة.
-- آمن للتشغيل أكتر من مرة (create or replace).
-- ============================================================

-- (١) التحقق من العضوية بقى بيرفض العضو المعطّل
create or replace function public._is_member(p_token uuid) returns boolean
    language sql stable security definer
    set search_path to 'public', 'extensions'
    as $$
  select exists (
    select 1 from public.members
     where token = p_token
       and not coalesce(disabled, false)
  )
$$;

-- ونفس الشيء للأدمن: أدمن معطّل ما يقدرش يعدّل
create or replace function public._is_admin(p_token uuid) returns boolean
    language sql stable security definer
    set search_path to 'public', 'extensions'
    as $$
  select exists (
    select 1 from public.members
     where token = p_token
       and is_admin
       and not coalesce(disabled, false)
  )
$$;

revoke all on function public._is_member(uuid) from public;
revoke all on function public._is_admin(uuid) from public;

-- (٢) مصادر يوم واحد — نفس شكل صفوف list_library_v4 بالظبط
create or replace function public.list_day_resources_v1(p_token uuid, p_day integer)
    returns jsonb
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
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
end $$;

revoke all on function public.list_day_resources_v1(uuid, integer) from public;
grant all on function public.list_day_resources_v1(uuid, integer) to anon;
grant all on function public.list_day_resources_v1(uuid, integer) to authenticated;

-- فهرس للفلتر الجديد
create index if not exists resources_day_topic_idx on public.resources (day, topic);

-- (٣) login_member: رسالة واحدة للاسم الغلط والـPIN الغلط
--     مع الحفاظ على قفل الـ٨ محاولات ومنطق needs_pin زي ما هو
create or replace function public.login_member(p_name text, p_pin text) returns jsonb
    language plpgsql security definer
    set search_path to 'public', 'extensions'
    as $_$
declare m public.members;
begin
  select * into m from public.members where name_key = public._mk(p_name);

  -- مش موجود: نفس الرد بالظبط زي الـPIN الغلط (مافيش تعداد أسماء)
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_login');
  end if;

  -- القفل بيتقال صريح عشان العضو يعرف يستنى (مش بيكشف وجود الاسم لأي حد
  -- لأن القفل مش بيتفعّل غير بمحاولات على اسم موجود)
  if m.locked_until is not null and m.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  if m.disabled then
    return jsonb_build_object('ok', false, 'error', 'disabled');
  end if;

  -- أول دخول بعد تصفير الأدمن: العضو بيحط رقمه بنفسه
  if m.needs_pin then
    if p_pin !~ '^[0-9]{6}$' then
      return jsonb_build_object('ok', false, 'error', 'bad_login');
    end if;
    update public.members
       set pin_hash = crypt(p_pin, gen_salt('bf')),
           needs_pin = false,
           failed_attempts = 0,
           locked_until = null,
           last_active = now()
     where id = m.id
     returning * into m;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token,
                              'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  if m.pin_hash = crypt(p_pin, m.pin_hash) then
    update public.members
       set last_active = now(), failed_attempts = 0, locked_until = null
     where id = m.id;
    return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'token', m.token,
                              'done_count', m.done_count, 'isAdmin', m.is_admin);
  end if;

  update public.members
     set failed_attempts = m.failed_attempts + 1,
         locked_until = case when m.failed_attempts + 1 >= 8
                             then now() + interval '15 minutes'
                             else m.locked_until end
   where id = m.id;

  return jsonb_build_object('ok', false, 'error', 'bad_login');
end $_$;
