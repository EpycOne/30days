/* بلوك «الرحلة»: الزرار زي أي زرار في الموقع — رمز المثلث + «اسمع الرحلة».
   وجنبه بره الزرار تلميح «١٥ دقيقة» بس. الوقت التفصيلي (١٤:٥٣) مش بيتعرض
   في أي مكان، المشغل نفسه بيوضّحه. */
(function () {
  var a = document.getElementById('journeyAudio'), b = document.getElementById('journeyPlay');
  if (!a || !b) return;
  var ICON_PLAY = '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5l10 6.5-10 6.5v-13z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  var ICON_PAUSE = '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.5" width="3.6" height="13" rx="1.4" fill="currentColor"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1.4" fill="currentColor"/></svg>';
  var setIcon = function (svg) {
    var old = b.querySelector('svg');
    if (old) old.remove();
    b.insertAdjacentHTML('beforeend', svg);
  };
  setIcon(ICON_PLAY);
  b.dataset.iconized = '1';
  b.addEventListener('click', function () { if (a.paused) { a.play(); } else { a.pause(); } });
  a.addEventListener('play', function () { b.firstChild.textContent = 'وقّف الرحلة'; setIcon(ICON_PAUSE); });
  a.addEventListener('pause', function () { b.firstChild.textContent = 'اسمع الرحلة'; setIcon(ICON_PLAY); });
})();
