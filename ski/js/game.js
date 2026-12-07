// Powder Run: downhill ski game. Stay on the piste, ski the gates, dodge trees, land tricks.
import * as THREE from '../vendor/three.module.min.js';

// ---------- tunables (all gameplay numbers live here) ----------
const T = {
  g: 9.8, airG: 20,
  drag: 0.0036, tuckDrag: 0.0027, fric: 0.25,
  carveBrake: 0.05, steerMax: 1.15, steerRate: 3.4,
  offDrag: 2.2, offMaxV: 14,
  kick: 0.45, kickAdd: 3, ollie: 6.2,
  spinRate: Math.PI * 2 / 0.42, flipRate: Math.PI * 2 / 0.55,
  treeR: 0.7, closeR: 2.1,
  startV: 3, respawnV: 9, minV: 2,
  gateHalf: 2.6, rampLen: 8, rampH: 2.2, rampW: 7,
  timeBonus: 120, missPenalty: 2,
};
// per-run values, copied into T when a run is picked
const COURSES = [
  { id: 'pine', name: 'Pine Valley', grade: 'Blue run', p: {
    seed: 20261207, courseLen: 2000, pisteW: 28, fenceU: 44, slope: 0.36,
    amp: [22, 11, 4], per: [170, 61, 33], forestStep: 2.4,
    gateStart: 140, gateEvery: 70, gateOff: [4.5, 8],
    islandStart: 250, islandGap: [45, 75], islandMax: 3,
    ramps: [380, 760, 1100, 1450, 1780], par: 100,
    medals: { gold: 14000, silver: 9000, bronze: 5000 } } },
  { id: 'ridge', name: 'Black Ridge', grade: 'Black run', p: {
    seed: 7741, courseLen: 2400, pisteW: 22, fenceU: 38, slope: 0.42,
    amp: [30, 16, 7], per: [150, 52, 27], forestStep: 2.0,
    gateStart: 120, gateEvery: 55, gateOff: [4, 7],
    islandStart: 160, islandGap: [25, 45], islandMax: 4,
    ramps: [300, 620, 900, 1180, 1500, 1800, 2150], par: 105,
    medals: { gold: 22000, silver: 15000, bronze: 8000 } } },
];
Object.assign(T, COURSES[0].p);

// ---------- seeded RNG ----------
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rng = mulberry32(1);
const rr = (a, b) => a + (b - a) * rng();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- course shape ----------
let HW = 14;
function cx(s) { const a = T.amp, p = T.per; return a[0] * Math.sin(s / p[0]) + a[1] * Math.sin(s / p[1] + 1.3) + a[2] * Math.sin(s / p[2] + 0.4); }
function cdx(s) { const a = T.amp, p = T.per; return a[0] / p[0] * Math.cos(s / p[0]) + a[1] / p[1] * Math.cos(s / p[1] + 1.3) + a[2] / p[2] * Math.cos(s / p[2] + 0.4); }

let ramps = [];

function baseGround(s, x) {
  const u = x - cx(s), a = Math.abs(u);
  let h = -s * T.slope + 0.9 * Math.sin(s / 41) + 0.5 * Math.sin(s / 17 + 2);
  const e = a - HW;
  if (e > 0) {
    h += 0.012 * e * e;
    h += 0.35 * Math.sin(x * 0.7 + s * 0.13) * Math.sin(s * 0.45 - x * 0.2) * Math.min(1, e / 4);
  }
  return h;
}
function rampAt(s, x) {
  for (const r of ramps) {
    if (s > r.s - r.len && s <= r.s && Math.abs(x - r.x) < r.w / 2) return r;
  }
  return null;
}
function ground(s, x) {
  let h = baseGround(s, x);
  const r = rampAt(s, x);
  if (r) h += r.h * (s - (r.s - r.len)) / r.len;
  return h;
}

// ---------- renderer / scene ----------
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.5;

const scene = new THREE.Scene();
const FOG = 0xdbe8f4;
scene.fog = new THREE.Fog(FOG, 70, 300);
{
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#3d7fc7'); gr.addColorStop(0.55, '#9cc6ea'); gr.addColorStop(1, '#e6f0f8');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1400);

const hemi = new THREE.HemisphereLight(0xb9d4f6, 0xeef3fa, 1.45); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffeccc, 2.7);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 70 });
const SUN_OFF = new THREE.Vector3(-9, 20, -12);
sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(camera);
// snow glitter: tiny view-dependent sparkles on the terrain
function sparkle(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWPos;\nfloat hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
      sh.fragmentShader.replace('#include <dithering_fragment>', `
        vec3 vdir = normalize(vWPos - cameraPosition);
        float hs = hash3(floor(vWPos * 22.0));
        float tw = smoothstep(0.985, 1.0, fract(hs * 7.0 + dot(vdir, vec3(4.1, 2.3, 3.7))));
        float fade = smoothstep(45.0, 4.0, length(vWPos - cameraPosition));
        gl_FragColor.rgb += vec3(0.9, 0.95, 1.0) * tw * fade * 0.9;
        #include <dithering_fragment>`);
  };
  return mat;
}

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4; return t;
}
const gm = {
  red: new THREE.MeshLambertMaterial({ color: 0xe8342b, side: THREE.DoubleSide }),
  blue: new THREE.MeshLambertMaterial({ color: 0x1e6bff, side: THREE.DoubleSide }),
  gold: new THREE.MeshLambertMaterial({ color: 0xffc93c, side: THREE.DoubleSide, emissive: 0x664400 }),
  grey: new THREE.MeshLambertMaterial({ color: 0x9aa4b0, side: THREE.DoubleSide }),
  pole: new THREE.MeshLambertMaterial({ color: 0xffffff }),
};
const S0 = -80, DS = 3;
let S1 = 0, trees = [], gates = [];
function setGate(g, mat) { g.flags.forEach(f => (f.material = mat)); }
const worlds = {};
let course = COURSES[0];
function selectCourse(id) {
  course = COURSES.find(c => c.id === id) || COURSES[0];
  Object.assign(T, course.p); HW = T.pisteW / 2;
  for (const w of Object.values(worlds)) w.group.visible = false;
  if (!worlds[course.id]) {
    rng = mulberry32(T.seed);
    ramps = T.ramps.map(s => ({ s, x: cx(s) + rr(-5, 5), w: T.rampW, len: T.rampLen, h: T.rampH }));
    const group = buildWorld(); scene.add(group);
    worlds[course.id] = { group, ramps, trees, gates, S1 };
  }
  ({ ramps, trees, gates, S1 } = worlds[course.id]);
  worlds[course.id].group.visible = true;
}
function buildWorld() {
const world = new THREE.Group();
// ---------- terrain ----------
const cordTex = canvasTex(32, 32, (g) => {
  g.fillStyle = '#f2f7fd'; g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#dde8f4'; for (let x = 0; x < 32; x += 4) g.fillRect(x, 0, 1, 32);
});

S1 = T.courseLen + 260;
function buildStrip(us, mat, colorFn, uvFn) {
  const rows = Math.floor((S1 - S0) / DS) + 1, cols = us.length;
  const pos = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
  let k = 0;
  for (let i = 0; i < rows; i++) {
    const s = S0 + i * DS, c0 = cx(s);
    for (let j = 0; j < cols; j++, k++) {
      const x = c0 + us[j];
      pos[k * 3] = x; pos[k * 3 + 1] = baseGround(s, x); pos[k * 3 + 2] = -s;
      const cc = colorFn(us[j], s, x); col[k * 3] = cc[0]; col[k * 3 + 1] = cc[1]; col[k * 3 + 2] = cc[2];
      const t = uvFn ? uvFn(us[j], s) : [0, 0]; uv[k * 2] = t[0]; uv[k * 2 + 1] = t[1];
    }
  }
  const idx = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; world.add(m); return m;
}
{
  const pisteUs = []; for (let i = 0; i <= 10; i++) pisteUs.push(-HW + i * T.pisteW / 10);
  buildStrip(pisteUs, sparkle(new THREE.MeshLambertMaterial({ vertexColors: true, map: cordTex })),
    () => [1, 1, 1], (u, s) => [u / 1.4, s / 10]);
  const sideUs = [0, 1.5, 3.5, 6, 9, 13, 18, 24, 31, 40, 52, 68, 90, 120];
  const offCol = (u, s, x) => { const n = 0.97 + 0.03 * Math.sin(x * 0.31 + s * 0.17) * Math.sin(s * 0.07); return [n, n, Math.min(1, n + 0.02)]; };
  const offMat = sparkle(new THREE.MeshLambertMaterial({ vertexColors: true }));
  buildStrip(sideUs.map(u => HW + u), offMat, offCol);
  buildStrip(sideUs.map(u => -HW - u).reverse(), offMat, offCol);
}

// ribbon along the course at lateral offset u (flat on the ground, or vertical fence)
function ribbon(u, width, mat, { vertical = false, y = 0.04, step = 3, from = S0, to = S1 } = {}) {
  const pos = [], uv = [], idx = [];
  let n = 0;
  for (let s = from; s <= to; s += step, n++) {
    const x = cx(s) + u, h = baseGround(s, x);
    if (vertical) { pos.push(x, h, -s, x, h + width, -s); }
    else { pos.push(x - width / 2, baseGround(s, x - width / 2) + y, -s, x + width / 2, baseGround(s, x + width / 2) + y, -s); }
    uv.push(0, s / 2, 1, s / 2);
    if (n > 0) { const a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); world.add(m); return m;
}
const edgeMat = new THREE.MeshBasicMaterial({ color: 0x1e7bff, polygonOffset: true, polygonOffsetFactor: -2 });
ribbon(-HW, 0.35, edgeMat); ribbon(HW, 0.35, edgeMat);
const netTex = canvasTex(32, 32, (g) => {
  g.clearRect(0, 0, 32, 32); g.strokeStyle = '#ff5a2b'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(32, 32); g.moveTo(32, 0); g.lineTo(0, 32); g.stroke();
  g.fillStyle = '#ff5a2b'; g.fillRect(0, 0, 32, 4);
});
netTex.repeat.set(1, 1);
const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, fog: true });
// fence uv: across = height, along = s. Rotate mapping by swapping in a custom ribbon
function fence(u) {
  const m = ribbon(u, 1.3, netMat, { vertical: true, step: 4, from: -20, to: T.courseLen + 120 });
  const uvA = m.geometry.attributes.uv; for (let i = 0; i < uvA.count; i++) { const s = uvA.getY(i) * 2; uvA.setXY(i, s / 1.3, i % 2); }
}
fence(-T.fenceU); fence(T.fenceU);

