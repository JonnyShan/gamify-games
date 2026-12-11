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
    const key = n.replace(/\.(png|jpg|jpeg|webp)$/, '');
    im.onload = () => { LB.images[key] = im; res(); };
    im.onerror = () => { console.warn('missing', n); res(); };
    im.src = base + (key === n ? n + '.png' : n);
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
    if (!bgmWanted) { bgmWanted = true; LB.syncMusic(); }
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  };
  LB.toggleMute = () => { LB.muted = !LB.muted; LB.save('muted', LB.muted); LB.syncMusic(); };
  // background music: one looping track, starts after the first tap/key (browser autoplay rules)
  let bgm = null, bgmWanted = false;
  LB.music = (src, vol) => { try { bgm = new Audio(src); bgm.loop = true; bgm.volume = vol == null ? 0.45 : vol; bgm.preload = 'auto'; } catch (e) {} };
  LB.syncMusic = () => {
    if (!bgm) return;
    try { if (bgmWanted && !LB.muted && !document.hidden) { const p = bgm.play(); if (p && p.catch) p.catch(() => {}); } else bgm.pause(); } catch (e) {}
  };
  document.addEventListener('visibilitychange', () => LB.syncMusic());
  LB.musicRate = r => { try { if (bgm) bgm.playbackRate = r; } catch (e) {} };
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


  // ---------- leaderboard (top 10, saved on this device) + arcade initials entry
  // ---------- online scores (shared leaderboard). Empty URL = this-device-only boards.
  LB.SCORES_URL = window.LB_SCORES_URL || '';
  LB.remoteTop = async (game) => {
    if (!LB.SCORES_URL) return null;
    try { const r = await fetch(LB.SCORES_URL + '/top?game=' + encodeURIComponent(game), { cache: 'no-store' }); if (!r.ok) return null; const j = await r.json(); return j.rows || null; } catch (e) { return null; }
  };
  LB.remoteSubmit = async (game, name, score) => {
    if (!LB.SCORES_URL) return false;
    try { const r = await fetch(LB.SCORES_URL + '/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game, name, score }) }); return r.ok; } catch (e) { return false; }
  };
  LB.Board = class {
    constructor(key, opts) {
      this.remote = opts && opts.remote; this.online = false;
      this.key = 'board_' + key; this.lower = !!(opts && opts.lowerBetter); this.fmt = (opts && opts.fmt) || (v => String(v));
      this.max = (opts && opts.max) || 10;
      this.rows = LB.load(this.key, null) || ((opts && opts.seed) || []).map(r => ({ n: r[0], s: r[1], seed: true }));
      this.sort();
      this.refresh();
    }
    async refresh(mark) {
      if (!this.remote) return;
      const rows = await LB.remoteTop(this.remote);
      if (!rows) return;
      this.online = true; this.rows = rows.map(r => ({ n: r.name, s: r.score }));
      this.sort();
      if (mark && this.onHi) this.onHi(this.rows.findIndex(r => r.n === mark.n && r.s === mark.s));
    }
    sort() { this.rows.sort((a, b) => this.lower ? a.s - b.s : b.s - a.s); this.rows = this.rows.slice(0, this.max); }
    qualifies(v) {
      if (v == null || (!this.lower && v <= 0)) return false;
      if (this.rows.length < this.max) return true;
      const last = this.rows[this.rows.length - 1].s;
      return this.lower ? v < last : v > last;
    }
    add(n, v) {
      const r = { n, s: v, at: Date.now() }; this.rows.push(r); this.sort(); if (!this.online) LB.save(this.key, this.rows);
      if (this.remote) LB.remoteSubmit(this.remote, n, v).then(ok => { if (ok) this.refresh({ n, s: v }); });
      return this.rows.indexOf(r);
    }
    // draw the list inside a box; hi = index to highlight
    draw(ctx, x, y, w, h, title, hi, accent) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; LB.roundRect(ctx, x, y, w, h, 26); ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = accent || '#e8495a'; ctx.stroke();
      LB.text(ctx, this.online ? title + ' (everyone)' : title, x + w / 2, y + 38, this.online ? 28 : 34, accent || '#e8495a');
      const rowH = Math.min(40, (h - 80) / this.max);
      if (!this.rows.length) LB.text(ctx, 'Be the first!', x + w / 2, y + h / 2, 30, '#9b7bb5');
      this.rows.forEach((r, i) => {
        const ry = y + 76 + i * rowH + rowH / 2;
        if (i === hi) { ctx.fillStyle = '#fde68a'; LB.roundRect(ctx, x + 14, ry - rowH / 2 + 2, w - 28, rowH - 4, 10); ctx.fill(); }
        const col = i === hi ? '#7c2d12' : (r.seed ? '#9b8aa8' : '#4c2a6b');
        const sz = Math.min(26, rowH * 0.7);
        LB.text(ctx, (i + 1) + '.', x + 50, ry, sz, col, 'right');
        LB.text(ctx, r.n, x + 70, ry, sz, col, 'left');
        LB.text(ctx, this.fmt(r.s), x + w - 34, ry, sz, col, 'right');
      });
      ctx.restore();
    }
  };
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  LB.Initials = class {
    constructor() {
      const last = LB.load('initials', 'AAA'); this.l = [...last].map(c => Math.max(0, ABC.indexOf(c))); this.pos = 0; this.done = false;
    }
    get name() { return this.l.map(i => ABC[i]).join(''); }
    layout(x, y, w) {
      this.slots = [0, 1, 2].map(i => ({ x: x + w / 2 - 150 + i * 105, y: y + 70, w: 90, h: 100 }));
      this.ups = this.slots.map(b => ({ x: b.x, y: b.y - 54, w: b.w, h: 50 }));
      this.downs = this.slots.map(b => ({ x: b.x, y: b.y + b.h + 4, w: b.w, h: 50 }));
      this.ok = { x: x + w / 2 - 80, y: y + 290, w: 160, h: 64 };
      this.box = { x, y, w };
    }
    tap(x, y) {
      for (let i = 0; i < 3; i++) {
        if (LB.hit(this.ups[i], x, y)) { this.l[i] = (this.l[i] + 1) % 26; this.pos = i; LB.sfx.click(); return true; }
        if (LB.hit(this.downs[i], x, y)) { this.l[i] = (this.l[i] + 25) % 26; this.pos = i; LB.sfx.click(); return true; }
        if (LB.hit(this.slots[i], x, y)) { this.pos = i; LB.sfx.click(); return true; }
      }
      if (LB.hit(this.ok, x, y)) { this.finish(); return true; }
      return false;
    }
    key(code) {
      if (/^Key[A-Z]$/.test(code)) { this.l[this.pos] = ABC.indexOf(code[3]); this.pos = Math.min(2, this.pos + 1); LB.sfx.click(); }
      else if (code === 'ArrowUp') this.l[this.pos] = (this.l[this.pos] + 1) % 26;
      else if (code === 'ArrowDown') this.l[this.pos] = (this.l[this.pos] + 25) % 26;
      else if (code === 'ArrowLeft' || code === 'Backspace') this.pos = Math.max(0, this.pos - 1);
      else if (code === 'ArrowRight') this.pos = Math.min(2, this.pos + 1);
      else if (code === 'Enter' || code === 'Space') this.finish();
    }
    finish() {
      const bad = ['ASS', 'FUK', 'FUC', 'FCK', 'SEX', 'CUM', 'DIK', 'DIC', 'COC', 'KKK', 'NIG', 'NAZ', 'FAG', 'TIT', 'PIS', 'POO', 'WTF', 'GAY', 'JEW', 'XXX', 'CNT', 'KYS', 'SHT', 'HOE', 'VAG', 'PEE'];
      if (bad.includes(this.name)) { this.l = [0, 0, 0]; this.pos = 0; LB.sfx.hit(); return; }
      this.done = true; LB.save('initials', this.name); LB.sfx.win();
    }
    draw(ctx, t, accent) {
      const { x, y, w } = this.box;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; LB.roundRect(ctx, x, y - 70, w, 450, 26); ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = accent || '#e8495a'; ctx.stroke();
      LB.text(ctx, 'High score!', x + w / 2, y - 30, 40, accent || '#e8495a');
      LB.text(ctx, 'Enter your initials', x + w / 2, y + 8, 24, '#7b4a9e');
      for (let i = 0; i < 3; i++) {
        const b = this.slots[i], u = this.ups[i], d = this.downs[i], on = i === this.pos;
        ctx.fillStyle = on ? '#fde7f3' : '#f3f0f7'; LB.roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.fill();
        if (on) { ctx.lineWidth = 4; ctx.strokeStyle = accent || '#e8495a'; ctx.stroke(); }
        LB.text(ctx, ABC[this.l[i]], b.x + b.w / 2, b.y + b.h / 2 + 4, 64, '#4c2a6b');
        ctx.fillStyle = '#b79ccf';
        ctx.beginPath(); ctx.moveTo(u.x + u.w / 2, u.y + 10); ctx.lineTo(u.x + u.w / 2 + 22, u.y + 40); ctx.lineTo(u.x + u.w / 2 - 22, u.y + 40); ctx.fill();
        ctx.beginPath(); ctx.moveTo(d.x + d.w / 2, d.y + 40); ctx.lineTo(d.x + d.w / 2 + 22, d.y + 10); ctx.lineTo(d.x + d.w / 2 - 22, d.y + 10); ctx.fill();
      }
      const s = 1 + Math.sin(t * 5) * 0.03, o = this.ok;
      ctx.translate(o.x + o.w / 2, o.y + o.h / 2); ctx.scale(s, s);
      ctx.fillStyle = accent || '#e8495a'; LB.roundRect(ctx, -o.w / 2, -o.h / 2, o.w, o.h, 32); ctx.fill();
      LB.text(ctx, 'SAVE', 0, 2, 32, '#fff');
      ctx.restore();
    }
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
