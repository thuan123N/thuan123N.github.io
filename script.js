// Hero scanner: lit 3D parts drawn on a 2D canvas, with tracking overlay and short glitches.
// The overlay numbers are the canvas positions of the tracked points, not measurements.
(() => {
  const canvas = document.querySelector('.scan canvas');
  const button = document.querySelector('.scan button');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const TAU = Math.PI * 2;
  const CYCLE = 8000;   // one full turn per part
  const GLITCH = 280;   // ms, at the part change and half way through
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // ---- Geometry: faces are { p: points, n: normal, t?: brushed direction, c: base tone, bias? }
  const polar = (r, a, z) => [r * Math.cos(a), r * Math.sin(a), z];

  const ring = (r0, r1, z, dir, seg, rows, c) => {
    const out = [];
    for (let j = 0; j < rows; j++) {
      const a0 = r0 + (r1 - r0) * j / rows, a1 = r0 + (r1 - r0) * (j + 1) / rows;
      for (let i = 0; i < seg; i++) {
        const u = i / seg * TAU, v = (i + 1) / seg * TAU, m = (u + v) / 2;
        out.push({ p: [polar(a0, u, z), polar(a1, u, z), polar(a1, v, z), polar(a0, v, z)], n: [0, 0, dir], t: [-Math.sin(m), Math.cos(m), 0], c });
      }
    }
    return out;
  };
  const tube = (r, z0, z1, dir, seg, tone) => Array.from({ length: seg }, (_, i) => {
    const u = i / seg * TAU, v = (i + 1) / seg * TAU, m = (u + v) / 2;
    return { p: [polar(r, u, z0), polar(r, v, z0), polar(r, v, z1), polar(r, u, z1)], n: [dir * Math.cos(m), dir * Math.sin(m), 0], c: typeof tone === 'function' ? tone(i) : tone };
  });
  const spot = (x, y, r, z, dir, c, seg = 12) => ({
    p: Array.from({ length: seg }, (_, i) => [x + r * Math.cos(i / seg * TAU), y + r * Math.sin(i / seg * TAU), z]),
    n: [0, 0, dir], c, bias: 0.12,
  });
  const box = (x0, x1, y0, y1, z0, z1, c, div = 1) => {
    const out = [];
    const side = (make, n) => {
      for (let i = 0; i < div; i++) for (let j = 0; j < div; j++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        out.push({ p: q.map(([a, b]) => make(a / div, b / div)), n, c });
      }
    };
    const X = (k) => x0 + (x1 - x0) * k, Y = (k) => y0 + (y1 - y0) * k, Z = (k) => z0 + (z1 - z0) * k;
    side((a, b) => [X(a), Y(b), z1], [0, 0, 1]); side((a, b) => [X(a), Y(b), z0], [0, 0, -1]);
    side((a, b) => [x1, Y(a), Z(b)], [1, 0, 0]); side((a, b) => [x0, Y(a), Z(b)], [-1, 0, 0]);
    side((a, b) => [X(a), y1, Z(b)], [0, 1, 0]); side((a, b) => [X(a), y0, Z(b)], [0, -1, 0]);
    return out;
  };
  const map = (faces, f) => faces.map((q) => ({ ...q, p: q.p.map((v) => f(v, 1)), n: f(q.n, 0), t: q.t && f(q.t, 0) }));
  const turn = (a, dx = 0, dy = 0) => ([x, y, z], w) => [x * Math.cos(a) - y * Math.sin(a) + dx * w, x * Math.sin(a) + y * Math.cos(a) + dy * w, z];
  const lay = ([x, y, z]) => [x, z, -y]; // build flat, then stand the z axis up

  function brakeDisc() {
    const f = [
      ...ring(0.78, 1.5, 0.13, 1, 144, 2, 1), ...ring(0.78, 1.5, -0.13, -1, 144, 2, 1),
      ...tube(1.5, -0.13, -0.05, 1, 72, 0.9), ...tube(1.5, 0.05, 0.13, 1, 72, 0.9),
      ...tube(1.5, -0.05, 0.05, 1, 72, (i) => (i % 2 ? 0.12 : 0.6)),
      ...tube(0.78, -0.13, 0.13, -1, 48, 0.35),
      ...tube(0.74, 0.0, 0.42, 1, 48, 0.55), ...ring(0.27, 0.74, 0.42, 1, 96, 1, 0.7),
      ...ring(0.27, 0.74, 0.3, -1, 48, 2, 0.4), ...tube(0.27, 0.0, 0.42, -1, 32, 0.4),
      ...ring(0.74, 0.78, 0.05, 1, 48, 1, 0.12),
    ];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + 0.3;
      f.push(spot(0.5 * Math.cos(a), 0.5 * Math.sin(a), 0.07, 0.421, 1, 0.03));
    }
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * TAU, r = 0.94 + (i % 4) * 0.14;
      f.push(spot(r * Math.cos(a), r * Math.sin(a), 0.032, 0.131, 1, 0.02, 8), spot(r * Math.cos(a), r * Math.sin(a), 0.032, -0.131, -1, 0.02, 8));
    }
    return { faces: f, tilt: 0.22, tags: [['ABS', polar(1.5, 2.3, 0.13)], ['ESP', polar(1.22, 0.5, 0.13)], ['TCS', polar(1.1, 3.9, 0.13)], ['IBOOSTER', polar(0.5, 5.4, 0.42)]] };
  }

  function ecu() {
    const f = [...box(-1.3, 1.3, -0.8, 0.95, -0.22, 0.2, 0.9, 6), ...box(-1.55, -1.3, 0.45, 0.8, -0.22, -0.1, 0.5), ...box(1.3, 1.55, 0.45, 0.8, -0.22, -0.1, 0.5),
      ...box(-1.55, -1.3, -0.65, -0.3, -0.22, -0.1, 0.5), ...box(1.3, 1.55, -0.65, -0.3, -0.22, -0.1, 0.5)];
    for (let i = 0; i < 11; i++) { const x = -1.1 + i * 0.22; f.push(...box(x - 0.045, x + 0.045, -0.55, 0.75, 0.2, 0.36, 1.25, 2).map((q) => ({ ...q, bias: 0.1 }))); }
    for (const x of [-0.65, 0.65]) {
      f.push(...box(x - 0.5, x + 0.5, -1.1, -0.8, -0.17, 0.15, 0.45, 3));
      for (let i = 0; i < 8; i++) f.push(...box(x - 0.42 + i * 0.12 - 0.02, x - 0.42 + i * 0.12 + 0.02, -1.24, -1.1, -0.03, 0.01, 1));
    }
    return { faces: f, tilt: 0.38, tags: [['CAN', [-0.65, -1.15, 0]], ['UDS', [1.3, 0.95, 0.2]], ['DTC', [-1.1, 0.75, 0.36]], ['EPS', [0.9, -0.3, 0.36]]] };
  }

  function quadcopter() {
    const f = [...box(-0.36, 0.36, -0.36, 0.36, -0.08, 0.04, 0.6, 3), ...box(-0.26, 0.26, -0.26, 0.26, 0.12, 0.3, 0.9, 2), ...box(-0.2, 0.2, -0.3, 0.3, -0.28, -0.08, 0.3, 2)];
    const hubs = [];
    for (let i = 0; i < 4; i++) {
      const a = TAU / 8 + i * TAU / 4, x = 1.15 * Math.cos(a), y = 1.15 * Math.sin(a);
      hubs.push([x, y]);
      for (let k = 0; k < 5; k++) f.push(...map(box(0.3 + k * 0.17, 0.47 + k * 0.17, -0.07, 0.07, -0.05, 0.03, 0.75), turn(a)));
      f.push(...map([...tube(0.15, 0.0, 0.24, 1, 18, (n) => (n % 3 ? 0.9 : 0.25)), ...ring(0.02, 0.15, 0.24, 1, 18, 1, 1)], turn(0, x, y)));
      f.push(...map(box(-0.04, 0.04, -0.04, 0.04, -0.5, -0.05, 0.5, 1), turn(a, x * 0.9, y * 0.9)));
    }
    const still = map(f, lay);
    const blades = (time) => hubs.flatMap(([x, y], i) => map([
      ...box(-0.56, 0.56, -0.045, 0.045, 0.29, 0.3, 1),
      { ...spot(0, 0, 0.58, 0.295, 1, 1, 32), ghost: true },
    ], turn((i % 2 ? 1 : -1) * time * 0.013 + i, x, y)).map((q) => ({ ...q, p: q.p.map(lay), n: lay(q.n) })));
    const at = (x, y, z) => lay([x, y, z]);
    return { faces: still, live: blades, tilt: 0.5, tags: [['PID', at(0, 0, 0.3)], ['PWM', at(...hubs[0], 0.24)], ['MPU6050', at(...hubs[2], 0)], ['STM32', at(0.36, -0.36, 0)]] };
  }

  const parts = [brakeDisc(), ecu(), quadcopter()];

  // ---- Rendering
  const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
  const [solid, sctx] = layer(), [cool, coolCtx] = layer(), [hot, hotCtx] = layer(), [glow, glowCtx] = layer(), [blur, blurCtx] = layer();
  const LAMP = [-1.5, 2, 2.8], RIM = norm([0.95, -0.25, 0.1]);
  const GLOW = 96, PAD = 12; // low-res glow buffer, with room for the blur to spread
  const COOL = 'rgba(95,224,230,.6)';
  const CAM = 6.5;
  let size = 0, dpr = 1;

  function resize() {
    const css = canvas.clientWidth;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const next = Math.round(css * dpr);
    if (!next || next === size) return false;
    size = next;
    for (const c of [canvas, solid, cool, hot]) c.width = c.height = size;
    glow.width = glow.height = blur.width = blur.height = GLOW + PAD * 2;
    return true;
  }

  const camera = (angle, tilt) => {
    const ca = Math.cos(angle), sa = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt);
    return ([x, y, z]) => { const X = x * ca + z * sa, Z = z * ca - x * sa; return [X, y * ct - Z * st, y * st + Z * ct]; };
  };
  const project = ([x, y, z]) => { const k = size * 0.26 * CAM / (CAM - z); return [size / 2 + x * k, size / 2 - y * k]; };

  function drawSolid(part, angle, time) {
    const view = camera(angle, part.tilt), list = [];
    for (const q of part.live ? part.faces.concat(part.live(time)) : part.faces) {
      const n = view(q.n), p = q.p.map(view);
      const mid = [0, 1, 2].map((i) => p.reduce((s, v) => s + v[i], 0) / p.length);
      const facing = dot(n, [-mid[0], -mid[1], CAM - mid[2]]);
      if (facing <= 0 && !q.ghost) continue;
      const key = norm(LAMP.map((v, i) => v - mid[i])), eye = norm([-mid[0], -mid[1], CAM - mid[2]]);
      const half = norm(key.map((v, i) => v + eye[i])), lit = Math.max(0, dot(n, key));
      let shine = Math.pow(Math.max(0, dot(n, half)), 24) * 0.45;
      if (q.t) { const along = dot(view(q.t), half); shine = Math.pow(1 - along * along, 14) * 0.75 * Math.sqrt(lit); }
      const tone = q.c * (0.07 + 0.5 * lit + shine), edge = q.c * Math.pow(Math.max(0, dot(n, RIM)), 3) * 0.42;
      const rgb = [tone + edge * 0.3, tone + edge * 0.88, tone * 1.02 + edge * 0.92].map((v) => Math.min(255, v * 255) | 0);
      list.push({ p: p.map(project), z: mid[2] + (q.bias || 0), color: q.ghost ? 'rgba(190,240,245,.09)' : `rgb(${rgb})`, ghost: q.ghost });
    }
    list.sort((a, b) => a.z - b.z);
    sctx.clearRect(0, 0, size, size);
    for (const { p, color, ghost } of list) {
      sctx.beginPath();
      // Grow each face by a fraction of a pixel to hide the seams; much cheaper than stroking it.
      const grow = ghost ? 0 : 0.6 * dpr;
      const cx = p.reduce((s, v) => s + v[0], 0) / p.length, cy = p.reduce((s, v) => s + v[1], 0) / p.length;
      p.forEach(([x, y], i) => {
        const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1, px = x + dx / l * grow, py = y + dy / l * grow;
        if (i) sctx.lineTo(px, py); else sctx.moveTo(px, py);
      });
      sctx.closePath();
      sctx.fillStyle = color;
      sctx.fill();
    }
    return view;
  }

  function tint(target, color, y = 0, h = size) {
    target.globalCompositeOperation = 'source-over';
    target.clearRect(0, y, size, h);
    target.drawImage(solid, 0, y, size, h, 0, y, size, h);
    target.globalCompositeOperation = 'source-atop';
    target.fillStyle = color;
    target.fillRect(0, y, size, h);
  }

  const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

  function compose(time, glitch) {
    ctx.clearRect(0, 0, size, size);
    const full = GLOW + PAD * 2, k = size / GLOW;
    glowCtx.clearRect(0, 0, full, full);
    glowCtx.drawImage(solid, PAD, PAD, GLOW, GLOW);
    let from = glow, to = blur, toCtx = blurCtx;
    for (const d of [1, 2, 3, 2]) {
      toCtx.clearRect(0, 0, full, full);
      toCtx.globalCompositeOperation = 'lighter';
      toCtx.globalAlpha = 0.25;
      for (const [x, y] of [[-d, -d], [d, -d], [d, d], [-d, d]]) toCtx.drawImage(from, x, y);
      toCtx.globalCompositeOperation = 'source-over';
      toCtx.globalAlpha = 1;
      [from, to] = [to, from];
      toCtx = toCtx === blurCtx ? glowCtx : blurCtx;
    }
    ctx.globalAlpha = 0.6;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, -PAD * k, -PAD * k, full * k, full * k);
    ctx.globalAlpha = 1;
    if (!glitch) {
      ctx.drawImage(solid, 0, 0);
    } else {
      tint(coolCtx, COOL);
      tint(hotCtx, 'rgba(255,122,61,.75)');
      const seed = Math.floor(time / 70);
      for (let y = 0, i = 0; y < size; i++) {
        const h = Math.min(size - y, Math.ceil(size * (0.015 + noise(seed + i * 3.7) * 0.09)));
        const dx = noise(seed * 1.3 + i) > 0.4 ? (noise(seed + i * 9.1) - 0.5) * size * 0.16 * glitch : 0;
        const split = size * 0.014 * glitch;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(cool, 0, y, size, h, dx - split, y, size, h);
        ctx.drawImage(hot, 0, y, size, h, dx + split, y, size, h);
        ctx.globalCompositeOperation = 'source-over';
        if (noise(seed + i * 5.3) > 0.35) ctx.drawImage(solid, 0, y, size, h, dx, y, size, h);
        y += h;
      }
    }
    // Scan band: a slice of the part shifted and tinted as it sweeps down.
    const h = Math.round(size * 0.05), y = Math.round(((time / 5200) % 1) * (size + h) - h), top = Math.max(0, y), part = Math.min(size, y + h) - top;
    if (part > 0) {
      if (!glitch) tint(coolCtx, COOL, top, part);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(cool, 0, top, size, part, size * 0.012, top, size, part);
      ctx.globalAlpha = 1;
    }
  }

  function overlay(part, view) {
    const u = dpr, pts = part.tags.map(([, v]) => project(view(v)));
    ctx.strokeStyle = 'rgba(242,245,245,.38)';
    ctx.lineWidth = u;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.textBaseline = 'top';
    part.tags.forEach(([name], i) => {
      const [x, y] = pts[i], b = 11 * u, c = 5 * u;
      ctx.strokeStyle = '#f2f5f5';
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + sx * b, y + sy * (b - c)); ctx.lineTo(x + sx * b, y + sy * b); ctx.lineTo(x + sx * (b - c), y + sy * b);
      }
      ctx.stroke();
      const pos = `X${String(Math.round(x / u)).padStart(3, '0')} Y${String(Math.round(y / u)).padStart(3, '0')}`;
      ctx.font = `500 ${11 * u}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
      const w = Math.max(ctx.measureText(name).width, ctx.measureText(pos).width) + 10 * u;
      const lx = Math.min(size - w, Math.max(0, x < size / 2 ? x - b - w - 4 * u : x + b + 4 * u)), ly = y - 16 * u;
      ctx.fillStyle = 'rgba(5,6,7,.78)';
      ctx.fillRect(lx, ly, w, 32 * u);
      ctx.fillStyle = '#f2f5f5';
      ctx.fillText(name, lx + 5 * u, ly + 4 * u);
      ctx.fillStyle = '#98a3a6';
      ctx.fillText(pos, lx + 5 * u, ly + 17 * u);
    });
  }

  function render(time) {
    if (!size) return;
    const phase = (time % CYCLE) / CYCLE, part = parts[Math.floor(time / CYCLE) % parts.length];
    // Each part enters and leaves edge-on, so the change happens at its thinnest view.
    const angle = -Math.PI / 2 + phase * TAU;
    const since = Math.min(...[0, 0.5, 1].map((p) => Math.abs(phase - p) * CYCLE));
    const glitch = since < GLITCH / 2 ? 1 - since / GLITCH : 0;
    const view = drawSolid(part, angle, time);
    compose(time, glitch);
    overlay(part, view);
  }

  // ---- Playback: stops off screen, in hidden tabs, on Pause and for reduced motion.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STILL = CYCLE * 0.18;
  let clock = STILL, last = 0, frame = 0, seen = true, paused = false;

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < 30) return; // about 30 fps is enough here and saves battery
    clock += Math.min(now - last, 50);
    last = now;
    render(clock);
  }
  function sync() {
    cancelAnimationFrame(frame);
    button.hidden = calm.matches;
    if (calm.matches) clock = STILL;
    if (seen && !paused && !calm.matches) { last = performance.now(); frame = requestAnimationFrame(tick); } else render(clock);
  }
  button.addEventListener('click', () => { paused = !paused; button.textContent = paused ? 'Play' : 'Pause'; sync(); });
  calm.addEventListener('change', sync);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }).observe(canvas);
  new ResizeObserver(() => { if (resize()) render(clock); }).observe(canvas);
  resize();
  sync();
})();

// Music: the video loads only after a click, and stays visible while it plays.
(() => {
  const toggle = document.getElementById('music-toggle');
  const panel = document.getElementById('music');
  if (!toggle || !panel) return;
  const slot = panel.querySelector('.music-frame');

  function set(on) {
    slot.querySelector('video')?.pause();
    slot.replaceChildren();
    if (on) {
      const player = document.createElement('video');
      player.src = 'e20c1d1b-cb27-4262-8b3a-2b38228df1e7.mp4';
      player.controls = true;
      player.loop = true;
      player.playsInline = true;
      player.setAttribute('aria-label', 'Background music');
      slot.append(player);
      player.play().catch(() => {}); // If the browser blocks playback, the controls still work.
    }
    panel.hidden = !on;
    toggle.textContent = on ? '♪ Stop music' : '♪ Play music';
    toggle.setAttribute('aria-expanded', String(on));
  }
  toggle.addEventListener('click', () => set(panel.hidden));
  panel.querySelector('button').addEventListener('click', () => { set(false); toggle.focus({ preventScroll: true }); });
  toggle.hidden = false;
})();