// ---------- trees ----------
function treeGeometry() {
  const pts = [[0.01, 0.75], [1.7, 0.95], [0.75, 2.3], [1.35, 2.4], [0.55, 3.7], [0.95, 3.8], [0.01, 5.4]].map(p => new THREE.Vector2(p[0], p[1]));
  let fol = new THREE.LatheGeometry(pts, 7).toNonIndexed(); fol.deleteAttribute('uv'); fol.computeVertexNormals();
  let trunk = new THREE.CylinderGeometry(0.16, 0.22, 0.9, 5).toNonIndexed(); trunk.deleteAttribute('uv'); trunk.translate(0, 0.45, 0); trunk.computeVertexNormals();
  const color = (g, fn) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i += 3) { let r = 0, ny = 0; for (let k = 0; k < 3; k++) { r += Math.hypot(p.getX(i + k), p.getZ(i + k)) / 3; ny += n.getY(i + k) / 3; } const cc = fn(r, ny); for (let k = 0; k < 3; k++) c.set(cc, (i + k) * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); };
  color(fol, (r, ny) => ny < 0 ? [0.06, 0.18, 0.12] : r < 0.55 ? [0.94, 0.97, 1] : r < 0.8 ? [0.62, 0.74, 0.7] : [0.12, 0.33, 0.22]);
  color(trunk, () => [0.33, 0.22, 0.14]);
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const a = fol.attributes[name].array, b = trunk.attributes[name].array, out = new Float32Array(a.length + b.length);
    out.set(a); out.set(b, a.length); merged.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  return merged;
}
const treeGeo = treeGeometry();
const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
trees = [];
const CHUNK = 100;
const treeChunks = new Map();
function addTree(s, x, sc, collide) {
  const k = Math.floor((s - S0) / CHUNK);
  if (!treeChunks.has(k)) treeChunks.set(k, []);
  treeChunks.get(k).push({ s, x, sc, rot: rng() * 6.28, tint: rr(0.8, 1.1) });
  if (collide) trees.push({ s, x, r: T.treeR * sc, h: 5 * sc, passed: false });
}
// forest either side of the piste
for (let s = S0 + 10; s < S1 - 20; s += T.forestStep) {
  for (const side of [-1, 1]) {
    for (let n = 0; n < 2; n++) {
      const u = side * (HW + 3 + Math.pow(rng(), 1.5) * 85);
      const x = cx(s) + u + rr(-1, 1);
      addTree(s + rr(-1, 1), x, rr(0.8, 1.6), Math.abs(u) < T.fenceU + 3);
    }
  }
}
// tree islands on the piste, kept clear of gates and kickers
gates = [];
{
  let side = 1;
  for (let s = T.gateStart; s < T.courseLen - 80; s += T.gateEvery) {
    if (ramps.some(r => Math.abs(r.s - s) < 45)) continue;
    const off = side * rr(T.gateOff[0], T.gateOff[1]); side = -side;
    gates.push({ s, x: cx(s) + off, red: gates.length % 2 === 0, state: 0 });
  }
  for (let s = T.islandStart; s < T.courseLen - 60; s += rr(T.islandGap[0], T.islandGap[1])) {
    if (ramps.some(r => s > r.s - 35 && s < r.s + 25)) continue;
    if (gates.some(g => Math.abs(g.s - s) < 14)) continue;
    const n = 1 + Math.floor(rng() * T.islandMax), base = cx(s) + rr(-HW + 4, HW - 4);
    for (let i = 0; i < n; i++) addTree(s + rr(-3, 3), clamp(base + rr(-3, 3), cx(s) - HW + 2, cx(s) + HW - 2), rr(0.7, 1.05), true);
  }
}
trees.sort((a, b) => a.s - b.s);
{
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  for (const list of treeChunks.values()) {
    const im = new THREE.InstancedMesh(treeGeo, treeMat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot); v.set(t.x, baseGround(t.s, t.x) - 0.1, -t.s); sc.setScalar(t.sc);
      m4.compose(v, q, sc); im.setMatrixAt(i, m4); col.setScalar(t.tint); im.setColorAt(i, col);
    });
    im.computeBoundingSphere(); im.castShadow = true; world.add(im);
  }
}

// ---------- gates ----------
{
  const poleG = new THREE.CylinderGeometry(0.045, 0.045, 1.9, 6); poleG.translate(0, 0.95, 0);
  const flagG = new THREE.PlaneGeometry(1.0, 0.7);
  for (const g of gates) {
    g.flags = [];
    for (const side of [-1, 1]) {
      const px = g.x + side * T.gateHalf, py = baseGround(g.s, px);
      for (const d of [0, 1.05]) { const p = new THREE.Mesh(poleG, gm.pole); p.position.set(px - side * d, py, -g.s); world.add(p); }
      const f = new THREE.Mesh(flagG, g.red ? gm.red : gm.blue);
      f.position.set(px - side * 0.525, py + 1.4, -g.s); world.add(f); g.flags.push(f);
    }
  }
}

