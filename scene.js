// Programmable matter: one swarm of beads that rebuilds itself into a shape per section.
// Plain WebGL, no libraries. Shapes live in a box of roughly -1..1, y up, +z towards the viewer.
window.Matter = (function () {
  var canvas = document.getElementById('matter');
  var gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
  var TAU = Math.PI * 2, small = Math.min(innerWidth, innerHeight) < 600;
  var N = small ? 5600 : 10000, drawn = N;

  /* ---------- Shapes ---------- */
  // Evenly spread pair of numbers for bead i
  function u(i) { return (i * 0.7548776662466927) % 1; }
  function v(i) { return (i * 0.5698402909980532) % 1; }

  // parts: [weight, fn(i, s, t, n) -> [x, y, z, tone]]; s,t even in 0..1, n in 0..1 along the part
  function build(parts) {
    var total = parts.reduce(function (a, p) { return a + p[0]; }, 0), pts = [];
    parts.forEach(function (p, k) {
      var c = k === parts.length - 1 ? N - pts.length : Math.round(N * p[0] / total);
      for (var i = 0; i < c; i++) pts.push(p[1](i, u(i + 1), v(i + 1), i / c));
    });
    var out = new Float32Array(N * 4);
    for (var i = N - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), q = pts[i]; pts[i] = pts[j]; pts[j] = q; }
    pts.forEach(function (q, i) { out.set(q, i * 4); });
    return out;
  }

  // Surface of a box, areas respected
  function box(cx, cy, cz, w, h, d, tone) {
    var A = [w * d, w * d, w * h, w * h, d * h, d * h], sum = A.reduce(function (a, b) { return a + b; });
    return function (i, s, t) {
      var r = ((i * 0.618034) % 1) * sum, f = 0;
      while (f < 5 && r > A[f]) r -= A[f++];
      var a = s - .5, b = t - .5, p = f < 2 ? [a * w, (f ? -.5 : .5) * h, b * d] : f < 4 ? [a * w, b * h, (f === 2 ? .5 : -.5) * d] : [(f === 4 ? .5 : -.5) * w, a * h, b * d];
      p[0] += cx; p[1] += cy; p[2] += cz;
      p.push(typeof tone === 'function' ? tone(p, f) : tone);
      return p;
    };
  }

  // Filled pixels of a string, for letters and numbers made of beads
  function ink(str, wdth) {
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    c.width = 900; c.height = 260;
    var font = function (px) { return '900 ' + px + 'px Anybody, "Arial Black", sans-serif'; };
    if ('fontStretch' in g) g.fontStretch = wdth || 'normal';
    g.font = font(200);
    var w = g.measureText(str).width, px = Math.min(200, 200 * 860 / w);
    g.font = font(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, 450, 130);
    var d = g.getImageData(0, 0, 900, 260).data, list = [], x0 = 900, x1 = 0, y0 = 260, y1 = 0;
    for (var y = 0; y < 260; y += 2) for (var x = 0; x < 900; x += 2) if (d[(y * 900 + x) * 4 + 3] > 120) {
      list.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { list: list, w: x1 - x0 || 1, h: y1 - y0 || 1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function word(str) {
    var k = ink(str), s = Math.min(2.1 / k.w, 1.5 / k.h), D = .26;
    return build([[1, function (i, a, b) {
      var p = k.list[Math.floor(((i * 0.618034) % 1) * k.list.length)] || [0, 0], front = i % 5 < 3;
      return [(p[0] - k.cx + a * 2) * s, (k.cy - p[1] + b * 2) * s, front ? D / 2 : (b - .5) * D, front ? 0 : 1];
    }]]);
  }

  // A polyline with even spacing
  function along(pts) {
    var L = [0];
    for (var i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    var f = function (n) {
      var d = n * L[L.length - 1], i = 1;
      while (i < L.length - 1 && d > L[i]) i++;
      var k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
    };
    f.len = L[L.length - 1];
    return f;
  }

  function ecg(x) { // one heartbeat, x 0..1
    var g = function (c, w, h) { return h * Math.exp(-Math.pow((x - c) / w, 2)); };
    return g(.2, .05, .18) - g(.37, .015, .2) + g(.42, .02, 1) - g(.47, .018, .35) + g(.68, .07, .28);
  }

  var shapes = {
    // Chip on a board, traces fanning out to pads. The die carries MD.
    chip: function () {
      var k = ink('MD'), hit = {};
      k.list.forEach(function (p) { hit[(p[0] >> 3) + '_' + (p[1] >> 3)] = 1; });
      var H = .42, parts = [[44, box(0, .07, 0, H * 2, .14, H * 2, function (p, f) {
        if (f) return 1;
        var X = k.cx + p[0] / .62 * k.w, Y = k.cy + p[2] / .4 * k.h;
        return hit[(X >> 3) + '_' + (Y >> 3)] ? 0 : 1;
      })]], lines = [];
      for (var side = 0; side < 4; side++) for (var j = 0; j < 7; j++) {
        var o = (j - 3) * .1, spread = (j - 3) * .25, reach = .62 + (j % 2 ? .22 : .42), bend = Math.abs(spread - o);
        lines.push({ side: side, o: o, f: along([[H, o], [H + .1 + (3 - Math.abs(j - 3)) * .03, o], [H + .1 + (3 - Math.abs(j - 3)) * .03 + bend * .6, spread], [Math.max(reach, H + .14 + bend * .6) + .2, spread]]) });
      }
      var turn = function (p, s, y, tone) { var c = [1, 0, -1, 0][s], q = [0, 1, 0, -1][s]; return [p[0] * c - p[1] * q, y, p[0] * q + p[1] * c, tone]; };
      lines.forEach(function (l) {
        parts.push([l.f.len * 2.6, function (i, s, t, n) { var p = l.f(n); p[1] += (i % 2 - .5) * .022; return turn(p, l.side, 0, 0); }]);
        parts.push([.75, function (i, s, t) { var e = l.f(1), a = s * TAU, r = .045 + .02 * t; return turn([e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r], l.side, .01, 0); }]);
        parts.push([.5, function (i, s, t) { return turn([H + s * .08, l.o + (t - .5) * .05], l.side, .05, 2); }]);
      });
      return build(parts);
    },

    // Exploded wearable: lid, microcontroller, PCB, base
    device: function () {
      function plate(y, hw, hd, r, th, tone) {
        return function (i, s, t) {
          var a = s * TAU, c = Math.cos(a), n = Math.sin(a), e = .42;
          var x = Math.sign(c) * Math.pow(Math.abs(c), e) * hw, z = Math.sign(n) * Math.pow(Math.abs(n), e) * hd, rim = i % 4 === 0, q = rim ? 1 : Math.sqrt(t);
          return [x * q, y + (rim ? (t - .5) * th : th / 2), z * q, tone];
        };
      }
      return build([
        [34, plate(.82, .74, .52, 0, .12, 0)],
        [12, box(0, .3, 0, .42, .1, .32, 1)],
        [28, plate(-.14, .66, .45, 0, .04, 2)],
        [3, box(-.42, -.08, .18, .12, .08, .1, 1)], [3, box(.42, -.08, -.18, .14, .08, .1, 1)], [3, box(.38, -.08, .2, .08, .06, .16, 1)],
        [34, plate(-.72, .74, .52, 0, .2, 0)]
      ]);
    },

    // Wristband with a heartbeat running round it and a sensor pod
    band: function () {
      var W = .5, rx = .86, ry = .7;
      return build([
        [70, function (i, s, t) {
          var a = s * TAU, w = t - .5, inner = i % 4 === 0, k = inner ? .93 : 1;
          var beat = ecg((s * 5) % 1) * .62 - .12;
          var on = !inner && Math.abs(w - beat * .75) < .035 + .05 * Math.abs(Math.sin(a));
          return [Math.cos(a) * rx * k, Math.sin(a) * ry * k, w * W, inner ? 2 : 0];
        }],
        [16, function (i, s, t, n) { var a = n * TAU; return [Math.cos(a) * rx * 1.03, Math.sin(a) * ry * 1.03, (ecg((n * 5) % 1) * .8 - .22) * W * .8 + (s - .5) * .025, 1]; }],
        [12, box(0, ry + .04, 0, .52, .13, .44, 0)],
        [3, function (i, s, t) { var a = s * TAU, r = .07 * Math.sqrt(t); return [Math.cos(a) * r, ry + .12, Math.sin(a) * r, 1]; }]
      ]);
    },

    // Ring with its antenna coil and NFC chip
    ring: function () {
      var R = .74, W = .44;
      return build([
        [70, function (i, s, t) {
          var a = s * TAU, b = t * TAU, c = Math.cos(b), n = Math.sin(b);
          var th = Math.sign(c) * Math.pow(Math.abs(c), .7) * .085, w = Math.sign(n) * Math.pow(Math.abs(n), .55) * W / 2;
          return [Math.cos(a) * (R + th), Math.sin(a) * (R + th), w, 0];
        }],
        [22, function (i, s, t, n) { var a = s * TAU, l = i % 4 - 1.5; return [Math.cos(a) * (R + .1), Math.sin(a) * (R + .1), l * .085, 1]; }],
        [9, box(0, R + .12, 0, .3, .09, .3, 2)]
      ]);
    },

    // Cricket ball in front of the stumps
    cricket: function () {
      var parts = [[64, function (i, s, t, n) {
        var y = 1 - 2 * n, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = Math.cos(a) * r, z = Math.sin(a) * r, d = .5 * x + .866 * y;
        var rows = [.03, .1, .17], seam = rows.some(function (q) { return Math.abs(Math.abs(d) - q) < .016; });
        var k = seam ? .6 : .58;
        return [x * k - .12, y * k - .38, z * k + .32, seam ? 1 : 0];
      }]];
      [-.3, 0, .3].forEach(function (x) {
        parts.push([13, function (i, s, t) { var a = s * TAU; return [x + .3 + Math.cos(a) * .055, -1 + t * 1.85, -.5 + Math.sin(a) * .055, 2]; }]);
      });
      [.15, .45].forEach(function (x) { parts.push([2, function (i, s, t) { var a = s * TAU; return [x + (t - .5) * .28, .89 + Math.cos(a) * .03, -.5 + Math.sin(a) * .03, 2]; }]); });
      return build(parts);
    },

    // CubeSat with its panels out
    cubesat: function () {
      var grid = function (p) { var e = [p[0], p[1], p[2]].filter(function (c) { return Math.abs(Math.abs(c) - .3) < .035; }).length; return e > 1 ? 2 : 0; };
      var cell = function (x0) { return function (p) { return Math.abs(((p[0] - x0) / .18 + 50) % 1 - .5) > .44 || Math.abs((p[2] / .18 + 50) % 1 - .5) > .44 ? 0 : 1; }; };
      var rod = function (x, z, dx, dz) { return function (i, s, t, n) { return [x + dx * n, .3 + n * .62, z + dz * n, 2]; }; };
      return build([
        [44, box(0, 0, 0, .6, .6, .6, grid)],
        [26, box(.72, .1, 0, .76, .03, .56, cell(.72))], [26, box(-.72, .1, 0, .76, .03, .56, cell(-.72))],
        [1.6, rod(.2, .2, .2, .1)], [1.6, rod(-.2, -.2, -.2, -.1)],
        [5, function (i, s, t) { var a = s * TAU; return [Math.cos(a) * .12, Math.sin(a) * .12, .3 + t * .1, 1]; }]
      ]);
    },

    // Globe graticule with the flight from Ahmedabad to Yekaterinburg
    globe: function () {
      var R = .88, A = geo(23.02, 72.57), B = geo(56.84, 60.61);
      var dot = A[0] * B[0] + A[1] * B[1] + A[2] * B[2], w = Math.acos(dot), parts = [];
      var put = function (la, lo, r, tone) { var p = geo(la, lo); return [p[0] * r, p[1] * r, p[2] * r, tone]; };
      parts.push([40, function (i, s, t, n) { var line = i % 18; return put((v(i + 1) - .5) * 178, line * 20 - 180, R, 0); }]);
      [-60, -40, -20, 0, 20, 40, 60].forEach(function (la) { parts.push([5 * Math.cos(la * Math.PI / 180), function (i, s, t, n) { return put(la, n * 360, R, 0); }]); });
      parts.push([9, function (i, s, t, n) {
        var a = Math.sin((1 - n) * w) / Math.sin(w), b = Math.sin(n * w) / Math.sin(w), h = R + .3 * Math.sin(n * Math.PI), j = (s - .5) * .03, q = (t - .5) * .03;
        return [(A[0] * a + B[0] * b) * h + j, (A[1] * a + B[1] * b) * h + q, (A[2] * a + B[2] * b) * h, 1];
      }]);
      [A, B].forEach(function (P) { parts.push([4, function (i, s, t) { var y = 1 - 2 * t, r = Math.sqrt(1 - y * y), a = s * TAU; return [P[0] * R + Math.cos(a) * r * .055, P[1] * R + y * .055, P[2] * R + Math.sin(a) * r * .055, 2]; }]); });
      return build(parts);
    },

    wave: function () { return build([[1, function (i, s, t) { return [(s - .5) * 6, 0, (t - .5) * 4, i % 9 ? 0 : 1]; }]]); },

    signal: function () {
      var rings = [], sum = 0;
      for (var i = 0; i < 13; i++) { rings.push(.08 + i * .077); sum += rings[i]; }
      return build(rings.map(function (r, k) { return [r, function (i, s, t, n) { var a = n * TAU; return [Math.cos(a) * r, Math.sin(a) * r, 0, k % 4 ? 0 : 1]; }]; }));
    },

    calc: function () { return word('+−×÷'); },
    thirteen: function () { return word('13'); },
    grad: function () { return word('2027'); }
  };
  function geo(la, lo) { la *= Math.PI / 180; lo *= Math.PI / 180; return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]; }
  function at(la, lo, r) { return geo(la, lo).map(function (c) { return c * r; }); }

  /* ---------- Scenes: colours, angle, behaviour ---------- */
  // rot [yaw, pitch], spin yaw per second, sway amplitude, size bead size factor, c three bead colours
  var scenes = {
    chip:     { bg: '#ff4a1c', c: ['#fff1e8', '#1c0a05', '#ffc19c'], rot: [-.5, .8], sway: .22, pulse: 1 },
    device:   { bg: '#dfe4e8', c: ['#ff4a1c', '#15181c', '#ffffff'], rot: [.6, .42], sway: .35, labels: [[[.5, .9, .4], 'Body, in Fusion'], [[-.2, .36, .16], 'Microcontroller, in C/C++'], [[.5, -.1, .3], 'PCB, in KiCad']] },
    band:     { bg: '#2a0710', c: ['#f7dde0', '#ff2f55', '#8d2940'], rot: [.75, .34], spin: .22, beat: 1 },
    ring:     { bg: '#aebcff', c: ['#ffffff', '#27318f', '#0b1038'], rot: [.8, .25], spin: .3, size: .95 },
    cricket:  { bg: '#0a5c38', c: ['#d3202f', '#ffffff', '#f4d69a'], rot: [.25, .12], sway: .4 },
    calc:     { bg: '#ffd02e', c: ['#ff4a1c', '#1d1600', '#ffffff'], rot: [-.3, .12], sway: .22 },
    cubesat:  { bg: '#14161a', c: ['#e8ecf0', '#4a78ff', '#ff6a3d'], rot: [.5, .5], spin: .16, float: 1 },
    thirteen: { bg: '#f7b5cd', c: ['#b31b3c', '#5c0a24', '#ffffff'], rot: [-.35, .1], sway: .28 },
    globe:    { bg: '#1437c9', c: ['#a9bcff', '#ff7a45', '#ffffff'], rot: [-1.25, .55], sway: .3, size: .85, labels: [[at(23.02, 72.57, .95), 'Ahmedabad'], [at(56.84, 60.61, .95), 'Yekaterinburg']] },
    wave:     { bg: '#dfe4e8', c: ['#c3ccd4', '#ff8a68', '#ffffff'], rot: [.25, .5], sway: .08, wave: 1, size: 1.2 },
    grad:     { bg: '#8fe0ff', c: ['#0a5674', '#06222e', '#ffffff'], rot: [-.35, .1], sway: .28 },
    signal:   { bg: '#ff4a1c', c: ['#fff1e8', '#1c0a05', '#ffffff'], rot: [-.45, .3], sway: .25, ripple: 1 }
  };
  var rgb = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); };
  Object.keys(scenes).forEach(function (k) { scenes[k].c = scenes[k].c.map(rgb); scenes[k].bg = rgb(scenes[k].bg); });

  var api = { ok: !!gl, set: function () {}, word: function () {}, burst: function () {}, still: function () {}, setBeat: function () {}, drag: function () {}, kick: function () {} };
  if (!gl) return api;

  /* ---------- GL ---------- */
  var vs = 'precision highp float;attribute vec4 a,b;attribute vec3 r;' +
    'uniform float m,t,S,beat,wave,ripple,pulse,burst,vel,size,live;uniform vec2 rot,vp,off,ptr;uniform vec3 c0,c1,c2,bg;varying vec3 col;varying float fog;' +
    'void main(){float p=clamp(m*1.7-r.x*.7,0.,1.);p=p*p*(3.-2.*p);vec3 q=mix(a.xyz,b.xyz,p);float tone=mix(a.w,b.w,p),fly=p*(1.-p)*4.;' +
    'q+=fly*.5*vec3(sin(r.y*40.+t*2.+q.y*3.),cos(r.z*37.+t*1.7+q.x*3.),sin(r.x*31.+t*1.3+q.z*3.));' +
    'float d=length(q);q*=1.+beat*.075;' +
    'q.y+=wave*.15*(sin(q.x*2.6+t*1.3)+cos(q.z*3.1+t));q.z+=ripple*.16*sin(d*11.-t*3.2);' +
    'q+=normalize(q+.0001)*.34*exp(-pow((d-burst*2.2)*5.,2.))*step(.001,burst)*(1.-burst);' +
    'q+=live*.007*vec3(sin(t*1.6+r.x*60.),cos(t*1.9+r.y*60.),sin(t*1.4+r.z*60.));' +
    'float cy=cos(rot.x),sy=sin(rot.x),cx=cos(rot.y),sx=sin(rot.y);q=vec3(q.x*cy+q.z*sy,q.y,-q.x*sy+q.z*cy);q=vec3(q.x,q.y*cx-q.z*sx,q.y*sx+q.z*cx);' +
    'float s=4./max(4.-q.z,.6);vec2 px=q.xy*S*s;px.y+=vel*(r.y-.5)*S*.5;' +
    'vec2 e=px-ptr;float l=length(e)+.001;px+=e/l*S*.3*exp(-l*l/(S*S*.07));' +
    'float g=pulse*smoothstep(.72,1.,sin(d*7.-t*3.+r.z*.5))*step(.5,d);' +
    'col=tone<1.?mix(c0,c1,tone):mix(c1,c2,tone-1.);col=mix(col,c1,g*.85);fog=clamp(.12-q.z*.3,0.,.62);' +
    'gl_Position=vec4(px*2./vp+off,-q.z*.12,1.);gl_PointSize=size*s*(1.+g*.5);}';
  var fs = 'precision mediump float;varying vec3 col;varying float fog;uniform vec3 bg;void main(){vec2 p=gl_PointCoord*2.-1.;p.y=-p.y;float r=dot(p,p);if(r>1.)discard;' +
    'vec3 n=vec3(p,sqrt(1.-r));float l=max(dot(n,normalize(vec3(-.5,.75,.6))),0.);vec3 c=col*(.5+.62*l)+pow(l,22.)*.45;c=mix(c,bg,fog);' +
    'gl_FragColor=vec4(c,1.)*smoothstep(1.,.78,r);}';
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
  var P = gl.createProgram(), U = {};
  gl.attachShader(P, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(P); gl.useProgram(P);
  'm t S beat wave ripple pulse burst vel size live rot vp off ptr c0 c1 c2 bg'.split(' ').forEach(function (k) { U[k] = gl.getUniformLocation(P, k); });
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.clearColor(0, 0, 0, 0);
  function buf(name, data, n) {
    var B = gl.createBuffer(), loc = gl.getAttribLocation(P, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, B); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0);
    return B;
  }
  var rnd = new Float32Array(N * 3).map(Math.random), from = new Float32Array(N * 4), to;
  for (var i = 0; i < N; i++) { var a = Math.random() * TAU, d = 1.15 * Math.sqrt(Math.random()); from.set([Math.cos(a) * d, (Math.random() - .5) * .9, Math.sin(a) * d, 0], i * 4); }
  var cache = {};
  function shape(k) { return cache[k] || (cache[k] = shapes[k]()); }

  /* ---------- State ---------- */
  var name = 'chip', S = scenes.chip, morph = 0, time = 0, last = 0, still = false, W, H, narrow, dpr;
  var cur = { c: S.c.map(function (c) { return c.slice(); }), bg: S.bg.slice(), yaw: S.rot[0] - 1.4, pitch: S.rot[1], x: 0, y: 0, s: 0, size: 1, wave: 0, ripple: 0, pulse: 1 };
  var dragYaw = 0, dragV = 0, ptr = [1e5, 1e5], aim = [1e5, 1e5], vel = 0, burst = 0, bpm = 66, beatT = 0, spun = 0;
  to = shape('chip');
  var Ba = buf('a', from, 4), Bb = buf('b', to, 4); buf('r', rnd, 3);

  var box2 = document.getElementById('labels');
  function labels() { box2.innerHTML = ''; (S.labels || []).forEach(function (l) { var s = document.createElement('span'); s.textContent = l[1]; box2.appendChild(s); }); box2.className = ''; }

  function target(next) {
    // Freeze wherever the swarm is now, then head for the next shape
    for (var i = 0; i < N; i++) {
      var p = Math.min(1, Math.max(0, morph * 1.7 - rnd[i * 3] * .7)); p = p * p * (3 - 2 * p);
      for (var j = i * 4; j < i * 4 + 4; j++) from[j] += (to[j] - from[j]) * p;
    }
    to = next; morph = still ? 1 : 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, Ba); gl.bufferData(gl.ARRAY_BUFFER, from, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, Bb); gl.bufferData(gl.ARRAY_BUFFER, to, gl.DYNAMIC_DRAW);
    draw();
  }
  function size() {
    W = innerWidth; H = innerHeight; narrow = W <= 860; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr; gl.viewport(0, 0, canvas.width, canvas.height); draw();
  }
  function goal() {
    if (name === 'wave') return { x: 0, y: -.32, s: Math.max(W * .3, H * .4) };
    if (narrow) return { x: 0, y: name === 'chip' ? .42 : .38, s: Math.min(W * .36, H * .2) * (name === 'chip' ? 1.15 : 1) };
    return { x: name === 'chip' ? .44 : .48, y: name === 'chip' ? .4 : -.02, s: Math.min(W * .205, H * .37) };
  }

  function step(dt) {
    var g = goal(), k = still ? 1 : 1 - Math.exp(-dt * 3.2), L = function (a, b) { return a + (b - a) * k; };
    if (!cur.s) { cur.x = g.x; cur.y = g.y; cur.s = g.s; }
    cur.x = L(cur.x, g.x); cur.y = L(cur.y, g.y); cur.s = L(cur.s, g.s);
    cur.c.forEach(function (c, i) { for (var j = 0; j < 3; j++) c[j] = L(c[j], S.c[i][j]); });
    for (var j = 0; j < 3; j++) cur.bg[j] = L(cur.bg[j], S.bg[j]);
    ['wave', 'ripple', 'pulse'].forEach(function (n) { cur[n] = L(cur[n], S[n] || 0); });
    cur.size = L(cur.size, S.size || 1);
    if (!still) {
      time += dt; morph = Math.min(1, morph + dt / 1.7); spun += dt * (S.spin || 0);
      dragYaw += dragV * dt; dragV *= Math.exp(-dt * 2.2);
      vel *= Math.exp(-dt * 5); if (burst) { burst += dt * .75; if (burst >= 1) burst = 0; }
      beatT += dt * bpm / 60;
      var q = 1 - Math.exp(-dt * 9); if (ptr[0] > 5e4) ptr = aim.slice(); ptr[0] += (aim[0] - ptr[0]) * q; ptr[1] += (aim[1] - ptr[1]) * q;
    }
    var full = S.rot[0] + dragYaw + spun + (S.sway || 0) * Math.sin(time * .6);
    cur.yaw = L(cur.yaw, full); cur.pitch = L(cur.pitch, S.rot[1] + (S.float ? Math.sin(time * .5) * .15 : 0));
  }

  function draw() {
    if (!W) return;
    var f = beatT % 1, beat = S.beat && !still ? Math.exp(-f * 9) + .55 * Math.exp(-Math.pow((f - .22) * 12, 2)) : 0;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var px = cur.s * dpr;
    gl.uniform1f(U.m, morph); gl.uniform1f(U.t, time); gl.uniform1f(U.S, px); gl.uniform1f(U.beat, beat); gl.uniform1f(U.wave, cur.wave);
    gl.uniform1f(U.ripple, cur.ripple); gl.uniform1f(U.pulse, cur.pulse * (still ? 0 : 1)); gl.uniform1f(U.burst, burst); gl.uniform1f(U.vel, vel);
    gl.uniform1f(U.size, px * (small ? .05 : .038) * cur.size); gl.uniform1f(U.live, still ? 0 : 1);
    gl.uniform2f(U.rot, cur.yaw, cur.pitch); gl.uniform2f(U.vp, canvas.width, canvas.height); gl.uniform2f(U.off, cur.x, cur.y);
    var ox = (cur.x + 1) / 2 * W, oy = (1 - cur.y) / 2 * H;
    gl.uniform2f(U.ptr, still ? 1e6 : (ptr[0] - ox) * dpr, still ? 1e6 : (oy - ptr[1]) * dpr);
    gl.uniform3fv(U.c0, cur.c[0]); gl.uniform3fv(U.c1, cur.c[1]); gl.uniform3fv(U.c2, cur.c[2]); gl.uniform3fv(U.bg, cur.bg);
    gl.drawArrays(gl.POINTS, 0, drawn);

    if (S.labels && box2.children.length) {
      var cy = Math.cos(cur.yaw), sy = Math.sin(cur.yaw), cx = Math.cos(cur.pitch), sx = Math.sin(cur.pitch);
      S.labels.forEach(function (l, i) {
        var p = l[0], x = p[0] * cy + p[2] * sy, z = -p[0] * sy + p[2] * cy, y = p[1] * cx - z * sx; z = p[1] * sx + z * cx;
        var s = 4 / (4 - z), el = box2.children[i], X = ox + x * cur.s * s + 14, Y = oy - y * cur.s * s - 14;
        X = Math.min(X, W - el.offsetWidth - 12);
        el.style.transform = 'translate(' + X.toFixed(1) + 'px,' + Y.toFixed(1) + 'px)';
      });
      box2.className = morph > .8 && api.showLabels !== false ? 'on' : '';
    }
  }

  var slow = 0;
  function loop(now) {
    if (still || document.hidden) { last = 0; return; }
    raf = requestAnimationFrame(loop);
    var raw = last ? (now - last) / 1000 : .016; last = now;
    if (raw > .04 && raw < .3) slow++; else if (slow) slow -= .25;
    if (slow > 40 && drawn > N * .45) { drawn = Math.floor(drawn * .75); slow = 0; } // lighten up on slow devices
    step(Math.min(raw, .05)); draw();
  }
  var raf = 0;
  function run() { last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !still) run(); });
  addEventListener('resize', size);
  addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') aim = [e.clientX, e.clientY]; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { aim = [1e5, 1e5]; ptr = aim.slice(); });

  api.set = function (n) {
    if (n === name || !scenes[n]) return;
    name = n; S = scenes[n]; dragYaw = dragV = spun = 0; labels(); target(shape(n));
    cur.yaw = Math.atan2(Math.sin(cur.yaw), Math.cos(cur.yaw));
    if (still) { step(1); draw(); }
  };
  api.word = function (str) { target(word(str)); if (still) draw(); };
  api.burst = function () { burst = .01; };
  api.setBeat = function (b) { bpm = b; beatT = 0; };
  api.beatNow = function () { beatT = 0; };
  api.drag = function (dx, v) { dragYaw += dx / cur.s; cur.yaw += dx / cur.s; dragV = v / cur.s; if (still) draw(); };
  api.kick = function (v) { vel = Math.max(-1, Math.min(1, vel + v)); };
  api.redraw = draw;
  api.still = function (on) { still = on; if (on) { morph = 1; step(1); draw(); } else run(); };

  // Number shapes depend on the display font; rebuild any made before it arrived
  if (document.fonts && document.fonts.load) document.fonts.load('900 100px Anybody', 'MD0123456789').then(function () {
    cache = {}; to = shape(name);
    gl.bindBuffer(gl.ARRAY_BUFFER, Bb); gl.bufferData(gl.ARRAY_BUFFER, to, gl.DYNAMIC_DRAW);
  }).catch(function () {});

  size(); step(0); draw(); run();
  return api;
})();
