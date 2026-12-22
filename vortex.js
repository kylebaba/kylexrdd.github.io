// XRDD girdabi: tam ekran nokta izgarasi, WebGL ile canli hesaplanir.
// 1. gecis: her hucrenin parlakligi kucuk bir dokuya yazilir (hucre basina 1 piksel)
// 2. gecis: o doku, parlakliga gore buyuyen karelere cevrilir
(function () {
  // --- Ayarlar ---
  var CELL = 6;          // hucre araligi (px)
  var SPEED = 0.8;       // hareket hizi
  var HOLE = 0.35;       // ortadaki bosluk (1 = ekranin kisa kenarinin yarisi)
  var LOGO_W = 0.47;     // logo genisligi (ayni birim)
  var POINTER = 1;       // imlece tepki, 0 = kapali

  var canvas = document.getElementById("vortex");
  var logo = document.getElementById("logo");
  var links = document.getElementById("links");
  var root = document.documentElement;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  var VERT = "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }";

  var FIELD = [
    "precision highp float;",
    "uniform vec2 uGrid;",     // hucre sayisi
    "uniform float uScale;",   // 1 birim kac hucre
    "uniform float uTime, uHole;",
    "uniform vec4 uClear;",    // alttaki linklerin alani: xy merkez, zw yari boyut
    "uniform vec3 uPointer;",  // xy konum, z etki (0-1)

    "float hash(vec3 p) {",
    "  p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32);",
    "  return fract((p.x + p.y) * p.z);",
    "}",
    "float noise(vec3 p) {",   // -1..1
    "  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);",
    "  vec2 e = vec2(0.0, 1.0);",
    "  float a = mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y);",
    "  float b = mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + 1.0), f.x), f.y);",
    "  return mix(a, b, f.z) * 2.0 - 1.0;",
    "}",
    "mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }",

    "void main() {",
    "  vec2 cell = floor(gl_FragCoord.xy);",
    "  vec2 p = (cell + 0.5 - uGrid * 0.5) / uScale;",
    "  float t = uTime;",
    "  float r = length(p) + 1e-4;",
    "  vec2 dir = p / r;",

    // Deligin kenari: yone gore dalgalanir, imlece dogru esner
    "  float pull = uPointer.z * min(length(uPointer.xy) * 1.5, 1.0);",
    "  float facing = dot(dir, uPointer.xy / (length(uPointer.xy) + 1e-4));",
    "  float edge = uHole + 0.07 * noise(vec3(dir * 0.95 + 7.5, t * 0.9))",
    "             + 0.014 * noise(vec3(dir * 2.1 + 3.3, t * 1.2))",
    "             + 0.09 * pull * smoothstep(0.1, 1.0, facing);",
    "  float d = r - edge;",

    // Halka: parlak ve kalin taraf cevrede gezinir
    "  float side = 0.5 + 0.5 * noise(vec3(dir * 1.1 - 5.0, t * 0.7));",
    "  float width = mix(0.09, 0.42, side * side);",
    "  float soft = mix(0.012, 0.16, smoothstep(0.55, 0.9, 0.5 + 0.5 * noise(vec3(dir * 0.9 + 21.0, t * 0.6))));",
    "  float inside = smoothstep(0.0, soft, d);",
    "  float ring = exp(-max(d, 0.0) / width);",

    // Dis alan: girdap gibi burulan bosluklar
    "  vec2 q = rot(1.1 * log(r) - t * 0.5) * p;",
    "  float n = noise(vec3(q * 1.6, t * 0.5)) + 0.35 * noise(vec3(q * 3.4 + 11.0, t * 0.6));",
    "  float field = smoothstep(-0.16, 0.10, n + 0.10 + 0.45 * ring);",
    "  float outer = field * mix(0.34, 0.12, smoothstep(0.4, 1.5, r));",

    "  float v = inside * max(ring * mix(0.62, 1.05, side) * mix(0.5, 1.0, field), outer);",
    "  vec2 toP = p - uPointer.xy;",
    "  v += inside * uPointer.z * 0.35 * exp(-dot(toP, toP) / 0.035);",

    // Yumusak isima (g) kumlanmadan once alinir
    "  float glow = inside * ring * 0.6 + inside * outer * 0.5;",

    // Linklerin arkasini ac ki yazi okunsun
    "  vec2 b = max(abs(p - uClear.xy) - uClear.zw, 0.0);",
    "  float open = smoothstep(0.0, 0.14, length(b) + 0.02 * noise(vec3(p * 9.0, t)));",
    "  v *= open; glow *= open;",
    "  float g1 = hash(vec3(cell, 1.0)), g2 = hash(vec3(cell, floor(t * 9.0) + 2.0));",
    "  v *= 0.66 + 0.5 * g1 + 0.18 * g2;",
    "  gl_FragColor = vec4(clamp(v, 0.0, 1.0), clamp(glow, 0.0, 1.0), 0.0, 1.0);",
    "}"
  ].join("\n");

  var DOTS = [
    "precision highp float;",
    "uniform sampler2D uField;",
    "uniform vec2 uRes, uGrid, uOffset;",
    "uniform float uPitch;",
    "uniform vec3 uBg, uDot;",
    "void main() {",
    "  vec2 px = gl_FragCoord.xy + uOffset;",
    "  vec2 cell = floor(px / uPitch);",
    "  float v = texture2D(uField, (cell + 0.5) / uGrid).r;",
    "  float glow = texture2D(uField, px / uPitch / uGrid).g;",

    "  vec2 s = (gl_FragCoord.xy - uRes * 0.5) / (0.5 * uRes);",
    "  vec3 col = uBg * (1.0 - 0.24 * smoothstep(0.4, 2.0, dot(s, s))) + vec3(0.03, 0.045, 0.03) * exp(-dot(s, s) * 6.0);",
    "  col = mix(col, uDot, glow * 0.2);",

    // Kare kenari tam piksele yuvarlanir ki net gorunsun
    "  float size = floor(uPitch * mix(0.2, 0.72, smoothstep(0.08, 0.85, v)) + 0.5);",
    "  vec2 l = floor(px - cell * uPitch) - floor((uPitch - size) * 0.5);",
    "  float on = step(0.0, l.x) * step(0.0, l.y) * step(l.x, size - 1.0) * step(l.y, size - 1.0);",
    "  float a = smoothstep(0.03, 0.5, v) * 0.85 + 0.15 * step(0.05, v);",
    "  gl_FragColor = vec4(mix(col, uDot, on * a), 1.0);",
    "}"
  ].join("\n");

  function hex(name) {
    var n = parseInt(getComputedStyle(root).getPropertyValue(name).trim().slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  var clear = [0, 0, 0, 0];
  var gl, field, dots, tex, fbo, W, H, cols, rows, pitch, scale;

  function program(frag) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]].forEach(function (s) {
      var sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    });
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "shader");
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p: p, u: u };
  }

  function init() {
    field = program(FIELD);
    dots = program(DOTS);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fbo = gl.createFramebuffer();
  }

  // Dar ve uzun ekranda sekil kisa kenardan biraz tasar, yoksa logo cok kucuk kalir
  function unit() {
    var w = root.clientWidth, h = root.clientHeight;
    return Math.max(Math.min(w, h) * 0.5, Math.min(w * 0.85, h * 0.5));
  }

  function resize() {
    logo.style.width = Math.round(unit() * LOGO_W) + "px";
    if (!gl) return;
    var dpr = window.devicePixelRatio || 1;
    W = canvas.width = Math.max(1, Math.round(root.clientWidth * dpr));
    H = canvas.height = Math.max(1, Math.round(root.clientHeight * dpr));
    pitch = Math.max(3, Math.round(CELL * dpr));
    cols = Math.ceil(W / pitch) + 1;
    rows = Math.ceil(H / pitch) + 1;
    scale = unit() * dpr / pitch;
    var r = links.getBoundingClientRect(), u = unit();
    clear = [
      (r.left + r.width / 2 - root.clientWidth / 2) / u,
      (root.clientHeight / 2 - r.top - r.height / 2) / u,
      r.width / 2 / u,
      r.height / 4 / u
    ];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  }

  // Imlec: hedefe yumusakca yaklasir, ayrilinca etkisi soner
  var ptr = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
  function point(e) {
    var u = unit();
    ptr.tx = (e.clientX - root.clientWidth / 2) / u;
    ptr.ty = (root.clientHeight / 2 - e.clientY) / u;
    if (ptr.z < 0.02) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
    ptr.tz = POINTER;
  }
  function leave() { ptr.tz = 0; }

  function draw() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, cols, rows);
    gl.useProgram(field.p);
    gl.uniform2f(field.u.uGrid, cols, rows);
    gl.uniform1f(field.u.uScale, scale);
    gl.uniform1f(field.u.uTime, time);
    gl.uniform1f(field.u.uHole, HOLE);
    gl.uniform4fv(field.u.uClear, clear);
    gl.uniform3f(field.u.uPointer, ptr.x, ptr.y, ptr.z);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(dots.p);
    gl.uniform2f(dots.u.uRes, W, H);
    gl.uniform2f(dots.u.uGrid, cols, rows);
    // Izgarayi ortala
    gl.uniform2f(dots.u.uOffset, Math.floor((cols * pitch - W) / 2), Math.floor((rows * pitch - H) / 2));
    gl.uniform1f(dots.u.uPitch, pitch);
    gl.uniform3fv(dots.u.uBg, bg);
    gl.uniform3fv(dots.u.uDot, dot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  var time = 40 + Math.random() * 400, last = 0, raf = 0, bg, dot;
  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += dt * SPEED;
    var k = 1 - Math.exp(-dt * 6);
    ptr.x += (ptr.tx - ptr.x) * k;
    ptr.y += (ptr.ty - ptr.y) * k;
    ptr.z += (ptr.tz - ptr.z) * k * 0.6;
    draw();
    raf = requestAnimationFrame(frame);
  }

  function run() {
    cancelAnimationFrame(raf);
    if (still.matches) { ptr.z = ptr.tz = 0; draw(); } // hareketi kapatanlara sabit kare
    else { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function start() {
    init();
    bg = hex("--bg");
    dot = hex("--dot");
    resize();
    run();
  }

  gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  window.addEventListener("resize", function () {
    resize();
    if (gl && still.matches && !gl.isContextLost()) draw();
  });
  if (!gl) { canvas.remove(); resize(); return; } // WebGL yoksa duz zeminde logo

  canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); cancelAnimationFrame(raf); });
  canvas.addEventListener("webglcontextrestored", start);
  try { start(); } catch (err) { console.error(err); gl = null; canvas.remove(); resize(); return; }

  window.addEventListener("pointermove", point);
  window.addEventListener("pointerdown", point);
  window.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") leave(); });
  window.addEventListener("pointercancel", leave);
  root.addEventListener("pointerleave", leave);
  if (still.addEventListener) still.addEventListener("change", run);
})();