// ---------- kickers ----------
{
  const mat = new THREE.MeshLambertMaterial({ color: 0xbcd8f5 });
  const lipMat = new THREE.MeshLambertMaterial({ color: 0xff5a2b });
  const coneG = new THREE.ConeGeometry(0.3, 0.7, 8);
  for (const r of ramps) {
    const s0 = r.s - r.len, xl = r.x - r.w / 2, xr = r.x + r.w / 2;
    const P = (s, x, up) => [x, baseGround(s, x) + up, -s];
    const bl = P(s0, xl, 0), br = P(s0, xr, 0), tl = P(r.s, xl, r.h), tr = P(r.s, xr, r.h), fl = P(r.s, xl, -0.3), fr = P(r.s, xr, -0.3);
    const ls = P(s0, xl, -0.3), rs = P(s0, xr, -0.3);
    const tris = [bl, tl, br, br, tl, tr, tl, fl, tr, tr, fl, fr, ls, fl, tl, ls, tl, bl, rs, br, tr, rs, tr, fr];
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; world.add(m);
    for (const x of [xl, xr]) { const cone = new THREE.Mesh(coneG, lipMat); cone.position.set(x, baseGround(s0 - 1.5, x) + 0.35, -(s0 - 1.5)); world.add(cone); }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.12, 0.25), lipMat);
    lip.position.set(r.x, baseGround(r.s, r.x) + r.h + 0.02, -r.s + 0.12); world.add(lip);
    for (const x of [xl - 0.6, xr + 0.6]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), gm.pole); pole.position.set(x, baseGround(r.s, x) + 1.3, -r.s); world.add(pole);
      const fl2 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), lipMat); fl2.position.set(x + (x < r.x ? 0.4 : -0.4), baseGround(r.s, x) + 2.3, -r.s); world.add(fl2);
    }
  }
}

