// LankyBox Candy Cane Flyer+ : 8 flyers, presents, power-ups, day to night, music, leaderboard.
(() => {
  const { W, H } = LB;
  const ctx = LB.setup('#cfe6f5');
  LB.music('assets/music.mp3', 0.4);
  const CHARS = ['boxy', 'reindeer', 'foxy', 'ghosty', 'milky', 'lankybot', 'shark', 'sticky'];
  const NAMES = ['Boxy', 'Reindeer Boxy', 'Foxy', 'Ghosty', 'Milky', 'LankyBot', 'Thicc Shark', "Sticky n' Canny"];
  const GRAV = 2100, FLAP = -640, SPACING = 430, CANE_W = 150;
  const ACCENT = '#e8495a';

  let state = 'loading';
  let charIdx = LB.load('ccfp_char', 0) % CHARS.length;
  let best = LB.load('ccfp_best', 0);
  let score = 0, t = 0, bgX = 0, speed = 300, nightMix = 0, caneCount = 0;
  let p = { x: 330, y: 330, vy: 0, rot: 0 };
  let canes = [], pickups = [], snow = [], pops = [], sparks = [];
  let shield = false, magnetT = 0, slowT = 0, flash = 0;
  let endAnim = 0, deadTimer = 0, newBest = false;

  const btnSound = { x: W - 92, y: 24, w: 68, h: 68 };
  const btnExit = { x: 24, y: 20, w: 64, h: 80 };
  const btnRetry = { x: 360 - 106, y: 570, w: 92, h: 92 };
  const btnHome = { x: 360 + 30, y: 578, w: 76, h: 76 };
  const charBtns = CHARS.map((c, i) => ({ x: W / 2 - 4 * 132 + (i % 8) * 132 + 4, y: 395, w: 120, h: 130 }));
  const board = new LB.Board('ccfp', { seed: [['BOX', 40], ['FOX', 32], ['ROC', 25], ['SHK', 20], ['MLK', 15], ['GHO', 11], ['BOT', 8], ['STK', 5]] });
  let entry = null, hi = -1;
  function startEnd() { hi = -1; entry = board.qualifies(score) ? new LB.Initials() : null; if (entry) entry.layout(700, 190, 480); }
  function saveEntry() { hi = board.add(entry.name, score); entry = null; }

  for (let i = 0; i < 110; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: LB.rand(1.5, 4.5), s: LB.rand(30, 90), w: LB.rand(0, 6), z: Math.random() });

  function reset() {
    score = 0; speed = 300; canes = []; pickups = []; pops = []; sparks = []; caneCount = 0;
    shield = false; magnetT = 0; slowT = 0;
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
    caneCount++;
    // something to grab between this cane and the next
    const px = x + CANE_W + (SPACING - CANE_W) / 2, py = cy + LB.rand(-60, 60);
    if (caneCount > 2 && caneCount % 7 === 0) pickups.push({ k: ['shield', 'magnet', 'slow'][Math.floor(Math.random() * 3)], x: px, y: py });
    else if (Math.random() < 0.08) pickups.push({ k: 'gold', x: px, y: py });
    else if (Math.random() < 0.55) pickups.push({ k: 'present', x: px, y: py, c: Math.floor(Math.random() * 4) });
  }
  function flap() {
    if (state === 'ready') state = 'play';
    if (state !== 'play') return;
    p.vy = FLAP; LB.sfx.flap();
    for (let i = 0; i < 4; i++) sparks.push({ x: p.x - 30, y: p.y + 20, vx: LB.rand(-160, -60), vy: LB.rand(-40, 80), t: 0, life: 0.4, c: '#ffffff' });
  }
  function hitSomething() {
    if (shield) {
      shield = false; flash = 0.3; LB.sfx.hit(); p.vy = FLAP * 0.8;
      pops.push({ x: p.x, y: p.y - 70, t: 0, text: 'Shield saved you!' });
      for (const c of canes) if (Math.abs(c.x + CANE_W / 2 - p.x) < 120) c.pass = true;
      return;
    }
    die();
  }
  function die() {
    if (state !== 'play') return;
    state = 'dead'; deadTimer = 0; LB.sfx.hit(); flash = 0.25;
    newBest = score > best;
    if (newBest) { best = score; LB.save('ccfp_best', best); }
  }

  LB.onKey = code => {
    if (state === 'end' && entry) { if (endAnim > 0.9) { entry.key(code); if (entry.done) saveEntry(); } return; }
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (state === 'title') { state = 'ready'; reset(); return; }
      if (state === 'end' && endAnim > 0.9) { state = 'ready'; reset(); return; }
      flap();
    }
    if (state === 'title' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      charIdx = (charIdx + (code === 'ArrowLeft' ? CHARS.length - 1 : 1)) % CHARS.length; LB.save('ccfp_char', charIdx); LB.sfx.click();
    }
  };
  LB.onTap = (x, y) => {
    if (LB.hit(btnSound, x, y)) { LB.toggleMute(); LB.sfx.click(); return; }
    if (state === 'title') {
      for (let i = 0; i < CHARS.length; i++) if (LB.hit(charBtns[i], x, y)) { charIdx = i; LB.save('ccfp_char', i); LB.sfx.click(); return; }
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
    t += dt; flash = Math.max(0, flash - dt);
    const slow = slowT > 0 ? 0.6 : 1;
    const scroll = (state === 'play' || state === 'ready' || state === 'title') ? speed * slow : (state === 'dead' ? 0 : 60);
    bgX = (bgX + scroll * 0.25 * dt) % 6400;
    nightMix += (LB.clamp((score - 12) / 14, 0, 1) - nightMix) * Math.min(1, dt * 1.5);
    for (const s of snow) { s.y += s.s * (0.6 + s.z) * dt; s.x += Math.sin(t + s.w) * 12 * dt - scroll * (0.05 + s.z * 0.15) * dt; if (s.y > H) { s.y = -5; s.x = Math.random() * W; } if (s.x < 0) s.x += W; }
    for (const q of sparks) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt; }
    sparks = sparks.filter(q => q.t < q.life);

    if (state === 'ready') { p.y = 330 + Math.sin(t * 4) * 14; p.rot = 0; }
    if (state === 'play') {
      magnetT = Math.max(0, magnetT - dt); slowT = Math.max(0, slowT - dt);
      speed = Math.min(400, 300 + score * 2.5);
      p.vy += GRAV * dt * slow; p.y += p.vy * dt * (slow < 1 ? 0.85 : 1);
      p.rot = LB.clamp(p.vy / 1400, -0.45, 1.0);
      if (p.y < 20) { p.y = 20; p.vy = 0; }
      for (const c of canes) {
        c.x -= speed * slow * dt;
        if (!c.scored && c.x + CANE_W < p.x) { c.scored = true; score++; LB.sfx.point(); pops.push({ x: p.x, y: p.y - 60, t: 0, text: '+1' }); }
        const r = 34, inX = 16;
        if (!c.pass && p.x + r > c.x + inX && p.x - r < c.x + CANE_W - inX) {
          if (p.y - r < c.cy - c.g / 2 || p.y + r > c.cy + c.g / 2) hitSomething();
        }
      }
      for (const k of pickups) {
        k.x -= speed * slow * dt;
        if (magnetT > 0 && (k.k === 'present' || k.k === 'gold')) { const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy); if (d < 380) { k.x += dx / d * 600 * dt; k.y += dy / d * 600 * dt; } }
        if (!k.got && Math.hypot(k.x - p.x, k.y - p.y) < 62) {
          k.got = true;
          if (k.k === 'present') { score += 2; LB.sfx.collect(); pops.push({ x: k.x, y: k.y - 40, t: 0, text: '+2' }); }
          else if (k.k === 'gold') { score += 5; LB.sfx.bonus(); pops.push({ x: k.x, y: k.y - 40, t: 0, text: '+5 GOLD!' }); }
          else {
            LB.sfx.bonus();
            if (k.k === 'shield') { shield = true; pops.push({ x: k.x, y: k.y - 40, t: 0, text: 'Shield!' }); }
            if (k.k === 'magnet') { magnetT = 8; pops.push({ x: k.x, y: k.y - 40, t: 0, text: 'Present magnet!' }); }
            if (k.k === 'slow') { slowT = 6; pops.push({ x: k.x, y: k.y - 40, t: 0, text: 'Slow-mo!' }); }
          }
          for (let i = 0; i < 12; i++) sparks.push({ x: k.x, y: k.y, vx: LB.rand(-220, 220), vy: LB.rand(-260, 60), t: 0, life: 0.6, c: ['#fde047', '#f472b6', '#60a5fa', '#fff'][i % 4] });
        }
      }
      pickups = pickups.filter(k => !k.got && k.x > -100);
      if (canes.length && canes[0].x < -CANE_W - 20) { canes.shift(); addCane(canes[canes.length - 1].x + SPACING); }
      if (p.y > H - 28) { if (shield) { shield = false; p.vy = FLAP * 1.1; flash = 0.3; LB.sfx.hit(); } else die(); }
    }
    if (state === 'dead') {
      deadTimer += dt;
      p.vy += GRAV * dt; p.y = Math.min(H + 80, p.y + p.vy * dt); p.rot += 6 * dt;
      if (deadTimer > 0.9) { state = 'end'; endAnim = 0; startEnd(); }
    }
    if (state === 'end') endAnim = Math.min(1, endAnim + dt * 1.6);
    for (const q of pops) q.t += dt;
    pops = pops.filter(q => q.t < 0.9);
  }

  function drawLoop(im, alpha) {
    if (!im || alpha <= 0) return;
    const h = H, w = im.width * h / im.height;
    ctx.globalAlpha = alpha;
    const x = -(bgX % (w * 2));
    for (let i = 0; i < 4; i++) {
      const xx = x + i * w;
      if (xx > W || xx + w < 0) continue;
      if (i % 2 === 0) ctx.drawImage(im, xx, 0, w + 1, h);
      else { ctx.save(); ctx.translate(xx + w, 0); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w + 1, h); ctx.restore(); }
    }
    ctx.globalAlpha = 1;
  }
  function drawSnow(front) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const s of snow) { if ((s.z > 0.6) !== front) continue; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * (front ? 1.4 : 1), 0, 7); ctx.fill(); }
  }
  function drawCanes() {
    const top = LB.img('cane_top'), bot = LB.img('cane_bottom');
    for (const c of canes) {
      const gt = c.cy - c.g / 2, gb = c.cy + c.g / 2;
      const th = Math.max(top.height * CANE_W / top.width, gt), bh = Math.max(bot.height * CANE_W / bot.width, H - gb);
      if (c.pass) ctx.globalAlpha = 0.45;
      ctx.drawImage(top, c.x, gt - th, CANE_W, th);
      ctx.drawImage(bot, c.x, gb, CANE_W, bh);
      ctx.globalAlpha = 1;
    }
  }
  const PC = [['#ef4444', '#fde047'], ['#22c55e', '#fef3c7'], ['#3b82f6', '#fbcfe8'], ['#a855f7', '#bbf7d0']];
  function drawPickup(k) {
    const bob = Math.sin(t * 4 + k.x * 0.01) * 6;
    if (k.k === 'present') {
      ctx.save(); ctx.translate(k.x, k.y + bob); ctx.rotate(Math.sin(t * 2 + k.x) * 0.15);
      const c = PC[k.c];
      ctx.fillStyle = 'rgba(0,0,0,0.15)'; LB.roundRect(ctx, -26, -20, 56, 50, 6); ctx.fill();
      ctx.fillStyle = c[0]; LB.roundRect(ctx, -28, -24, 56, 50, 6); ctx.fill();
      ctx.fillStyle = c[1]; ctx.fillRect(-5, -24, 10, 50); ctx.fillRect(-28, -4, 56, 9);
      ctx.beginPath(); ctx.ellipse(-11, -29, 11, 7, -0.5, 0, 7); ctx.ellipse(11, -29, 11, 7, 0.5, 0, 7); ctx.fill();
      ctx.restore();
    } else if (k.k === 'gold') LB.drawCentered(ctx, 'gold', k.x, k.y + bob, 0.55, Math.sin(t * 3) * 0.1);
    else {
      ctx.save(); ctx.globalAlpha = 0.5 + Math.sin(t * 6) * 0.2; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(k.x, k.y + bob, 52, 0, 7); ctx.fill(); ctx.restore();
      LB.drawCentered(ctx, 'pu_' + k.k, k.x, k.y + bob, 0.85);
    }
  }
  function drawPlayer(cx, cy, rot) {
    LB.drawCentered(ctx, 'c_' + CHARS[charIdx], cx, cy, 0.95, rot);
    if (shield) {
      ctx.save(); ctx.globalAlpha = 0.35 + Math.sin(t * 8) * 0.1;
      const g = ctx.createRadialGradient(cx - 15, cy - 20, 10, cx, cy, 72); g.addColorStop(0, '#e0f2fe'); g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 72, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.8; ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
    }
  }
  function drawSoundBtn() {
    const im = LB.img('volume');
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; LB.roundRect(ctx, btnSound.x - 6, btnSound.y - 6, btnSound.w + 12, btnSound.h + 12, 16); ctx.fill(); ctx.restore();
    ctx.drawImage(im, 0, LB.muted ? im.height / 2 : 0, im.width, im.height / 2, btnSound.x, btnSound.y + 10, btnSound.w, btnSound.h / 2 + 4);
  }
  function drawTimers() {
    let x = 110;
    for (const [k, v, max] of [['magnet', magnetT, 8], ['slow', slowT, 6]]) {
      if (v <= 0) continue;
      LB.drawImg(ctx, 'pu_' + k, x, 26, 56, 56);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x + 28, 54, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v / max); ctx.stroke();
      x += 76;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawLoop(LB.img('bg_day'), 1);
    drawLoop(LB.img('bg_night'), nightMix);
    if (state === 'loading') { LB.text(ctx, 'Loading...', W / 2, H / 2, 48, '#fff', 'center', '#7b4a9e'); return; }
    drawSnow(false);
    if (state !== 'title') { pickups.forEach(drawPickup); drawCanes(); }
    if (state !== 'title' && state !== 'end') drawPlayer(p.x, p.y, p.rot);
    for (const q of sparks) { ctx.globalAlpha = 1 - q.t / q.life; ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    drawSnow(true);
    if (slowT > 0 && state === 'play') { ctx.fillStyle = 'rgba(140,110,220,0.12)'; ctx.fillRect(0, 0, W, H); }
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 2})`; ctx.fillRect(0, 0, W, H); }

    if (state === 'title') {
      LB.drawCentered(ctx, 'logo', W / 2, 165 + Math.sin(t * 2) * 6, 0.8);
      LB.text(ctx, 'Candy Cane Flyer', W / 2, 310, 56, '#fff', 'center', ACCENT);
      LB.text(ctx, 'Pick your flyer', W / 2, 365, 28, '#7b4a9e', 'center', '#fff');
      charBtns.forEach((b, i) => {
        const sel = i === charIdx;
        ctx.save(); ctx.fillStyle = sel ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.55)';
        LB.roundRect(ctx, b.x, b.y, b.w, b.h, 22); ctx.fill();
        if (sel) { ctx.lineWidth = 6; ctx.strokeStyle = ACCENT; ctx.stroke(); }
        ctx.restore();
        LB.drawCentered(ctx, 'c_' + CHARS[i], b.x + b.w / 2, b.y + b.h / 2 + (sel ? Math.sin(t * 6) * 4 : 0), 0.85);
      });
      LB.text(ctx, NAMES[charIdx], W / 2, 560, 32, '#fff', 'center', '#7b4a9e');
      const pulse = 1 + Math.sin(t * 5) * 0.04;
      ctx.save(); ctx.translate(W / 2, 640); ctx.scale(pulse, pulse);
      LB.text(ctx, 'TAP TO PLAY', 0, 0, 46, '#fff', 'center', ACCENT); ctx.restore();
      if (best > 0) LB.text(ctx, 'Best: ' + best, W - 40, H - 30, 28, '#fff', 'right', '#7b4a9e');
    }
    if (state === 'ready') {
      LB.text(ctx, 'Tap to fly!', W / 2, 190, 64, '#fff', 'center', ACCENT);
      LB.text(ctx, 'Grab presents, dodge the candy canes', W / 2, 260, 30, '#fff', 'center', '#7b4a9e');
    }
    if (state === 'play' || state === 'ready' || state === 'dead') {
      LB.drawDigits(ctx, 'score_digits', score, W / 2, 26, 72);
      LB.drawImg(ctx, 'exit', btnExit.x, btnExit.y, btnExit.w, btnExit.h);
      drawTimers();
      for (const q of pops) { ctx.globalAlpha = 1 - q.t / 0.9; LB.text(ctx, q.text, q.x, q.y - q.t * 60, q.text.length > 3 ? 32 : 40, '#fff', 'center', ACCENT); ctx.globalAlpha = 1; }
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
    if (newBest) LB.text(ctx, 'NEW RECORD!', LX, 524, 34, '#fff', 'center', ACCENT);
    else LB.drawCentered(ctx, 'c_' + CHARS[charIdx], LX, 520, 0.6, Math.sin(t * 3) * 0.1);
    if (entry) entry.draw(ctx, t, ACCENT);
    else {
      board.draw(ctx, 700, 92, 480, 520, 'Top 10', hi, ACCENT);
      LB.iconButton(ctx, btnRetry, 'retry', '#fff');
      LB.drawImg(ctx, 'exit', btnHome.x, btnHome.y - 8, 64, 80);
      LB.text(ctx, 'Tap to play again', LX, 690, 26, '#8a5a1d');
    }
    ctx.globalAlpha = 1;
  }

  LB.loadImages('assets/', ['bg_day', 'cane_top', 'cane_bottom', 'end_top', 'end_bottom', 'logo', 'score_digits', 'record_digits', 'record_text', 'volume', 'exit',
    'gold', 'pu_shield', 'pu_magnet', 'pu_slow', ...CHARS.map(c => 'c_' + c)]).then(() => {
    const n = new Image(); n.onload = () => { LB.images.bg_night = n; }; n.src = 'assets/bg_night.jpg';
    state = 'title'; reset();
  });
  window.__game = () => ({ state, score, best, entry: !!entry, shield, magnetT, slowT, y: p.y, next: canes.find(c => c.x + CANE_W > p.x - 34) });
  LB.run(update, draw);
})();
