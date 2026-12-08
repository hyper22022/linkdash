// Theme vor dem ersten Zeichnen setzen (verhindert Aufblitzen)
(function () {
  try {
    var t = localStorage.getItem('ld-theme') || 'dark';
    var a = localStorage.getItem('ld-accent');
    if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : (localStorage.getItem('ld-dark') || 'dark');
    document.documentElement.dataset.theme = t;
    if (a) document.documentElement.style.setProperty('--accent', a);
  } catch (e) { /* ignorieren */ }
})();