// ---------- start and finish arches, crowd, chalets ----------
function textTex(text, bg, fg, w = 512, h = 96) {
  return canvasTex(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `900 ${h * 0.62}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2); }, false);
}
function arch(s, text, bg) {
  const x = cx(s), y = baseGround(s, x);
  const pm = new THREE.MeshLambertMaterial({ color: 0x0e2a47 });
  for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), pm); p.position.set(x + side * (HW + 0.5), baseGround(s, x + side * HW) + 4.2, -s); p.scale.y = 1.6; world.add(p); }
  const b = new THREE.Mesh(new THREE.PlaneGeometry(T.pisteW + 1.6, 2.2), new THREE.MeshBasicMaterial({ map: textTex(text, bg, '#ffffff'), side: THREE.DoubleSide }));
  b.position.set(x, y + 8.6, -s); world.add(b);
}
arch(-2, 'POWDER RUN', '#0e2a47');
arch(T.courseLen, 'FINISH', '#ff5a2b');
{
  const colors = [0xff5a2b, 0x1e7bff, 0xffc93c, 0x2bb673, 0xe84a8a, 0x0e2a47, 0xffffff];
  const geo = new THREE.BoxGeometry(0.5, 1.6, 0.4); geo.translate(0, 0.8, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const list = [];
  for (let s = T.courseLen - 140; s < T.courseLen + 60; s += 1.1) for (const side of [-1, 1]) for (let r = 0; r < 2; r++) list.push({ s: s + rr(-0.3, 0.3), x: cx(s) + side * (HW + 3 + r * 0.9 + rr(0, 0.4)) });
  const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((p, i) => { m4.makeTranslation(p.x, baseGround(p.s, p.x), -p.s); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHex(colors[i % colors.length])); });
  im.computeBoundingSphere(); world.add(im);
  // a crowd barrier
  ribbon(-HW - 2, 1.0, new THREE.MeshLambertMaterial({ color: 0x1e7bff, side: THREE.DoubleSide }), { vertical: true, from: T.courseLen - 140, to: T.courseLen + 60 });
  ribbon(HW + 2, 1.0, new THREE.MeshLambertMaterial({ color: 0x1e7bff, side: THREE.DoubleSide }), { vertical: true, from: T.courseLen - 140, to: T.courseLen + 60 });
  // chalets
  const wall = new THREE.MeshLambertMaterial({ color: 0x8a5a3c }), roof = new THREE.MeshLambertMaterial({ color: 0xf4f8fc });
  for (let i = 0; i < 18; i++) {
    const s = T.courseLen + rr(30, 240), side = rng() < 0.5 ? -1 : 1, x = cx(s) + side * rr(HW + 8, 70), y = baseGround(s, x);
    const w = rr(5, 9), d = rr(5, 8), h = rr(3, 5);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); b.position.set(x, y + h / 2, -s); world.add(b);
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.6, 4), roof); r.rotation.y = Math.PI / 4; r.position.set(x, y + h + 1.3, -s); world.add(r);
  }
}

return world;
}

// ---------- distant mountains (follow the camera, no fog) ----------
const mountains = new THREE.Group(); scene.add(mountains);
{
  const t = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.12, 'rgba(255,250,225,1)'); gr.addColorStop(0.3, 'rgba(255,230,170,.35)'); gr.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }, false);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.setScalar(380); sp.position.set(-420, 330, -1100); mountains.add(sp);
}
{
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI * 0.95 + (i / 15) * Math.PI * 0.9 + rr(-0.05, 0.05);
    const r = rr(1100, 1300), h = rr(260, 460), base = rr(300, 460);
    const g = new THREE.ConeGeometry(base, h, 6, 3).toNonIndexed();
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const t = (p.getY(k) + h / 2) / h; const snow = t > 0.45; const sh = 0.85 + 0.15 * Math.sin(k * 1.7); c.set(t > 0.55 ? [0.95 * sh, 0.97 * sh, 1] : [0.26 * sh + t * 0.4, 0.34 * sh + t * 0.4, 0.5 * sh + t * 0.3], k * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, mat); m.position.set(Math.cos(a) * r, h / 2 - 420, Math.sin(a) * r); mountains.add(m);
  }
}

// ---------- skier (jointed, posed in code) ----------
function bibTex() {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#ff5a2b'; g.fillRect(0, 0, 128, 18); g.fillRect(0, 110, 128, 18);
    g.fillStyle = '#0e2a47'; g.font = '900 78px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('7', 64, 68);
  }, false);
}
function visorTex() {
  return canvasTex(64, 16, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 16); gr.addColorStop(0, '#ffe27a'); gr.addColorStop(0.5, '#ff7a2b'); gr.addColorStop(1, '#8a2bff');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 16); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(6, 3, 20, 2);
  }, false);
}
function skiGeometry() {
  const g = new THREE.BoxGeometry(0.1, 0.03, 1.8, 1, 1, 18), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (z < -0.68) { const t = (-z - 0.68) / 0.22; p.setY(i, p.getY(i) + t * t * 0.13); }
    if (z > 0.78) { const t = (z - 0.78) / 0.12; p.setY(i, p.getY(i) + t * t * 0.03); }
    p.setX(i, p.getX(i) * (z < -0.7 ? 1.1 : z > 0.7 ? 1.0 : 0.88));
  }
  g.computeVertexNormals(); return g;
}
const LEG_A = 0.44, LEG_B = 0.44;
function makeSkier() {
  const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const jacket = M(0x16a9c4), jacket2 = M(0xff5a2b), pants = M(0x0e2a47), skiM = M(0xff5a2b), skiTop = M(0x1e6bff),
    helmet = M(0xf4f8ff), skin = M(0xe9b994), dark = M(0x20262e), glove = M(0x111418);
  const cap = (r, len, m, axis = 'y') => {
    const me = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m);
    if (axis === 'x') me.rotation.z = Math.PI / 2; if (axis === 'z') me.rotation.x = Math.PI / 2;
    return me;
  };
  const root = new THREE.Group();
  const trick = new THREE.Group(); trick.position.y = 0.9; trick.rotation.order = 'YXZ'; root.add(trick);
  const body = new THREE.Group(); body.position.y = -0.9; trick.add(body);
  const skiG = skiGeometry(), skis = [], boots = [];
  for (const side of [-1, 1]) {
    const ski = new THREE.Mesh(skiG, skiM); ski.position.set(side * 0.13, 0.02, -0.1); body.add(ski); skis.push(ski);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.005, 1.1), skiTop); stripe.position.set(0, 0.018, 0.05); ski.add(stripe);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.3), dark); boot.position.set(side * 0.13, 0.14, 0.01); body.add(boot); boots.push(boot);
    const cuff = cap(0.075, 0.08, jacket2); cuff.position.set(side * 0.13, 0.26, 0.02); body.add(cuff);
  }
  const pelvis = new THREE.Group(); body.add(pelvis);
  const hips = cap(0.13, 0.12, pants, 'x'); pelvis.add(hips);
  const legs = [];
  for (const side of [-1, 1]) {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.11, 0, 0); pelvis.add(thigh);
    const tm = cap(0.085, LEG_A - 0.1, pants); tm.position.y = -LEG_A / 2; thigh.add(tm);
    const knee = new THREE.Group(); knee.position.y = -LEG_A; thigh.add(knee);
    const sm = cap(0.075, LEG_B - 0.1, pants); sm.position.y = -LEG_B / 2; knee.add(sm);
    legs.push({ thigh, knee, side });
  }
  const torso = new THREE.Group(); torso.position.y = 0.05; pelvis.add(torso);
  const chest = cap(0.17, 0.28, jacket); chest.scale.set(1.15, 1, 0.8); chest.position.y = 0.3; torso.add(chest);
  const band = cap(0.172, 0.02, jacket2); band.scale.set(1.16, 1, 0.82); band.position.y = 0.2; torso.add(band);
  const bibM = new THREE.MeshLambertMaterial({ map: bibTex() });
  const bib = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), bibM); bib.position.set(0, 0.33, 0.142); torso.add(bib);
  const bibF = bib.clone(); bibF.position.z = -0.142; bibF.rotation.y = Math.PI; torso.add(bibF);
  const neck = new THREE.Group(); neck.position.y = 0.6; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.1; neck.add(head);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), helmet); lid.scale.set(1, 1.02, 1.08); head.add(lid);
  const stripeH = new THREE.Mesh(new THREE.SphereGeometry(0.152, 16, 12, 0, Math.PI * 2, 0, 0.5), M(0xff5a2b)); stripeH.scale.set(1, 1.02, 1.08); head.add(stripeH);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.075, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76), new THREE.MeshBasicMaterial({ map: visorTex(), side: THREE.DoubleSide }));
  visor.position.y = -0.01; visor.scale.z = 1.08; head.add(visor);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), skin); chin.position.set(0, -0.09, -0.07); head.add(chin);
  const arms = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(side * 0.24, 0.46, 0); torso.add(sh);
    const ua = cap(0.06, 0.2, jacket); ua.position.y = -0.15; sh.add(ua);
    const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
    const fa = cap(0.055, 0.18, jacket); fa.position.y = -0.13; el.add(fa);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), glove); hand.position.y = -0.28; el.add(hand);
    const pole = new THREE.Group(); pole.position.y = -0.28; el.add(pole);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 1.15, 5), M(0xd8dde4)); shaft.position.y = -0.55; pole.add(shaft);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 10), dark); basket.position.y = -1.0; pole.add(basket);
    arms.push({ sh, el, pole, side });
  }
  scene.add(root);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, trick, body, pelvis, torso, neck, head, legs, arms, skis, boots };
}
const skier = makeSkier();
// smoothed pose state
const pose = { crouch: 0.5, lean: 0, grab: 0, flail: 0, plant: 0, plantSide: 1, squash: 0, squashV: 0, lastSteer: 0 };
function poseSkier(dt, crouch, lean, grab, flail, steer) {
  const k = 1 - Math.exp(-12 * dt);
  pose.crouch += (crouch - pose.crouch) * k; pose.lean += (lean - pose.lean) * k;
  pose.grab += (grab - pose.grab) * (1 - Math.exp(-18 * dt)); pose.flail += (flail - pose.flail) * k;
  // pole plant when the turn changes side
  if (Math.abs(steer) > 0.4 && Math.sign(steer) !== Math.sign(pose.lastSteer) && pose.plant <= 0) { pose.plant = 0.35; pose.plantSide = Math.sign(steer); }
  if (Math.abs(steer) > 0.4) pose.lastSteer = steer;
  pose.plant = Math.max(0, pose.plant - dt);
  // landing squash spring
  pose.squashV += (-pose.squash * 180 - pose.squashV * 14) * dt; pose.squash += pose.squashV * dt;

  const c = pose.crouch, g = pose.grab, f = pose.flail;
  const hipY = 0.98 - c * 0.36 - g * 0.12 - Math.max(0, pose.squash) * 0.3, hipZ = 0.05 + c * 0.14;
  skier.pelvis.position.set(0, hipY, hipZ);
  // two-bone leg solve in the side plane, ankle at boot top
  for (const L of skier.legs) {
    const ay = 0.26 + g * 0.18 - hipY, az = 0.0 - hipZ;
    const d = Math.min(Math.hypot(ay, az), LEG_A + LEG_B - 0.001);
    const line = Math.atan2(-az, -ay);
    const a1 = Math.acos(clamp((LEG_A * LEG_A + d * d - LEG_B * LEG_B) / (2 * LEG_A * d), -1, 1));
    const a2 = Math.acos(clamp((LEG_B * LEG_B + d * d - LEG_A * LEG_A) / (2 * LEG_B * d), -1, 1));
    L.thigh.rotation.x = line + a1; L.knee.rotation.x = -(a1 + a2);
  }
  // skis lift for grabs
  skier.skis.forEach((s, i) => { s.position.y = 0.02 + g * 0.18; s.rotation.z = g * (i ? -0.15 : 0.15); });
  skier.boots.forEach(b => (b.position.y = 0.14 + g * 0.18));
  skier.body.rotation.z = lean;                       // whole body tips into the turn
  skier.torso.rotation.z = -lean * 0.65;              // upper body stays quiet (angulation)
  skier.torso.rotation.x = -0.2 - c * 0.75 - g * 0.3 + f * 0.4 * Math.sin(perfNow * 0.015);
  skier.torso.rotation.y = -lean * 0.3;
  skier.neck.rotation.x = -skier.torso.rotation.x * 0.75;
  skier.arms.forEach((A, i) => {
    const plant = pose.plant > 0 && A.side === pose.plantSide ? Math.sin((pose.plant / 0.35) * Math.PI) : 0;
    let shx = 0.55 + c * 0.45 + f * 1.4 * Math.sin(perfNow * 0.022 + i * 2.5) + plant * 0.45;
    let shz = A.side * (0.22 + f * 0.9);
    let elx = 0.75 - c * 0.15;
    if (g > 0.01 && A.side === 1) { shx = shx * (1 - g) + (-skier.torso.rotation.x - 0.15) * g; shz = shz * (1 - g) + 0.05 * g; elx = elx * (1 - g) + 0.15 * g; }
    A.sh.rotation.set(shx, 0, shz); A.el.rotation.x = elx;
    // poles trail back and down in body space, plant swings the tip forward
    const total = skier.torso.rotation.x + shx + elx;
    A.pole.rotation.x = (-0.93 + plant * 1.35) - total;
    A.pole.rotation.z = -shz * 0.6;
  });
  skier.trick.scale.set(1 + pose.squash * 0.25, 1 - pose.squash * 0.35, 1 + pose.squash * 0.25);
}
function squash(amount) { pose.squashV += amount; }

// ---------- ski tracks ----------
function makeTrail() {
  const N = 360, pos = new Float32Array(N * 2 * 3), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xa9c0dc, polygonOffset: true, polygonOffsetFactor: -1, transparent: true, opacity: 0.85 }));
  mesh.frustumCulled = false; scene.add(mesh);
  return { N, pos, geo, n: 0, last: null };
}
const trails = [makeTrail(), makeTrail()];
function trailPush(t, x, z, y, w, dirx, dirz) {
  // right vector perpendicular to travel
  const rx = -dirz, rz = dirx;
  t.pos.copyWithin(6, 0, (t.N - 1) * 6);
  t.pos[0] = x - rx * w; t.pos[1] = y; t.pos[2] = z - rz * w; t.pos[3] = x + rx * w; t.pos[4] = y; t.pos[5] = z + rz * w;
  if (t.n < t.N) t.n++;
  t.geo.attributes.position.needsUpdate = true;
}
function trailReset(t, x, y, z) { for (let i = 0; i < t.N * 2; i++) { t.pos[i * 3] = x; t.pos[i * 3 + 1] = y; t.pos[i * 3 + 2] = z; } t.geo.attributes.position.needsUpdate = true; t.last = null; }

// ---------- particles: spray and snowfall ----------
const SPRAY = 400;
const spray = { pos: new Float32Array(SPRAY * 3), vel: new Float32Array(SPRAY * 3), life: new Float32Array(SPRAY), i: 0 };
spray.pos.fill(-9999);
const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3));
const dotTex = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }, false);
const sprayPts = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ size: 0.35, map: dotTex, transparent: true, depthWrite: false, opacity: 0.9 }));
sprayPts.frustumCulled = false; scene.add(sprayPts);
function emit(x, y, z, vx, vy, vz, n, spread) {
  for (let k = 0; k < n; k++) {
    const i = spray.i = (spray.i + 1) % SPRAY;
    spray.pos.set([x + (Math.random() - 0.5) * 0.3, y + 0.1, z + (Math.random() - 0.5) * 0.3], i * 3);
    spray.vel.set([vx + (Math.random() - 0.5) * spread, vy + Math.random() * spread, vz + (Math.random() - 0.5) * spread], i * 3);
    spray.life[i] = 0.5 + Math.random() * 0.5;
  }
}
function updateSpray(dt) {
  for (let i = 0; i < SPRAY; i++) {
    if (spray.life[i] <= 0) continue;
    spray.life[i] -= dt;
    if (spray.life[i] <= 0) { spray.pos[i * 3 + 1] = -9999; continue; }
    spray.vel[i * 3 + 1] -= 9 * dt;
    for (let k = 0; k < 3; k++) { spray.vel[i * 3 + k] *= 1 - 1.8 * dt; spray.pos[i * 3 + k] += spray.vel[i * 3 + k] * dt; }
  }
  sprayGeo.attributes.position.needsUpdate = true;
}
const FALL = 500, fallPos = new Float32Array(FALL * 3);
for (let i = 0; i < FALL; i++) fallPos.set([rr(-30, 30), rr(-5, 25), rr(-50, 10)], i * 3);
const fallGeo = new THREE.BufferGeometry(); fallGeo.setAttribute('position', new THREE.BufferAttribute(fallPos, 3));
const fall = new THREE.Points(fallGeo, new THREE.PointsMaterial({ size: 0.12, map: dotTex, transparent: true, depthWrite: false, opacity: 0.8 }));
fall.frustumCulled = false; scene.add(fall);

const LINES = 60, linePos = new Float32Array(LINES * 6), lineSeed = [];
for (let i = 0; i < LINES; i++) { const a = Math.random() * 6.28, r = rr(1.6, 4.5); lineSeed.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.9, z: -rr(2, 30) }); }
const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false });
const speedLines = new THREE.LineSegments(lineGeo, lineMat); speedLines.frustumCulled = false; camera.add(speedLines);
function updateSpeedLines(dt, v) {
  const sp = clamp((v - 17) / 16, 0, 1); lineMat.opacity = sp * 0.55; speedLines.visible = sp > 0.01;
  if (!speedLines.visible) return;
  const len = 0.6 + sp * 2.2;
  lineSeed.forEach((l, i) => {
    l.z += v * 1.4 * dt; if (l.z > -1) { l.z = -rr(20, 32); const a = Math.random() * 6.28, r = rr(1.6, 4.5); l.x = Math.cos(a) * r; l.y = Math.sin(a) * r * 0.9; }
    linePos.set([l.x, l.y, l.z, l.x * 1.04, l.y * 1.04, l.z + len], i * 6);
  });
  lineGeo.attributes.position.needsUpdate = true;
}

// ---------- audio (generated, no files) ----------
const audio = { ctx: null, on: true };
function initAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const ctx = new AC(); audio.ctx = ctx;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  audio.noise = buf;
  audio.master = ctx.createGain(); audio.master.gain.value = 0.9; audio.master.connect(ctx.destination);
  const loop = (type, f, q) => { const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; src.connect(fl).connect(g).connect(audio.master); src.start(); return { g, fl }; };
  audio.wind = loop('bandpass', 500, 0.6);
  audio.carve = loop('highpass', 2500, 0.7);
}
function tone(freq, dur, type = 'sine', vol = 0.25, slide = 0) {
  if (!audio.ctx || !audio.on) return;
  const c = audio.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, c.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g).connect(audio.master); o.start(); o.stop(c.currentTime + dur);
}
function thud(vol = 0.6) {
  if (!audio.ctx || !audio.on) return;
  const c = audio.ctx, s = c.createBufferSource(); s.buffer = audio.noise; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 350; const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35); s.connect(f).connect(g).connect(audio.master); s.start(); s.stop(c.currentTime + 0.4);
}
const sfx = {
  gate: () => { tone(880, 0.12, 'triangle', 0.2); setTimeout(() => tone(1320, 0.18, 'triangle', 0.2), 70); },
  miss: () => tone(220, 0.25, 'square', 0.12, 0.7),
  land: () => { thud(0.4); tone(660, 0.12, 'triangle', 0.18); setTimeout(() => tone(990, 0.2, 'triangle', 0.18), 90); },
  crash: () => { thud(0.9); tone(160, 0.4, 'sawtooth', 0.12, 0.5); },
  close: () => tone(1500, 0.08, 'sine', 0.12),
  jump: () => tone(400, 0.15, 'sine', 0.12, 1.8),
  beep: (hi) => tone(hi ? 1046 : 523, hi ? 0.4 : 0.15, 'square', 0.12),
};

// ---------- UI ----------
const $ = id => document.getElementById(id);
const ui = { flash: $('flash'), hud: $('hud'), score: $('score'), combo: $('combo'), speed: $('speed'), time: $('time'), fill: $('progfill'), pops: $('pops'), warn: $('warn'), hint: $('hint'), count: $('count') };
function flash() { ui.flash.classList.remove('on'); void ui.flash.offsetWidth; ui.flash.classList.add('on'); }
function pop(text, cls = '') {
  const d = document.createElement('div'); d.className = 'pop ' + cls; d.textContent = text; ui.pops.appendChild(d);
  while (ui.pops.children.length > 3) ui.pops.firstChild.remove();
  setTimeout(() => d.remove(), 1300);
}
const fmtTime = t => { const m = Math.floor(t / 60), s = t - m * 60; return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0'); };
const bestKey = id => id === 'pine' ? 'powderRun.best' : 'powderRun.best.' + id;
const getBest = (id = course.id) => { try { return +localStorage.getItem(bestKey(id)) || 0; } catch { return 0; } };
const setBest = v => { try { localStorage.setItem(bestKey(course.id), String(v)); } catch { /* private mode */ } };
function showBest() { for (const c of COURSES) { const b = getBest(c.id), el = $('best-' + c.id); if (el) el.textContent = b ? `Best ${b.toLocaleString()}` : 'No score yet'; } }

// ---------- input ----------
const input = { steer: 0, keyL: false, keyR: false, keyDown: false, touchSteer: 0, queue: [] };
let ptr = null;
canvas.addEventListener('pointerdown', e => {
  initAudio();
  if (ptr) return;
  ptr = { id: e.pointerId, anchor: e.clientX, sx: e.clientX, sy: e.clientY, st: performance.now(), moved: 0 };
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const range = Math.min(innerWidth, innerHeight) * 0.2;
  let dx = e.clientX - ptr.anchor;
  if (Math.abs(dx) > range) { ptr.anchor = e.clientX - Math.sign(dx) * range; dx = Math.sign(dx) * range; }
  input.touchSteer = dx / range;
  // flick detection: a quick 45px move inside 220ms is a swipe
  const now = performance.now(), fx = e.clientX - ptr.sx, fy = e.clientY - ptr.sy;
  if (now - ptr.st > 220) { ptr.sx = e.clientX; ptr.sy = e.clientY; ptr.st = now; return; }
  if (Math.hypot(fx, fy) > 45) {
    const dir = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 'R' : 'L') : (fy > 0 ? 'D' : 'U');
    input.queue.push({ dir, touch: true });
    ptr.sx = e.clientX; ptr.sy = e.clientY; ptr.st = now;
  }
});
const endPtr = e => { if (ptr && e.pointerId === ptr.id) { ptr = null; input.touchSteer = 0; } };
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
addEventListener('keydown', e => {
  initAudio();
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { if (!input.keyL) input.queue.push({ dir: 'L' }); input.keyL = true; }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { if (!input.keyR) input.queue.push({ dir: 'R' }); input.keyR = true; }
  else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { if (!e.repeat) input.queue.push({ dir: 'U' }); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { if (!e.repeat) input.queue.push({ dir: 'D' }); input.keyDown = true; }
  else if (k === 'p' || k === 'P' || k === 'Escape') togglePause();
  else return;
  e.preventDefault();
});
addEventListener('keyup', e => {
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.keyL = false;
  if (k === 'ArrowRight' || k === 'd' || k === 'D') input.keyR = false;
  if (k === 'ArrowDown' || k === 's' || k === 'S') input.keyDown = false;
});

// ---------- game state ----------
let G = null, mode = 'title', perfNow = 0;
function newRun() {
  for (const g of gates) { g.state = 0; setGate(g, g.red ? gm.red : gm.blue); }
  for (const t of trees) t.passed = false;
  const s = -6, x = cx(s);
  G = {
    s, x, y: ground(s, x), vy: 0, v: T.startV, th: Math.atan(cdx(s)), air: false,
    spin: 0, spinT: 0, flip: 0, flipT: 0, grabs: 0, grabT: 0, airT: 0,
    crash: 0, invuln: 0, tumble: 0, time: 0, penalty: 0, score: 0, streak: 0,
    gatesHit: 0, gatesMissed: 0, trickPts: 0, closePts: 0, gatePts: 0, crashes: 0, bestTrick: '', bestTrickPts: 0,
    offT: 0, started: false, countdown: 3.2, done: false, lastBeep: 4,
  };
  trails.forEach(t => trailReset(t, x, G.y, -s));
  input.queue.length = 0;
}
const mult = () => 1 + 0.1 * Math.min(G.streak, 20);
function addScore(p) { G.score += Math.round(p); }

function launch(rel) {
  G.air = true; G.airT = 0;
  G.vy = -T.slope * G.v * Math.cos(G.th) + rel;
  G.spin = G.spinT = 0; G.flip = G.flipT = 0; G.grabs = 0; G.grabT = 0;
  sfx.jump();
}
function crash(reason) {
  if (G.crash > 0 || G.invuln > 0) return;
  fx.kick = 1;
  G.crash = 1.6; G.air = false; G.streak = 0; G.crashes++;
  G.tumble = 0;
  pop(reason, 'bad'); sfx.crash();
  const p = skier.root.position; emit(p.x, p.y, p.z, 0, 3, -G.v * 0.3, 40, 4);
  if (navigator.vibrate) navigator.vibrate(120);
}
function respawn() {
  let s = G.s + 3;
  let x = G.x; const u = x - cx(s);
  if (Math.abs(u) > HW - 2) x = cx(s) + Math.sign(u) * (HW - 4);
  // keep clear of trees
  for (let tries = 0; tries < 20 && trees.some(t => Math.abs(t.s - s) < 6 && Math.abs(t.x - x) < 2.5); tries++) x = cx(s) + rr(-HW + 3, HW - 3);
  Object.assign(G, { s, x, y: ground(s, x), vy: 0, v: T.respawnV, th: Math.atan(cdx(s)), air: false, spin: 0, spinT: 0, flip: 0, flipT: 0, grabT: 0, invuln: 1.5, crash: 0 });
  trails.forEach(t => (t.last = null));
}

function trickName(spins, flips, grabs) {
  const parts = [];
  if (flips) parts.push((['', '', 'Double ', 'Triple '][flips] || flips + 'x ') + 'Backflip');
  if (spins) parts.push(String(spins * 360));
  if (grabs) parts.push(grabs > 1 ? `Grab x${grabs}` : 'Mute Grab');
  return parts.join(' + ');
}
function land() {
  G.air = false;
  const eS = Math.abs(wrapPi(G.spin)), eF = Math.abs(wrapPi(G.flip));
  const spins = Math.round(Math.abs(G.spinT) / (Math.PI * 2)), flips = Math.round(G.flipT / (Math.PI * 2)), grabs = G.grabs;
  const err = Math.max(eS, eF), mid = Math.abs(G.spinT - G.spin) > 0.6 || Math.abs(G.flipT - G.flip) > 0.6;
  if (err > 0.8 || (mid && err > 0.5)) { crash('WIPEOUT'); return; }
  G.spin = G.spinT = 0; G.flip = G.flipT = 0;
  sfx.land();
  const p = skier.root.position; emit(p.x, p.y, p.z, 0, 3, -G.v * 0.35, 30 + Math.round(G.airT * 30), 5);
  squash(4 + G.airT * 5); fx.kick = Math.min(1, 0.3 + G.airT * 0.5);
  if (navigator.vibrate) navigator.vibrate(15);
  if (!spins && !flips && !grabs) { if (G.airT > 0.9) { const pts = 50 * Math.round(G.airT * 2) * mult(); addScore(pts); G.trickPts += pts; pop(`BIG AIR +${Math.round(pts)}`, 'small'); } return; }
  let pts = 400 * spins + 200 * spins * (spins - 1) + 700 * flips + 400 * flips * (flips - 1) + 250 * grabs + 100 * Math.floor(G.airT / 0.5);
  const kinds = (spins > 0) + (flips > 0) + (grabs > 0);
  pts *= 1 + 0.5 * (kinds - 1);
  let tag = '';
  if (err < 0.18) { pts *= 1.25; tag = 'PERFECT '; flash(); } else if (err > 0.45) { pts *= 0.5; tag = 'SKETCHY '; }
  fx.hitstop = 0.08;
  pts = Math.round(pts * mult());
  addScore(pts); G.trickPts += pts;
  const name = trickName(spins, flips, grabs);
  if (pts > G.bestTrickPts) { G.bestTrickPts = pts; G.bestTrick = name; }
  pop(name, 'gold'); pop(`${tag}+${pts.toLocaleString()}`, tag === 'SKETCHY ' ? 'small bad' : 'small');
}

function step(dt) {
  if (G.done) return;
  if (!G.started) {
    G.countdown -= dt;
    const n = Math.ceil(G.countdown);
    if (n !== G.lastBeep && n >= 0) { G.lastBeep = n; if (n > 0) { ui.count.textContent = n; sfx.beep(false); } else { ui.count.textContent = 'GO!'; sfx.beep(true); } ui.count.classList.remove('hidden'); }
    if (G.countdown <= 0) { G.started = true; setTimeout(() => ui.count.classList.add('hidden'), 500); }
    input.queue.length = 0;
    return;
  }
  G.time += dt;
  if (G.invuln > 0) G.invuln -= dt;

  const prevS = G.s, prevX = G.x;
  if (G.crash > 0) {
    G.crash -= dt; G.tumble += dt;
    G.v = Math.max(0, G.v - 18 * dt);
    G.s += G.v * Math.cos(G.th) * dt; G.x += G.v * Math.sin(G.th) * dt; G.y = ground(G.s, G.x);
    input.queue.length = 0;
    if (G.crash <= 0) respawn();
    return;
  }

  const keySteer = (input.keyR ? 1 : 0) - (input.keyL ? 1 : 0);
  const steer = clamp(input.touchSteer + keySteer, -1, 1);
  input.steer = steer;

  // gestures
  while (input.queue.length) {
    const g = input.queue.shift();
    if (G.air) {
      if (g.dir === 'L') G.spinT -= Math.PI * 2;
      else if (g.dir === 'R') G.spinT += Math.PI * 2;
      else if (g.dir === 'U') G.flipT += Math.PI * 2;
      else if (g.dir === 'D') { G.grabs++; G.grabT = 0.6; }
    } else if (g.dir === 'U') {
      launch(T.ollie);
    }
  }

  const u = G.x - cx(G.s), off = Math.abs(u) > HW + 0.5;
  if (!G.air) {
    const target = steer * T.steerMax;
    G.th += clamp(target - G.th, -T.steerRate * dt, T.steerRate * dt);
    const tuck = Math.abs(steer) < 0.15 && !input.keyDown;
    const slopeSin = Math.sin(Math.atan(T.slope));
    let a = T.g * slopeSin * Math.cos(G.th) - (tuck ? T.tuckDrag : T.drag) * G.v * G.v - T.fric - T.carveBrake * Math.abs(steer) * G.v;
    if (input.keyDown) a -= 6;
    if (off) { a -= T.offDrag; if (G.v > T.offMaxV) a -= 6; }
    G.v = Math.max(T.minV, G.v + a * dt);
    G.s += G.v * Math.cos(G.th) * dt; G.x += G.v * Math.sin(G.th) * dt;
    G.y = ground(G.s, G.x);
    if (!G.kickHint) { const r = ramps.find(r => r.s - G.s > 0 && r.s - G.s < 70); if (r) { G.kickHint = true; pop('KICKER AHEAD', 'small'); pop('Swipe in the air for tricks', 'small'); } }
    // kicker lip
    for (const r of ramps) {
      if (prevS <= r.s && G.s > r.s && Math.abs(G.x - r.x) < r.w / 2) { launch(T.kick * G.v + T.kickAdd); pop('SEND IT!', 'small'); }
    }
    if (off && G.v > 4 && Math.random() < 0.6) { const p = skier.root.position; emit(p.x, p.y, p.z + 0.3, 0, 1.6, G.v * 0.05, 1, 1.6); }
    // spray when carving
    if (Math.abs(steer) > 0.35 && G.v > 8 && Math.random() < Math.abs(steer) * 0.9) {
      const p = skier.root.position, side = Math.sign(steer);
      emit(p.x - Math.cos(G.th) * side * 0.4, p.y, p.z - Math.sin(G.th) * side * 0.4, -Math.cos(G.th) * side * G.v * 0.25, 2, Math.sin(G.th) * side * 0.5 + G.v * 0.1, 2, 2.5);
    }
  } else {
    G.airT += dt;
    G.s += G.v * Math.cos(G.th) * dt; G.x += G.v * Math.sin(G.th) * dt;
    G.vy -= T.airG * dt; G.y += G.vy * dt;
    G.spin += clamp(G.spinT - G.spin, -T.spinRate * dt, T.spinRate * dt);
    G.flip += clamp(G.flipT - G.flip, -T.flipRate * dt, T.flipRate * dt);
    if (G.grabT > 0) G.grabT -= dt;
    const gy = ground(G.s, G.x);
    if (G.y <= gy && G.vy < 0) { G.y = gy; land(); }
  }

  // fences hold you on the mountain
  const u2 = G.x - cx(G.s);
  if (Math.abs(u2) > T.fenceU - 0.6) { G.x = cx(G.s) + Math.sign(u2) * (T.fenceU - 0.6); G.v *= 0.97; G.th *= 0.9; }

  // off piste
  if (off && !G.air) { G.offT += dt; } else G.offT = 0;
  ui.warn.classList.toggle('hidden', G.offT < 0.4);

  // gates
  for (const g of gates) {
    if (g.state || !(prevS < g.s && G.s >= g.s)) continue;
    const f = (g.s - prevS) / (G.s - prevS), xAt = prevX + (G.x - prevX) * f;
    if (Math.abs(xAt - g.x) <= T.gateHalf) {
      g.state = 1; g.wob = 1; G.streak++; G.gatesHit++; setGate(g, gm.gold);
      const pts = Math.round(100 * mult()); addScore(pts); G.gatePts += pts; sfx.gate();
      pop(`GATE +${pts}`, 'small');
    } else {
      g.state = 2; g.wob = 0.6; G.streak = 0; G.gatesMissed++; G.penalty += T.missPenalty; setGate(g, gm.grey); sfx.miss();
      pop(`MISSED GATE +${T.missPenalty}s`, 'small bad');
    }
  }

  // trees: hit or close call
  const lo = lowerBound(G.s - 2);
  for (let i = lo; i < trees.length && trees[i].s < G.s + 2; i++) {
    const t = trees[i], dx = Math.abs(G.x - t.x), ds = Math.abs(G.s - t.s);
    const above = G.y - ground(t.s, t.x);
    if (dx < t.r + 0.1 && ds < t.r + 0.2 && above < t.h * 0.85) { crash('TIMBER!'); t.passed = true; return; }
    if (!t.passed && prevS < t.s && G.s >= t.s) {
      t.passed = true;
      if (dx < T.closeR + t.r && G.invuln <= 0 && above < 2) { const pts = Math.round(50 * mult()); addScore(pts); G.closePts += pts; sfx.close(); pop(`CLOSE CALL +${pts}`, 'small'); }
    }
  }

  if (G.s >= T.courseLen) finish();
}
function lowerBound(s) { let a = 0, b = trees.length; while (a < b) { const m = (a + b) >> 1; if (trees[m].s < s) a = m + 1; else b = m; } return a; }

function finish() {
  G.done = true;
  const total = G.time + G.penalty;
  const tb = Math.max(0, Math.round((T.par - total) * T.timeBonus));
  const final = G.score + tb;
  const best = getBest(), isBest = final > best;
  if (isBest) setBest(final);
  const medal = final >= T.medals.gold ? 'GOLD' : final >= T.medals.silver ? 'SILVER' : final >= T.medals.bronze ? 'BRONZE' : '';
  $('medal').textContent = medal ? `${medal} MEDAL` : 'KEEP SHREDDING';
  $('resCourse').textContent = `${course.name}, ${course.grade}`;
  const row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`;
  $('breakdown').innerHTML =
    row('Time', `${fmtTime(G.time)}${G.penalty ? ` +${G.penalty}s` : ''}`) +
    row(`Gates ${G.gatesHit}/${gates.length}`, G.gatePts.toLocaleString()) +
    row('Tricks', G.trickPts.toLocaleString()) +
    row('Close calls', G.closePts.toLocaleString()) +
    row('Time bonus', tb.toLocaleString()) +
    row('Wipeouts', G.crashes) +
    (G.bestTrick ? row('Best trick', G.bestTrick) : '') +
    `<div class="row total"><span>SCORE</span><span>${final.toLocaleString()}</span></div>`;
  $('bestRes').textContent = isBest ? 'New personal best!' : `Best: ${Math.max(best, final).toLocaleString()}`;
  setTimeout(() => { setMode('results'); }, 1400);
  pop('FINISH!', 'gold');
}

// ---------- modes ----------
function setMode(m) {
  mode = m;
  $('title').classList.toggle('hidden', m !== 'title');
  $('paused').classList.toggle('hidden', m !== 'paused');
  $('results').classList.toggle('hidden', m !== 'results');
  const inRun = m === 'play' || m === 'paused';
  ui.hud.classList.toggle('hidden', !inRun);
  $('pause').classList.toggle('hidden', m !== 'play');
  $('mute').classList.toggle('hidden', m !== 'play');
  if (m === 'title') showBest();
}
function start() { initAudio(); newRun(); setMode('play'); ui.hint.style.opacity = 1; setTimeout(() => (ui.hint.style.opacity = 0), 6000); }
function togglePause() { if (mode === 'play') setMode('paused'); else if (mode === 'paused') setMode('play'); }
document.querySelectorAll('.course').forEach(b => (b.onclick = () => { selectCourse(b.dataset.id); start(); }));
$('again').onclick = start;
$('change').onclick = () => setMode('title');
$('restart').onclick = start;
$('resume').onclick = () => setMode('play');
$('pause').onclick = togglePause;
$('mute').onclick = () => { audio.on = !audio.on; $('mute').style.opacity = audio.on ? 1 : 0.45; if (audio.master) audio.master.gain.value = audio.on ? 0.9 : 0; };
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') setMode('paused'); });

// ---------- camera and render ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camInit = false, baseFov = 70;
const fx = { kick: 0, hitstop: 0 };
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const hfov = 68 * Math.PI / 180;
  baseFov = clamp(2 * Math.atan(Math.tan(hfov / 2) / camera.aspect) * 180 / Math.PI, 50, 84);
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

function updateVisuals(dt) {
  const s = G.s, x = G.x, z = -s;
  const R = skier.root;
  R.position.set(x, G.y, z);
  // ground pitch along travel
  const d = 0.8, gA = ground(s - d * Math.cos(G.th), x - d * Math.sin(G.th)), gB = ground(s + d * Math.cos(G.th), x + d * Math.sin(G.th));
  const pitch = G.air ? Math.atan(G.vy / Math.max(G.v, 1)) * 0.5 : Math.atan((gB - gA) / (2 * d));
  R.rotation.order = 'YXZ'; R.rotation.y = -G.th; R.rotation.x = pitch;
  skier.trick.rotation.y = -G.spin; skier.trick.rotation.x = G.flip;
  if (G.crash > 0) {
    skier.trick.rotation.x = G.tumble * 9; skier.trick.rotation.z = G.tumble * 4;
    poseSkier(dt, 0.3, 0, 0, 1, 0);
  } else {
    skier.trick.rotation.z = 0;
    const tuck = Math.abs(input.steer) < 0.15;
    poseSkier(dt, G.air ? 0.55 : tuck ? 0.95 : 0.45, G.air ? 0 : -input.steer * 0.55 * Math.min(1, G.v / 10), G.air && G.grabT > 0 ? 1 : 0, 0, G.air ? 0 : input.steer);
  }
  skier.root.visible = !(G.invuln > 0 && Math.floor(G.invuln * 10) % 2 === 0);

  // tracks
  const fx2 = Math.sin(G.th), fz2 = -Math.cos(G.th);
  const onSnow = !G.air && G.crash <= 0;
  trails.forEach((t, i) => {
    const side = i ? 1 : -1, px = x + Math.cos(G.th) * 0.14 * side, pz = z + Math.sin(G.th) * 0.14 * side;
    if (!t.last || Math.hypot(px - t.last[0], pz - t.last[1]) > 0.6) {
      trailPush(t, px, pz, ground(-pz, px) + 0.03, onSnow ? (Math.abs(px - cx(-pz)) > HW ? 0.11 : 0.06) : 0, fx2, fz2); t.last = [px, pz];
    }
  });

  // camera: behind the skier, leaning towards the course direction
  const courseAng = Math.atan(cdx(s));
  const ang = courseAng * 0.55 + G.th * 0.45;
  const back = 5.4 + Math.min(G.v, 30) * 0.02;
  const tx = x - Math.sin(ang) * back, tz = z + Math.cos(ang) * back;
  const ty = Math.max(ground(-tz, tx) + 3.4, G.y + 3.0);
  const lx = x + Math.sin(ang) * 5, lz = z - Math.cos(ang) * 5, ly = (G.air ? G.y - 1 : ground(s + 5, lx)) - 0.6;
  if (!camInit) { camPos.set(tx, ty, tz); camLook.set(lx, ly, lz); camInit = true; }
  const k = 1 - Math.exp(-14 * dt), ky = 1 - Math.exp(-7 * dt), kl = 1 - Math.exp(-10 * dt);
  camPos.x += (tx - camPos.x) * k; camPos.y += (ty - camPos.y) * ky; camPos.z += (tz - camPos.z) * k;
  camLook.x += (lx - camLook.x) * kl; camLook.y += (ly - camLook.y) * kl; camLook.z += (lz - camLook.z) * kl;
  camera.position.copy(camPos); camera.lookAt(camLook);
  const sp = clamp((G.v - 12) / 25, 0, 1);
  fx.kick = Math.max(0, fx.kick - dt * 2.2);
  const shake = sp * sp * 0.035 + fx.kick * fx.kick * 0.25;
  camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake - fx.kick * 0.35;
  camera.fov = baseFov + sp * 7 + fx.kick * 3; camera.updateProjectionMatrix();
  updateSpeedLines(dt, G.air ? G.v : G.v);
  for (const g of gates) if (g.wob > 0) { g.wob = Math.max(0, g.wob - dt * 1.4); g.flags.forEach((f, i) => (f.rotation.y = Math.sin(perfNow * 0.03 + i) * g.wob * 0.7)); }

  sun.position.set(x + SUN_OFF.x, G.y + SUN_OFF.y, z + SUN_OFF.z); sun.target.position.set(x, G.y, z - 4);
  mountains.position.set(camera.position.x, camera.position.y, camera.position.z);

  // snowfall follows the camera
  const p = fallPos;
  for (let i = 0; i < FALL; i++) {
    p[i * 3 + 1] -= 1.6 * dt; p[i * 3] += Math.sin(perfNow * 0.0007 + i) * 0.4 * dt;
    let rx = p[i * 3] - camPos.x, ry = p[i * 3 + 1] - camPos.y, rz = p[i * 3 + 2] - camPos.z;
    if (ry < -6) p[i * 3 + 1] += 30; if (rx < -30) p[i * 3] += 60; if (rx > 30) p[i * 3] -= 60; if (rz > 10) p[i * 3 + 2] -= 60; if (rz < -50) p[i * 3 + 2] += 60;
  }
  fallGeo.attributes.position.needsUpdate = true;
  updateSpray(dt);

  // audio
  if (audio.ctx && audio.wind) {
    const sp = clamp(G.v / 32, 0, 1);
    audio.wind.g.gain.value = (G.done ? 0.02 : 0.05 + sp * sp * 0.32); audio.wind.fl.frequency.value = 350 + sp * 900;
    audio.carve.g.gain.value = onSnow ? Math.abs(input.steer) * sp * 0.18 : 0;
  }
}

let hudT = 0;
function updateHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.08;
  ui.score.innerHTML = `<small>PTS</small>${G.score.toLocaleString()}`;
  ui.speed.innerHTML = `<small>KM/H</small>${Math.round(G.v * 3.6)}`;
  ui.time.textContent = fmtTime(G.time + G.penalty);
  ui.fill.style.width = `${clamp(G.s / T.courseLen, 0, 1) * 100}%`;
  ui.combo.classList.toggle('hidden', G.streak < 2);
  ui.combo.textContent = `x${mult().toFixed(1)} STREAK`;
}

