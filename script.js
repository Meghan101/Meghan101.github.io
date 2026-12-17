(function () {
  var root = document.documentElement, $ = function (id) { return document.getElementById(id); };
  var M = window.Matter, reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var sections = [].slice.call(document.querySelectorAll('section')), links = [].slice.call(document.querySelectorAll('#nav a'));
  var still = false;

  /* ---------- Split headings into words, the name into letters ---------- */
  document.querySelectorAll('h2').forEach(function (h) {
    var words = h.textContent.split(' ');
    h.textContent = '';
    words.forEach(function (w, i) {
      var o = document.createElement('span'), s = document.createElement('span');
      o.className = 'w'; o.style.setProperty('--i', i); s.textContent = w; o.appendChild(s);
      h.appendChild(o); if (i < words.length - 1) h.appendChild(document.createTextNode(' '));
    });
  });
  var letters = [];
  document.querySelectorAll('.flex-line').forEach(function (l, row) {
    var t = l.textContent; l.textContent = '';
    t.split('').forEach(function (c, i) { var e = document.createElement('i'); e.textContent = c; l.appendChild(e); letters.push({ e: e, row: row, i: i, w: 84 }); });
  });

  // Letters of the name stretch near the cursor, and a slow wave passes when it is away
  var mouse = null, moved = 0;
  addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') { mouse = [e.clientX, e.clientY]; moved = performance.now(); } }, { passive: true });
  function stretch(now) {
    var boxes = letters.map(function (l) { return l.e.getBoundingClientRect(); }), em = parseFloat(getComputedStyle(letters[0].e).fontSize);
    var h1 = letters[0].e.closest('h1').getBoundingClientRect();
    var near = mouse && now - moved < 2500 && mouse[1] > h1.top - em * .6 && mouse[1] < h1.bottom + em * .4;
    letters.forEach(function (l, i) {
      var b = boxes[i], goal;
      if (near) {
        var dx = (b.left + b.width / 2 - mouse[0]) / em, dy = (b.top + b.height / 2 - mouse[1]) / em;
        goal = 84 + 66 * Math.exp(-(dx * dx * 1.6 + dy * dy * 2.2));
      } else goal = 106 + 24 * Math.sin(now / 900 - l.i * .75 + l.row * 2.1);
      l.w += (goal - l.w) * .12;
      l.e.style.fontStretch = l.w.toFixed(1) + '%';
    });
  }

  /* ---------- Which section are we in? ---------- */
  var scene = '', lastY = scrollY, calcWord = '';
  function where() {
    var mid = innerHeight * .5, hit = sections[0];
    sections.forEach(function (s) { var r = s.getBoundingClientRect(); if (r.top <= mid) hit = s; if (r.top < innerHeight * .82) s.classList.add('in'); });
    if (hit.dataset.scene !== scene) {
      scene = hit.dataset.scene; root.dataset.scene = scene; M.set(scene);
      if (scene === 'calc' && calcWord) M.word(calcWord);
      var id = { aura: 'ryze', ipl: 'ryze', calc: 'ryze', ural: 'cornell', education: 'skills' }[hit.id] || hit.id;
      links.forEach(function (a) { if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }
    // On narrow screens the words cover the matter, so hide its labels once they do
    M.showLabels = innerWidth > 860 || hit.querySelector('.panel').getBoundingClientRect().top > innerHeight * .45;
    if (still && M.redraw) M.redraw();
  }
  addEventListener('scroll', function () { if (!still) M.kick((scrollY - lastY) / innerHeight * .9); lastY = scrollY; where(); }, { passive: true });
  addEventListener('resize', where);

  /* ---------- Drag to turn the object ---------- */
  document.querySelectorAll('.stage').forEach(function (st) {
    var x = null, t = 0, v = 0;
    st.addEventListener('pointerdown', function (e) { x = e.clientX; t = e.timeStamp; v = 0; st.setPointerCapture(e.pointerId); });
    st.addEventListener('pointermove', function (e) {
      if (x === null) return;
      var dx = e.clientX - x, dt = Math.max(1, e.timeStamp - t); v = dx / dt * 1000; x = e.clientX; t = e.timeStamp; M.drag(dx * 1.3, 0);
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { st.addEventListener(n, function (e) { if (x !== null && e.timeStamp - t < 80) M.drag(0, v); x = null; }); });
  });

  /* ---------- Ryze: tap your pulse ---------- */
  var taps = [];
  $('pulse').addEventListener('click', function () {
    var now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2500) taps = [];
    taps.push(now); if (taps.length > 9) taps.shift();
    if (M.beatNow) M.beatNow();
    if (taps.length < 4) { $('bpm').textContent = (4 - taps.length) + ' more ' + (taps.length === 3 ? 'tap' : 'taps'); return; }
    var bpm = Math.round(60000 * (taps.length - 1) / (now - taps[0]));
    if (bpm > 220) { $('bpm').textContent = 'That is faster than a pulse. Try tapping on each beat.'; return; }
    M.setBeat(bpm);
    $('bpm').innerHTML = '<b>' + bpm + '</b>beats per minute';
  });

  /* ---------- AURA: tap the ring ---------- */
  $('tap').addEventListener('click', function () {
    M.burst();
    var c = $('card'), open = c.hidden; c.hidden = !open;
    this.setAttribute('aria-expanded', open); this.textContent = open ? 'Put the card away' : 'Tap the ring';
  });

  /* ---------- Calculator ---------- */
  var acc = null, op = null, entry = '', done = false, sym = { '/': '÷', '*': '×', '-': '−', '+': '+' };
  '789/456*123-C0=+'.split('').forEach(function (k) {
    var b = document.createElement('button');
    b.type = 'button'; b.dataset.k = k; b.textContent = sym[k] || k; if (!/\d/.test(k)) b.className = 'op';
    b.setAttribute('aria-label', { '/': 'divide', '*': 'multiply', '-': 'subtract', '+': 'add', '=': 'equals', C: 'clear' }[k] || k);
    b.addEventListener('click', function () { press(k); }); $('keys').appendChild(b);
  });
  function show(n) { // fit the 16-character display
    if (!isFinite(n)) return 'Error';
    var s = String(+n.toPrecision(9)); return s.length > 12 ? n.toExponential(4) : s;
  }
  function solve() { var b = parseFloat(entry); return op === '+' ? acc + b : op === '-' ? acc - b : op === '*' ? acc * b : b === 0 ? NaN : acc / b; }
  function press(k) {
    var out = '';
    if (/\d/.test(k)) { if (done) { acc = null; op = null; entry = ''; done = false; } if (entry.length < 7) entry = entry === '0' ? k : entry + k; }
    else if (k === 'C') { acc = op = null; entry = ''; done = false; }
    else if (k === '=') { if (op && entry) { out = solve(); } }
    else if (entry || acc !== null) {
      if (op && entry && !done) acc = solve(); else if (!done && entry) acc = parseFloat(entry);
      if (!isFinite(acc)) { out = acc; } else { op = k; entry = ''; done = false; }
    }
    var line = (acc !== null && op ? show(acc) + sym[op] : '') + entry;
    if (out !== '') {
      var text = show(out); $('l1').textContent = line.slice(-16); $('l2').textContent = '=' + text;
      calcWord = text.replace('-', '−'); M.word(calcWord);
      acc = isFinite(out) ? out : null; op = null; entry = ''; done = true;
    } else { $('l1').textContent = line.slice(-16) || '0'; $('l2').textContent = ''; if (k === 'C') { calcWord = ''; M.word('+−×÷'); } }
  }
  addEventListener('keydown', function (e) {
    if (scene !== 'calc' || e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key === 'c' ? 'C' : e.key, b = k.length === 1 && document.querySelector('#keys [data-k="' + (k === '"' || k === '\\' ? '' : k) + '"]');
    if (!b) return;
    e.preventDefault(); press(k); b.classList.add('hit'); setTimeout(function () { b.classList.remove('hit'); }, 110);
  });

  /* ---------- Skills in zero gravity ---------- */
  var space = $('space'), chips = [].slice.call(space.children).map(function (e) { return { e: e, x: 0, y: 0, vx: 0, vy: 0, w: 0, h: 0, g: e.dataset.g }; });
  var group = '', held = null, sw = 0, shh = 0;
  function float(on) {
    space.classList.toggle('float', on);
    chips.forEach(function (c) { c.e.style.transform = ''; });
    if (!on) return;
    sw = space.clientWidth; shh = space.clientHeight;
    chips.forEach(function (c, i) {
      c.w = c.e.offsetWidth; c.h = c.e.offsetHeight;
      c.x = (i * .618 % 1) * (sw - c.w); c.y = (i * .755 % 1) * (shh - c.h);
      c.vx = Math.cos(i * 2.4) * 30; c.vy = Math.sin(i * 2.4) * 30;
    });
    for (var i = 0; i < 300; i++) drift(0, 0);
  }
  function drift(dt, now) {
    chips.forEach(function (c, i) {
      if (c === held) return;
      var cx = c.x + c.w / 2 - sw / 2, cy = c.y + c.h / 2 - shh / 2;
      if (group && dt) { var s = c.g === group ? -2.4 : 1.1; c.vx += cx * s * dt; c.vy += cy * s * dt; }
      c.vx += Math.cos(now / 2300 + i * 1.7) * 14 * dt; c.vy += Math.sin(now / 1900 + i * 2.3) * 14 * dt;
      var k = Math.exp(-dt * (group ? 1.6 : .5)); c.vx *= k; c.vy *= k;
      c.x += c.vx * dt; c.y += c.vy * dt;
    });
    for (var pass = 0; pass < 3; pass++) for (var i = 0; i < chips.length; i++) for (var j = i + 1; j < chips.length; j++) {
      var a = chips[i], b = chips[j], gap = 6;
      var ox = (a.w + b.w) / 2 + gap - Math.abs(a.x + a.w / 2 - b.x - b.w / 2), oy = (a.h + b.h) / 2 + gap - Math.abs(a.y + a.h / 2 - b.y - b.h / 2);
      if (ox <= 0 || oy <= 0) continue;
      var flat = oy <= ox, p = flat ? 'y' : 'x', vp = flat ? 'vy' : 'vx', o = (flat ? oy : ox) * .25, m = flat ? a.y + a.h / 2 < b.y + b.h / 2 : a.x + a.w / 2 < b.x + b.w / 2, s = m ? -1 : 1;
      if (a !== held) a[p] += s * o; if (b !== held) b[p] -= s * o;
      var t = a[vp]; if ((a[vp] - b[vp]) * s < 0) { a[vp] = b[vp] * .9; b[vp] = t * .9; }
    }
    chips.forEach(function (c) {
      if (c.x < 0) { c.x = 0; c.vx = Math.abs(c.vx) * .8; } if (c.x > sw - c.w) { c.x = sw - c.w; c.vx = -Math.abs(c.vx) * .8; }
      if (c.y < 0) { c.y = 0; c.vy = Math.abs(c.vy) * .8; } if (c.y > shh - c.h) { c.y = shh - c.h; c.vy = -Math.abs(c.vy) * .8; }
      c.e.style.transform = 'translate(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px)';
    });
  }
  chips.forEach(function (c) {
    var px, py, pt;
    c.e.addEventListener('pointerdown', function (e) {
      if (still) return;
      if (e.pointerType === 'touch') { var b = c.e.getBoundingClientRect(); c.vx += (b.left + c.w / 2 - e.clientX) * 8; c.vy -= 320; return; }
      held = c; px = e.clientX; py = e.clientY; pt = e.timeStamp; c.vx = c.vy = 0; c.e.setPointerCapture(e.pointerId);
    });
    c.e.addEventListener('pointermove', function (e) {
      if (held !== c) return;
      var dt = Math.max(4, e.timeStamp - pt) / 1000, dx = e.clientX - px, dy = e.clientY - py;
      c.x += dx; c.y += dy; c.vx = c.vx * .5 + dx / dt * .5; c.vy = c.vy * .5 + dy / dt * .5; px = e.clientX; py = e.clientY; pt = e.timeStamp;
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.e.addEventListener(n, function () { if (held === c) held = null; }); });
  });
  $('pick').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    group = b.dataset.g;
    [].forEach.call(this.children, function (x) { x.setAttribute('aria-pressed', x === b); });
    chips.forEach(function (c) { c.e.classList.toggle('off', !!group && c.g !== group); });
  });
  var oldW = innerWidth;
  addEventListener('resize', function () { if (!still && innerWidth !== oldW) { oldW = innerWidth; float(true); } });

  /* ---------- Loop and motion switch ---------- */
  var last = 0, skills = $('skills');
  function tick(now) {
    if (still) return;
    requestAnimationFrame(tick);
    var dt = Math.min(.04, last ? (now - last) / 1000 : .016); last = now;
    if (scrollY < innerHeight * 1.1) stretch(now);
    var r = skills.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) drift(dt, now);
  }
  function motion(off) {
    still = off; document.body.classList.toggle('moving', !off);
    var word = off ? 'Play' : 'Pause'; $('motion').setAttribute('aria-label', word + ' motion'); $('motion').firstChild.textContent = word;
    float(!off); M.still(off);
    if (off) letters.forEach(function (l) { l.e.style.fontStretch = '88%'; }); else { last = 0; requestAnimationFrame(tick); }
  }
  $('motion').addEventListener('click', function () { motion(!still); try { localStorage.setItem('motion', still ? 'off' : 'on'); } catch (e) {} });
  var saved = null; try { saved = localStorage.getItem('motion'); } catch (e) {}

  /* ---------- Menu ---------- */
  var bar = document.querySelector('.bar');
  function menu(open) { bar.classList.toggle('open', open); $('menu').setAttribute('aria-expanded', open); $('menu').textContent = open ? 'Close' : 'Menu'; }
  $('menu').addEventListener('click', function () { menu(!bar.classList.contains('open')); });
  $('nav').addEventListener('click', function (e) { if (e.target.closest('a')) menu(false); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && bar.classList.contains('open')) { menu(false); $('menu').focus(); } });

  $('year').textContent = new Date().getFullYear();
  motion(saved ? saved === 'off' : reduce.matches);
  where();
  if (document.fonts) document.fonts.ready.then(function () { if (!still) float(true); });
})();
