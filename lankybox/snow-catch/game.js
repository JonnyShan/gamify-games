// LankyBox Snow Catch: slide the box, catch snowballs and presents, dodge the coal.
(() => {
  const { W, H } = LB;
  const ctx = LB.setup('#cfe6f5');
  let state = 'loading';   // loading | title | play | end
  let t = 0, score = 0, best = LB.load('sc_best', 0), lives = 3, spawnT = 0, level = 0, endAnim = 0, newBest = false, shake = 0;
  let box = { x: W / 2, tx: W / 2 }, items = [], fx = [], snow = [];
  const BOX_W = 230, BOX_Y = H - 70;
  const btnSound = { x: W - 92, y: 24, w: 68, h: 68 };
  const btnExit = { x: 24, y: 20, w: 64, h: 80 };
  const btnRetry = { x: 360 - 106, y: 570, w: 92, h: 92 };
  const btnHome = { x: 360 + 30, y: 578, w: 76, h: 76 };
  const ACCENT = '#2f7fd1';
  const board = new LB.Board('sc', { seed: [['BOX', 160], ['FOX', 130], ['ROC', 100], ['SHK', 80], ['MLK', 60], ['GHO', 45], ['JUS', 30], ['ADM', 20]] });
  let entry = null, hi = -1;
  function startEnd() { hi = -1; entry = board.qualifies(score) ? new LB.Initials() : null; if (entry) entry.layout(700, 190, 480); }
  function saveEntry() { hi = board.add(entry.name, score); entry = null; }
  for (let i = 0; i < 90; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: LB.rand(1.5, 4), s: LB.rand(30, 80), w: LB.rand(0, 6) });
  const PRESENT_COLOURS = [['#ef4444', '#fde047'], ['#22c55e', '#fef3c7'], ['#3b82f6', '#fbcfe8'], ['#a855f7', '#bbf7d0']];

  function reset() { score = 0; lives = 3; items = []; fx = []; spawnT = 0.6; level = 0; box.x = box.tx = W / 2; }
  function spawn() {
    const r = Math.random(), coalChance = Math.min(0.28, 0.1 + level * 0.02);
    let k;
    if (r < coalChance) k = 'coal';
    else if (r < coalChance + 0.07) k = ['boxy', 'reindeer', 'foxy'][Math.floor(Math.random() * 3)];
    else if (r < coalChance + 0.32) k = 'present';
    else k = 'snow';
    items.push({ k, x: LB.rand(70, W - 70), y: -60, vy: LB.rand(220, 300) + level * 22, rot: LB.rand(-1, 1), vr: LB.rand(-2, 2), c: PRESENT_COLOURS[Math.floor(Math.random() * 4)] });
  }
  const pts = { snow: 1, present: 3, boxy: 10, reindeer: 10, foxy: 10 };

  LB.onKey = code => {
    if (state === 'end' && entry) { if (endAnim > 0.9) { entry.key(code); if (entry.done) saveEntry(); } return; }
    if (code === 'Space' || code === 'Enter') {
      if (state === 'title') { state = 'play'; reset(); }
      else if (state === 'end' && endAnim > 0.9) { state = 'play'; reset(); }
    }
  };
  LB.onTap = (x, y) => {
    if (LB.hit(btnSound, x, y)) { LB.toggleMute(); LB.sfx.click(); return; }
    if (state === 'title') { state = 'play'; reset(); return; }
    if (state === 'play' && LB.hit(btnExit, x, y)) { state = 'title'; return; }
    if (state === 'end' && endAnim > 0.9) {
      if (entry) { entry.tap(x, y); if (entry.done) saveEntry(); return; }
      if (LB.hit(btnHome, x, y)) state = 'title'; else if (x < 660) { state = 'play'; reset(); }
      return;
    }
  };
  LB.bindInput();

  function update(dt) {
    t += dt; shake = Math.max(0, shake - dt);
    for (const s of snow) { s.y += s.s * dt; s.x += Math.sin(t + s.w) * 12 * dt; if (s.y > H) { s.y = -5; s.x = Math.random() * W; } }
    for (const f of fx) { f.t += dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; if (f.vy !== undefined) f.vy += 700 * dt; }
    fx = fx.filter(f => f.t < f.life);
    if (state === 'end') endAnim = Math.min(1, endAnim + dt * 1.6);
    if (state !== 'play') return;

    level = Math.floor(score / 25);
    // move: keys, or follow any held pointer
    const k = (LB.keys.ArrowRight || LB.keys.KeyD ? 1 : 0) - (LB.keys.ArrowLeft || LB.keys.KeyA ? 1 : 0);
    if (k) box.tx = box.x + k * 900 * dt;
    for (const p of LB.pointers.values()) box.tx = p.x;
    if (!LB.pointers.size && LB.lastMove && !('ontouchstart' in window) && !k) box.tx = LB.lastMove.x; // mouse follows without clicking
    box.tx = LB.clamp(box.tx, BOX_W / 2, W - BOX_W / 2);
    box.x += (box.tx - box.x) * Math.min(1, dt * 16);

    spawnT -= dt;
    if (spawnT <= 0) { spawn(); spawnT = Math.max(0.32, 0.85 - level * 0.06) * LB.rand(0.7, 1.2); }
    for (const it of items) {
      it.y += it.vy * dt; it.rot += it.vr * dt;
      if (!it.done && it.y > BOX_Y - 80 && it.y < BOX_Y - 20 && Math.abs(it.x - box.x) < BOX_W / 2 - 10) {
        it.done = true;
        if (it.k === 'coal') {
          lives--; shake = 0.3; LB.sfx.hit();
          for (let i = 0; i < 10; i++) fx.push({ k: 'dot', x: it.x, y: it.y, vx: LB.rand(-200, 200), vy: LB.rand(-300, -50), t: 0, life: 0.6, c: '#374151' });
          if (lives <= 0) end();
        } else {
          const p = pts[it.k]; score += p;
          if (p >= 10) LB.sfx.bonus(); else LB.sfx.collect();
          fx.push({ k: 'txt', text: '+' + p, x: it.x, y: BOX_Y - 110, t: 0, life: 0.8 });
          for (let i = 0; i < 8; i++) fx.push({ k: 'dot', x: it.x, y: BOX_Y - 60, vx: LB.rand(-160, 160), vy: LB.rand(-260, -80), t: 0, life: 0.5, c: '#ffffff' });
        }
      }
    }
    items = items.filter(it => !it.done && it.y < H + 80);
  }
  function end() {
    state = 'end'; endAnim = 0; newBest = score > best; startEnd();
    if (newBest) { best = score; LB.save('sc_best', best); }
  }

  function drawItem(it) {
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
    if (it.k === 'snow') {
      const g = ctx.createRadialGradient(-8, -8, 4, 0, 0, 30); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfe3f5');
      ctx.fillStyle = 'rgba(40,80,140,0.18)'; ctx.beginPath(); ctx.arc(3, 5, 29, 0, 7); ctx.fill();
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 28, 0, 7); ctx.fill(); ctx.strokeStyle = '#6fa3d6'; ctx.lineWidth = 3; ctx.stroke();
    } else if (it.k === 'present') {
      ctx.fillStyle = it.c[0]; LB.roundRect(ctx, -30, -26, 60, 54, 6); ctx.fill();
      ctx.fillStyle = it.c[1]; ctx.fillRect(-6, -26, 12, 54); ctx.fillRect(-30, -4, 60, 10);
      ctx.beginPath(); ctx.ellipse(-12, -32, 12, 8, -0.5, 0, 7); ctx.ellipse(12, -32, 12, 8, 0.5, 0, 7); ctx.fill();
    } else if (it.k === 'coal') {
      ctx.fillStyle = '#1f2937'; ctx.beginPath();
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, r = 26 + (i % 3) * 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.fillStyle = '#4b5563'; ctx.beginPath(); ctx.arc(-8, -8, 6, 0, 7); ctx.fill();
    } else {
      ctx.rotate(-it.rot * 0.7); LB.drawCentered(ctx, it.k, 0, 0, 1.1);
    }
    ctx.restore();
  }
  function drawBox() {
    const im = LB.img('logo'); const w = BOX_W, h = im.height * w / im.width;
    LB.drawCentered(ctx, 'logo', box.x, BOX_Y - h / 2 + 50, w / im.width);
  }
  function drawSoundBtn() {
    const im = LB.img('volume');
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; LB.roundRect(ctx, btnSound.x - 6, btnSound.y - 6, btnSound.w + 12, btnSound.h + 12, 16); ctx.fill(); ctx.restore();
    ctx.drawImage(im, 0, LB.muted ? im.height / 2 : 0, im.width, im.height / 2, btnSound.x, btnSound.y + 10, btnSound.w, btnSound.h / 2 + 4);
  }
  function heart(x, y, full) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = full ? '#ef4472' : 'rgba(255,255,255,0.6)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-26, -4, -12, -24, 0, -10); ctx.bezierCurveTo(12, -24, 26, -4, 0, 14); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save(); if (shake > 0) ctx.translate(LB.rand(-8, 8), LB.rand(-6, 6));
    const bg = LB.img('bg'); if (bg) ctx.drawImage(bg, (W - bg.width * H / bg.height) / 2, 0, bg.width * H / bg.height, H);
    if (state === 'loading') { ctx.restore(); LB.text(ctx, 'Loading...', W / 2, H / 2, 48, '#fff', 'center', '#7b4a9e'); return; }
    ctx.fillStyle = '#7b4a9e'; ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(0, 0, W, H);
    if (state === 'play' || state === 'end') { items.forEach(drawItem); drawBox(); }
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (const s of snow) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
    for (const f of fx) {
      const a = 1 - f.t / f.life; ctx.globalAlpha = a;
      if (f.k === 'dot') { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, 5, 0, 7); ctx.fill(); }
      if (f.k === 'txt') LB.text(ctx, f.text, f.x, f.y - f.t * 60, 44, '#fff', 'center', '#e8495a');
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (state === 'title') {
      LB.drawCentered(ctx, 'logo', W / 2, 180 + Math.sin(t * 2) * 6, 0.9);
      LB.text(ctx, 'Snow Catch', W / 2, 340, 64, '#fff', 'center', '#2f7fd1');
      // how to play
      const cy = 450;
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; LB.roundRect(ctx, W / 2 - 380, cy - 60, 760, 130, 28); ctx.fill(); ctx.restore();
      drawItem({ k: 'snow', x: W / 2 - 300, y: cy - 10, rot: 0 }); LB.text(ctx, '+1', W / 2 - 300, cy + 40, 26, '#7b4a9e');
      drawItem({ k: 'present', x: W / 2 - 160, y: cy - 10, rot: 0, c: PRESENT_COLOURS[0] }); LB.text(ctx, '+3', W / 2 - 160, cy + 40, 26, '#7b4a9e');
      LB.drawCentered(ctx, 'boxy', W / 2 - 20, cy - 10, 0.75); LB.text(ctx, '+10', W / 2 - 20, cy + 40, 26, '#7b4a9e');
      drawItem({ k: 'coal', x: W / 2 + 150, y: cy - 10, rot: 0 }); LB.text(ctx, 'Avoid!', W / 2 + 150, cy + 40, 26, '#e8495a');
      LB.text(ctx, 'Move the box', W / 2 + 300, cy - 10, 26, '#7b4a9e'); LB.text(ctx, 'to catch', W / 2 + 300, cy + 22, 26, '#7b4a9e');
      ctx.save(); ctx.translate(W / 2, 620); const s = 1 + Math.sin(t * 5) * 0.04; ctx.scale(s, s);
      LB.text(ctx, 'TAP TO PLAY', 0, 0, 46, '#fff', 'center', '#e8495a'); ctx.restore();
      if (best > 0) LB.text(ctx, 'Best: ' + best, W - 40, H - 30, 28, '#fff', 'right', '#7b4a9e');
    }
    if (state === 'play') {
      LB.drawDigits(ctx, 'score_digits', score, W / 2, 26, 72);
      LB.drawImg(ctx, 'exit', btnExit.x, btnExit.y, btnExit.w, btnExit.h);
      for (let i = 0; i < 3; i++) heart(130 + i * 50, 60, i < lives);
      if (t < 99999 && score === 0 && items.length < 3) LB.text(ctx, ('ontouchstart' in window) ? 'Drag to move the box' : 'Move the mouse or use the arrow keys', W / 2, 160, 34, '#fff', 'center', '#2f7fd1');
    }
    if (state === 'end') drawEnd();
    drawSoundBtn();
  }
  function drawEnd() {
    const e = 1 - Math.pow(1 - endAnim, 3);
    const top = LB.img('end_top'), bot = LB.img('end_bottom');
    const th = Math.max(top.height * W / top.width, H / 2 + 8), bh = Math.max(bot.height * W / bot.width, H / 2 + 8);
    ctx.drawImage(top, 0, -th + (H / 2) * e, W, th);
    ctx.drawImage(bot, 0, H - (H / 2) * e, W, bh);
    if (endAnim < 0.85) return;
    ctx.globalAlpha = (endAnim - 0.85) / 0.15;
    const LX = 360;
    LB.drawCentered(ctx, 'logo', LX, 150, 0.5);
    LB.text(ctx, 'SCORE', LX, 270, 36, '#8a5a1d', 'center');
    LB.drawDigits(ctx, 'score_digits', score, LX, 296, 70);
    ctx.drawImage(LB.img('record_text'), LX - 85, 392, 170, 40);
    LB.drawDigits(ctx, 'record_digits', best, LX, 440, 54);
    if (newBest) LB.text(ctx, 'NEW RECORD!', LX, 524, 34, '#fff', 'center', '#e8495a');
    if (entry) entry.draw(ctx, t, ACCENT);
    else board.draw(ctx, 700, 92, 480, 520, 'Top 10', hi, ACCENT);
    if (!entry) {
      LB.iconButton(ctx, btnRetry, 'retry', '#fff');
      LB.drawImg(ctx, 'exit', btnHome.x, btnHome.y - 8, 64, 80);
      LB.text(ctx, 'Tap to play again', LX, 690, 26, '#8a5a1d');
    }
    ctx.globalAlpha = 1;
  }


  LB.loadImages('assets/', ['bg', 'boxy', 'reindeer', 'foxy', 'end_top', 'end_bottom', 'logo', 'score_digits', 'record_digits', 'record_text', 'volume', 'exit'])
    .then(() => { state = 'title'; });
  window.__game = () => ({ state, score, lives, items: items.length, entry: !!entry, hi, top: board.rows.map(r => r.n + ':' + r.s).join(' '), setScore: 0 });
  window.__sc = { end: v => { score = v; end(); } };
  LB.run(update, draw);
})();