// idle camera for the title screen
function titleCam(t) {
  const s = 40 + Math.sin(t * 0.00005) * 10, x = cx(s);
  camera.position.set(x + Math.sin(t * 0.0002) * 12, ground(s, x) + 9, -s + 14);
  camera.lookAt(x, ground(s + 30, x), -(s + 30));
  mountains.position.copy(camera.position);
  skier.root.position.set(cx(-6), ground(-6, cx(-6)), 6);
  sun.position.set(x + SUN_OFF.x, ground(s, x) + SUN_OFF.y, -s + SUN_OFF.z); sun.target.position.set(x, ground(s, x), -s);
  poseSkier(1 / 60, 0.5, 0, 0, 0, 0);
}

selectCourse('pine');
showBest();
newRun();
let last = performance.now(), acc = 0;
const FIXED = 1 / 120;
function frame(now) {
  requestAnimationFrame(frame);
  perfNow = now;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (mode === 'play') {
    acc += dt; let n = 0;
    if (fx.hitstop > 0) { fx.hitstop -= dt; acc = 0; }
    while (acc >= FIXED && n < 8) { step(FIXED); acc -= FIXED; n++; }
    updateVisuals(dt); updateHud(dt);
  } else if (mode === 'title') {
    titleCam(now);
  } else if (mode === 'results' && G) {
    updateVisuals(dt);
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// test hook
window.__powder = { get state() { return G; }, get mode() { return mode; }, T, get gates() { return gates; }, get ramps() { return ramps; }, get trees() { return trees; }, start, input, selectCourse };
