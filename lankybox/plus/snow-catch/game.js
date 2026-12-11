// LankyBox Snow Catch+ : the whole crew falls, combos, golden presents, power-ups, music, leaderboard.
(() => {
  const { W, H } = LB;
  const ctx = LB.setup('#cfe6f5');
  LB.music('assets/music.mp3', 0.4);
  const ACCENT = '#2f7fd1';
  const CREW = { boxy: 10, reindeer: 10, foxy: 10, ghosty: 15, milky: 15, lankybot: 20, shark: 25, sticky: 30 };
  const CREWK = Object.keys(CREW);
  const MAXL = 5;
  let heartFx = [], boxSquash = 0, rim = [], feverT = 0, stormT = 0, stormClock = 0, playT = 0, banner = null;
  let state = 'loading';
  let t = 0, score = 0, best = LB.load('scp_best', 0), lives = MAXL, spawnT = 0, level = 0, endAnim = 0, newBest = false, shake = 0;
  let combo = 0, mult = 1, bigT = 0, freezeT = 0, magnetT = 0, caughtCrew = {};
  let box = { x: W / 2, tx: W / 2 }, items = [], fx = [], snow = [];
  const BOX_Y = H - 70;
  const btnSound = { x: W - 92, y: 24, w: 68, h: 68 };
  const btnExit = { x: 24, y: 20, w: 64, h: 80 };
  const btnRetry = { x: 360 - 106, y: 570, w: 92, h: 92 };
  const btnHome = { x: 360 + 30, y: 578, w: 76, h: 76 };
  const board = new LB.Board('scp', { remote: 'snow', seed: [['BOX', 400], ['FOX', 320], ['ROC', 250], ['SHK', 190], ['MLK', 140], ['GHO', 100], ['BOT', 70], ['STK', 40]] });
  let entry = null, hi = -1;
  function startEnd() { hi = -1; entry = board.qualifies(score) ? new LB.Initials() : null; if (entry) entry.layout(700, 190, 480); }
  function saveEntry() { board.onHi = i => { hi = i; }; hi = board.add(entry.name, score); entry = null; }
  for (let i = 0; i < 100; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: LB.rand(1.5, 4), s: LB.rand(30, 80), w: LB.rand(0, 6) });
  const PC = [['#ef4444', '#fde047'], ['#22c55e', '#fef3c7'], ['#3b82f6', '#fbcfe8'], ['#a855f7', '#bbf7d0']];
  const boxW = () => bigT > 0 ? 360 : 230;

  function reset() { rim = []; feverT = 0; stormT = 0; stormClock = 0; playT = 0; banner = null; LB.musicRate(1); heartFx = []; boxSquash = 0; score = 0; lives = MAXL; items = []; fx = []; spawnT = 0.6; level = 0; combo = 0; mult = 1; bigT = freezeT = magnetT = 0; caughtCrew = {}; box.x = box.tx = W / 2; }
  function spawn() {
    const r = Math.random(), coal = Math.min(0.26, 0.09 + level * 0.02);
    let k;
    if (r < coal) k = 'coal';
    else if (r < coal + 0.012) k = 'gold';
    else if (r < coal + 0.04) k = ['big', 'freeze', 'magnet'][Math.floor(Math.random() * 3)];
    else if (r < coal + 0.13) k = 'crew';
    else if (r < coal + 0.38) k = 'present';
    else k = 'snow';
    const it = { k, pc: Math.floor(Math.random() * 4), x: LB.rand(70, W - 70), y: -70, vy: LB.rand(220, 300) + level * 20, rot: LB.rand(-1, 1), vr: LB.rand(-2, 2), c: PC[Math.floor(Math.random() * 4)] };
    if (k === 'crew') { it.who = CREWK[Math.floor(Math.random() * CREWK.length)]; it.vy *= 0.85; }
    items.push(it);
  }
  const value = it => it.k === 'snow' ? 1 : it.k === 'present' ? 3 : it.k === 'gold' ? 50 : it.k === 'crew' ? CREW[it.who] : 0;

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
    }
  };
  LB.bindInput();

  function loseLife(x, why) {
    if (state !== 'play') return;
    lives--; heartFx.push({ i: lives, t: 0 }); combo = 0; shake = 0.25; LB.sfx.hit();
    fx.push({ k: 'txt', text: why, x: LB.clamp(x, 120, W - 120), y: H - 150, t: 0, life: 0.9, c: '#6b7280' });
    if (lives <= 0) end();
  }
  function gainLife(x) {
    if (lives >= MAXL) return;
    lives++; heartFx.push({ i: lives - 1, t: 0, gain: true });
    fx.push({ k: 'txt', text: '+1 heart!', x, y: H - 210, t: 0, life: 1, c: '#e8495a' });
  }
  function burst(x, y, n, cols, sp) { for (let i = 0; i < n; i++) fx.push({ k: 'dot', x, y, vx: LB.rand(-sp, sp), vy: LB.rand(-sp * 1.4, -sp * 0.2), t: 0, life: 0.6, c: cols[i % cols.length] }); }
  function update(dt) {
    t += dt; shake = Math.max(0, shake - dt);
    for (const s of snow) { s.y += s.s * dt; s.x += Math.sin(t + s.w) * 12 * dt; if (s.y > H) { s.y = -5; s.x = Math.random() * W; } }
    for (const f of fx) { f.t += dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; if (f.vy !== undefined) f.vy += 700 * dt; }
    fx = fx.filter(f => f.t < f.life);
    if (state === 'end') endAnim = Math.min(1, endAnim + dt * 1.6);
    if (state !== 'play') return;
    bigT = Math.max(0, bigT - dt); freezeT = Math.max(0, freezeT - dt); magnetT = Math.max(0, magnetT - dt);
    level = Math.floor(score / 40);
    mult = combo >= 20 ? 5 : combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
    const k = (LB.keys.ArrowRight || LB.keys.KeyD ? 1 : 0) - (LB.keys.ArrowLeft || LB.keys.KeyA ? 1 : 0);
    if (k) box.tx = box.x + k * 900 * dt;
    for (const p of LB.pointers.values()) box.tx = p.x;
    if (!LB.pointers.size && LB.lastMove && !('ontouchstart' in window) && !k) box.tx = LB.lastMove.x;
    const bw = boxW();
    box.tx = LB.clamp(box.tx, bw / 2, W - bw / 2);
    box.x += (box.tx - box.x) * Math.min(1, dt * 16);

    playT += dt; stormClock += dt;
    if (banner) { banner.t += dt; if (banner.t > 1.6) banner = null; }
    for (const r of rim) r.t += dt;
    if (feverT > 0) { feverT -= dt; if (feverT <= 0) { feverT = 0; combo = 0; LB.musicRate(1); } }
    if (stormT > 0) {
      stormT -= dt;
      if (Math.random() < dt / 0.11) items.push({ k: 'present', storm: true, pc: Math.floor(Math.random() * 4), x: LB.rand(70, W - 70), y: -60, vy: LB.rand(300, 420), rot: LB.rand(-1, 1), vr: LB.rand(-3, 3) });
    } else if (stormClock >= 30) { stormClock = 0; stormT = 5; banner = { text: 'PRESENT STORM!', t: 0, c: '#e8495a' }; LB.sfx.win(); }
    for (const h of heartFx) h.t += dt; heartFx = heartFx.filter(h => h.t < 0.8); boxSquash = Math.max(0, boxSquash - dt);
    spawnT -= dt * (freezeT > 0 ? 0.6 : 1);
    if (spawnT <= 0 && stormT <= 0) { spawn(); spawnT = Math.max(0.32, (score < 15 ? 1.05 : 0.85) - level * 0.05) * LB.rand(0.75, 1.2); }
    const sp = freezeT > 0 ? 0.35 : 1;
    for (const it of items) {
      it.y += it.vy * dt * sp; it.rot += it.vr * dt * sp;
      if (magnetT > 0 && it.k !== 'coal' && it.y > 120) it.x += LB.clamp(box.x - it.x, -1, 1) * Math.min(Math.abs(box.x - it.x), 420 * dt);
      if (!it.done && it.y > BOX_Y - 85 && it.y < BOX_Y - 15 && Math.abs(it.x - box.x) < bw / 2 - 10) {
        it.done = true;
        if (it.k === 'coal') {
          burst(it.x, it.y, 10, ['#374151', '#111827'], 220); boxSquash = 0.25;
          loseLife(it.x, 'Coal!');
        } else if (it.k === 'big' || it.k === 'freeze' || it.k === 'magnet') {
          if (it.k === 'big') bigT = 8; if (it.k === 'freeze') freezeT = 5; if (it.k === 'magnet') magnetT = 7;
          LB.sfx.bonus(); burst(it.x, BOX_Y - 60, 14, ['#fde047', '#60a5fa', '#f472b6', '#fff'], 220);
          fx.push({ k: 'txt', text: { big: 'GIANT BOX!', freeze: 'FREEZE!', magnet: 'MAGNET!' }[it.k], x: it.x, y: BOX_Y - 130, t: 0, life: 1, c: ACCENT });
        } else {
          combo++; const p = value(it) * mult * (feverT > 0 ? 2 : 1); score += p; boxSquash = 0.18;
          if (it.k === 'crew') { rim.push({ who: it.who, t: 0, slot: rim.length }); if (rim.length > 7) rim.shift(); rim.forEach((r, i) => { r.slot = i; }); }
          fx.push({ k: 'drop', it: { ...it, done: false }, x: it.x, y: it.y, t: 0, life: 0.28 });
          if (it.k === 'gold') gainLife(it.x);
          if (it.k === 'crew') caughtCrew[it.who] = (caughtCrew[it.who] || 0) + 1;
          if (it.k === 'gold' || it.k === 'crew') LB.sfx.bonus(); else LB.sfx.collect();
          fx.push({ k: 'txt', text: '+' + p + (mult > 1 ? `  x${mult}` : ''), x: it.x, y: BOX_Y - 115, t: 0, life: 0.8, c: it.k === 'gold' ? '#ca8a04' : '#e8495a' });
          burst(it.x, BOX_Y - 60, it.k === 'gold' ? 24 : 8, it.k === 'gold' ? ['#fde047', '#facc15', '#fff'] : ['#ffffff', '#bfdbfe'], 180);
          if (combo === 10 || combo === 20) gainLife(W / 2);
          if (combo === 20 && feverT <= 0) { feverT = 10; LB.musicRate(1.25); banner = { text: 'FEVER MODE!', t: 0, c: '#f59e0b' }; }
          if (combo === 5 || combo === 10 || combo === 20) { LB.sfx.win(); fx.push({ k: 'txt', text: `COMBO x${combo >= 20 ? 5 : combo >= 10 ? 3 : 2}!`, x: W / 2, y: 230, t: 0, life: 1.2, c: '#a855f7', big: true }); }
        }
      }
      // missed a good thing: combo resets (no life lost, kids-friendly)
      if (!it.done && !it.missed && it.y > H - 20 && !it.storm && it.k !== 'coal' && it.k !== 'big' && it.k !== 'freeze' && it.k !== 'magnet') {
        it.missed = true; burst(it.x, H - 20, 8, ['#ffffff', '#cbd5e1'], 140); loseLife(it.x, 'Missed!');
      }
    }
    items = items.filter(it => !it.done && it.y < H + 90);
  }
  function end() {
    state = 'end'; endAnim = 0; LB.musicRate(1); newBest = score > best;
    if (newBest) { best = score; LB.save('scp_best', best); }
    startEnd();
  }

  function drawItem(it) {
    ctx.save(); ctx.translate(it.x, it.y);
    if (it.k === 'snow') { ctx.rotate(it.rot); LB.drawCentered(ctx, 'snowball', 0, 0, 0.95); }
    else if (it.k === 'present') { ctx.rotate(it.rot * 0.5); LB.drawCentered(ctx, 'present' + (it.pc || 0), 0, 0, 0.8); }
    else if (it.k === 'coal') { ctx.rotate(it.rot); LB.drawCentered(ctx, 'coal', 0, 0, 0.95); }
    else if (it.k === 'gold') { LB.drawCentered(ctx, 'gold', 0, 0, 0.62, Math.sin(t * 4) * 0.12); }
    else if (it.k === 'crew') {
      ctx.rotate(Math.sin(t * 4 + it.x) * 0.15); LB.drawCentered(ctx, 'c_' + it.who, 0, 0, 0.9);
      LB.text(ctx, '+' + CREW[it.who], 0, -70, 24, '#fff', 'center', '#e8495a');
    } else LB.drawCentered(ctx, 'pu_' + { big: 'star', freeze: 'slow', magnet: 'magnet' }[it.k], 0, 0, 0.75 + Math.sin(t * 6) * 0.04);
    ctx.restore();
  }

  function drawBox() {
    const im = LB.img('openbox'), bw = boxW() + 40, s = bw / im.width, sq = boxSquash > 0 ? 1 - boxSquash * 0.5 : 1;
    const h = im.height * s;
    if (magnetT > 0) { ctx.save(); ctx.globalAlpha = 0.22 + Math.sin(t * 10) * 0.08; ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.ellipse(box.x, H - h * 0.6, bw / 2 + 20, 56, 0, 0, 7); ctx.fill(); ctx.restore(); }
    ctx.save(); ctx.translate(box.x, H - 4); ctx.scale(1 + (1 - sq) * 0.6, sq);
    ctx.fillStyle = 'rgba(60,90,130,0.18)'; ctx.beginPath(); ctx.ellipse(0, -2, bw * 0.42, 10, 0, 0, 7); ctx.fill();
    ctx.drawImage(im, -bw / 2, -h, bw, h); ctx.restore();
    // caught crew sit along the rim and wave
    const n = rim.length;
    rim.forEach((r, i) => {
      const pop = Math.min(1, r.t * 5), x = box.x + (n === 1 ? 0 : (i / (n - 1) - 0.5) * bw * 0.72), y = H - h * 0.83 - Math.sin(t * 6 + i) * 3;
      LB.drawCentered(ctx, 'c_' + r.who, x, y - 18 * pop, 0.5 * (0.6 + 0.4 * pop), Math.sin(t * 5 + i * 1.7) * 0.18);
    });
  }

  function drawSoundBtn() {
    const im = LB.img('volume');
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; LB.roundRect(ctx, btnSound.x - 6, btnSound.y - 6, btnSound.w + 12, btnSound.h + 12, 16); ctx.fill(); ctx.restore();
    ctx.drawImage(im, 0, LB.muted ? im.height / 2 : 0, im.width, im.height / 2, btnSound.x, btnSound.y + 10, btnSound.w, btnSound.h / 2 + 4);
  }
  function heart(x, y, i) {
    const hf = heartFx.find(h => h.i === i), full = i < lives;
    let sc = 1; if (hf) sc = hf.gain ? 1 + Math.sin(hf.t / 0.8 * Math.PI) * 0.5 : 1 + Math.sin(hf.t / 0.8 * Math.PI) * 0.35;
    const im = LB.img(full ? 'heart' : 'heart_broken');
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); if (!full) ctx.globalAlpha = 0.75; ctx.drawImage(im, -im.width / 2, -im.height / 2); ctx.restore();
  }


  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save(); if (shake > 0) ctx.translate(LB.rand(-8, 8), LB.rand(-6, 6));
    const bg = LB.img('bg_day'); if (bg) ctx.drawImage(bg, (W - bg.width * H / bg.height) / 2, 0, bg.width * H / bg.height, H);
    if (state === 'loading') { ctx.restore(); LB.text(ctx, 'Loading...', W / 2, H / 2, 48, '#fff', 'center', '#7b4a9e'); return; }
    if (freezeT > 0) { ctx.fillStyle = 'rgba(150,200,255,0.22)'; ctx.fillRect(0, 0, W, H); }
    if (feverT > 0) { ctx.fillStyle = `rgba(253,224,71,${0.16 + Math.sin(t * 8) * 0.06})`; ctx.fillRect(0, 0, W, H); }
    if (state === 'play' || state === 'end') {
      items.forEach(drawItem);
      for (const f of fx) if (f.k === 'drop') { const k = f.t / f.life; ctx.save(); ctx.globalAlpha = 1 - k * 0.6; ctx.translate(box.x + (f.x - box.x) * (1 - k), f.y + k * 60); ctx.scale(1 - k * 0.5, 1 - k * 0.5); ctx.translate(-f.it.x, -f.it.y); drawItem(f.it); ctx.restore(); }
      drawBox();
    }
    ctx.fillStyle = feverT > 0 ? 'rgba(250,204,21,0.95)' : 'rgba(255,255,255,0.85)'; for (const s of snow) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r * (feverT > 0 ? 1.4 : 1), 0, 7); ctx.fill(); }
    for (const f of fx) {
      const a = 1 - f.t / f.life; ctx.globalAlpha = a;
      if (f.k === 'dot') { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, 5, 0, 7); ctx.fill(); }
      if (f.k === 'txt') LB.text(ctx, f.text, f.x, f.y - f.t * 60, f.big ? 64 : 40, '#fff', 'center', f.c || '#e8495a');
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (state === 'title') {
      LB.drawCentered(ctx, 'logo', W / 2, 150 + Math.sin(t * 2) * 6, 0.75);
      LB.text(ctx, 'Snow Catch', W / 2, 290, 64, '#fff', 'center', ACCENT);
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; LB.roundRect(ctx, 90, 330, W - 180, 270, 28); ctx.fill(); ctx.restore();
      CREWK.forEach((c, i) => { const x = 170 + i * 134; LB.drawCentered(ctx, 'c_' + c, x, 410 + Math.sin(t * 3 + i) * 5, 0.7); LB.text(ctx, '+' + CREW[c], x, 470, 24, '#7b4a9e'); });
      drawItem({ k: 'snow', x: 200, y: 525, rot: 0 }); LB.text(ctx, '+1', 250, 525, 22, '#7b4a9e', 'left');
      drawItem({ k: 'present', x: 340, y: 525, rot: 0, pc: 0 }); LB.text(ctx, '+3', 390, 525, 22, '#7b4a9e', 'left');
      LB.drawCentered(ctx, 'gold', 480, 522, 0.32); LB.text(ctx, '+50', 520, 525, 22, '#7b4a9e', 'left');
      drawItem({ k: 'coal', x: 640, y: 525, rot: 0 }); LB.text(ctx, 'Avoid!', 690, 525, 22, '#e8495a', 'left');
      LB.drawImg(ctx, 'pu_star', 790, 500, 50, 50); LB.drawImg(ctx, 'pu_slow', 845, 500, 50, 50); LB.drawImg(ctx, 'pu_magnet', 900, 500, 50, 50); LB.text(ctx, 'Power-ups!', 965, 525, 22, '#7b4a9e', 'left');
      LB.text(ctx, "Don't let anything hit the snow! Each miss or coal costs a heart.", W / 2, 575, 22, '#e8495a');
      ctx.save(); ctx.translate(W / 2, 655); const s = 1 + Math.sin(t * 5) * 0.04; ctx.scale(s, s);
      LB.text(ctx, 'TAP TO PLAY', 0, 0, 46, '#fff', 'center', '#e8495a'); ctx.restore();
      if (best > 0) LB.text(ctx, 'Best: ' + best, W - 40, H - 30, 28, '#fff', 'right', '#7b4a9e');
    }
    if (state === 'play') {
      LB.drawDigits(ctx, 'score_digits', score, W / 2, 26, 72);
      LB.drawImg(ctx, 'exit', btnExit.x, btnExit.y, btnExit.w, btnExit.h);
      for (let i = 0; i < MAXL; i++) heart(128 + i * 50, 58, i);
      if (banner) { const k = banner.t, sc = k < 0.25 ? k / 0.25 * 1.2 : 1.2 - Math.min(0.2, (k - 0.25)); ctx.save(); ctx.globalAlpha = k > 1.3 ? (1.6 - k) / 0.3 : 1; ctx.translate(W / 2, 260); ctx.scale(sc, sc); LB.text(ctx, banner.text, 0, 0, 72, '#fff', 'center', banner.c); ctx.restore(); }
      if (feverT > 0) LB.text(ctx, `FEVER x2  ${Math.ceil(feverT)}s`, W / 2, 130, 36, '#fff', 'center', '#f59e0b');
      else if (stormT > 0) LB.text(ctx, `PRESENT STORM  ${Math.ceil(stormT)}s`, W / 2, 130, 34, '#fff', 'center', '#e8495a');
      else if (mult > 1) LB.text(ctx, `COMBO x${mult}`, W / 2, 130, 36, '#fff', 'center', '#a855f7');
      else if (combo > 0) LB.text(ctx, `${combo} in a row`, W / 2, 130, 26, '#fff', 'center', '#7b4a9e');
      let x = 290;
      for (const [k, v, max] of [['star', bigT, 8], ['slow', freezeT, 5], ['magnet', magnetT, 7]]) {
        if (v <= 0) continue;
        LB.drawImg(ctx, 'pu_' + k, x, 30, 56, 56);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x + 28, 58, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v / max); ctx.stroke();
        x += 76;
      }
      if (score === 0 && items.length < 3) LB.text(ctx, ('ontouchstart' in window) ? 'Drag to move the box' : 'Move the mouse or use the arrow keys', W / 2, 200, 34, '#fff', 'center', ACCENT);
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
    LB.drawCentered(ctx, 'logo', LX, 140, 0.45);
    LB.text(ctx, 'SCORE', LX, 250, 36, '#8a5a1d', 'center');
    LB.drawDigits(ctx, 'score_digits', score, LX, 276, 70);
    ctx.drawImage(LB.img('record_text'), LX - 85, 370, 170, 40);
    LB.drawDigits(ctx, 'record_digits', best, LX, 416, 54);
    // crew caught this run
    const got = CREWK.filter(c => caughtCrew[c]);
    if (got.length) got.slice(0, 8).forEach((c, i) => LB.drawCentered(ctx, 'c_' + c, LX - (got.length - 1) * 32 + i * 64, 548, 0.45));
    if (newBest) LB.text(ctx, 'NEW RECORD!', LX, 500, 30, '#fff', 'center', '#e8495a');
    if (entry) entry.draw(ctx, t, ACCENT);
    else {
      board.draw(ctx, 700, 92, 480, 520, 'Top 10', hi, ACCENT);
      LB.iconButton(ctx, btnRetry, 'retry', '#fff');
      LB.drawImg(ctx, 'exit', btnHome.x, btnHome.y - 8, 64, 80);
      LB.text(ctx, 'Tap to play again', LX, 690, 26, '#8a5a1d');
    }
    ctx.globalAlpha = 1;
  }

  LB.loadImages('assets/', ['openbox', 'snowball', 'coal', 'present0', 'present1', 'present2', 'present3', 'heart', 'heart_broken', 'bg_day', 'end_top', 'end_bottom', 'logo', 'score_digits', 'record_digits', 'record_text', 'volume', 'exit', 'gold',
    'pu_star', 'pu_slow', 'pu_magnet', ...CREWK.map(c => 'c_' + c)]).then(() => { state = 'title'; });
  window.__game = () => ({ state, rim: rim.length, feverT, stormT, score, lives, maxl: MAXL, combo, mult, items: items.length, entry: !!entry });
  window.__sc = { end: v => { score = v; end(); }, fever: () => { feverT = 10; LB.musicRate(1.25); banner = { text: 'FEVER MODE!', t: 0, c: '#f59e0b' }; }, storm: () => { stormClock = 30; }, crew: () => { for (const w of CREWK.slice(0, 5)) rim.push({ who: w, t: 0 }); } };
  LB.run(update, draw);
})();
