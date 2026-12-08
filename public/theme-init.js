// Theme vor dem ersten Zeichnen setzen (verhindert Aufblitzen)
(function () {
  try {
    var t = localStorage.getItem('ld-theme') || 'dark';
    var a = localStorage.getItem('ld-accent');
    if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : (localStorage.getItem('ld-dark') || 'dark');
    document.documentElement.dataset.theme = t;
    if (a) document.documentElement.style.setProperty('--accent', a);
    // App-Manifest schon beim Laden passend setzen – Browser lesen es beim Seitenaufbau (Firefox merkt spätere Änderungen nicht)
    var m = document.createElement('link');
    m.rel = 'manifest';
    m.href = localStorage.getItem('ld-pwa') === 'browser' ? '/manifest.webmanifest?mode=browser' : '/manifest.webmanifest';
    document.head.appendChild(m);
  } catch (e) { /* ignorieren */ }
})();
