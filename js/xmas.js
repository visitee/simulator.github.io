/* 9up Christmas special: the holiday switch, the string lights and the snowfall.
   The <head> script of each page decides whether the season is on and sets data-festive="on" | "off"
   on <html>; with no data-festive attribute this file does nothing. Styles live in xmas.css. */
(function () {
  var root = document.documentElement;
  if (!root.hasAttribute('data-festive')) return;

  var btn = document.getElementById('festive-toggle');
  var meta = document.querySelector('meta[name="theme-color"]');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var isOn = function () { return root.getAttribute('data-festive') === 'on'; };
  var isLight = function () { return root.getAttribute('data-theme') === 'light'; };

  // string lights hang from the header
  var header = document.querySelector('header');
  if (header) {
    var lights = document.createElement('div');
    lights.className = 'xm-lights';
    lights.setAttribute('aria-hidden', 'true');
    header.appendChild(lights);
  }

  /* ---- snowfall (marketing page only: the lab's stage is a workspace) ---- */
  var snow = null;
  if (!document.getElementById('stage') && window.requestAnimationFrame) {
    var canvas = document.createElement('canvas');
    canvas.className = 'xm-snow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d'), flakes = [], w = 0, h = 0, raf = 0, last = 0, rgb = '255 255 255';

    var flake = function (anywhere) {
      var depth = Math.random(); // far flakes are small, faint and slow
      return { x: Math.random() * w, y: anywhere ? Math.random() * h : -6, r: 0.8 + depth * 2, v: 14 + depth * 34, a: 0.25 + depth * 0.5, p: Math.random() * 6.283, s: 0.4 + Math.random() * 0.9 };
    };
    var size = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var want = Math.min(110, Math.round(w * h / 16000));
      while (flakes.length < want) flakes.push(flake(true));
      flakes.length = want;
    };
    var frame = function (now) {
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.v * dt;
        f.p += f.s * dt;
        f.x += Math.sin(f.p) * 14 * dt;
        if (f.y > h + 6) { flakes[i] = f = flake(false); }
        ctx.fillStyle = 'rgb(' + rgb + ' / ' + f.a + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    snow = function () {
      var run = isOn() && !still.matches && !document.hidden;
      rgb = getComputedStyle(root).getPropertyValue('--xm-flake').trim() || '255 255 255';
      if (run && !raf) { size(); last = performance.now(); raf = requestAnimationFrame(frame); }
      if (!run && raf) { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, w, h); }
    };
    window.addEventListener('resize', function () { if (raf) size(); });
    document.addEventListener('visibilitychange', snow);
    if (still.addEventListener) still.addEventListener('change', snow);
  }

  function sync() {
    var on = isOn();
    if (btn) btn.setAttribute('aria-pressed', on);
    if (meta && on) meta.content = isLight() ? '#f8faf8' : '#0a1a15';
    if (meta && !on) meta.content = isLight() ? '#f8fafc' : '#0b1122';
    if (snow) snow();
  }

  if (btn) {
    btn.hidden = false;
    btn.addEventListener('click', function () {
      var next = isOn() ? 'off' : 'on';
      root.setAttribute('data-festive', next);
      try { localStorage.setItem('festive', next); } catch (e) {}
    });
  }
  // the page's own light/dark switch writes the browser-bar colour too, so follow both attributes
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-festive'] });
  sync();
})();
