(function () {
  var KEY = 'sxp_lang';
  var sels = document.querySelectorAll('.langsel');
  if (!sels.length) return;

  function each(fn) { for (var i = 0; i < sels.length; i++) fn(sels[i]); }

  each(function (sel) {
    sel.addEventListener('change', function () {
      try { localStorage.setItem(KEY, this.options[this.selectedIndex].getAttribute('lang')); } catch (e) {}
      if (this.value) location.assign(this.value);
    });
  });

  try {
    var want = localStorage.getItem(KEY);
    var cur = document.documentElement.getAttribute('lang') || '';
    if (want && want !== cur && !sessionStorage.getItem('sxp_lang_redirect')) {
      var target = null;
      each(function (sel) {
        for (var i = 0; i < sel.options.length; i++) {
          if (sel.options[i].getAttribute('lang') === want) target = sel.options[i].value;
        }
      });
      if (target) {
        sessionStorage.setItem('sxp_lang_redirect', '1');
        location.replace(target);
      }
    }
  } catch (e) {}
})();
