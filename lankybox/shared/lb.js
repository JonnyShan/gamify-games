// LankyBox minigames: tiny shared engine (canvas scaling, input, sound, storage, sprites).
(function () {
  const LB = {};
  LB.W = 1280; LB.H = 720;

  // ---------- storage (never throws, even in sandboxed iframes)
  LB.load = (k, d) => { try { const v = localStorage.getItem('lb_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  LB.save = (k, v) => { try { localStorage.setItem('lb_' + k, JSON.stringify(v)); } catch (e) {} };

  // ---------- images
  LB.images = {};
  LB.loadImages = (base, names) => Promise.all(names.map(n => new Promise(res => {
    const im = new Image();
    im.onload = () => { LB.images[n] = im; res(); };
    im.onerror = () => { console.warn('missing', n); res(); };
    im.src = base + n + '.png';
  })));
  LB.img = n => LB.images[n];

  // ---------- canvas + letterbox scaling
  LB.setup = (bg) => {
    const c = document.getElementById('game');
    const ctx = c.getContext('2d');
    c.width = LB.W; c.height = LB.H;
    document.body.style.background = bg || '#bfe3f2';
    function fit() {
      const s = Math.min(innerWidth / LB.W, innerHeight / LB.H);
      c.style.width = Math.floor(LB.W * s) + 'px';
      c.style.height = Math.floor(LB.H * s) + 'px';
    }
    addEventListener('resize', fit); fit();
    LB.canvas = c; LB.ctx = ctx;
    return ctx;
  };

  // ---------- input: pointer (mapped to game coords) + keys
  LB.keys = {};
  LB.pointers = new Map();
  LB.onTap = null; // (x, y) => {}
  const toGame = (e) => {
    const r = LB.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * LB.W / r.width, y: (e.clientY - r.top) * LB.H / r.height };
  };
  LB.bindInput = () => {
    const c = LB.canvas;
    c.addEventListener('pointerdown', e => {
      e.preventDefault(); LB.unlockAudio();
      const p = toGame(e); LB.pointers.set(e.pointerId, p);
      if (LB.onTap) LB.onTap(p.x, p.y);
    });
    c.addEventListener('pointermove', e => { if (LB.pointers.has(e.pointerId)) LB.pointers.set(e.pointerId, toGame(e)); LB.lastMove = toGame(e); });
    const up = e => LB.pointers.delete(e.pointerId);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', up);
    c.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      LB.unlockAudio();
      if (!LB.keys[e.code] && LB.onKey) LB.onKey(e.code);
      LB.keys[e.code] = true;
    });
    addEventListener('keyup', e => { LB.keys[e.code] = false; });
    addEventListener('blur', () => { LB.keys = {}; LB.pointers.clear(); });
  };
  LB.hit = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

  // ---------- sound: generated blips, no files
  let actx = null;
  LB.muted = LB.load('muted', false);
  LB.unlockAudio = () => {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  };
  LB.toggleMute = () => { LB.muted = !LB.muted; LB.save('muted', LB.muted); };
  LB.tone = (f1, f2, dur, type, vol) => {
    if (LB.muted || !actx) return;
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    g.gain.setValueAtTime(vol || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  LB.sfx = {
    flap: () => LB.tone(420, 720, 0.12, 'triangle', 0.12),
    point: () => { LB.tone(880, 880, 0.08, 'square', 0.06); setTimeout(() => LB.tone(1320, 1320, 0.1, 'square', 0.06), 70); },
    hit: () => LB.tone(300, 60, 0.35, 'sawtooth', 0.14),
    collect: () => LB.tone(660, 1320, 0.14, 'sine', 0.16),
    bonus: () => [0, 90, 180].forEach((d, i) => setTimeout(() => LB.tone(660 * (1 + i * 0.25), 990 * (1 + i * 0.25), 0.12, 'triangle', 0.13), d)),
    jump: () => LB.tone(300, 600, 0.15, 'square', 0.07),
    win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => LB.tone(f, f, 0.18, 'triangle', 0.14), i * 120)),
    click: () => LB.tone(500, 400, 0.05, 'square', 0.06),
  };

  // ---------- drawing helpers
  // digit strip: 10 equal cells
  LB.drawDigits = (ctx, imgName, n, cx, y, h, align) => {
    const im = LB.img(imgName); if (!im) return;
    const s = String(Math.max(0, Math.floor(n)));
    const cw = im.width / 10, w = h * cw / im.height, gap = w * 0.04;
    const total = s.length * w + (s.length - 1) * gap;
    let x = align === 'left' ? cx : cx - total / 2;
    for (const ch of s) {
      const d = +ch; ctx.drawImage(im, d * cw, 0, cw, im.height, x, y, w, h); x += w + gap;
    }
    return total;
  };
  LB.drawImg = (ctx, n, x, y, w, h) => { const im = LB.img(n); if (im) ctx.drawImage(im, x, y, w || im.width, h || im.height); };
  LB.drawCentered = (ctx, n, cx, cy, scale, rot) => {
    const im = LB.img(n); if (!im) return;
    const w = im.width * (scale || 1), h = im.height * (scale || 1);
    ctx.save(); ctx.translate(cx, cy); if (rot) ctx.rotate(rot);
    ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore();
  };
  LB.text = (ctx, t, x, y, size, color, align, stroke) => {
    ctx.font = `800 ${size}px "Baloo 2", "Trebuchet MS", "Arial Rounded MT Bold", system-ui, sans-serif`;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineWidth = size / 6; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); }
    ctx.fillStyle = color || '#fff'; ctx.fillText(t, x, y);
  };
  LB.roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  // round icon button (sound / pause etc.)
  LB.iconButton = (ctx, b, kind, colour) => {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2 + 4, b.w / 2, 0, 7); ctx.fill();
    ctx.fillStyle = colour || '#fff'; ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7b4a9e'; ctx.fillStyle = '#7b4a9e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, s = b.w / 64;
    if (kind === 'sound' || kind === 'mute') {
      ctx.beginPath(); ctx.moveTo(cx - 14 * s, cy - 7 * s); ctx.lineTo(cx - 6 * s, cy - 7 * s); ctx.lineTo(cx + 4 * s, cy - 15 * s);
      ctx.lineTo(cx + 4 * s, cy + 15 * s); ctx.lineTo(cx - 6 * s, cy + 7 * s); ctx.lineTo(cx - 14 * s, cy + 7 * s); ctx.closePath(); ctx.fill();
      if (kind === 'sound') { ctx.beginPath(); ctx.arc(cx + 6 * s, cy, 10 * s, -0.9, 0.9); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(cx + 9 * s, cy - 8 * s); ctx.lineTo(cx + 19 * s, cy + 8 * s); ctx.moveTo(cx + 19 * s, cy - 8 * s); ctx.lineTo(cx + 9 * s, cy + 8 * s); ctx.stroke(); }
    } else if (kind === 'pause') {
      ctx.fillRect(cx - 11 * s, cy - 13 * s, 7 * s, 26 * s); ctx.fillRect(cx + 4 * s, cy - 13 * s, 7 * s, 26 * s);
    } else if (kind === 'home') {
      ctx.beginPath(); ctx.moveTo(cx, cy - 15 * s); ctx.lineTo(cx + 15 * s, cy); ctx.lineTo(cx + 10 * s, cy); ctx.lineTo(cx + 10 * s, cy + 13 * s);
      ctx.lineTo(cx - 10 * s, cy + 13 * s); ctx.lineTo(cx - 10 * s, cy); ctx.lineTo(cx - 15 * s, cy); ctx.closePath(); ctx.fill();
    } else if (kind === 'retry') {
      ctx.beginPath(); ctx.arc(cx, cy, 12 * s, 0.6, 5.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 13 * s, cy - 15 * s); ctx.lineTo(cx + 15 * s, cy - 2 * s); ctx.lineTo(cx + 3 * s, cy - 5 * s); ctx.closePath(); ctx.fill();
    } else if (kind === 'next' || kind === 'play') {
      ctx.beginPath(); ctx.moveTo(cx - 8 * s, cy - 14 * s); ctx.lineTo(cx + 14 * s, cy); ctx.lineTo(cx - 8 * s, cy + 14 * s); ctx.closePath(); ctx.fill();
    } else if (kind === 'levels') {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) ctx.fillRect(cx - 13 * s + i * 15 * s, cy - 13 * s + j * 15 * s, 11 * s, 11 * s);
    }
    ctx.restore();
  };

  // ---------- main loop with fixed-ish dt
  LB.run = (update, draw) => {
    let last = performance.now();
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      update(dt); draw(LB.ctx);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };
  LB.rand = (a, b) => a + Math.random() * (b - a);
  LB.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  window.LB = LB;
})();
