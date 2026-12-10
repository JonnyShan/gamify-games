// LankyBox Candy Cane Flyer: tap to fly between the candy canes.
(() => {
  const { W, H } = LB;
  const ctx = LB.setup('#cfe6f5');
  const CHARS = ['boxy', 'reindeer', 'foxy'];
  const GRAV = 2100, FLAP = -640, SPACING = 430, CANE_W = 150;

  let state = 'loading';           // loading | title | ready | play | dead | end
  let charIdx = LB.load('ccf_char', 0);
  let best = LB.load('ccf_best', 0);
  let score = 0, t = 0, bgX = 0, speed = 300;
  let p = { x: 330, y: 330, vy: 0, rot: 0 };
  let canes = [], snow = [], pops = [];
  let endAnim = 0, deadTimer = 0, newBest = false;

  const btnSound = { x: W - 92, y: 24, w: 68, h: 68 };
  const btnExit = { x: 24, y: 20, w: 64, h: 80 };
  const btnRetry = { x: 360 - 106, y: 570, w: 92, h: 92 };
  const btnHome = { x: 360 + 30, y: 578, w: 76, h: 76 };
  const ACCENT = '#e8495a';
  const board = new LB.Board('ccf', { seed: [['BOX', 30], ['FOX', 24], ['ROC', 18], ['SHK', 14], ['MLK', 11], ['GHO', 8], ['JUS', 6], ['ADM', 4]] });
  let entry = null, hi = -1;
  function startEnd() { hi = -1; entry = board.qualifies(score) ? new LB.Initials() : null; if (entry) entry.layout(700, 190, 480); }
  function saveEntry() { hi = board.add(entry.name, score); entry = null; }
  const charBtns = CHARS.map((c, i) => ({ x: W / 2 - 230 + i * 165, y: 400, w: 130, h: 140 }));

  for (let i = 0; i < 90; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: LB.rand(1.5, 4.5), s: LB.rand(30, 90), w: LB.rand(0, 6) });

  function reset() {
    score = 0; speed = 300; canes = []; pops = [];
    p = { x: 330, y: 330, vy: 0, rot: 0 };
    let x = W + 200;
    for (let i = 0; i < 4; i++) { addCane(x); x += SPACING; }
  }
  function gapSize() { return Math.max(205, 270 - Math.floor(score / 10) * 12); }
  function addCane(x) {
    const g = gapSize();
    const prev = canes.length ? canes[canes.length - 1].cy : 360;
    const cy = LB.clamp(prev + LB.rand(-170, 170), 150 + g / 2 - 40, 650 - g / 2);
    canes.push({ x, cy, g, scored: false });
  }
  function flap() {
    if (state === 'ready') state = 'play';
    if (state !== 'play') return;
    p.vy = FLAP; LB.sfx.flap();
  }
  function die() {
    if (state !== 'play') return;
    state = 'dead'; deadTimer = 0; LB.sfx.hit();
    newBest = score > best;
    if (newBest) { best = score; LB.save('ccf_best', best); }
  }

  LB.onKey = code => {
    if (state === 'end' && entry) { if (endAnim > 0.9) { entry.key(code); if (entry.done) saveEntry(); } return; }
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (state === 'title') { state = 'ready'; reset(); return; }
      if (state === 'end' && endAnim > 0.9) { state = 'ready'; reset(); return; }
      flap();
    }
    if (state === 'title' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      charIdx = (charIdx + (code === 'ArrowLeft' ? 2 : 1)) % 3; LB.save('ccf_char', charIdx); LB.sfx.click();
    }
  };
  LB.onTap = (x, y) => {
    if (LB.hit(btnSound, x, y)) { LB.toggleMute(); LB.sfx.click(); return; }
    if (state === 'title') {
      for (let i = 0; i < 3; i++) if (LB.hit(charBtns[i], x, y)) { charIdx = i; LB.save('ccf_char', i); LB.sfx.click(); return; }
      state = 'ready'; reset(); return;
    }
    if ((state === 'ready' || state === 'play') && LB.hit(btnExit, x, y)) { state = 'title'; return; }
    if (state === 'end') {
      if (endAnim < 0.9) return;
      if (entry) { entry.tap(x, y); if (entry.done) saveEntry(); return; }
      if (LB.hit(btnHome, x, y)) { state = 'title'; LB.sfx.click(); return; }
      if (x < 660) { state = 'ready'; reset(); }
      return;
    }
    flap();
  };
  LB.bindInput();

  function update(dt) {
    t += dt;
    const scroll = (state === 'play' || state === 'ready' || state === 'title') ? speed : (state === 'dead' ? 0 : 60);
    bgX = (bgX + scroll * 0.25 * dt) % 3200;
    for (const s of snow) { s.y += s.s * dt; s.x += Math.sin(t + s.w) * 12 * dt - scroll * 0.1 * dt; if (s.y > H) { s.y = -5; s.x = Math.random() * W; } if (s.x < 0) s.x += W; }

    if (state === 'ready') { p.y = 330 + Math.sin(t * 4) * 14; p.rot = 0; }
    if (state === 'play') {
      speed = Math.min(400, 300 + score * 3);
      p.vy += GRAV * dt; p.y += p.vy * dt;
      p.rot = LB.clamp(p.vy / 1400, -0.45, 1.0);
      if (p.y < 20) { p.y = 20; p.vy = 0; }
      for (const c of canes) {
        c.x -= speed * dt;
        if (!c.scored && c.x + CANE_W < p.x) { c.scored = true; score++; LB.sfx.point(); pops.push({ x: p.x, y: p.y - 60, t: 0 }); }
        // collision: circle vs the two cane rects (inset so the rounded ends are fair)
        const r = 34, inX = 16;
        if (p.x + r > c.x + inX && p.x - r < c.x + CANE_W - inX) {
          if (p.y - r < c.cy - c.g / 2 || p.y + r > c.cy + c.g / 2) die();
        }
      }
      if (canes.length && canes[0].x < -CANE_W - 20) { canes.shift(); addCane(canes[canes.length - 1].x + SPACING); }
      if (p.y > H - 28) die();
    }
    if (state === 'dead') {
      deadTimer += dt;
      p.vy += GRAV * dt; p.y = Math.min(H + 80, p.y + p.vy * dt); p.rot += 6 * dt;
      if (deadTimer > 0.9) { state = 'end'; endAnim = 0; startEnd(); }
    }
    if (state === 'end') endAnim = Math.min(1, endAnim + dt * 1.6);
    for (const q of pops) q.t += dt;
    pops = pops.filter(q => q.t < 0.7);
  }

  function drawBg() {
    const im = LB.img('bg'); if (!im) return;
    const h = H, w = im.width * h / im.height;  // ~1600 wide
    // alternate normal + mirrored copies so the loop has no seam
    let x = -(bgX % (w * 2));
    for (let i = 0; i < 4; i++) {
      const xx = x + i * w;
      if (xx > W || xx + w < 0) continue;
      if (i % 2 === 0) ctx.drawImage(im, xx, 0, w, h);
      else { ctx.save(); ctx.translate(xx + w, 0); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w, h); ctx.restore(); }
    }
  }
  function drawSnow() {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const s of snow) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
  }
  function drawCanes() {
    const top = LB.img('cane_top'), bot = LB.img('cane_bottom');
    for (const c of canes) {
      const gt = c.cy - c.g / 2, gb = c.cy + c.g / 2;
      const th = Math.max(top.height * CANE_W / top.width, gt), bh = Math.max(bot.height * CANE_W / bot.width, H - gb);
      ctx.drawImage(top, c.x, gt - th, CANE_W, th);
      ctx.drawImage(bot, c.x, gb, CANE_W, bh);
    }
  }
  function drawPlayer(cx, cy, rot, scale) {
    LB.drawCentered(ctx, CHARS[charIdx], cx, cy, scale || 1.3, rot);
  }
  function drawSoundBtn() {
    const im = LB.img('volume');
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; LB.roundRect(ctx, btnSound.x - 6, btnSound.y - 6, btnSound.w + 12, btnSound.h + 12, 16); ctx.fill(); ctx.restore();
    ctx.drawImage(im, 0, LB.muted ? im.height / 2 : 0, im.width, im.height / 2, btnSound.x, btnSound.y + 10, btnSound.w, btnSound.h / 2 + 4);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBg();
    if (state === 'loading') { LB.text(ctx, 'Loading...', W / 2, H / 2, 48, '#fff', 'center', '#7b4a9e'); return; }
    drawCanes();
    if (state !== 'title' && state !== 'end') drawPlayer(p.x, p.y, p.rot);
    drawSnow();

    if (state === 'title') {
      const bob = Math.sin(t * 2) * 6;
      LB.drawCentered(ctx, 'logo', W / 2, 190 + bob, 0.95);
      LB.text(ctx, 'Candy Cane Flyer', W / 2, 345, 52, '#fff', 'center', '#d33d4a');
      charBtns.forEach((b, i) => {
        const sel = i === charIdx;
        ctx.save(); ctx.fillStyle = sel ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
        LB.roundRect(ctx, b.x, b.y, b.w, b.h, 22); ctx.fill();
        if (sel) { ctx.lineWidth = 6; ctx.strokeStyle = '#e8495a'; ctx.stroke(); }
        ctx.restore();
        LB.drawCentered(ctx, CHARS[i], b.x + b.w / 2, b.y + b.h / 2 + (sel ? Math.sin(t * 6) * 4 : 0), 1.05);
      });
      LB.text(ctx, 'Pick your flyer', W / 2, 570, 30, '#7b4a9e', 'center', '#fff');
      const pulse = 1 + Math.sin(t * 5) * 0.04;
      ctx.save(); ctx.translate(W / 2, 640); ctx.scale(pulse, pulse);
      LB.text(ctx, 'TAP TO PLAY', 0, 0, 46, '#fff', 'center', '#e8495a'); ctx.restore();
      if (best > 0) LB.text(ctx, 'Best: ' + best, W - 40, H - 30, 28, '#fff', 'right', '#7b4a9e');
    }
    if (state === 'ready') {
      LB.text(ctx, 'Tap to fly!', W / 2, 200, 64, '#fff', 'center', '#e8495a');
      LB.text(ctx, 'Fly between the candy canes', W / 2, 270, 30, '#fff', 'center', '#7b4a9e');
    }
    if (state === 'play' || state === 'ready' || state === 'dead') {
      LB.drawDigits(ctx, 'score_digits', score, W / 2, 26, 72);
      LB.drawImg(ctx, 'exit', btnExit.x, btnExit.y, btnExit.w, btnExit.h);
      for (const q of pops) { ctx.globalAlpha = 1 - q.t / 0.7; LB.text(ctx, '+1', q.x, q.y - q.t * 60, 40, '#fff', 'center', '#e8495a'); ctx.globalAlpha = 1; }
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


  LB.loadImages('assets/', ['bg', 'boxy', 'reindeer', 'foxy', 'cane_top', 'cane_bottom', 'end_top', 'end_bottom', 'logo',
    'score_digits', 'record_digits', 'record_text', 'volume', 'exit']).then(() => { state = 'title'; reset(); });
  window.__game = () => ({ state, score, best, entry: !!entry, hi, top: board.rows.map(r => r.n + ':' + r.s).join(' '), y: p.y, next: canes.find(c => c.x + CANE_W > p.x - 34) });
  LB.run(update, draw);
})();
