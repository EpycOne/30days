# ٣٠ يوم فريلانس

موقع ثابت (HTML/CSS/JS) بيتستضاف على GitHub Pages، والبيانات على Supabase.

## الملفات
- `index.html` — التعريف بالمشروع وزر «انضم»
- `progress.html` — تقدم العضو (مهمة اليوم + المهام الجانبية + شريط ٣٠ يوم)
- `group.html` — تقدم المجموعة (جدول أسماء × أيام، وبيتحول كروت على الموبايل)
- `library.html` — المصادر (فاضية لحد ما تتحط)
- `admin.html` — لوحة الإدارة (مهام + متابعة + لينك الجروب). بتتفتح بعضو عنده `is_admin` بس
- `assets/config.js` — إعدادات المزوّد
- `assets/db.js` — طبقة البيانات (local / supabase)
- `assets/app.js` — الواجهة
- `supabase/schema.sql` — السكيما والسياسات والدوال

## تشغيل التخزين الحقيقي
1. شغّل `supabase/schema.sql` في SQL Editor.
2. في `assets/config.js` حط `url` و `anonKey` (المفتاح publishable بيبدأ بـ sb_publishable_) وغيّر `provider` لـ `supabase`.
3. افتح `admin.html` واختار رقم سري للإدارة (أول مرة بس).

## وضع التجربة
من غير مفاتيح، الموقع بيشتغل على `local` (بيانات في المتصفح بس) عشان تشوف الشكل.
أي صفحة مع `?demo=1` بتضيف بيانات وهمية (٥ أعضاء + مهام ٩ أيام) — في وضع `local` بس.

## النبضة اليومية (تمنع توقف المشروع المجاني)
Supabase بيوقف المشاريع المجانية بعد أسبوع من غير أي استخدام. النداء ده بيمنع ده، ويتشغّل مرة كل يوم:

```bash
curl -s -X POST "https://<PROJECT-REF>.supabase.co/rest/v1/rpc/ping" \
  -H "apikey: <PUBLISHABLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

الرد المتوقع:

```json
{"ok": true, "schema_version": "1.0", "server_time": "2026-12-19T06:15:00.000Z", "config_rows": 1}
```

النداء ده بيعمل استعلام حقيقي على جدول صغير (عدد الصفوف بس)، ومبيرجّعش أي بيانات من الجداول. تقدر تجدوله من GitHub Actions (schedule) أو أي cron خارجي.
