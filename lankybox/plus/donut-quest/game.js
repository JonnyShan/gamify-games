// Justin's Donut Quest+: new worlds, textured platforms, donut-shop exits, a crew member to rescue in every level, music.
(() => {
  const { W, H } = LB;
  const ctx = LB.setup('#bfe3f2');
  LB.music('assets/music.mp3', 0.4);
  const FRIENDS = ['ghosty', 'milky', 'lankybot', 'shark', 'sticky', 'foxy', 'reindeer', 'boxy'];
  const FNAMES = { ghosty: 'Ghosty', milky: 'Milky', lankybot: 'LankyBot', shark: 'Thicc Shark', sticky: "Sticky n' Canny", foxy: 'Foxy', reindeer: 'Reindeer Boxy', boxy: 'Boxy' };
  const soil = ['#8a5a2b', '#6b4423', '#5b2a7a', '#5a3020'];
  const T = 64, ROWS = 11, TOP = H - ROWS * T;          // level drawn so row 10 sits on the bottom edge
  const GRAV = 2100, RUN = 340, ACC = 2600, FRIC = 2400, JUMP = -900, JUMP2 = -780, SPRING = -1350;
  const PW = 44, PH = 110;                                // player hitbox

  let state = 'loading';     // loading | title | levels | play | paused | dying | complete | fail
  let t = 0;
  let progress = LB.load('dqp_progress', { unlocked: 1, stars: {}, crew: {} }); // stars: {levelIndex: 0..3}
  let selWorld = 0;
  let L = null, lvlIdx = 0;  // current level runtime
  let pl = null, cam = 0, fx = [], lives = 3, overlayT = 0, completeStars = 0;
  let board = null, entry = null, hi = -1, finishTime = 0;
  const CX = 430; // left column centre of the level-complete panel
  const compBtns = { retry: { x: CX - 170, y: 548, w: 96, h: 96 }, levels: { x: CX - 48, y: 548, w: 96, h: 96 }, next: { x: CX + 74, y: 548, w: 96, h: 96 } };
  const fmtTime = v => v.toFixed(1) + 's';
  function boardFor(i) {
    const w = Math.max(...LEVELS[i].rows.map(r => r.length)), par = Math.round(w * T / RUN * 1.5);
    return new LB.Board('dqp' + i, { lowerBetter: true, max: 5, fmt: fmtTime, seed: [['JUS', par], ['ADM', Math.round(par * 1.25)], ['BOX', Math.round(par * 1.5)]] });
  }
  const touch = { left: false, right: false, jump: false };

  // ---------- buttons
  const btnSound = { x: W - 84, y: 16, w: 64, h: 64 };
  const btnPause = { x: W - 160, y: 16, w: 64, h: 64 };
  const btnPlay = { x: W / 2 - 80, y: 520, w: 160, h: 160 };
  const tLeft = { x: 20, y: H - 170, w: 150, h: 150 }, tRight = { x: 190, y: H - 170, w: 150, h: 150 }, tJump = { x: W - 190, y: H - 190, w: 170, h: 170 };
  const worldBtns = [0, 1, 2, 3].map(i => ({ x: 150 + i * 260, y: 230, w: 200, h: 200 }));
  const lvlBtns = [0, 1, 2].map(i => ({ x: W / 2 - 290 + i * 210, y: 500, w: 160, h: 110 }));
  const btnBack = { x: 24, y: 20, w: 64, h: 64 };
  const ovBtns = { retry: { x: W / 2 - 170, y: 520, w: 96, h: 96 }, levels: { x: W / 2 - 48, y: 520, w: 96, h: 96 }, next: { x: W / 2 + 74, y: 520, w: 96, h: 96 } };
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  // ---------- level loading
  function loadLevel(i) {
    lvlIdx = i;
    const src = LEVELS[i].rows;
    const w = Math.max(...src.map(r => r.length));
    const rows = src.map((r, y) => r.padEnd(w, y >= 9 ? '#' : ' '));
    L = { w, rows, world: WORLDS[Math.floor(i / 3)], milk: [], donuts: [], spikes: [], blobs: [], springs: [], flags: [], exit: null, start: null,
      got: 0, total: 0, donutsGot: 0, open: false, time: 0 };
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      const cx = x * T + T / 2, cy = TOP + y * T + T / 2;
      if (ch === 'M') L.milk.push({ x: cx, y: cy, v: (x + y) % 5, got: false });
      if (ch === 'D') L.donuts.push({ x: cx, y: cy, got: false });
      if (ch === '^') L.spikes.push({ x: x * T, y: TOP + y * T });
      if (ch === 'o') L.blobs.push({ x: cx, y: TOP + (y + 1) * T, vx: -90, alive: true, squash: 0 });
      if (ch === 'S') L.springs.push({ x: x * T, y: TOP + y * T, k: 0 });
      if (ch === 'C') L.flags.push({ x: cx, y: TOP + (y + 1) * T, on: false });
      if (ch === 'P') L.start = { x: cx, y: TOP + (y + 1) * T };
      if (ch === 'E') L.exit = { x: cx, y: TOP + (y + 1) * T };
    }));
    L.total = L.milk.length;
    // hide a crew member on the highest platform in the back half of the level
    let spot = null;
    for (let y = 1; y < 9 && !spot; y++) for (let x = Math.floor(w * 0.4); x < w - 6; x++)
      if (rows[y][x] === '=' && rows[y - 1][x] === ' ' && (!spot)) spot = { x: x * T + T / 2, y: TOP + y * T };
    if (!spot) spot = { x: L.exit.x - 5 * T, y: L.exit.y };
    L.friend = { who: FRIENDS[i % FRIENDS.length], x: spot.x, y: spot.y, got: false, fx: spot.x, fy: spot.y };
    L.check = { ...L.start };
    lives = 3; fx = [];
    spawn();
    state = 'play'; overlayT = 0;
  }
  function spawn() {
    pl = { x: L.check.x, y: L.check.y, vx: 0, vy: 0, onGround: true, face: 1, jumps: 0, coyote: 0, buffer: 0, anim: 0, inv: 1.0, hurt: 0 };
    cam = LB.clamp(pl.x - W * 0.4, 0, L.w * T - W);
  }
  const solidAt = (tx, ty) => { if (tx < 0 || tx >= L.w) return true; if (ty < 0) return false; if (ty >= ROWS) return false; const c = L.rows[ty][tx]; return c === '#' || c === '='; };

  // ---------- player physics (axis-separated tile collision)
  function movePlayer(dt) {
    const left = LB.keys.ArrowLeft || LB.keys.KeyA || touch.left, right = LB.keys.ArrowRight || LB.keys.KeyD || touch.right;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir) { pl.vx = LB.clamp(pl.vx + dir * ACC * dt, -RUN, RUN); pl.face = dir; }
    else { const f = FRIC * dt; pl.vx = Math.abs(pl.vx) <= f ? 0 : pl.vx - Math.sign(pl.vx) * f; }

    pl.coyote = pl.onGround ? 0.1 : pl.coyote - dt;
    pl.buffer -= dt;
    if (pl.buffer > 0) {
      if (pl.onGround || pl.coyote > 0) { pl.vy = JUMP; pl.jumps = 1; pl.buffer = 0; pl.coyote = 0; LB.sfx.jump(); }
      else if (pl.jumps < 2) { pl.vy = JUMP2; pl.jumps = 2; pl.buffer = 0; LB.sfx.jump(); puff(pl.x, pl.y); }
    }
    const jumpHeld = LB.keys.Space || LB.keys.ArrowUp || LB.keys.KeyW || touch.jump;
    pl.vy += GRAV * dt * (pl.vy < 0 && !jumpHeld ? 1.8 : 1);   // short hop when released early
    pl.vy = Math.min(pl.vy, 1400);

    // x
    pl.x += pl.vx * dt;
    let x0 = Math.floor((pl.x - PW / 2) / T), x1 = Math.floor((pl.x + PW / 2 - 0.01) / T);
    const y0 = Math.floor((pl.y - PH - TOP) / T), y1 = Math.floor((pl.y - 0.01 - TOP) / T);
    for (let ty = y0; ty <= y1; ty++) {
      if (pl.vx > 0 && solidAt(x1, ty)) { pl.x = x1 * T - PW / 2; pl.vx = 0; }
      else if (pl.vx < 0 && solidAt(x0, ty)) { pl.x = (x0 + 1) * T + PW / 2; pl.vx = 0; }
    }
    // y
    pl.y += pl.vy * dt;
    pl.onGround = false;
    x0 = Math.floor((pl.x - PW / 2 + 2) / T); x1 = Math.floor((pl.x + PW / 2 - 2) / T);
    if (pl.vy >= 0) {
      const ty = Math.floor((pl.y - TOP) / T);
      for (let tx = x0; tx <= x1; tx++) if (ty >= 0 && ty < ROWS && solidAt(tx, ty) && pl.y - pl.vy * dt <= TOP + ty * T + 1) {
        pl.y = TOP + ty * T; pl.vy = 0; pl.onGround = true; pl.jumps = 0; break;
      }
    } else {
      const ty = Math.floor((pl.y - PH - TOP) / T);
      for (let tx = x0; tx <= x1; tx++) if (ty >= 0 && solidAt(tx, ty)) { pl.y = TOP + (ty + 1) * T + PH; pl.vy = 0; break; }
    }
    pl.x = LB.clamp(pl.x, PW / 2, L.w * T - PW / 2);
    pl.anim += dt * (pl.onGround ? Math.abs(pl.vx) / 40 : 0);
    if (pl.y > H + 120) hurt(true);
  }

  function rectHit(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by; }
  function hurt(fell) {
    if (state !== 'play') return;
    if (!fell && pl.inv > 0) return;
    LB.sfx.hit(); lives--;
    state = 'dying'; overlayT = 0; pl.hurt = 0; pl.vx = 0; pl.vy = fell ? 0 : -500;
  }
  function puff(x, y) { for (let i = 0; i < 8; i++) fx.push({ k: 'dot', x, y: y - 6, vx: LB.rand(-120, 120), vy: LB.rand(-120, -20), t: 0, life: 0.4, c: '#ffffff' }); }

  function updatePlay(dt) {
    pl.inv -= dt; L.time += dt;
    movePlayer(dt);
    const px = pl.x - PW / 2, py = pl.y - PH;
    for (const m of L.milk) if (!m.got && rectHit(px, py, PW, PH, m.x - 26, m.y - 34, 52, 68)) {
      m.got = true; L.got++; LB.sfx.collect(); fx.push({ k: 'splash', x: m.x, y: m.y, t: 0, life: 0.4 });
      if (L.got === L.total) { L.open = true; LB.sfx.win(); fx.push({ k: 'msg', text: 'Exit open!', x: m.x, y: m.y - 70, t: 0, life: 1.2 }); }
    }
    for (const d of L.donuts) if (!d.got && rectHit(px, py, PW, PH, d.x - 28, d.y - 28, 56, 56)) {
      d.got = true; L.donutsGot++; LB.sfx.bonus();
      for (let i = 0; i < 14; i++) fx.push({ k: 'dot', x: d.x, y: d.y, vx: LB.rand(-260, 260), vy: LB.rand(-260, 120), t: 0, life: 0.6, c: ['#f472b6', '#facc15', '#60a5fa', '#fff'][i % 4] });
    }
    for (const s of L.spikes) if (rectHit(px + 6, py + 10, PW - 12, PH - 10, s.x + 8, s.y + 34, T - 16, 30)) hurt();
    for (const s of L.springs) if (pl.vy > 0 && rectHit(px, pl.y - 8, PW, 10, s.x + 6, s.y + 34, T - 12, 20)) {
      pl.vy = SPRING; pl.jumps = 1; s.k = 0.3; LB.tone(200, 900, 0.25, 'square', 0.08);
    }
    for (const b of L.blobs) {
      if (!b.alive) { b.squash += dt; continue; }
      b.x += b.vx * dt;
      const tx = Math.floor((b.x + Math.sign(b.vx) * 26) / T), ty = Math.floor((b.y - 10 - TOP) / T);
      if (solidAt(tx, ty) || !solidAt(tx, ty + 1)) b.vx *= -1;
      if (rectHit(px, py, PW, PH, b.x - 26, b.y - 44, 52, 44)) {
        if (pl.vy > 120 && pl.y - b.y < -14) { b.alive = false; pl.vy = -650; pl.jumps = 1; LB.sfx.point(); puff(b.x, b.y); }
        else hurt();
      }
    }
    const fr = L.friend;
    if (!fr.got && Math.abs(pl.x - fr.x) < 60 && pl.y > fr.y - 90 && pl.y < fr.y + 60) {
      fr.got = true; LB.sfx.win();
      for (let i = 0; i < 18; i++) fx.push({ k: 'dot', x: fr.x, y: fr.y - 50, vx: LB.rand(-260, 260), vy: LB.rand(-300, 60), t: 0, life: 0.7, c: ['#f472b6', '#facc15', '#60a5fa', '#fff'][i % 4] });
      fx.push({ k: 'msg', text: 'You rescued ' + FNAMES[fr.who] + '!', x: fr.x, y: fr.y - 150, t: 0, life: 1.6 });
    }
    if (fr.got) { const tx = pl.x - pl.face * 70, ty = pl.y; fr.fx += (tx - fr.fx) * Math.min(1, 6 * (1 / 60)); fr.fy += (ty - fr.fy) * Math.min(1, 6 * (1 / 60)); }
    for (const f of L.flags) if (!f.on && Math.abs(pl.x - f.x) < 40 && Math.abs(pl.y - f.y) < 80) {
      f.on = true; L.check = { x: f.x, y: f.y }; LB.sfx.click(); fx.push({ k: 'msg', text: 'Checkpoint!', x: f.x, y: f.y - 150, t: 0, life: 1.1 });
    }
    if (L.exit && Math.abs(pl.x - L.exit.x) < 44 && Math.abs(pl.y - L.exit.y) < 60) {
      if (L.open) complete();
      else if (!fx.some(f => f.k === 'msg' && f.text.startsWith('Find'))) fx.push({ k: 'msg', text: `Find all the milk! ${L.got}/${L.total}`, x: L.exit.x, y: L.exit.y - 170, t: 0, life: 1.4 });
    }
  }
  function complete() {
    state = 'complete'; overlayT = 0; completeStars = L.donutsGot; LB.sfx.win();
    finishTime = Math.round(L.time * 10) / 10; board = boardFor(lvlIdx); hi = -1;
    entry = board.qualifies(finishTime) ? new LB.Initials() : null; if (entry) entry.layout(760, 200, 400);
    const prev = progress.stars[lvlIdx] || 0;
    progress.stars[lvlIdx] = Math.max(prev, completeStars, 0);
    progress.done = progress.done || {}; progress.done[lvlIdx] = true;
    progress.crew = progress.crew || {}; if (L.friend.got) progress.crew[lvlIdx] = L.friend.who;
    progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS.length, lvlIdx + 2));
    LB.save('dqp_progress', progress);
  }

  function update(dt) {
    t += dt; overlayT += dt;
    for (const f of fx) { f.t += dt; if (f.k === 'dot') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 600 * dt; } }
    fx = fx.filter(f => f.t < f.life);
    if (state === 'play') {
      updatePlay(dt);
      for (const s of L.springs) s.k = Math.max(0, s.k - dt);
    } else if (state === 'dying') {
      pl.hurt += dt; pl.vy += GRAV * 0.5 * dt; pl.y += pl.vy * dt * 0.4;
      if (pl.hurt > 1.1) { if (lives <= 0) { state = 'fail'; overlayT = 0; } else { spawn(); pl.inv = 1.5; state = 'play'; } }
    }
    if (L && (state === 'play' || state === 'dying')) {
      const target = LB.clamp(pl.x - W * 0.4, 0, L.w * T - W);
      cam += (target - cam) * Math.min(1, dt * 8);
    }
  }

  // ---------- input
  function tapJump() { if (state === 'play') pl.buffer = 0.12; }
  LB.onKey = code => {
    if (state === 'complete' && entry) { if (overlayT > 0.8) { entry.key(code); if (entry.done) { hi = board.add(entry.name, finishTime); entry = null; } } return; }
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (state === 'title') { state = 'levels'; return; }
      if (state === 'complete' && overlayT > 0.8) { nextLevel(); return; }
      if (state === 'fail' && overlayT > 0.6) { loadLevel(lvlIdx); return; }
      tapJump();
    }
    if (code === 'Escape' || code === 'KeyP') { if (state === 'play') state = 'paused'; else if (state === 'paused') state = 'play'; }
  };
  function nextLevel() { if (lvlIdx + 1 < LEVELS.length) loadLevel(lvlIdx + 1); else { state = 'levels'; selWorld = 3; } }
  LB.onTap = (x, y) => {
    if (LB.hit(btnSound, x, y)) { LB.toggleMute(); LB.sfx.click(); return; }
    if (state === 'title') { state = 'levels'; LB.sfx.click(); return; }
    if (state === 'levels') {
      if (LB.hit(btnBack, x, y)) { state = 'title'; return; }
      worldBtns.forEach((b, i) => { if (LB.hit(b, x, y) && worldUnlocked(i)) { selWorld = i; LB.sfx.click(); } });
      lvlBtns.forEach((b, i) => { const li = selWorld * 3 + i; if (LB.hit(b, x, y) && li < progress.unlocked) { LB.sfx.click(); loadLevel(li); } });
      return;
    }
    if (state === 'play') {
      if (LB.hit(btnPause, x, y)) { state = 'paused'; LB.sfx.click(); return; }
      if (LB.hit(tJump, x, y) || !isTouch) tapJump();
      return;
    }
    if (state === 'paused') {
      if (LB.hit(ovBtns.retry, x, y)) loadLevel(lvlIdx);
      else if (LB.hit(ovBtns.levels, x, y)) { state = 'levels'; selWorld = Math.floor(lvlIdx / 3); }
      else state = 'play';
      return;
    }
    if (state === 'complete' && overlayT > 0.8) {
      if (entry) { entry.tap(x, y); if (entry.done) { hi = board.add(entry.name, finishTime); entry = null; } return; }
      if (LB.hit(compBtns.retry, x, y)) loadLevel(lvlIdx);
      else if (LB.hit(compBtns.levels, x, y)) { state = 'levels'; selWorld = Math.floor(lvlIdx / 3); }
      else if (LB.hit(compBtns.next, x, y)) nextLevel();
      return;
    }
    if (state === 'fail' && overlayT > 0.6) {
      if (LB.hit(ovBtns.levels, x, y) || LB.hit({ x: W / 2 + 10, y: 520, w: 96, h: 96 }, x, y)) { state = 'levels'; selWorld = Math.floor(lvlIdx / 3); }
      else loadLevel(lvlIdx);
    }
  };
  const worldUnlocked = i => i * 3 < progress.unlocked;
  LB.bindInput();
  // on-screen controls follow held pointers each frame
  function readTouch() {
    touch.left = touch.right = touch.jump = false;
    if (state !== 'play') return;
    for (const p of LB.pointers.values()) {
      if (LB.hit(tLeft, p.x, p.y)) touch.left = true;
      if (LB.hit(tRight, p.x, p.y)) touch.right = true;
      if (LB.hit(tJump, p.x, p.y)) touch.jump = true;
    }
  }

  // ---------- drawing
  function drawSky(world, parallax) {
    const wi = WORLDS.indexOf(world), im = LB.img('world' + (wi + 1));
    if (!im) { ctx.fillStyle = world.sky[0]; ctx.fillRect(0, 0, W, H); return; }
    const h = H, w = im.width * h / im.height, x0 = -((parallax * 0.3) % (w * 2) + w * 2) % (w * 2);
    for (let i = 0; i < 3; i++) {
      const xx = x0 + i * w; if (xx > W || xx + w < 0) continue;
      if (i % 2 === 0) ctx.drawImage(im, xx, 0, w + 1, h);
      else { ctx.save(); ctx.translate(xx + w, 0); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w + 1, h); ctx.restore(); }
    }
  }
  // 3-slice a generated platform image across a run of tiles
  function platStrip(im, x, y, len, h) {
    const sc = h / im.height, cap = Math.min(70, im.width * 0.18), capW = cap * sc;
    const midS = im.width * 0.3, midW = im.width * 0.3, midDW = midW * sc;
    ctx.drawImage(im, 0, 0, cap, im.height, x, y, capW, h);
    let xx = x + capW, endX = x + len - capW;
    while (xx < endX) { const dw = Math.min(midDW, endX - xx); ctx.drawImage(im, midS, 0, midW * dw / midDW, im.height, xx, y, dw + 0.6, h); xx += dw; }
    ctx.drawImage(im, im.width - cap, 0, cap, im.height, endX, y, capW, h);
  }
  function drawTiles() {
    const wi = WORLDS.indexOf(L.world), im = LB.img('plat' + (wi + 1));
    const x0 = Math.max(0, Math.floor(cam / T) - 1), x1 = Math.min(L.w - 1, Math.ceil((cam + W) / T) + 1);
    const isS = (x, y) => y >= 0 && y < ROWS && x >= 0 && x < L.w && (L.rows[y][x] === '#' || L.rows[y][x] === '=');
    for (let y = 0; y < ROWS; y++) {
      let x = x0;
      while (x <= x1) {
        const c = L.rows[y][x];
        if (c !== '#' && c !== '=') { x++; continue; }
        let e = x; while (e + 1 <= x1 && L.rows[y][e + 1] === c) e++;
        const sx = x * T - cam, len = (e - x + 1) * T, sy = TOP + y * T;
        if (c === '#') {
          ctx.fillStyle = soil[wi]; ctx.fillRect(sx, sy + 20, len, T - 20 + 1);
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          for (let k = x; k <= e; k++) if ((k * 7 + y * 3) % 4 === 0) { ctx.beginPath(); ctx.arc(k * T - cam + 22, sy + 44, 6, 0, 7); ctx.fill(); }
          let k = x;
          while (k <= e) {
            if (isS(k, y - 1)) { ctx.fillStyle = soil[wi]; ctx.fillRect(k * T - cam, sy, T + 1, 21); k++; continue; }
            let ke = k; while (ke + 1 <= e && !isS(ke + 1, y - 1)) ke++;
            const ext = (kk, ee) => [(kk === x && !isS(x - 1, y) ? 8 : 0), (ee === e && !isS(e + 1, y) ? 8 : 0)];
            const [l, r] = ext(k, ke);
            platStrip(im, k * T - cam - l, sy - 14, (ke - k + 1) * T + l + r, 58);
            k = ke + 1;
          }
        } else platStrip(im, sx - 4, sy - 12, len + 8, 62);
        x = e + 1;
      }
    }
  }
  function drawSpike(s) {
    const x = s.x - cam, y = s.y;
    for (let i = 0; i < 3; i++) {
      const bx = x + 4 + i * 19;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#d14d8b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bx, y + T); ctx.lineTo(bx + 9.5, y + 30); ctx.lineTo(bx + 19, y + T); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.moveTo(bx + 3, y + T - 4); ctx.lineTo(bx + 9.5, y + 44); ctx.lineTo(bx + 16, y + T - 4); ctx.closePath(); ctx.fill();
    }
  }
  function drawBlob(b) {
    const x = b.x - cam, y = b.y;
    if (!b.alive) { if (b.squash > 0.5) return; ctx.globalAlpha = 1 - b.squash * 2; }
    const sq = b.alive ? 1 + Math.sin(t * 10 + b.x) * 0.06 : 0.3;
    ctx.save(); ctx.translate(x, y); ctx.scale(1 / sq, sq);
    ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.ellipse(0, -24, 28, 24, 0, Math.PI, 0); ctx.lineTo(28, 0); ctx.lineTo(-28, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-10, -34, 8, 5, -0.5, 0, 7); ctx.fill();
    const d = Math.sign(b.vx) * 4;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-9 + d, -26, 7, 0, 7); ctx.arc(9 + d, -26, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#1f1235'; ctx.beginPath(); ctx.arc(-8 + d * 1.4, -25, 3.5, 0, 7); ctx.arc(10 + d * 1.4, -25, 3.5, 0, 7); ctx.fill();
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function drawSpring(s) {
    const x = s.x - cam, y = s.y, c = s.k > 0 ? 10 : 0;
    ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 5;
    ctx.beginPath(); for (let i = 0; i < 4; i++) { ctx.moveTo(x + 16, y + T - 6 - i * (6 - c / 3)); ctx.lineTo(x + 48, y + T - 9 - i * (6 - c / 3)); } ctx.stroke();
    ctx.fillStyle = '#f472b6'; LB.roundRect(ctx, x + 4, y + 26 + c, T - 8, 16, 8); ctx.fill();
    ctx.fillStyle = '#fbcfe8'; LB.roundRect(ctx, x + 12, y + 31 + c, T - 24, 4, 2); ctx.fill();
  }
  function drawFlag(f) {
    const x = f.x - cam, y = f.y;
    ctx.fillStyle = '#8b5e34'; ctx.fillRect(x - 3, y - 110, 6, 110);
    ctx.fillStyle = f.on ? '#22c55e' : '#e5e7eb';
    const wave = Math.sin(t * 6) * 4;
    ctx.beginPath(); ctx.moveTo(x + 3, y - 108); ctx.lineTo(x + 52, y - 92 + wave); ctx.lineTo(x + 3, y - 74); ctx.closePath(); ctx.fill();
  }
  function drawExit() {
    const e = L.exit, x = e.x - cam, y = e.y, im = LB.img('door');
    const h = 200, w = im.width * h / im.height;
    if (L.open) {
      ctx.save(); ctx.globalAlpha = 0.35 + Math.sin(t * 4) * 0.15; const g = ctx.createRadialGradient(x, y - 80, 10, x, y - 80, 150);
      g.addColorStop(0, '#fff7c2'); g.addColorStop(1, 'rgba(255,200,230,0)'); ctx.fillStyle = g; ctx.fillRect(x - 160, y - 240, 320, 260); ctx.restore();
    }
    ctx.drawImage(im, x - w / 2, y - h, w, h);
    if (!L.open) {
      ctx.save(); ctx.fillStyle = 'rgba(40,30,60,0.55)'; LB.roundRect(ctx, x - 30, y - 92, 60, 88, 26); ctx.fill(); ctx.restore();
      LB.drawCentered(ctx, 'lock', x, y - 52, 0.42);
    }
  }
  function drawFriend() {
    const f = L.friend; if (!f) return;
    const x = (f.got ? f.fx : f.x) - cam, y = (f.got ? f.fy : f.y) + Math.sin(t * (f.got ? 10 : 3)) * (f.got ? 4 : 6);
    if (x < -100 || x > W + 100) return;
    if (!f.got) {
      ctx.save(); ctx.globalAlpha = 0.5 + Math.sin(t * 5) * 0.2; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, y - 50, 58, 64, 0, 0, 7); ctx.fill(); ctx.restore();
      LB.text(ctx, 'HELP!', x, y - 128 + Math.sin(t * 6) * 3, 24, '#fff', 'center', '#e8495a');
    }
    LB.drawCentered(ctx, 'c_' + f.who, x, y - 50, f.got ? 0.6 : 0.8);
  }
  function drawPlayer() {
    let f;
    if (state === 'dying') f = 12 + Math.floor(pl.hurt * 10) % 4;
    else if (!pl.onGround) f = pl.vy < 0 ? 6 : 7;
    else if (Math.abs(pl.vx) > 20) f = [1, 2, 3, 0][Math.floor(pl.anim) % 4];
    else f = Math.floor(t * 1.5) % 6 === 0 ? 8 : 0;
    if (state === 'play' && pl.inv > 0 && Math.floor(t * 12) % 2) return;
    const im = LB.img('j' + f); if (!im) return;
    const s = 1.1, x = pl.x - cam, y = pl.y;
    ctx.save(); ctx.translate(x, y); ctx.scale(pl.face < 0 ? s : -s, s);   // sheet faces left; flip for right
    ctx.drawImage(im, -42, -124);
    ctx.restore();
  }
  function drawFx() {
    for (const f of fx) {
      const x = f.x - cam, a = 1 - f.t / f.life;
      if (f.k === 'dot') { ctx.globalAlpha = a; ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(x, f.y, 5, 0, 7); ctx.fill(); }
      if (f.k === 'splash') { const fr = Math.min(3, Math.floor(f.t / f.life * 4)); ctx.globalAlpha = 1; LB.drawCentered(ctx, 'fx' + fr, x, f.y, 1.1); }
      if (f.k === 'msg') { ctx.globalAlpha = Math.min(1, a * 3); LB.text(ctx, f.text, x, f.y - f.t * 30, 34, '#fff', 'center', '#7b4a9e'); }
    }
    ctx.globalAlpha = 1;
  }
  function drawHud() {
    for (let i = 0; i < 3; i++) LB.drawImg(ctx, i < L.donutsGot ? 'donut_hud' : 'ring', 20 + i * 58, 18, 52, 52);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; LB.roundRect(ctx, 200, 18, 190, 56, 28); ctx.fill();
    LB.drawImg(ctx, 'milk0', 214, 22, 38, 50);
    LB.text(ctx, `${L.got}/${L.total}`, 320, 47, 34, '#7b4a9e');
    for (let i = 0; i < 3; i++) heart(430 + i * 46, 46, i < lives);
    if (L.friend) { ctx.save(); if (!L.friend.got) ctx.globalAlpha = 0.35; LB.drawCentered(ctx, 'c_' + L.friend.who, 590, 46, 0.42); ctx.restore(); }
    LB.text(ctx, `${Math.floor(lvlIdx / 3) + 1}-${lvlIdx % 3 + 1}  ${LEVELS[lvlIdx].name}`, W / 2 + 160, 46, 28, '#fff', 'center', 'rgba(90,40,120,0.85)');
    LB.text(ctx, fmtTime(L.time), W - 200, 47, 30, '#fff', 'right', 'rgba(90,40,120,0.85)');
    LB.iconButton(ctx, btnPause, 'pause');
    if (isTouch && state === 'play') {
      ctx.globalAlpha = 0.45;
      arrowBtn(tLeft, -1, touch.left); arrowBtn(tRight, 1, touch.right);
      ctx.fillStyle = touch.jump ? '#f9a8d4' : '#fff'; ctx.beginPath(); ctx.arc(tJump.x + tJump.w / 2, tJump.y + tJump.h / 2, tJump.w / 2, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.9; LB.text(ctx, 'JUMP', tJump.x + tJump.w / 2, tJump.y + tJump.h / 2, 36, '#7b4a9e');
      ctx.globalAlpha = 1;
    }
  }
  function arrowBtn(b, d, on) {
    ctx.fillStyle = on ? '#f9a8d4' : '#fff'; ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.fillStyle = '#7b4a9e'; const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.beginPath(); ctx.moveTo(cx + d * 26, cy); ctx.lineTo(cx - d * 16, cy - 28); ctx.lineTo(cx - d * 16, cy + 28); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.45;
  }
  function heart(x, y, full) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = full ? '#ef4472' : 'rgba(255,255,255,0.6)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-26, -4, -12, -24, 0, -10); ctx.bezierCurveTo(12, -24, 26, -4, 0, 14); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(40,10,60,0.45)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; LB.roundRect(ctx, W / 2 - w / 2, H / 2 - h / 2, w, h, 40); ctx.fill();
    ctx.fillStyle = '#f472b6'; LB.roundRect(ctx, W / 2 - w / 2, H / 2 - h / 2, w, 26, 20); ctx.fill();
    // icing drips
    for (let i = 0; i < 9; i++) { const dx = W / 2 - w / 2 + 30 + i * (w - 60) / 8; ctx.beginPath(); ctx.ellipse(dx, H / 2 - h / 2 + 26, 14, 10 + (i % 3) * 8, 0, 0, Math.PI); ctx.fill(); }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (state === 'loading') { ctx.fillStyle = '#bfe3f2'; ctx.fillRect(0, 0, W, H); LB.text(ctx, 'Loading...', W / 2, H / 2, 48, '#fff', 'center', '#7b4a9e'); return; }
    if (state === 'title') return drawTitle();
    if (state === 'levels') return drawLevels();
    drawSky(L.world, cam);
    drawTiles();
    L.springs.forEach(drawSpring); L.spikes.forEach(s => { if (s.x - cam > -T && s.x - cam < W) drawSpike(s); });
    L.flags.forEach(drawFlag); drawExit();
    for (const m of L.milk) if (!m.got) LB.drawCentered(ctx, 'milk' + m.v, m.x - cam, m.y + Math.sin(t * 3 + m.x) * 5, 0.85);
    for (const d of L.donuts) if (!d.got) LB.drawCentered(ctx, 'donut', d.x - cam, d.y + Math.sin(t * 3 + d.x) * 6, 0.95, Math.sin(t * 2 + d.x) * 0.3);
    L.blobs.forEach(drawBlob);
    drawFriend(); drawPlayer(); drawFx(); drawHud();
    if (state === 'paused') {
      panel(560, 360); LB.text(ctx, 'Paused', W / 2, H / 2 - 90, 60, '#7b4a9e');
      LB.text(ctx, 'Tap anywhere to keep playing', W / 2, H / 2 - 20, 26, '#9b7bb5');
      LB.iconButton(ctx, ovBtns.retry, 'retry', '#fde7f3'); LB.iconButton(ctx, ovBtns.levels, 'levels', '#fde7f3');
    }
    if (state === 'complete') drawComplete();
    if (state === 'fail') drawFail();
  }
  function drawTitle() {
    ctx.fillStyle = '#7fb83a'; ctx.fillRect(0, 0, W, H);
    const im = LB.img('title'); ctx.drawImage(im, 0, 0, W, W / 2);
    const gr = LB.img('ground'); ctx.drawImage(gr, 0, 0, gr.width, 60, 0, W / 2 - 4, W / 2, 84); ctx.drawImage(gr, 0, 0, gr.width, 60, W / 2, W / 2 - 4, W / 2, 84);
    const s = 1 + Math.sin(t * 4) * 0.05;
    LB.drawCentered(ctx, 'play', W / 2, 590, s);
    LB.text(ctx, 'Tap to play', W / 2, 690, 28, '#fff', 'center', '#7b4a9e');
    LB.iconButton(ctx, btnSound, LB.muted ? 'mute' : 'sound');
  }
  function drawLevels() {
    drawSky(WORLDS[selWorld], t * 40);
    ctx.fillStyle = WORLDS[selWorld].grass; ctx.fillRect(0, H - 76, W, 76);
    LB.text(ctx, "Justin's Donut Quest", W / 2, 80, 60, '#fff', 'center', '#7b4a9e');
    LB.text(ctx, 'Choose a world', W / 2, 150, 32, '#7b4a9e', 'center', '#fff');
    worldBtns.forEach((b, i) => {
      const done = [0, 1, 2].filter(k => progress.done && progress.done[i * 3 + k]).length;
      const un = worldUnlocked(i), sel = i === selWorld;
      if (sel) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; LB.roundRect(ctx, b.x - 10, b.y - 10, b.w + 20, b.h + 20, 30); ctx.fill(); }
      LB.drawImg(ctx, un ? `lvl${i + 1}_${done}` : 'lock', b.x + 14, b.y + 4, 172, 204);
      LB.text(ctx, WORLDS[i].name, b.x + b.w / 2, b.y + b.h + 34, 26, '#fff', 'center', '#7b4a9e');
    });
    lvlBtns.forEach((b, i) => {
      const li = selWorld * 3 + i, un = li < progress.unlocked, st = progress.stars[li] || 0;
      ctx.fillStyle = un ? '#fff' : 'rgba(255,255,255,0.5)'; LB.roundRect(ctx, b.x, b.y, b.w, b.h, 26); ctx.fill();
      ctx.strokeStyle = WORLDS[selWorld].grass; ctx.lineWidth = 6; ctx.stroke();
      if (un) {
        LB.text(ctx, `${selWorld + 1}-${i + 1}`, b.x + b.w / 2, b.y + 38, 38, '#7b4a9e');
        for (let k = 0; k < 3; k++) LB.drawImg(ctx, k < st && progress.done && progress.done[li] ? 'donut_hud' : 'ring', b.x + 14 + k * 34, b.y + 68, 30, 30);
        const fw = FRIENDS[li % FRIENDS.length]; ctx.save(); if (!(progress.crew && progress.crew[li])) ctx.globalAlpha = 0.25; LB.drawCentered(ctx, 'c_' + fw, b.x + b.w - 22, b.y + 30, 0.32); ctx.restore();
      } else LB.drawCentered(ctx, 'lock', b.x + b.w / 2, b.y + b.h / 2, 0.45);
    });
    const crewN = Object.keys(progress.crew || {}).length;
    LB.text(ctx, `Crew rescued: ${crewN} / ${LEVELS.length}`, W - 40, 625, 26, '#fff', 'right', '#7b4a9e');
    LB.iconButton(ctx, btnBack, 'home'); LB.iconButton(ctx, btnSound, LB.muted ? 'mute' : 'sound');
    LB.text(ctx, isTouch ? 'Use the arrows to run and JUMP to hop. Grab every milk carton to open the exit!' : 'Arrow keys to run, Space to jump (twice for a double jump). Grab every milk to open the exit!', W / 2, 680, 22, '#fff', 'center', '#7b4a9e');
  }
  function drawComplete() {
    panel(1040, 600);
    LB.text(ctx, 'Level complete!', CX, 150, 50, '#7b4a9e');
    for (let i = 0; i < 3; i++) {
      const show = overlayT > 0.3 + i * 0.25, sc = show ? Math.min(1, (overlayT - 0.3 - i * 0.25) * 5) : 0;
      LB.drawCentered(ctx, 'win_empty', CX - 140 + i * 140, 270, 0.85);
      if (i < completeStars && show) LB.drawCentered(ctx, 'win_full', CX - 140 + i * 140, 270, 0.85 * sc);
    }
    LB.text(ctx, completeStars === 3 ? 'All the donuts! Amazing!' : `${completeStars} of 3 donuts`, CX, 362, 28, '#9b7bb5');
    LB.text(ctx, 'Time: ' + fmtTime(finishTime), CX, 430, 44, '#4c2a6b');
    if (L.friend.got) { LB.drawCentered(ctx, 'c_' + L.friend.who, CX - 120, 490, 0.45, Math.sin(t * 4) * 0.1); LB.text(ctx, FNAMES[L.friend.who] + ' rescued!', CX + 20, 492, 26, '#16a34a'); }
    else LB.text(ctx, FNAMES[L.friend.who] + ' still needs help!', CX, 492, 24, '#9b7bb5');
    if (entry) entry.draw(ctx, t, '#d946a0');
    else {
      board.draw(ctx, 760, 110, 400, 360, `${Math.floor(lvlIdx / 3) + 1}-${lvlIdx % 3 + 1} fastest`, hi, '#d946a0');
      LB.iconButton(ctx, compBtns.retry, 'retry', '#fde7f3'); LB.iconButton(ctx, compBtns.levels, 'levels', '#fde7f3'); LB.iconButton(ctx, compBtns.next, 'next', '#f9a8d4');
    }
    if (!entry) LB.text(ctx, 'Beat the times to get on the board!', 960, 510, 20, '#9b7bb5');
  }
  function drawFail() {
    panel(640, 560);
    LB.drawCentered(ctx, 'dizzy', W / 2, H / 2 - 60, 0.5, Math.sin(t * 3) * 0.06);
    LB.text(ctx, 'Oops! Try again?', W / 2, H / 2 + 105, 42, '#7b4a9e');
    LB.iconButton(ctx, { x: W / 2 - 106, y: 520, w: 96, h: 96 }, 'retry', '#f9a8d4');
    LB.iconButton(ctx, { x: W / 2 + 10, y: 520, w: 96, h: 96 }, 'levels', '#fde7f3');
  }

  const names = ['world1.jpg', 'world2.jpg', 'world3.jpg', 'world4.jpg', 'plat1', 'plat2', 'plat3', 'plat4', 'door', ...FRIENDS.map(f => 'c_' + f), 'title', 'ground', 'play', 'dizzy', 'win_full', 'win_empty', 'donut', 'donut_hud', 'ring', 'lock'];
  for (let i = 0; i < 16; i++) names.push('j' + i);
  for (let i = 0; i < 5; i++) names.push('milk' + i);
  for (let i = 0; i < 4; i++) names.push('fx' + i);
  for (let n = 1; n <= 4; n++) for (let k = 0; k < 4; k++) names.push(`lvl${n}_${k}`);
  LB.loadImages('assets/', names).then(() => {
    // soil colour for each world, sampled from the bottom of its platform art
    try {
      const cv = document.createElement('canvas'), cx = cv.getContext('2d');
      for (let i = 0; i < 4; i++) { const im = LB.img('plat' + (i + 1)); cv.width = im.width; cv.height = im.height; cx.clearRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0);
        const d = cx.getImageData(Math.floor(im.width / 2), Math.floor(im.height * 0.72), 1, 1).data; if (d[3] > 200) soil[i] = `rgb(${d[0]},${d[1]},${d[2]})`; }
    } catch (e) {}
    state = 'title';
  });
  window.__game = () => ({ state, friend: L && L.friend && L.friend.got, entry: !!entry, hi, top: board && board.rows.map(r => r.n + ':' + r.s).join(' '), lvlIdx, x: pl && pl.x, y: pl && pl.y, lives, got: L && L.got, total: L && L.total, donuts: L && L.donutsGot, open: L && L.open });
  window.__dq = { tp: x => { pl.x = x; pl.y = TOP + 9 * T; }, exitX: () => L.exit.x, friend: () => L.friend, loadLevel, finish: () => { L.milk.forEach(m => { m.got = true; }); L.got = L.total; L.open = true; pl.x = L.exit.x; pl.y = L.exit.y; } };
  LB.run(dt => { readTouch(); update(dt); }, draw);
})();
