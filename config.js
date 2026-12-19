/* إعدادات الموقع.
   provider: 'local' = تجربة على الجهاز من غير سيرفر. 'supabase' = التخزين الحقيقي.
   المفتاح بيتبعت في هيدر apikey بس (مش Authorization) — المفاتيح الجديدة مش JWT. */
window.APP_CONFIG = {
  provider: 'supabase',
  supabase: {
    url: 'https://pzddkmeppveacxdkanzy.supabase.co',
    anonKey: 'sb_publishable_vG7xrzItWrHNP15qojrDag_Mb7-RBs2'
  }
};
