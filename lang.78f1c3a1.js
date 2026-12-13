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

  /* no automatic language switch: the language changes only when the visitor picks it */
})();
