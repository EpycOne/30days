/* بوابة الدخول: أي صفحة غير الرئيسية محتاجة جلسة عضو سارية.
   بتتحمّل في الهيد قبل رسم الصفحة، عشان مفيش محتوى يبان قبل التحويل.
   الرئيسية مفتوحة دايماً ومفيها أي تحويل — فمفيش لوب. */
(function () {
  var SESSION = 'f30session';
  var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (file === '' || file === 'index.html') return;

  var s = null;
  try { s = JSON.parse(localStorage.getItem(SESSION) || 'null'); } catch (e) { s = null; }
  if (!s || !s.token) { location.replace('index.html?login=1'); return; }

  /* فيه توكن — نتأكد إنه لسه صالح على القاعدة. لو الشبكة وقعت مش بنحوّل حد بره. */
  document.addEventListener('DOMContentLoaded', function () {
    if (!window.DB || !window.DB.me) return;
    Promise.resolve(window.DB.me()).then(function (me) {
      if (me) return;
      try { localStorage.removeItem(SESSION); localStorage.removeItem('f30admin'); } catch (e) { }
      location.replace('index.html?login=1');
    }).catch(function () { });
  });
})();
