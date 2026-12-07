/*
 * Livewire Baseball: portrait swipe-to-hit, tap-to-run. Three.js, no build step.
 * World: metres, home plate at the origin, the field runs toward -Z, first base is +X.
 * Brand values only from window.THEME (theme.js). Every game number lives in TUNE.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const T = window.THEME;
const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const rand = (a, b) => a + Math.random() * (b - a);
const DEG = Math.PI / 180;
const hex = (s) => new THREE.Color(s).getHex();

/* ---------------- tunables ---------------- */
const TUNE = {
  innings: 3, targetRuns: [3, 6],          // rival score is picked in this range
  rival: { name: "Harbour Hawks", abbr: "HAR", jersey: "#9E2A2B", trim: "#F2E8CF", pants: "#E9E4D8" },
  mound: { z: -18.44, h: 0.25 },
  release: new V3(-0.32, 2.0, -17.5),
  zone: { x: 0.25, y0: 0.48, y1: 1.08 },
  pitches: [   // T: seconds release to plate, arc: extra height mid-flight, brk: late break (x, y) in metres
    { name: "Fastball", w: 0.45, T: 0.80, arc: 0.16, brk: [0.06, 0.0], mph: [92, 97] },
    { name: "Curveball", w: 0.2, T: 1.00, arc: 0.55, brk: [0.32, -0.28], mph: [76, 81] },
    { name: "Changeup", w: 0.2, T: 1.06, arc: 0.32, brk: [-0.16, -0.12], mph: [82, 86] },
    { name: "Slider", w: 0.15, T: 0.92, arc: 0.24, brk: [0.38, -0.06], mph: [85, 89] },
  ],
  speedUpPerInning: 0.06,                  // pitches get this much quicker each inning (fraction of T)
  strikeChance: 0.58,
  swing: { lead: 0.12, window: 0.15, fireDist: 0.16, minDist: 0.06, vSlow: 0.7, vFast: 4.0, reach: 0.2, follow: 0.26 },
  hit: { evMin: 24, evMax: 50, laBase: 10, laPerDeg: 0.8, sprayRange: 52, perfect: 0.82, drag: 0.0045, g: 9.81 },
  fence: { line: 98, center: 122, h: 3.0 },
  bounce: { e: 0.38, keep: 0.72, roll: 5.5 },
  field: { reach: 1.1, maxReachY: 2.7, infSpeed: 6.8, ofSpeed: 7.6, react: 0.3, hotBall: 34, transferIn: 0.55, transferOf: 0.8, throwIn: 30, throwOf: 33 },
  run: { vMin: 2.2, vMax: 9.3, rateLo: 1.5, rateHi: 8.5, accel: 6.5, decel: 4, start: 0.35, window: 0.6, turn: 0.2, margin: 0.25 },
  basePath: 27.43,
};
const BASES = [new V3(0, 0, 0), new V3(19.4, 0, -19.4), new V3(0, 0, -38.8), new V3(-19.4, 0, -19.4)];
const fenceDist = (phi) => TUNE.fence.line + (TUNE.fence.center - TUNE.fence.line) * Math.cos(2 * phi);
const sprayOf = (x, z) => Math.atan2(x, -z);

/* ---------------- renderer ---------------- */
const mouse = matchMedia("(pointer: fine)").matches && !("ontouchstart" in window);
if (mouse && innerWidth > innerHeight) document.documentElement.classList.add("desk");
const stage = $("stage"), canvas = $("game");
const DPR = Math.min(devicePixelRatio || 1, 2);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(DPR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x1b2338, 170, 460);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// broadcast finish: soft vignette, a touch of warmth in the highlights and fine grain
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d * vec2(1.0, 0.8)));
      c.rgb *= mix(0.62, 1.0, v);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(c.rgb, c.rgb * vec3(1.04, 1.0, 0.95), smoothstep(0.5, 1.0, l));
      c.rgb = mix(vec3(l), c.rgb, 1.08);
      float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.025;
      gl_FragColor = c; }`,
});
composer.addPass(grade);
let SW = 1, SH = 1;
function resize() {
  const r = stage.getBoundingClientRect(); SW = r.width; SH = r.height;
  renderer.setSize(SW, SH, false); composer.setSize(SW, SH);
  bloom.resolution.set(SW * DPR / 2, SH * DPR / 2);
  camera.aspect = SW / SH; camera.fov = SW / SH < 0.6 ? 50 : 42; camera.updateProjectionMatrix();
  fx.width = SW * DPR; fx.height = SH * DPR;
}
const fx = $("fx"), fxc = fx.getContext("2d");

function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}
function noiseFill(g, w, h, base, amp, n) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = Math.random() * amp * 2 - amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

/* ---------------- sky and light ---------------- */
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float y = vD.y;
        vec3 top = vec3(0.02, 0.04, 0.11), mid = vec3(0.10, 0.12, 0.30), hor = vec3(0.98, 0.45, 0.24);
        vec3 c = mix(mid, top, smoothstep(0.08, 0.6, y));
        float sun = pow(max(0.0, dot(normalize(vD * vec3(1.0, 0.0, 1.0)), normalize(vec3(-0.55, 0.0, -1.0)))), 3.0);
        c = mix(c, hor, (1.0 - smoothstep(-0.02, 0.22, y)) * (0.35 + 0.65 * sun));
        vec2 q = vD.xz / max(0.12, vD.y + 0.18) * 1.4;
        float cl = n(q * 1.3) * 0.6 + n(q * 3.1) * 0.3 + n(q * 7.0) * 0.1;
        cl = smoothstep(0.55, 0.85, cl) * smoothstep(0.02, 0.2, y) * (1.0 - smoothstep(0.4, 0.8, y));
        c = mix(c, mix(vec3(0.18, 0.12, 0.2), vec3(0.95, 0.5, 0.35), sun * 0.8), cl * 0.55);
        float st = step(0.9975, h(floor(vD.xz / (vD.y + 0.3) * 160.0))) * smoothstep(0.35, 0.7, y);
        gl_FragColor = vec4(c + st * 0.8, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0x9db6ff, 0x2a3a22, 0.75));
  const key = new THREE.DirectionalLight(0xfff3e0, 2.4);
  key.position.set(-30, 70, 40); key.target.position.set(0, 0, -20);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 200 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.7); fill.position.set(40, 50, -80); scene.add(fill);
}

/* ---------------- the field ---------------- */
// photographic grass and clay (Higgsfield, made tileable) laid over the painted layout: the layout says where grass
// and dirt go and how light or dark, the tiles add the blades and grain up close
const detailTex = (url) => { const t = new THREE.TextureLoader().load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
const GRASS_T = detailTex("assets/grass.jpg"), DIRT_T = detailTex("assets/dirt.jpg");
function groundDetail(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrass = { value: GRASS_T }; sh.uniforms.uDirt = { value: DIRT_T };
    sh.vertexShader = "varying vec3 vWP;\n" + sh.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "uniform sampler2D uGrass; uniform sampler2D uDirt; varying vec3 vWP;\n" + sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      {
        vec3 base = diffuseColor.rgb;
        float dirt = smoothstep(0.02, 0.12, base.r - base.g);
        float far = smoothstep(25.0, 90.0, distance(cameraPosition, vWP));
        vec3 g = texture2D(uGrass, vWP.xz / 5.0).rgb / vec3(0.225, 0.472, 0.03);
        vec3 g2 = texture2D(uGrass, vWP.xz / 17.0).rgb / vec3(0.225, 0.472, 0.03);
        vec3 d = texture2D(uDirt, vWP.xz / 2.6).rgb / vec3(0.659, 0.322, 0.153);
        float gl = 1.0 + (dot(mix(g, g2, 0.4), vec3(0.3, 0.6, 0.1)) - 1.0) * 3.0;
        vec3 det = mix(vec3(gl), vec3(1.0) + (d - vec3(1.0)) * 1.15, dirt);
        det = mix(det, vec3(1.0), far * 0.7);
        diffuseColor.rgb = base * clamp(det, 0.4, 1.8);
      }`);
  };
  return mat;
}
const C = T.colors;
{
  // one big painted canvas for grass, dirt and warning track: x -110..110, z -190..30
  const S = 2048, X0 = -110, Z0 = -190, M = S / 220;
  const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
  const P = (x, z) => [(x - X0) * M, (z - Z0) * M];
  g.fillStyle = "#3a8c3c"; g.fillRect(0, 0, S, S);
  // mowing: checker of light and dark stripes, 6 m bands
  for (let i = -20; i < 20; i++) for (let j = -35; j < 6; j++) {
    if ((i + j) % 2 === 0) continue;
    const [x, z] = P(i * 6, j * 6); g.fillStyle = "rgba(255,255,255,0.075)"; g.fillRect(x, z, 6 * M, 6 * M);
  }
  for (let i = -20; i < 20; i += 2) { const [x] = P(i * 6, 0); g.fillStyle = "rgba(255,255,255,0.035)"; g.fillRect(x, 0, 6 * M, S); }
  for (let i = 0; i < 90000; i++) {
    const v = Math.random() * 0.08 - 0.04; g.fillStyle = v > 0 ? `rgba(200,255,160,${v})` : `rgba(0,20,0,${-v})`;
    g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
  const dirt = "#b8794a";
  const fill = (pts, col) => { g.beginPath(); pts.forEach(([x, z], i) => { const p = P(x, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.closePath(); g.fillStyle = col; g.fill(); };
  // warning track
  const track = [];
  for (let a = -46; a <= 46; a += 1) { const r = fenceDist(clamp(a, -45, 45) * DEG) + 0.3; track.push([r * Math.sin(a * DEG), -r * Math.cos(a * DEG)]); }
  for (let a = 46; a >= -46; a -= 1) { const r = fenceDist(clamp(a, -45, 45) * DEG) - 4.5; track.push([r * Math.sin(a * DEG), -r * Math.cos(a * DEG)]); }
  fill(track, "#a26a43");
  // infield skin: arc around the pitcher's plate, closed along the foul lines
  const skin = [[0, 0]];
  for (let a = -135; a <= -45; a += 2) skin.push([29 * Math.cos(a * DEG), TUNE.mound.z + 29 * Math.sin(a * DEG)]);
  skin.push([0, 0]);
  const extend = (pts) => pts.map(([x, z]) => { const d = Math.hypot(x, z); return d < 1 ? [x, z] : [x * 1.04, z * 1.04]; });
  fill(extend(skin), dirt);
  // infield grass square inside the base paths
  const ins = 1.5;
  fill([[0, -ins * 1.414 - 3], [19.4 - ins * 1.414, -19.4], [0, -38.8 + ins * 1.414], [-19.4 + ins * 1.414, -19.4]], "#2f8035");
  for (let i = 0; i < 40000; i++) {    // dirt grain over the skin
    const x = rand(-34, 34), z = rand(-52, 2); const [px, pz] = P(x, z);
    if (Math.hypot(x, z - TUNE.mound.z) > 29.5 || Math.abs(x) > -z + 1) continue;
    if (Math.abs(x) + Math.abs(z + 19.4) < 19.4 - ins * 1.2) continue;
    const v = Math.random() * 0.12 - 0.06; g.fillStyle = v > 0 ? `rgba(255,230,200,${v})` : `rgba(60,30,10,${-v})`; g.fillRect(px, pz, 2, 2);
  }
  const circle = (x, z, r, col) => { const [px, pz] = P(x, z); g.beginPath(); g.arc(px, pz, r * M, 0, Math.PI * 2); g.fillStyle = col; g.fill(); };
  circle(0, TUNE.mound.z, 2.9, dirt);
  circle(0, 0, 4.2, dirt);
  // foul lines out to the poles
  g.strokeStyle = "rgba(255,255,255,0.95)"; g.lineWidth = 2.2;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(s * 69.3, -69.3)); g.stroke(); }
  const tex = canvasTex(c);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), groundDetail(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 })));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -80); ground.receiveShadow = true; scene.add(ground);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x1a1f1a, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; scene.add(outer);

  // home plate area in close-up detail: 10 m square, alpha fades into the big canvas
  const H = 1024, hc = document.createElement("canvas"); hc.width = hc.height = H; const h = hc.getContext("2d");
  const hm = H / 10, HP = (x, z) => [(x + 5) * hm, (z + 5) * hm];
  const grd = h.createRadialGradient(H / 2, H / 2, 3.6 * hm, H / 2, H / 2, 4.6 * hm);
  grd.addColorStop(0, "rgba(184,121,74,1)"); grd.addColorStop(1, "rgba(184,121,74,0)");
  h.fillStyle = grd; h.fillRect(0, 0, H, H);
  for (let i = 0; i < 60000; i++) {
    const x = Math.random() * H, y = Math.random() * H; if (Math.hypot(x - H / 2, y - H / 2) > 4.1 * hm) continue;
    const v = Math.random() * 0.16 - 0.08; h.fillStyle = v > 0 ? `rgba(255,235,210,${v})` : `rgba(70,35,10,${-v})`; h.fillRect(x, y, 2, 2);
  }
  h.strokeStyle = "rgba(255,255,255,0.9)"; h.lineWidth = 0.075 * hm;
  for (const s of [-1, 1]) { const [x, z] = HP(s * (0.215 + 0.15) + (s < 0 ? -1.22 : 0), -0.9); h.strokeRect(x, z, 1.22 * hm, 1.83 * hm); }
  h.strokeRect(...HP(-0.55, 0.9), 1.1 * hm, 2.4 * hm);
  for (const s of [-1, 1]) { h.beginPath(); h.moveTo(...HP(s * 1.6, -1.6)); h.lineTo(...HP(s * 5, -5)); h.stroke(); }
  h.fillStyle = "#f4f4f0";      // the plate, point toward the catcher
  h.beginPath(); [[-0.215, -0.215], [0.215, -0.215], [0.215, 0], [0, 0.215], [-0.215, 0]].forEach(([x, z], i) => { const p = HP(x, z); i ? h.lineTo(...p) : h.moveTo(...p); }); h.closePath(); h.fill();
  const home = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), groundDetail(new THREE.MeshStandardMaterial({ map: canvasTex(hc), transparent: true, roughness: 0.95, depthWrite: false })));
  home.rotation.x = -Math.PI / 2; home.position.y = 0.01; home.receiveShadow = true; scene.add(home);

  // mound, rubber, bases
  const dirtMat = groundDetail(new THREE.MeshStandardMaterial({ color: 0xb8794a, roughness: 1 }));
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.8, TUNE.mound.h, 32), dirtMat);
  mound.position.set(0, TUNE.mound.h / 2, TUNE.mound.z); mound.receiveShadow = true; scene.add(mound);
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.03, 0.15), white); rubber.position.set(0, TUNE.mound.h + 0.01, TUNE.mound.z); scene.add(rubber);
  for (let i = 1; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.38), white);
    b.position.copy(BASES[i]).setY(0.04); b.rotation.y = Math.PI / 4; b.castShadow = true; scene.add(b);
  }
}

/* ---------------- ballpark: wall, stands, crowd, lights, scoreboard ---------------- */
const crowdU = { uTime: { value: 0 }, uExcite: { value: 0 }, uWave: { value: 1 } };
const wall = (() => {
  const s2 = Math.SQRT1_2, ctl = [];
  for (let a = -45; a <= 45; a += 3) { const r = fenceDist(a * DEG); ctl.push(new V3(r * Math.sin(a * DEG), 0, -r * Math.cos(a * DEG))); }
  const side = (t, s) => new V3(s * (t * s2 + 12.7), 0, -t * s2 + 12.7);
  for (const t of [92, 60, 30, 8]) ctl.push(side(t, 1));
  for (let b = 30; b >= -30; b -= 15) ctl.push(new V3(19 * Math.sin(b * DEG), 0, 19 * Math.cos(b * DEG)));
  for (const t of [8, 30, 60, 92]) ctl.push(side(t, -1));
  const curve = new THREE.CatmullRomCurve3(ctl, true, "centripetal");
  const N = 600, pts = curve.getSpacedPoints(N).slice(0, N);
  const nrm = pts.map((p, i) => {
    const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
    const t = b.clone().sub(a).normalize(); const n = new V3(t.z, 0, -t.x);
    if (n.dot(p.clone().sub(new V3(0, 0, -45))) < 0) n.negate();
    return n;
  });
  const fair = pts.map((p) => { const phi = sprayOf(p.x, p.z); return Math.abs(phi) < 45.5 * DEG && Math.hypot(p.x, p.z) > 90; });
  const hgt = pts.map((p, i) => { let s = 0; for (let k = -4; k <= 4; k++) s += fair[(i + k + N) % N] ? TUNE.fence.h : 1.4; return s / 9; });
  return { pts, nrm, hgt, N };
})();
{
  const { pts, nrm, hgt, N } = wall;
  const ribbon = (fn, mat, uRep = 1) => {
    const pos = [], uv = [], idx = []; let len = 0;
    for (let i = 0; i <= N; i++) {
      const k = i % N; if (i) len += pts[k].distanceTo(pts[(k + N - 1) % N]);
      const [a, b] = fn(k);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z); uv.push(len / uRep, 1, len / uRep, 0);
      if (i) { const j = i * 2; idx.push(j - 2, j - 1, j, j - 1, j + 1, j); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); scene.add(m); return m;
  };
  const off = (k, o, y) => pts[k].clone().addScaledVector(nrm[k], o).setY(y);
  // padded wall with the brand's name repeated
  const wc = document.createElement("canvas"); wc.width = 1024; wc.height = 64; const w = wc.getContext("2d");
  w.fillStyle = "#13233a"; w.fillRect(0, 0, 1024, 64);
  w.fillStyle = C.accent; w.fillRect(0, 0, 1024, 5);
  w.font = "italic 900 34px 'Saira Condensed', 'Arial Narrow', sans-serif"; w.textBaseline = "middle"; w.fillStyle = "rgba(241,241,241,0.85)";
  for (let i = 0; i < 4; i++) w.fillText(T.name.toUpperCase(), 40 + i * 256, 36);
  const wt = canvasTex(wc); wt.wrapS = THREE.RepeatWrapping;
  const wallMat = new THREE.MeshStandardMaterial({ map: wt, roughness: 0.8, side: THREE.DoubleSide });
  const wm = ribbon((k) => [off(k, 0, hgt[k]), off(k, 0, 0)], wallMat, 40); wm.receiveShadow = true;
  ribbon((k) => [off(k, 0, hgt[k]), off(k, 1.2, hgt[k])], new THREE.MeshStandardMaterial({ color: 0x0d1626, roughness: 0.9 }));
  // concrete under the seats
  const concrete = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.95, side: THREE.DoubleSide });
  const lowY = (k, o) => hgt[k] + 0.6 + (o - 1.2) * 0.5, upY = (o) => 19.5 + (o - 30) * 0.62;
  ribbon((k) => [off(k, 1.2, hgt[k] + 0.6), off(k, 27, lowY(k, 27))], concrete);
  ribbon((k) => [off(k, 27, lowY(k, 27)), off(k, 30, 17)], concrete);
  ribbon((k) => [off(k, 30, 17), off(k, 30, 19.5)], new THREE.MeshBasicMaterial({ color: new THREE.Color(C.accent).multiplyScalar(0.75), toneMapped: false, side: THREE.DoubleSide }));
  ribbon((k) => [off(k, 30, upY(30)), off(k, 50, upY(50))], concrete);
  ribbon((k) => [off(k, 50, upY(50)), off(k, 50, upY(50) + 7)], new THREE.MeshStandardMaterial({ color: 0x1c2027, roughness: 1, side: THREE.DoubleSide }));
  ribbon((k) => [off(k, 40, upY(50) + 7), off(k, 55, upY(50) + 7.5)], new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 1, side: THREE.DoubleSide }));
  // the roof's edge lights
  ribbon((k) => [off(k, 40, upY(50) + 6.6), off(k, 40, upY(50) + 7)], new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false, side: THREE.DoubleSide }));

  // batter's eye: a dark screen in straightaway centre
  const eye = new THREE.Mesh(new THREE.PlaneGeometry(34, 5.5), new THREE.MeshStandardMaterial({ color: 0x0f2418, roughness: 1 }));
  eye.position.set(0, TUNE.fence.h + 2.6, -TUNE.fence.center - 3); scene.add(eye);

  // crowd seats along the bowl
  const spots = [];
  const addRows = (o0, o1, gap, yOf, skipEye) => {
    for (let o = o0; o < o1; o += gap) {
      let acc = 0;
      for (let k = 0; k < N; k++) {
        acc += pts[k].distanceTo(pts[(k + 1) % N]) * (1 + o / 160);
        if (acc < 0.78) continue; acc = 0;
        const p = off(k, o, yOf(k, o));
        if (skipEye && o < 9 && Math.abs(sprayOf(p.x, p.z)) < 8 * DEG && p.z < -60) continue;
        if (Math.random() < 0.06) continue;
        spots.push(p.x, p.y, p.z);
      }
    }
  };
  addRows(1.9, 26.5, 0.95, (k, o) => lowY(k, o), true);
  addRows(30.8, 49.5, 1.0, (k, o) => upY(o), false);
  const n = spots.length / 3;
  const share = mouse ? 1 : 0.7;
  new THREE.TextureLoader().load("assets/crowd/fans.webp", (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const A = { fans: 31, rows: 4, W: 1136, H: 1992, idle: [142, 240, 0.95, 1.6], cheer: [123, 258, 1.1, 2.3] };
    const quad = new THREE.PlaneGeometry(1, 1); quad.translate(0, 0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index; geo.setAttribute("position", quad.getAttribute("position")); geo.setAttribute("uv", quad.getAttribute("uv"));
    const dat = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) dat.set([Math.floor(Math.random() * A.fans), Math.random() < 0.5 ? 1 : -1, Math.random(), rand(0.72, 1.0)], k * 4);
    geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(new Float32Array(spots), 3));
    geo.setAttribute("aData", new THREE.InstancedBufferAttribute(dat, 4));
    const cell = (c) => new THREE.Vector4(c[0] / A.W, c[1] / A.H, c[2], c[3]);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...crowdU, uMap: { value: tex }, uTexSize: { value: new THREE.Vector2(A.W, A.H) },
        uIdle: { value: cell(A.idle) }, uCheer: { value: cell(A.cheer) }, uCheerY0: { value: A.idle[1] * A.rows / A.H },
        uHaze: { value: new THREE.Color(0x1b2338) } },
      vertexShader: `attribute vec3 aPos; attribute vec4 aData;
        uniform float uTime; uniform float uExcite; uniform float uWave; uniform vec4 uIdle; uniform vec4 uCheer; uniform float uCheerY0;
        varying vec2 vUv; varying float vB; varying float vHaze;
        void main() {
          float ph = aData.z;
          float wv = smoothstep(0.9, 1.0, cos(atan(aPos.z + 45.0, aPos.x) - uTime * 0.8)) * uWave;
          float cheer = max(step(ph * 0.7 + 0.12, uExcite), step(0.5, wv));
          cheer = max(cheer, step(0.997, sin(uTime * 0.37 + ph * 91.0)));
          float jump = max(0.0, sin(uTime * 9.0 + ph * 6.2832)) * uExcite * (0.1 + 0.22 * ph) * cheer;
          vec4 C = cheer > 0.5 ? uCheer : uIdle;
          float sc = 0.94 + 0.12 * fract(ph * 7.31);
          vec3 f = cameraPosition - aPos; f.y = 0.0; f = normalize(f);
          vec3 wp = aPos + vec3(f.z, 0.0, -f.x) * position.x * C.z * sc;
          wp.y += position.y * C.w * sc + jump;
          float fan = aData.x, col = mod(fan, 8.0), row = floor(fan / 8.0);
          float u = aData.y > 0.0 ? uv.x : 1.0 - uv.x;
          float top = (cheer > 0.5 ? uCheerY0 : 0.0) + (row + 1.0 - uv.y) * C.y;
          vUv = vec2((col + u) * C.x, 1.0 - top);
          vB = aData.w;
          vHaze = smoothstep(60.0, 220.0, distance(cameraPosition, aPos)) * 0.3;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec2 uTexSize; uniform vec3 uHaze;
        varying vec2 vUv; varying float vB; varying float vHaze;
        void main() {
          vec4 c = texture2D(uMap, vUv, 0.4);
          vec2 dx = dFdx(vUv * uTexSize), dy = dFdy(vUv * uTexSize);
          float lod = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8)) + 0.4;
          c.a *= 1.0 + max(lod, 0.0) * 0.3;
          if (c.a < 0.5) discard;
          vec3 col = c.rgb * vB * 0.85;
          gl_FragColor = vec4(mix(col, uHaze, vHaze), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const cards = new THREE.Mesh(geo, mat); cards.frustumCulled = false;
    geo.instanceCount = Math.floor(n * share);
    scene.add(cards);
  }, undefined, () => {});

  // light towers on the upper deck rim
  const lc = document.createElement("canvas"); lc.width = 128; lc.height = 64; const l = lc.getContext("2d");
  l.fillStyle = "#1a1d24"; l.fillRect(0, 0, 128, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    const gr = l.createRadialGradient(8 + x * 16, 8 + y * 16, 0, 8 + x * 16, 8 + y * 16, 7);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.6, "#eef3ff"); gr.addColorStop(1, "#30343c");
    l.fillStyle = gr; l.beginPath(); l.arc(8 + x * 16, 8 + y * 16, 6.5, 0, Math.PI * 2); l.fill();
  }
  const lampMat = new THREE.MeshBasicMaterial({ map: canvasTex(lc), toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6), side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.7, metalness: 0.4 });
  const UP_ = new V3(0, 1, 0);
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = 0.05 * edge * smoothstep(0.0, 0.6, vY) * vY; gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * a, a); }` });
  for (const f of [0.06, 0.2, 0.35, 0.65, 0.8, 0.94]) {
    const k = Math.floor(f * N), base = off(k, 52, upY(50));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 26, 8), poleMat); pole.position.copy(base).setY(base.y + 13); scene.add(pole);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), lampMat);
    panel.position.copy(base).setY(base.y + 28); panel.lookAt(0, 0, -50); scene.add(panel);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff1d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    glow.scale.set(40, 40, 1); glow.position.copy(panel.position); scene.add(glow);
    // a faint shaft of light down onto the field
    const tgt = new V3(panel.position.x * 0.25, 0, -45 + (panel.position.z + 45) * 0.25), len = panel.position.distanceTo(tgt);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 26, len, 24, 1, true), beamMat);
    beam.position.copy(panel.position).lerp(tgt, 0.5); beam.quaternion.setFromUnitVectors(UP_, tgt.clone().sub(panel.position).normalize().negate());
    scene.add(beam);
  }
}
function glowTex() {
  if (glowTex.t) return glowTex.t;
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (glowTex.t = canvasTex(c));
}
// foul poles in the accent
for (const s of [-1, 1]) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 26, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.accentLight), toneMapped: false }));
  p.position.set(s * 69.6, 13, -69.6); scene.add(p);
}
// scoreboard over centre field
const board = (() => {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 448; const g = c.getContext("2d");
  const tex = canvasTex(c);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(48, 21), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) }));
  mesh.position.set(0, 46, -180); scene.add(mesh);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(51, 24, 1.5), new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.8 }));
  frame.position.set(0, 46, -180.9); scene.add(frame);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(4, 34, 2), frame.material); legs.position.set(0, 18, -181); scene.add(legs);
  function draw(s) {
    g.fillStyle = "#070a10"; g.fillRect(0, 0, 1024, 448);
    g.fillStyle = C.accent; g.fillRect(0, 0, 1024, 70);
    g.font = "italic 900 54px 'Saira Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = C.onAccent; g.fillText(T.screenTitle, 512, 38);
    g.font = "800 40px 'Saira Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "left";
    const row = (y, name, val, hi) => { g.fillStyle = hi ? "#ffffff" : "#9aa3b2"; g.fillText(name, 60, y); g.textAlign = "right"; g.fillText(String(val), 560, y); g.textAlign = "left"; };
    row(140, TUNE.rival.name.toUpperCase(), s.target, false);
    row(210, T.name.toUpperCase(), s.runs, true);
    g.fillStyle = "#ffcf40"; g.font = "800 34px 'Saira Condensed', 'Arial Narrow', sans-serif";
    g.fillText(`INNING ${s.inning}`, 640, 140);
    g.fillText(`BALL ${s.balls}  STRIKE ${s.strikes}  OUT ${s.outs}`, 640, 210);
    g.fillStyle = "#ffffff"; g.font = "italic 900 92px 'Saira Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "center";
    g.fillText(s.msg || "", 512, 340);
    tex.needsUpdate = true;
  }
  return { draw };
})();

/* ---------------- people: a joint rig drawn with simple solids, posed by hand and foot targets ---------------- */
const UP = new V3(0, 1, 0);
const cylG = new THREE.CylinderGeometry(1, 1, 1, 10); // scaled per limb
const sphG = new THREE.SphereGeometry(1, 14, 10);
function ik(a, t, l1, l2, pole, out) {
  const d0 = t.clone().sub(a), d = clamp(d0.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = d0.normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  out.elbow.copy(a).addScaledVector(dir, x).addScaledVector(p, h);
  out.end.copy(a).addScaledVector(dir, d);
}
class Body {
  constructor({ jersey, pants, trim, skin, helmet, number, glove }) {
    this.root = new THREE.Group();
    const M = (c, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const mJ = M(jersey, 0.75), mP = M(pants, 0.8), mT = M(trim, 0.6), mS = M(skin, 0.6), mK = M(0x141414, 0.5);
    const add = (geo, mat, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.castShadow = true; this.root.add(m); return m; };
    this.pelvis = add(sphG, mP, 0.17, 0.13, 0.12);
    this.belt = add(cylG, mK, 0.165, 0.04, 0.115);
    this.torso = add(new THREE.CapsuleGeometry(1, 1.6, 4, 12), mJ, 0.15, 0.14, 0.11);
    this.neck = add(cylG, mS, 0.05, 0.1, 0.05);
    this.head = add(sphG, mS, 0.1, 0.115, 0.105);
    this.hat = new THREE.Group(); this.root.add(this.hat);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), helmet ? M(trim, 0.25, 0.3) : mT);
    crown.scale.set(helmet ? 0.125 : 0.112, helmet ? 0.125 : 0.1, helmet ? 0.13 : 0.115); crown.castShadow = true; this.hat.add(crown);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, false, -Math.PI / 2, Math.PI), crown.material);
    brim.scale.set(0.1, 0.012, 0.1); brim.position.set(0, 0.005, 0.07); this.hat.add(brim);
    if (helmet) { const flap = new THREE.Mesh(sphG, crown.material); flap.scale.set(0.03, 0.06, 0.06); flap.position.set(-0.115, -0.04, 0); this.hat.add(flap); }
    this.limbs = {};
    for (const s of ["L", "R"]) {
      this.limbs["ua" + s] = add(cylG, mJ, 0.058, 1, 0.058);
      this.limbs["fa" + s] = add(cylG, mS, 0.045, 1, 0.045);
      this.limbs["el" + s] = add(sphG, mS, 0.047, 0.047, 0.047);
      this.limbs["sh" + s] = add(sphG, mJ, 0.07, 0.07, 0.07);
      this.limbs["ha" + s] = add(sphG, glove && s === "L" ? M(0x6b3b1f, 0.7) : mT, glove && s === "L" ? 0.08 : 0.048, glove && s === "L" ? 0.1 : 0.05, glove && s === "L" ? 0.04 : 0.05);
      this.limbs["th" + s] = add(cylG, mP, 0.082, 1, 0.082);
      this.limbs["sn" + s] = add(cylG, mT, 0.058, 1, 0.058);
      this.limbs["kn" + s] = add(sphG, mP, 0.07, 0.07, 0.07);
      this.limbs["ft" + s] = add(new THREE.BoxGeometry(1, 1, 1), mK, 0.1, 0.07, 0.25);
    }
    if (number != null) {
      const c = document.createElement("canvas"); c.width = 128; c.height = 128; const g = c.getContext("2d");
      g.font = "900 96px 'Saira Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 8; g.strokeStyle = typeof trim === "string" ? trim : "#" + new THREE.Color(trim).getHexString(); g.strokeText(String(number), 64, 70);
      g.fillStyle = "#" + new THREE.Color(jersey).clone().offsetHSL(0, 0, -0.5).getHexString(); g.fillText(String(number), 64, 70);
      this.num = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.8 }));
      this.root.add(this.num);
    }
    this.extra = new THREE.Group(); this.root.add(this.extra);
    this.pose = {
      hip: new V3(0, 0.93, 0), hipYaw: 0, torsoYaw: 0, lean: 0.1, tilt: 0, headYaw: 0, headPitch: 0,
      handL: new V3(0.2, 0.85, 0.05), handR: new V3(-0.2, 0.85, 0.05),
      poleL: new V3(0.4, -1, -0.4), poleR: new V3(-0.4, -1, -0.4),
      footL: new V3(0.12, 0.08, 0), footR: new V3(-0.12, 0.08, 0), footYawL: 0, footYawR: 0,
    };
    this._q = new THREE.Quaternion(); this._qh = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._ik = { elbow: new V3(), end: new V3() };
    this.J = { qHip: new THREE.Quaternion(), qTorso: new THREE.Quaternion(), qHead: new THREE.Quaternion(), shL: new V3(), shR: new V3(), handL: new V3(), handR: new V3(), footL: new V3(), footR: new V3(), knee: { L: new V3(), R: new V3() } };
    this.update();
  }
  seg(m, a, b) { const d = b.clone().sub(a), l = d.length(); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.scale.y = l; }
  update() {
    const P = this.pose, L = this.limbs;
    this._qh.setFromEuler(this._e.set(0, P.hipYaw, 0));
    this._q.setFromEuler(this._e.set(P.lean, P.torsoYaw, P.tilt, "YXZ"));
    const q = this._q, at = (v) => v.clone().applyQuaternion(q).add(P.hip);
    this.pelvis.position.copy(P.hip); this.pelvis.quaternion.copy(this._qh);
    this.belt.position.copy(P.hip).y += 0.08; this.belt.quaternion.copy(this._qh);
    this.torso.position.copy(at(new V3(0, 0.3, 0))); this.torso.quaternion.copy(q);
    const neckA = at(new V3(0, 0.5, 0)), headC = at(new V3(0, 0.66, 0.01));
    this.seg(this.neck, neckA, headC.clone().lerp(neckA, 0.4));
    this.head.position.copy(headC);
    const hq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(P.headPitch, P.headYaw, 0)));
    this.head.quaternion.copy(hq);
    this.J.qHip.copy(this._qh); this.J.qTorso.copy(q); this.J.qHead.copy(hq);
    this.hat.position.copy(headC).add(new V3(0, 0.03, 0).applyQuaternion(hq)); this.hat.quaternion.copy(hq);
    if (this.num) { this.num.position.copy(at(new V3(0, 0.33, -0.12))); this.num.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI)); }
    for (const [s, sx] of [["L", 1], ["R", -1]]) {
      const sh = at(new V3(sx * 0.2, 0.45, 0));
      L["sh" + s].position.copy(sh);
      ik(sh, P["hand" + s], 0.29, 0.27, P["pole" + s], this._ik);
      this.seg(L["ua" + s], sh, this._ik.elbow); this.seg(L["fa" + s], this._ik.elbow, this._ik.end);
      this.J["sh" + s].copy(sh); this.J["hand" + s].copy(this._ik.end);
      L["el" + s].position.copy(this._ik.elbow); L["ha" + s].position.copy(this._ik.end); L["ha" + s].quaternion.copy(q);
      const hip = P.hip.clone().add(new V3(sx * 0.1, -0.04, 0).applyQuaternion(this._qh));
      const knee = new V3(0, 0, 1).applyQuaternion(this._qh).add(new V3(sx * 0.15, 0.1, 0));
      ik(hip, P["foot" + s], 0.45, 0.45, knee, this._ik);
      this.seg(L["th" + s], hip, this._ik.elbow); this.seg(L["sn" + s], this._ik.elbow, this._ik.end);
      L["kn" + s].position.copy(this._ik.elbow); this.J["foot" + s].copy(this._ik.end); this.J.knee[s].copy(knee);
      const ft = L["ft" + s]; ft.rotation.set(0, P["footYaw" + s], 0);
      ft.position.copy(this._ik.end).add(new V3(0, -0.035, 0.06).applyEuler(ft.rotation));
    }
  }
}
const SKINS = [0x8d5524, 0xc68642, 0xe0ac69, 0xf1c27d, 0x5a3825, 0xffdbac];
const homeKit = { jersey: 0xf2f2f2, pants: 0xe8e8e8, trim: C.accent, skin: 0, helmet: true };
const rivalKit = { jersey: TUNE.rival.jersey, pants: TUNE.rival.pants, trim: TUNE.rival.trim, skin: 0, glove: true };

// runner/fielder run cycle, fielder ready crouch
function poseRun(b, phase, amp) {
  const P = b.pose;
  P.hip.set(0, 0.92 - 0.05 * Math.abs(Math.cos(phase)) * amp, 0); P.hipYaw = 0; P.torsoYaw = 0.12 * Math.sin(phase) * amp;
  P.lean = 0.12 + 0.2 * amp; P.tilt = 0; P.headPitch = -0.15 * amp; P.headYaw = 0;
  for (const [s, sx, off] of [["L", 1, 0], ["R", -1, Math.PI]]) {
    const ph = phase + off;
    P["foot" + s].set(sx * 0.11, 0.08 + Math.max(0, Math.cos(ph)) * 0.24 * amp, Math.sin(ph) * 0.45 * amp + 0.05);
    P["hand" + s].set(sx * 0.24, 1.02 + 0.12 * Math.max(0, -Math.sin(ph)) * amp, -Math.sin(ph) * 0.32 * amp + 0.12);
    P["pole" + s].set(sx * 0.3, -0.3, -1); P["footYaw" + s] = 0;
  }
}
function poseReady(b, t, glove = false) {
  const P = b.pose, br = Math.sin(t * 2) * 0.01;
  P.hip.set(0, 0.8 + br, 0); P.hipYaw = 0; P.torsoYaw = 0; P.lean = 0.45; P.tilt = 0; P.headPitch = -0.35; P.headYaw = 0;
  P.handL.set(0.2, 0.68 + br, 0.38); P.handR.set(-0.2, 0.68 + br, 0.36);
  P.poleL.set(1, -0.2, -0.5); P.poleR.set(-1, -0.2, -0.5);
  P.footL.set(0.3, 0.08, 0.02); P.footR.set(-0.3, 0.08, 0.02); P.footYawL = 0.3; P.footYawR = -0.3;
}
function poseCatch(b, high) {
  const P = b.pose;
  P.hip.set(0, 0.95, 0); P.lean = high ? -0.1 : 0.3; P.headPitch = high ? 0.5 : -0.2; P.torsoYaw = 0;
  P.handL.set(0.12, high ? 2.0 : 0.9, 0.35); P.handR.set(-0.12, high ? 1.9 : 0.85, 0.3);
  P.footL.set(0.18, 0.08, 0.05); P.footR.set(-0.18, 0.08, -0.05);
}

/* ---------------- batter, bat, pitcher, fielders ---------------- */
const BATTER_AT = new V3(-0.85, 0, 0.12);
let batter, bat;
function makeBatter(num) {
  if (batter) scene.remove(batter.root);
  batter = new Body({ ...homeKit, skin: SKINS[num % SKINS.length], number: num });
  batter.root.position.copy(BATTER_AT); batter.root.rotation.y = Math.PI / 2;
  bat = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc89a5c, roughness: 0.45 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.013, 0.86, 12), wood); b.position.y = 0.43 - 0.06; b.castShadow = true; bat.add(b);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.015, 10), new THREE.MeshStandardMaterial({ color: 0x222222 })); knob.position.y = -0.065; bat.add(knob);
  // batting gloves closed round the handle: bottom hand (left) on the knob, top hand (right) above it
  const glove = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55 });
  for (const [y, s] of [[0.0, 1], [0.095, -1]]) {
    const fist = new THREE.Group(); fist.position.y = y; bat.add(fist);
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.035, 4, 10), glove); f.rotation.z = Math.PI / 2; f.scale.set(1, 1, 1.15); f.position.x = s * 0.006; f.castShadow = true; fist.add(f);
  }
  batter.extra.add(bat);
  scene.add(batter.root);
  attachHero(batter, "home");
  swingPose(0, 0);
}
// swing keys in the batter's frame: +Z toward the plate, +X toward the pitcher. G = grip, bat direction from yaw psi and elevation el
const SWING = [
  { u: 0.00, G: [-0.12, 1.38, 0.1], psi: -2.4, el: 1.05, ty: -0.4, hy: -0.1, fL: [0.34, 0.08, 0.03] },
  { u: 0.15, G: [-0.2, 1.42, 0.04], psi: -2.7, el: 0.95, ty: -0.62, hy: -0.28, fL: [0.24, 0.22, 0.03] },
  { u: 0.36, G: [-0.06, 1.18, 0.24], psi: -1.6, el: 0.25, ty: -0.08, hy: 0.32, fL: [0.5, 0.08, 0.06] },
  { u: 0.55, G: [0.08, 1.0, 0.38], psi: 0.15, el: -0.02, ty: 0.45, hy: 0.7, fL: [0.5, 0.08, 0.06] },
  { u: 0.75, G: [0.3, 1.15, 0.22], psi: 1.3, el: 0.2, ty: 1.0, hy: 0.95, fL: [0.5, 0.08, 0.06] },
  { u: 1.00, G: [0.12, 1.45, -0.08], psi: 2.6, el: 0.75, ty: 1.3, hy: 1.05, fL: [0.5, 0.08, 0.06] },
];
function swingPose(u, aimY = 0, aimX = 0, breathe = 0) {
  let i = 0; while (i < SWING.length - 2 && u > SWING[i + 1].u) i++;
  const A = SWING[i], B = SWING[i + 1], t = smooth(clamp((u - A.u) / (B.u - A.u), 0, 1));
  const L = (k) => lerp(A[k], B[k], t), LV = (k) => new V3(lerp(A[k][0], B[k][0], t), lerp(A[k][1], B[k][1], t), lerp(A[k][2], B[k][2], t));
  const near = Math.max(0, 1 - Math.abs(u - 0.55) / 0.25);
  const G = LV("G").add(new V3(0, aimY * near + breathe, aimX * near));
  const psi = L("psi"), el = L("el") + aimY * near * 0.4;
  const dir = new V3(Math.sin(psi) * Math.cos(el), Math.sin(el), Math.cos(psi) * Math.cos(el));
  const P = batter.pose;
  P.hip.set(0.02 * t, 0.86 - 0.03 * near, 0); P.hipYaw = L("hy"); P.torsoYaw = L("ty"); P.lean = 0.28; P.tilt = -0.05; P.headYaw = -P.torsoYaw + 1.35; P.headPitch = -0.05;
  P.handL.copy(G); P.handR.copy(G).addScaledVector(dir, 0.1);
  P.poleL.set(0.8, -0.8, -0.2); P.poleR.set(-0.6, -1, -0.4);
  P.footL.set(...LV("fL").toArray()); P.footR.set(-0.34, 0.08 + (u > 0.6 ? 0.06 * (u - 0.6) / 0.4 : 0), -0.02);
  P.footYawL = 0.5; P.footYawR = u > 0.55 ? lerp(0, 1.2, (u - 0.55) / 0.45) : 0;
  batter.update();
  bat.position.copy(G); bat.quaternion.setFromUnitVectors(UP, dir);
  return { G, dir };
}
const pitcher = new Body({ ...rivalKit, skin: SKINS[2], number: 31 });
pitcher.root.position.set(0, TUNE.mound.h, TUNE.mound.z + 0.2);
scene.add(pitcher.root);
const WIND = [
  { w: 0.0, hip: 0.93, hy: 0, ty: 0, lean: 0.1, hL: [0.02, 1.22, 0.2], hR: [-0.02, 1.2, 0.2], fL: [0.15, 0.08, 0], fR: [-0.15, 0.08, 0] },
  { w: 0.35, hip: 0.95, hy: -1.5, ty: -1.5, lean: 0.05, hL: [0.05, 1.3, 0.05], hR: [-0.02, 1.28, 0.04], fL: [0.02, 0.62, 0.18], fR: [0, 0.08, -0.1] },
  { w: 0.6, hip: 0.8, hy: -0.6, ty: -1.25, lean: 0.25, hL: [0.15, 1.3, 0.6], hR: [-0.1, 1.55, -0.65], fL: [0.12, 0.08, 1.15], fR: [0, 0.08, -0.1] },
  { w: 0.78, hip: 0.78, hy: 0.2, ty: 0.25, lean: 0.55, hL: [0.3, 1.05, 0.25], hR: [-0.3, 1.7, 0.45], fL: [0.12, 0.08, 1.15], fR: [-0.05, 0.12, -0.15] },
  { w: 1.0, hip: 0.75, hy: 0.4, ty: 0.65, lean: 0.85, hL: [0.3, 1.0, 0.25], hR: [0.25, 0.7, 0.75], fL: [0.12, 0.08, 1.15], fR: [-0.15, 0.35, -0.2] },
];
function windPose(w) {
  let i = 0; while (i < WIND.length - 2 && w > WIND[i + 1].w) i++;
  const A = WIND[i], B = WIND[i + 1], t = smooth(clamp((w - A.w) / (B.w - A.w), 0, 1));
  const L = (k) => lerp(A[k], B[k], t), LV = (k, v) => v.set(lerp(A[k][0], B[k][0], t), lerp(A[k][1], B[k][1], t), lerp(A[k][2], B[k][2], t));
  const P = pitcher.pose;
  P.hip.set(0, L("hip"), 0); P.hipYaw = L("hy"); P.torsoYaw = L("ty"); P.lean = L("lean"); P.tilt = 0; P.headYaw = -P.torsoYaw * 0.9; P.headPitch = 0;
  LV("hL", P.handL); LV("hR", P.handR); LV("fL", P.footL); LV("fR", P.footR);
  P.poleL.set(1, -0.5, 0); P.poleR.set(-1, -0.3, -0.6); P.footYawL = P.hipYaw * 0.5; P.footYawR = P.hipYaw;
  pitcher.update();
}
const handWorld = (b, s = "R") => b.limbs["ha" + s].getWorldPosition(new V3());

const FIELD_POS = {
  "1B": new V3(15.5, 0, -24.5), "2B": new V3(7.5, 0, -34), SS: new V3(-8, 0, -33.5), "3B": new V3(-15.8, 0, -23.5),
  LF: new V3(-30, 0, -78), CF: new V3(0, 0, -92), RF: new V3(30, 0, -78),
};
const fielders = Object.entries(FIELD_POS).map(([pos, at], i) => {
  const b = new Body({ ...rivalKit, skin: SKINS[(i + 3) % SKINS.length], number: [3, 4, 6, 5, 7, 8, 9][i] });
  b.root.position.copy(at); scene.add(b.root);
  return { pos, body: b, home: at.clone(), of: /F$/.test(pos), phase: Math.random() * 6 };
});
fielders.push({ pos: "P", body: pitcher, home: pitcher.root.position.clone(), of: false, isPitcher: true, phase: 0 });

/* ---------------- 3D players: rigged models (Higgsfield, Meshy) puppeted by the joint rigs above ----------------
 * Every Body keeps solving its pose as before; a model's bones are then turned so its limbs reach the same hands
 * and feet, its hips, chest and head take the rig's turn. The simple solids hide once a model is on. */
const heroEnv = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const HERO_FILES = { home: "assets/players/home.glb", rival: "assets/players/rival.glb" };
const heroTpl = {}, heroes = [], heroWaiting = [];
const _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _ha = new V3(), _hb = new V3(), _hd = new V3();
function findBone(root, ...res) {
  const bones = []; root.traverse((o) => { if (o.isBone) bones.push(o); });
  for (const re of res) { const b = bones.find((o) => re.test(o.name.replace(/^mixamorig:?/i, ""))); if (b) return b; }
  return null;
}
function setBoneWorldQ(bone, q) { bone.parent.getWorldQuaternion(_hq2).invert(); bone.quaternion.copy(_hq2.multiply(q)); bone.updateMatrixWorld(true); }
function aimBone(bone, child, dir) {
  bone.getWorldPosition(_ha); child.getWorldPosition(_hb); _hd.copy(_hb).sub(_ha).normalize();
  _hq.setFromUnitVectors(_hd, dir); bone.getWorldQuaternion(_hq2); setBoneWorldQ(bone, _hq.multiply(_hq2));
}
const _rS = new V3(), _rE = new V3(), _rW = new V3(), _ru = new V3(), _rp = new V3(), _rd = new V3();
function reach(a, f, e, T, pole, extra = 0) {          // two-bone IK on the model's own bone lengths
  a.getWorldPosition(_rS); f.getWorldPosition(_rE); e.getWorldPosition(_rW);
  const l1 = _rS.distanceTo(_rE), l2 = _rE.distanceTo(_rW) + extra;
  _ru.copy(T).sub(_rS); let d = _ru.length(); _ru.divideScalar(d || 1); d = clamp(d, 0.05, l1 + l2 - 0.003);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  _rp.copy(pole).addScaledVector(_ru, -pole.dot(_ru)).normalize();
  _rd.copy(_ru).multiplyScalar(cosA).addScaledVector(_rp, sinA); aimBone(a, f, _rd);
  f.getWorldPosition(_rE); aimBone(f, e, _rd.copy(T).sub(_rE).normalize());
}
function prepTemplate(gltf) {
  const root = gltf.scene;
  root.traverse((o) => {
    if (!o.isMesh) return; o.castShadow = true; o.frustumCulled = false;
    for (const m of [].concat(o.material)) { if (!m.isMeshStandardMaterial) continue; m.envMap = heroEnv; m.envMapIntensity = 0.3; m.roughness = Math.max(0.7, m.roughness); m.metalness = 0; m.color.setScalar(0.82); m.needsUpdate = true; }
  });
  // normalise: feet on the ground, 1.85 m tall, facing +Z
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), hgt = box.max.y - box.min.y;
  const sc = 1.85 / hgt; root.scale.multiplyScalar(sc); root.position.y -= box.min.y * sc;
  const wrap = new THREE.Group(); wrap.add(root); return wrap;
}
function attachHero(body, kind) {
  const tpl = heroTpl[kind]; if (!tpl) { heroWaiting.push([body, kind]); return; }
  const root = SkeletonUtils.clone(tpl);
  const B = {
    hips: findBone(root, /^hips$/i, /pelvis/i), head: findBone(root, /^head$/i),
    armL: findBone(root, /^left_?arm$/i), foreL: findBone(root, /^left_?fore_?arm$/i), handL: findBone(root, /^left_?hand$/i),
    armR: findBone(root, /^right_?arm$/i), foreR: findBone(root, /^right_?fore_?arm$/i), handR: findBone(root, /^right_?hand$/i),
    legL: findBone(root, /^left_?up_?leg$/i), shinL: findBone(root, /^left_?leg$/i), footL: findBone(root, /^left_?foot$/i),
    legR: findBone(root, /^right_?up_?leg$/i), shinR: findBone(root, /^right_?leg$/i), footR: findBone(root, /^right_?foot$/i),
  };
  B.spine = B.hips && B.hips.children.find((c) => c.isBone && /spine/i.test(c.name));
  const missing = Object.entries(B).filter(([, b]) => !b).map(([k]) => k);
  if (missing.length) { console.warn("3D player: missing bones", missing); return; }
  root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true);
  const rest = []; root.traverse((o) => { if (o.isBone) rest.push({ b: o, q: o.quaternion.clone(), p: o.position.clone() }); });
  const restW = {}; for (const k of ["hips", "spine", "head", "footL", "footR", "handL", "handR"]) restW[k] = B[k].getWorldQuaternion(new THREE.Quaternion());
  const hipsRest = B.hips.getWorldPosition(new V3()), ankleY = B.footL.getWorldPosition(new V3()).y;
  scene.add(root);
  const keep = new Set(); body.extra.traverse((o) => keep.add(o));
  body.root.traverse((o) => { if (o.isMesh && !keep.has(o)) o.visible = false; });
  heroes.push({ root, B, rest, restW, hipsRest, ankleY, body });
}
const _w = new V3(), _wq = new THREE.Quaternion(), _pole = new V3(), _yawQ = new THREE.Quaternion();
function driveHero(h) {
  const d = h.body, J = d.J, R = d.root;
  R.updateMatrixWorld(true); R.getWorldQuaternion(_wq);
  for (const r of h.rest) { r.b.quaternion.copy(r.q); r.b.position.copy(r.p); }
  h.root.position.copy(R.getWorldPosition(_w)); h.root.quaternion.copy(_wq); h.root.updateMatrixWorld(true);
  // hips follow the rig's pelvis height and turn
  _ha.copy(h.hipsRest); _ha.y *= d.pose.hip.y / 0.93; _ha.x += d.pose.hip.x; _ha.z += d.pose.hip.z;
  R.localToWorld(_ha); h.B.hips.parent.worldToLocal(_ha); h.B.hips.position.copy(_ha);
  h.B.hips.updateMatrixWorld(true);
  setBoneWorldQ(h.B.hips, _hq.copy(_wq).multiply(J.qHip).multiply(h.restW.hips));
  setBoneWorldQ(h.B.spine, _hq.copy(_wq).multiply(J.qTorso).multiply(h.restW.spine));
  for (const s of ["L", "R"]) {
    // legs: ankle to the rig's foot, knee toward the rig's knee
    _w.copy(J["foot" + s]); _w.y += h.ankleY - 0.08; R.localToWorld(_w);
    _pole.copy(J.knee[s]).applyQuaternion(_wq);
    reach(h.B["leg" + s], h.B["shin" + s], h.B["foot" + s], _w, _pole);
    _yawQ.setFromAxisAngle(UP, d.pose["footYaw" + s]);
    setBoneWorldQ(h.B["foot" + s], _hq.copy(_wq).multiply(_yawQ).multiply(h.restW["foot" + s]));
  }
  h.B.spine.updateMatrixWorld(true);
  // a batter with the bat: wrists go to the fists on the handle and the open model hands shrink away inside them
  const gripping = d.extra.children.length > 0 && d.extra.children.some((c) => c.visible);
  for (const s of ["L", "R"]) {
    _w.copy(gripping ? d.pose["hand" + s] : J["hand" + s]); R.localToWorld(_w);
    _pole.copy(d.pose["pole" + s]).applyQuaternion(_wq);
    h.B["hand" + s].scale.setScalar(gripping ? 0.3 : 1);
    reach(h.B["arm" + s], h.B["fore" + s], h.B["hand" + s], _w, _pole, gripping ? 0 : 0.06);
  }
  setBoneWorldQ(h.B.head, _hq.copy(_wq).multiply(J.qHead).multiply(h.restW.head));
}
function heroTick() {
  for (let i = heroes.length - 1; i >= 0; i--) {
    const h = heroes[i];
    if (!h.body.root.parent) { scene.remove(h.root); heroes.splice(i, 1); continue; }
    h.root.visible = h.body.root.visible;
    driveHero(h);
  }
}
{
  const loader = new GLTFLoader();
  for (const [kind, url] of Object.entries(HERO_FILES)) {
    loader.load(url, (g) => {
      heroTpl[kind] = prepTemplate(g);
      for (const [b, k] of heroWaiting.splice(0)) if (k === kind) attachHero(b, k); else heroWaiting.push([b, k]);
    }, undefined, () => console.warn("3D player not loaded:", url));
  }
}

fielders.forEach((f) => attachHero(f.body, "rival"));
const faceTo = (obj, x, z) => { obj.rotation.y = Math.atan2(x - obj.position.x, z - obj.position.z); };

// runners standing on base
const runnersOnBase = [null, null, null];
function syncRunners() {
  for (let i = 0; i < 3; i++) {
    if (G.bases[i] && !runnersOnBase[i]) {
      const b = new Body({ ...homeKit, skin: SKINS[(i * 2 + 1) % SKINS.length], number: 10 + i * 7 });
      scene.add(b.root); runnersOnBase[i] = b; attachHero(b, "home");
    }
    if (!G.bases[i] && runnersOnBase[i]) { scene.remove(runnersOnBase[i].root); runnersOnBase[i] = null; }
    if (runnersOnBase[i]) {
      const b = runnersOnBase[i], at = BASES[i + 1], nx = BASES[(i + 2) % 4];
      b.root.position.copy(at).addScaledVector(nx.clone().sub(at).normalize(), 1.6);
      faceTo(b.root, 0, 0); poseReady(b, 0); b.update();
    }
  }
}

/* ---------------- the ball ---------------- */
const BALL_R = 0.037, BALL_VIS = 2.0;
const ball = (() => {
  const c = document.createElement("canvas"); c.width = 128; c.height = 64; const g = c.getContext("2d");
  g.fillStyle = "#fbfaf4"; g.fillRect(0, 0, 128, 64);
  g.strokeStyle = "#d22"; g.lineWidth = 3;
  for (const s of [0, 64]) { g.beginPath(); for (let x = 0; x <= 64; x += 2) g.lineTo(s + x, 32 + Math.sin(x / 64 * Math.PI * 2) * 18); g.stroke(); }
  const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * BALL_VIS, 16, 12), new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.5, emissive: 0x333333 }));
  m.castShadow = true; scene.add(m); return m;
})();
const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }));
ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);
const TRAIL_N = 18;
const trail = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R * BALL_VIS * 0.9, 8, 6),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(C.accentLight).multiplyScalar(1.4), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), TRAIL_N);
trail.frustumCulled = false; scene.add(trail);
const trailPts = []; let trailOn = false;
function updateTrail() {
  const m = new THREE.Matrix4();
  trailPts.unshift(ball.position.clone()); if (trailPts.length > TRAIL_N) trailPts.pop();
  for (let i = 0; i < TRAIL_N; i++) {
    const p = trailPts[i]; const s = trailOn && p ? (1 - i / TRAIL_N) * 1.1 * ball.scale.x : 0;
    m.makeScale(s, s, s); if (p) m.setPosition(p); trail.setMatrixAt(i, m);
  }
  trail.instanceMatrix.needsUpdate = true;
}
function placeBall(p) {
  ball.position.copy(p); ballShadow.position.set(p.x, 0.02, p.z);
  const h = Math.max(0, p.y); ballShadow.scale.setScalar(1 + h * 0.08); ballShadow.material.opacity = 0.45 / (1 + h * 0.12);
}

// sparks and fireworks
const sparks = (() => {
  const N = 600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTex(), toneMapped: false, sizeAttenuation: true }));
  pts.frustumCulled = false; scene.add(pts);
  const ps = []; let head = 0;
  function burst(at, n, speed, color, size = 1, grav = 9.8, life = 1.2) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const d = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
      ps[head] = { p: at.clone(), v: d, life: life * rand(0.6, 1), age: 0, c: c.clone().multiplyScalar(rand(1.2, 2.2)), grav };
      head = (head + 1) % N;
    }
  }
  function update(dt) {
    for (let i = 0; i < N; i++) {
      const s = ps[i];
      if (!s || s.age > s.life) { pos[i * 3 + 1] = -999; continue; }
      s.age += dt; s.v.y -= s.grav * dt; s.v.multiplyScalar(1 - dt * 0.6); s.p.addScaledVector(s.v, dt);
      pos.set([s.p.x, s.p.y, s.p.z], i * 3); const f = 1 - s.age / s.life; col.set([s.c.r * f, s.c.g * f, s.c.b * f], i * 3);
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
  }
  return { burst, update, mat: pts.material };
})();

/* ---------------- audio ---------------- */
const audio = (() => {
  let ctx = null, buf = {}, crowd = null, master = null;
  const files = { crack: "bat-crack", gasp: "crowd-gasp", ohh: "crowd-ohh", loop: "stadium-crowd-loop-20s", cheer: "stadium-crowd-cheer-6s", horn: "air-horn" };
  function unlock() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    for (const [k, f] of Object.entries(files)) fetch(`assets/audio/${f}.mp3`).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => {
      buf[k] = b; if (k === "loop") startLoop();
    }).catch(() => {});
  }
  function startLoop() {
    const s = ctx.createBufferSource(); s.buffer = buf.loop; s.loop = true; crowd = ctx.createGain(); crowd.gain.value = 0.22;
    s.connect(crowd).connect(master); s.start();
  }
  function play(k, vol = 1, rate = 1) {
    if (!ctx || !buf[k]) return; const s = ctx.createBufferSource(); s.buffer = buf[k]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol; s.connect(g).connect(master); s.start();
  }
  function noise(dur, f0, f1, vol, type = "bandpass") {
    if (!ctx) return; const n = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    n.buffer = b; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, ctx.currentTime); f.frequency.linearRampToValueAtTime(f1, ctx.currentTime + dur); f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.value = vol; n.connect(f).connect(g).connect(master); n.start();
  }
  function blip(freq, dur, vol) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = freq; o.type = "triangle";
    g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur); o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + dur);
  }
  return {
    unlock, play,
    crack: (q) => { play("crack", 0.6 + q * 0.5, 0.9 + q * 0.25); noise(0.08, 3000, 1500, 0.4 * q, "highpass"); },
    whoosh: () => noise(0.22, 400, 1800, 0.35),
    mitt: () => { noise(0.07, 900, 300, 0.9, "lowpass"); blip(120, 0.08, 0.4); },
    tap: () => blip(700 + Math.random() * 120, 0.05, 0.12),
    crowd: (v) => { if (crowd) crowd.gain.setTargetAtTime(v, ctx.currentTime, 0.4); },
  };
})();

/* ---------------- game state ---------------- */
const G = { phase: "title", inning: 1, outs: 0, balls: 0, strikes: 0, runs: 0, target: 4, bases: [0, 0, 0], hits: 0, hrs: 0, batterNo: 0, t: 0 };
let timer = 0, pitch = null, swing = null, play = null, timeScale = 1, slowmo = 0, shake = 0;
const excite = { v: 0 };

function pickPitch() {
  const r = Math.random(); let acc = 0, type = TUNE.pitches[0];
  for (const p of TUNE.pitches) { acc += p.w; if (r < acc) { type = p; break; } }
  let sc = TUNE.strikeChance; if (G.balls === 3) sc = 0.85; else if (G.strikes === 2 && G.balls < 2) sc = 0.38;
  const z = TUNE.zone; let tx, ty;
  if (Math.random() < sc) { tx = rand(-z.x + 0.06, z.x - 0.06); ty = rand(z.y0 + 0.06, z.y1 - 0.06); }
  else {
    const side = Math.floor(Math.random() * 4);
    tx = side < 2 ? (side ? 1 : -1) * rand(z.x + 0.07, z.x + 0.32) : rand(-0.2, 0.2);
    ty = side === 2 ? z.y0 - rand(0.08, 0.32) : side === 3 ? z.y1 + rand(0.08, 0.25) : rand(z.y0, z.y1);
  }
  const Tt = type.T * (1 - TUNE.speedUpPerInning * (G.inning - 1));
  return { type, T: Tt, tgt: new V3(tx, ty, 0), t: 0, mph: Math.round(rand(...type.mph)), inZone: Math.abs(tx) <= z.x && ty >= z.y0 && ty <= z.y1, swung: false, done: false };
}
function pitchPos(p, t, out = new V3()) {
  const R = TUNE.release, s = t / p.T;
  if (s <= 1) {
    out.lerpVectors(R, p.tgt, s);
    const bow = s - s * s;
    out.x -= p.type.brk[0] * bow * 1.6; out.y -= p.type.brk[1] * bow * 1.6; out.y += p.type.arc * 4 * bow;
    return out;
  }
  const a = pitchPos(p, p.T * 0.98, new V3()), b = pitchPos(p, p.T, new V3());
  return out.copy(b).addScaledVector(b.clone().sub(a), (s - 1) / 0.02);
}

// trajectory of a batted ball, sampled at 60 Hz until it stops, leaves the park or is a dead foul
function simulateHit(p0, v0) {
  const H = TUNE.hit, B = TUNE.bounce, dt = 1 / 120, out = [];
  const p = p0.clone(), v = v0.clone(); let t = 0, landed = null, hr = null, rolled = false, k = 0, wallHit = false;
  while (t < 14) {
    if (!rolled) {
      const s = v.length(); v.x -= H.drag * s * v.x * dt; v.z -= H.drag * s * v.z * dt; v.y -= (H.g + H.drag * s * v.y) * dt;
    } else {
      const s = Math.hypot(v.x, v.z), d = Math.max(0, s - B.roll * dt); if (s > 0) { v.x *= d / s; v.z *= d / s; }
    }
    p.addScaledVector(v, dt); t += dt;
    const phi = sprayOf(p.x, p.z), r = Math.hypot(p.x, p.z);
    if (Math.abs(phi) <= 45 * DEG && r >= fenceDist(phi) && !hr) {
      if (p.y > TUNE.fence.h && !landed) { hr = { t, at: p.clone() }; }
      else if (!hr) { const n = new V3(p.x, 0, p.z).normalize(), vr = v.dot(n); if (vr > 0) { v.addScaledVector(n, -vr * 1.35); v.x *= 0.6; v.z *= 0.6; wallHit = true; } p.addScaledVector(n, -(r - fenceDist(phi)) - 0.05); }
    }
    if (hr && (p.y < TUNE.fence.h + (r - fenceDist(phi)) * 0.5 || t - hr.t > 3)) { if (k++ % 2 === 0) out.push({ t, p: p.clone(), air: true }); break; }
    if (p.y <= BALL_R && v.y < 0) {
      p.y = BALL_R;
      if (!landed) landed = { t, at: p.clone(), foul: Math.abs(phi) > 45 * DEG || p.z > 0.5 };
      if (landed.foul && !hr) { out.push({ t, p: p.clone(), air: false }); break; }
      if (Math.abs(v.y) > 1.2) { v.y = -v.y * B.e; v.x *= B.keep; v.z *= B.keep; } else { v.y = 0; rolled = true; }
    }
    if (rolled && Math.hypot(v.x, v.z) < 0.25) { out.push({ t, p: p.clone(), air: false }); break; }
    if (!landed && Math.abs(phi) > 50 * DEG && r > 40) { out.push({ t, p: p.clone(), air: true }); landed = { t, at: p.clone(), foul: true }; break; }
    if (k++ % 2 === 0) out.push({ t, p: p.clone(), air: !landed, v: Math.hypot(v.x, v.z) });
  }
  return { samples: out, landed, hr, wallHit };
}
function sampleAt(sim, t) {
  const s = sim.samples; if (t <= s[0].t) return s[0].p.clone();
  for (let i = 1; i < s.length; i++) if (s[i].t >= t) { const a = s[i - 1], b = s[i]; return a.p.clone().lerp(b.p, (t - a.t) / (b.t - a.t)); }
  return s[s.length - 1].p.clone();
}
// who gets to it first, and does it carry
function planFielding(sim) {
  const F = TUNE.field; let best = null;
  for (const f of fielders) {
    const at = f.body.root.position, sp = f.of ? F.ofSpeed : F.infSpeed;
    for (const s of sim.samples) {
      if (s.p.y > F.maxReachY) continue;
      if (Math.abs(sprayOf(s.p.x, s.p.z)) > 47 * DEG && Math.hypot(s.p.x, s.p.z) > 30) continue;
      const need = Math.max(0, Math.hypot(s.p.x - at.x, s.p.z - at.z) - F.reach), tr = F.react + need / sp;
      if (!s.air && s.v > F.hotBall && need > 1.5) continue;
      if (f.isPitcher && s.t > 1.2) continue;
      if (tr <= s.t) { if (!best || s.t < best.t) best = { f, t: s.t, p: s.p.clone(), air: s.air, need }; break; }
    }
  }
  if (!best) { const last = sim.samples[sim.samples.length - 1]; let fb = null, fd = 1e9;
    for (const f of fielders) { const d = f.body.root.position.distanceTo(last.p); if (d < fd) { fd = d; fb = f; } }
    best = { f: fb, t: Math.max(last.t, F.react + fd / (fb.of ? F.ofSpeed : F.infSpeed)), p: last.p.clone().setY(BALL_R), air: false, need: fd };
  }
  return best;
}

/* ---------------- flow ---------------- */
function newGame() {
  Object.assign(G, { inning: 1, outs: 0, balls: 0, strikes: 0, runs: 0, bases: [0, 0, 0], hits: 0, hrs: 0, batterNo: 0,
    target: TUNE.targetRuns[0] + Math.floor(Math.random() * (TUNE.targetRuns[1] - TUNE.targetRuns[0] + 1)) });
  syncRunners(); nextBatter(); hud(); setPhase("pre");
  $("hud").hidden = false; crowdU.uWave.value = 0;
}
function nextBatter() {
  G.batterNo++; G.balls = 0; G.strikes = 0; makeBatter([2, 7, 11, 13, 22, 24, 27, 33, 44][G.batterNo % 9]);
}
function setPhase(p, t = 0) { G.phase = p; timer = t; }
function resetField() {
  for (const f of fielders) {
    f.body.root.position.copy(f.home); if (!f.isPitcher) faceTo(f.body.root, 0, 0); else f.body.root.rotation.y = 0;
  }
  windPose(0);
  ball.visible = false; ballShadow.visible = false; trailOn = false;
}

function banner(big, small = "", color = null, ms = 1500) {
  const b = $("banner"); $("bBig").textContent = big; $("bSmall").textContent = small;
  b.style.setProperty("--bc", color || "var(--ink)");
  b.classList.remove("show", "out"); void b.offsetWidth; b.classList.add("show");
  clearTimeout(banner.t); banner.t = setTimeout(() => { b.classList.remove("show"); b.classList.add("out"); }, ms);
}
let hintTimer = 0;
function hint(s, ms = 0) { $("hint").textContent = s; clearTimeout(hintTimer); if (ms) hintTimer = setTimeout(() => ($("hint").textContent = ""), ms); }
function readout(items) { const r = $("readout"); r.innerHTML = items.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join(""); r.classList.toggle("on", items.length > 0); }

function hud() {
  $("teamAbbr").textContent = (T.name || "GAM").slice(0, 3).toUpperCase();
  $("runs").textContent = G.runs; $("inning").textContent = G.inning; $("count").textContent = `${G.balls}-${G.strikes}`;
  document.querySelectorAll(".outs i").forEach((e, i) => e.classList.toggle("on", i < G.outs));
  $("need").textContent = Math.max(0, G.target + 1 - G.runs);
  for (let i = 0; i < 3; i++) $("b" + (i + 1)).classList.toggle("on", !!G.bases[i]);
  board.draw({ ...G, msg: G.msg });
}

function endAtBat(kind) {
  // kind: out | walk | 1..4 (bases reached by the batter)
  if (kind === "out" || kind === "groundout" || kind === "flyout") {
    G.outs++;
    if (kind === "groundout" && G.outs < 3) { // runners move up a base on the ground out
      const b = G.bases; if (b[2]) { G.runs++; } G.bases = [0, b[0], b[1]];
    }
  } else if (kind === "walk") {
    const b = G.bases;
    if (b[0]) { if (b[1]) { if (b[2]) G.runs++; b[2] = 1; } b[1] = 1; } b[0] = 1;
  } else {
    const n = kind; let scored = 0; const nb = [0, 0, 0];
    for (let i = 2; i >= 0; i--) if (G.bases[i]) { const to = i + n; if (to >= 3) scored++; else nb[to] = 1; }
    if (n >= 4) scored++; else nb[n - 1] = 1;
    G.bases = nb; G.runs += scored;
    if (scored) { G.msg = scored === 1 ? "RUN SCORES" : `${scored} RUNS`; }
  }
  hud(); syncRunners();
  if (G.inning === TUNE.innings && G.runs > G.target) return gameOver(true, "Walk-off win");
  if (G.outs >= 3) {
    if (G.inning >= TUNE.innings) return gameOver(G.runs > G.target, G.runs === G.target ? "Tied" : null);
    G.inning++; G.outs = 0; G.bases = [0, 0, 0]; syncRunners();
    setTimeout(() => banner(`Inning ${G.inning}`, `Need ${Math.max(0, G.target + 1 - G.runs)} to win`, null, 1700), 900);
    nextBatter(); hud(); setPhase("between", 2.8); return;
  }
  nextBatter(); hud(); setPhase("between", 1.6);
}
function gameOver(win, note) {
  setPhase("over");
  if (win) { excite.v = 1; for (let i = 0; i < 6; i++) setTimeout(() => firework(), i * 280); audio.play("cheer", 0.9); audio.play("horn", 0.6); }
  setTimeout(() => {
    $("overEyebrow").textContent = note || "Final";
    $("overTitle").textContent = win ? "You win" : note === "Tied" ? "Tied up" : "Beaten";
    $("overLede").textContent = `${T.name} ${G.runs}, ${TUNE.rival.name} ${G.target}.`;
    $("sRuns").textContent = G.runs; $("sHits").textContent = G.hits; $("sHr").textContent = G.hrs;
    $("over").hidden = false; $("hud").hidden = true; $("run").hidden = true;
  }, 2200);
}
function firework() {
  const at = new V3(rand(-60, 60), rand(45, 75), rand(-170, -120));
  sparks.burst(at, 90, 22, Math.random() < 0.5 ? C.accentLight : "#ffd36a", 1, 4, 1.8);
}

function callPitch() {
  const p = pitch;
  if (p.swung) { G.strikes++; }
  else if (p.inZone) { G.strikes++; banner("Strike", G.strikes < 3 ? "Called" : "", "var(--bad)", 900); }
  else { G.balls++; banner("Ball", "", "var(--good)", 900); }
  G.msg = "";
  if (G.strikes >= 3) { banner("Strike three", p.swung ? "Swinging" : "Looking", "var(--bad)", 1300); audio.play("ohh", 0.5); hud(); return endAtBat("out"); }
  if (G.balls >= 4) { banner("Walk", "Take your base", "var(--good)", 1200); hud(); return endAtBat("walk"); }
  hud(); setPhase("between", 1.0);
}

/* ---------------- input: swipe to swing, tap to run ---------------- */
const swipe = { active: false, id: null, pts: [], fired: false };
const trail2d = [];
const taps = [];
function nowS() { return performance.now() / 1000; }
function onDown(e) {
  audio.unlock();
  if (G.phase === "run" && play && play.running) { tap(); return; }
  if (!["pre", "windup", "pitch", "between"].includes(G.phase)) return;
  const r = stage.getBoundingClientRect(); const p = { x: e.clientX - r.left, y: e.clientY - r.top, t: nowS() };
  Object.assign(swipe, { active: true, id: e.pointerId, pts: [p], fired: false });
}
function onMove(e) {
  if (!swipe.active || e.pointerId !== swipe.id) return;
  const r = stage.getBoundingClientRect(); const p = { x: e.clientX - r.left, y: e.clientY - r.top, t: nowS() };
  swipe.pts.push(p); trail2d.push({ x: p.x, y: p.y, t: p.t });
  if (!swipe.fired) { const a = swipe.pts[0]; if (Math.hypot(p.x - a.x, p.y - a.y) > TUNE.swing.fireDist * SW) fire(); }
}
function onUp(e) {
  if (!swipe.active || e.pointerId !== swipe.id) return;
  if (!swipe.fired && swipe.pts.length > 1) { const a = swipe.pts[0], b = swipe.pts[swipe.pts.length - 1]; if (Math.hypot(b.x - a.x, b.y - a.y) > TUNE.swing.minDist * SW) fire(); }
  swipe.active = false;
}
function fire() {
  swipe.fired = true;
  const a = swipe.pts[0], b = swipe.pts[swipe.pts.length - 1];
  const dx = b.x - a.x, dy = b.y - a.y, dur = Math.max(0.03, b.t - a.t);
  const v = Math.hypot(dx, dy) / SW / dur;
  const S = TUNE.swing;
  if (G.phase !== "pitch" || pitch.swung || pitch.t < 0.12) { if (G.phase === "pre" || G.phase === "windup") hint("Wait for the pitch, then swipe", 1200); return; }
  const power = clamp((v - S.vSlow) / (S.vFast - S.vSlow), 0, 1);
  const tilt = clamp(Math.atan2(-dy, Math.abs(dx)) / DEG, -55, 55);
  pitch.swung = true;
  swing = { t0: pitch.t, tc: pitch.t + S.lead, power, tilt, contact: false, done: false };
  audio.whoosh();
}
function tap() {
  const t = nowS(); taps.push(t); audio.tap();
  const el = $("tapBig"); el.classList.remove("beat"); void el.offsetWidth; el.classList.add("beat");
}
canvas.addEventListener("pointerdown", onDown);
addEventListener("pointermove", onMove);
addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);
$("run").addEventListener("pointerdown", onDown);
addEventListener("keydown", (e) => { if ((e.code === "Space" || e.code === "Enter") && G.phase === "run" && play && play.running) { e.preventDefault(); tap(); } });

/* ---------------- contact: timing aims it, swipe angle lifts it, swipe speed powers it ---------------- */
function contact() {
  const p = pitch, S = TUNE.swing, H = TUNE.hit, z = TUNE.zone;
  const dt = swing.tc - p.T;                     // < 0 early, > 0 late
  const outX = Math.max(0, Math.abs(p.tgt.x) - z.x), outY = Math.max(0, z.y0 - p.tgt.y, p.tgt.y - z.y1), out = Math.hypot(outX, outY);
  swing.dt = dt;
  if (Math.abs(dt) > S.window || out > S.reach) return null;
  let q = (1 - Math.abs(dt) / S.window) * (1 - out * 2.5);
  q = clamp(q, 0, 1);
  const phi = clamp(dt / S.window, -1, 1) * H.sprayRange * DEG + rand(-4, 4) * DEG;
  const la = (H.laBase + swing.tilt * H.laPerDeg + (1 - q) * rand(-14, 14)) * DEG;
  let ev = lerp(H.evMin, H.evMax, swing.power) * (0.5 + 0.5 * q);
  const perfect = q > H.perfect && swing.power > 0.45;
  if (perfect) ev *= 1.06;
  if (q < 0.18) {          // nicked it: foul back or a dribbler
    return { foulTip: true, q, ev: ev * 0.6, la: rand(10, 50) * DEG, phi: (Math.random() < 0.5 ? -1 : 1) * rand(60, 110) * DEG, perfect: false };
  }
  return { q, ev, la, phi, perfect };
}
function launch(c) {
  const v = new V3(Math.sin(c.phi) * Math.cos(c.la), Math.sin(c.la), -Math.cos(c.phi) * Math.cos(c.la)).multiplyScalar(c.ev);
  const p0 = ball.position.clone();
  const sim = simulateHit(p0, v);
  const plan = c.foulTip ? null : planFielding(sim);
  const foul = c.foulTip || (sim.landed && sim.landed.foul && !(plan && plan.air && plan.t < sim.landed.t));
  play = { c, sim, plan, t: 0, foul, running: false, runner: null, outcome: null, thrown: null, held: false, endAt: null, caught: false };
  // the throw estimate drives the race bar
  if (plan) {
    const tr = plan.f.of ? TUNE.field.transferOf : TUNE.field.transferIn, sp = plan.f.of ? TUNE.field.throwOf : TUNE.field.throwIn;
    play.throwEta = plan.t + tr + plan.p.distanceTo(BASES[1]) / sp;
  }
  const fair = !foul && !sim.hr;
  audio.crack(c.q);
  shake = 0.25 + c.q * 0.35;
  sparks.burst(ball.position.clone(), c.perfect ? 70 : 30, c.perfect ? 9 : 5, C.accentLight, 1, 3, 0.5);
  if (c.perfect) { slowmo = 0.45; flash(0.5); }
  const mph = Math.round(c.ev * 2.237);
  readout([["Exit", `${mph} mph`], ["Angle", `${Math.round(c.la / DEG)}°`], ["Timing", Math.abs(swing.dt) < 0.03 ? "Perfect" : swing.dt < 0 ? "Early" : "Late"]]);
  G.msg = "";
  setPhase("run");
  trailOn = true;
  if (fair) {
    play.runner = { s: 0, v: 0, target: 1, stopAt: null, started: false, startT: TUNE.run.start, phase: 0, done: false };
    taps.length = 0;
  }
  if (sim.hr) { setTimeout(() => audio.play("gasp", 0.5), 300); }
  else if (!foul) excite.v = 0.15;
}
function flash(a) { const f = $("flash"); f.style.transition = "none"; f.style.opacity = a; requestAnimationFrame(() => { f.style.transition = "opacity .35s"; f.style.opacity = 0; }); }

/* ---------------- per-frame play ---------------- */
function tapRate(t) { const w = TUNE.run.window; while (taps.length && taps[0] < t - w) taps.shift(); return taps.length / w; }
const runPath = (s) => {           // position along the base paths from home
  const L = TUNE.basePath, i = clamp(Math.floor(s / L), 0, 3), f = clamp((s - i * L) / L, 0, 1);
  return { p: BASES[i].clone().lerp(BASES[(i + 1) % 4], f), dir: BASES[(i + 1) % 4].clone().sub(BASES[i]).normalize() };
};
function stepPlay(dt) {
  const P = play, R = TUNE.run, F = TUNE.field; P.t += dt;
  // ball
  if (!P.held && !P.thrown) { placeBall(sampleAt(P.sim, P.t)); }
  // the fielder who gets there goes after it
  if (P.plan && !P.held && !P.outcome) {
    const f = P.plan.f, b = f.body.root, sp = f.of ? F.ofSpeed : F.infSpeed;
    const go = P.t > F.react;
    const to = P.plan.p, d = Math.hypot(to.x - b.position.x, to.z - b.position.z);
    if (go && d > 0.05) {
      const step = Math.min(d, sp * dt); b.position.x += (to.x - b.position.x) / d * step; b.position.z += (to.z - b.position.z) / d * step;
      faceTo(b, to.x, to.z); f.phase += step * 2.6; poseRun(f.body, f.phase, 1); f.body.update(); f.moving = true;
    } else if (go) { faceTo(b, 0, 0); poseCatch(f.body, P.plan.air && P.plan.p.y > 1.4); f.body.update(); }
    if (P.t >= P.plan.t) {
      P.held = true; P.heldAt = P.t;
      if (P.plan.air && !P.foul) { P.caught = true; resolve("flyout"); }
      else if (P.plan.air && P.foul) { P.caught = true; resolve("foulout"); }
    }
  }
  // the 1st baseman covers the bag
  if (P.runner && P.plan && P.plan.f.pos !== "1B") {
    const fb = fielders[0].body.root, to = BASES[1].clone().add(new V3(-0.4, 0, -0.4)), d = fb.position.distanceTo(to);
    if (P.t > 0.4 && d > 0.1) { const st = Math.min(d, 6 * dt); fb.position.addScaledVector(to.clone().sub(fb.position).normalize(), st); faceTo(fb, to.x, to.z); fielders[0].phase += st * 2.6; poseRun(fielders[0].body, fielders[0].phase, 1); fielders[0].body.update(); }
    else if (d <= 0.1) { faceTo(fb, P.plan.p.x, P.plan.p.z); poseCatch(fielders[0].body, false); fielders[0].body.update(); }
  }
  // held: ball in the glove, then the throw
  if (P.held && !P.thrown && !P.outcome) {
    const f = P.plan.f; placeBall(handWorld(f.body, "L"));
    const tr = f.of ? F.transferOf : F.transferIn;
    if (P.t - P.heldAt > tr) {
      const rn = P.runner; let base = 1;
      if (rn) base = rn.s >= TUNE.basePath * rn.target - 0.01 && rn.stopAt != null ? Math.min(3, rn.target + 1) : rn.target;
      if (!rn) base = 2;
      const from = handWorld(f.body, "R"), to = BASES[base % 4].clone().setY(1.2);
      const sp = f.of ? F.throwOf : F.throwIn, dur = Math.max(0.25, from.distanceTo(to) / sp);
      P.thrown = { from, to, t0: P.t, dur, base };
      f.body.pose.handR.set(-0.3, 1.7, 0.4); f.body.update();
    }
  }
  if (P.thrown && !P.outcome) {
    const th = P.thrown, s = clamp((P.t - th.t0) / th.dur, 0, 1);
    const p = th.from.clone().lerp(th.to, s); p.y += Math.sin(s * Math.PI) * th.dur * 1.6; placeBall(p);
    if (s >= 1) {
      const rn = P.runner;
      if (!rn) resolve("dead");
      else if (rn.s >= TUNE.basePath * th.base - 0.05 || rn.target < th.base) resolve("safe");
      else resolve(th.base === 1 ? "thrownout" : "tagout");
    }
  }
  // the runner: tap to sprint
  const rn = P.runner;
  if (rn && !rn.done) {
    if (P.t > rn.startT) {
      if (!rn.started) { rn.started = true; P.running = true; $("run").hidden = false; hint(""); }
      const rate = tapRate(nowS());
      const want = rn.stopAt != null ? 0 : lerp(R.vMin, R.vMax, clamp((rate - R.rateLo) / (R.rateHi - R.rateLo), 0, 1));
      rn.v = want > rn.v ? Math.min(want, rn.v + R.accel * dt) : Math.max(want, rn.v - R.decel * dt);
      const goal = TUNE.basePath * rn.target;
      rn.s = Math.min(goal, rn.s + Math.max(rn.v, rn.stopAt != null ? 0 : 0.6) * dt);
      if (rn.s >= goal - 1e-3) {
        // reached a base: take another only if the ball is nowhere near coming in
        const next = rn.target + 1;
        let go = false;
        if (next <= 4 && !P.thrown && P.plan) {
          const f = P.plan.f, from = P.held ? f.body.root.position : P.plan.p;
          const tr = f.of ? F.transferOf : F.transferIn, sp = f.of ? F.throwOf : F.throwIn;
          const tBall = Math.max(P.t, P.plan.t) + (P.held ? Math.max(0, tr - (P.t - P.heldAt)) : tr) + from.distanceTo(BASES[next % 4]) / sp;
          const tRun = P.t + TUNE.basePath / Math.max(rn.v, 6) + R.turn;
          go = tRun < tBall - (next === 4 ? 1.0 : R.margin) && rn.v > 5;
        }
        if (go) { rn.target = next; banner(next === 2 ? "Take two" : next === 3 ? "Go for three" : "Send him", "Keep tapping", "var(--gold)", 900); }
        else { rn.stopAt = rn.target; rn.done = true; P.running = false; }
      }
      const { p, dir } = runPath(rn.s);
      batter.root.position.copy(p); batter.root.rotation.y = Math.atan2(dir.x, dir.z);
      rn.phase += rn.v * dt * 1.15; poseRun(batter, rn.phase, clamp(rn.v / 7, 0.3, 1)); batter.update();
      $("mph").textContent = (rn.v * 2.237).toFixed(0) + " mph";
      const L = TUNE.basePath, segS = clamp((rn.s - (rn.target - 1) * L) / L, 0, 1);
      $("runBar").firstElementChild.style.width = segS * 100 + "%";
      const eta = P.thrown ? P.thrown.t0 + P.thrown.dur : P.throwEta || 5;
      $("ballBar").firstElementChild.style.width = clamp(P.t / eta, 0, 1) * 100 + "%";
    } else {
      // finish of the swing, then drop the bat
      bat.visible = P.t < rn.startT * 0.7;
    }
  }
  // no fielding to do: once the runner has stopped and the ball is in, the play is over
  if (rn && rn.done && !P.outcome && (P.thrown || P.caught)) { /* waits for the throw */ }
  if (rn && rn.done && !P.outcome && P.held && !P.thrown && P.t - P.heldAt > 1.2) resolve("safe");
  // HR, fouls
  if (!P.outcome) {
    if (P.sim.hr && P.t >= P.sim.hr.t) resolve("hr");
    else if (P.foul && !P.caught && (P.sim.landed ? P.t >= P.sim.landed.t : P.t > 1.2)) resolve("foul");
    else if (P.t > 16) resolve("safe");
  }
}
function resolve(kind) {
  const P = play; if (P.outcome) return; P.outcome = kind; P.running = false;
  const rn = P.runner; setTimeout(() => { $("run").hidden = true; }, 500);
  const bases = rn ? Math.max(1, Math.min(4, rn.stopAt != null ? rn.stopAt : Math.floor(rn.s / TUNE.basePath + 1e-3))) : 0;
  const names = ["", "Single", "Double", "Triple", "Inside the park"];
  switch (kind) {
    case "hr": {
      G.hits++; G.hrs++;
      const d = Math.round(P.sim.hr.at.length() * 1.0 + 6);
      banner("Home run", `${d} m  ·  ${Math.round(P.c.ev * 2.237)} mph`, "var(--gold)", 2600);
      excite.v = 1; audio.play("cheer", 1); audio.play("horn", 0.6); audio.crowd(0.5);
      for (let i = 0; i < 5; i++) setTimeout(firework, 200 + i * 260);
      P.endAt = P.t + 3.6; P.result = 4; break;
    }
    case "foul": banner("Foul ball", "", "var(--warn)", 900); G.strikes = Math.min(2, G.strikes + (G.strikes < 2 ? 1 : 0)); P.endAt = P.t + 1.0; P.result = "foul"; break;
    case "foulout": banner("Caught", "Foul pop out", "var(--bad)", 1200); P.endAt = P.t + 1.6; P.result = "flyout"; audio.play("ohh", 0.4); break;
    case "flyout": banner("Caught", P.plan.f.of ? "Fly out" : "Line out", "var(--bad)", 1200); P.endAt = P.t + 1.6; P.result = "flyout"; audio.play("ohh", 0.5); break;
    case "thrownout": banner("Out", "Thrown out at first", "var(--bad)", 1200); P.endAt = P.t + 1.4; P.result = "groundout"; audio.play("ohh", 0.4); break;
    case "tagout": banner("Out", "Thrown out", "var(--bad)", 1200); P.endAt = P.t + 1.4; P.result = "out"; break;
    case "safe": case "dead": {
      G.hits++; const n = Math.max(1, bases);
      const close = P.thrown && P.thrown.base === 1 && Math.abs((P.thrown.t0 + P.thrown.dur) - P.t) < 0.4;
      banner(n === 4 ? "Inside the park" : names[n], close ? "Safe by a step" : n > 1 ? "Into the gap" : "Safe", "var(--good)", 1400);
      excite.v = n > 1 ? 0.7 : 0.4; audio.play("cheer", 0.35 + n * 0.12);
      P.endAt = P.t + 1.6; P.result = n; break;
    }
  }
}
function finishPlay() {
  const r = play.result; play = null; readout([]); trailOn = false; bat.visible = true;
  if (r === "foul") { hud(); setPhase("between", 0.6); return; }
  if (r === "flyout" || r === "groundout" || r === "out") return endAtBat(r);
  endAtBat(r);
}

/* ---------------- camera director ---------------- */
const CAM_BAT = { pos: new V3(0.2, 2.25, 6.8), look: new V3(-0.35, 1.05, -18) };
const cam = { pos: CAM_BAT.pos.clone(), look: CAM_BAT.look.clone(), mode: "bat" };
function camUpdate(dt, t) {
  let wantPos, wantLook, k = 4;
  if (G.phase === "title" || G.phase === "over") {
    const a = t * 0.07;
    wantPos = new V3(Math.sin(a) * 55, 22 + Math.sin(t * 0.13) * 4, -40 + Math.cos(a) * 75); wantLook = new V3(0, 3, -40); k = 1.5;
  } else if (G.phase === "run" && play) {
    const bp = ball.position, rn = play.runner;
    const focus = rn && rn.started ? bp.clone().lerp(batter.root.position, play.sim.hr ? 0 : 0.45) : bp.clone();
    const far = Math.hypot(focus.x, focus.z);
    const airborne = !play.held && !play.thrown && (play.sim.hr ? true : play.sim.landed ? play.t < play.sim.landed.t : true) && bp.y > 1.5;
    if (play.t < 0.2) { wantPos = CAM_BAT.pos.clone().add(new V3(0, 0.5, 1)); wantLook = bp.clone(); k = 5; }
    else if (airborne || play.sim.hr) {
      // chase the ball from behind and above, as a broadcast does on a fly ball
      const d = new V3(bp.x, 0, bp.z); const dl = Math.max(1, d.length()); d.divideScalar(dl);
      wantPos = new V3(bp.x - d.x * 24, Math.max(7, bp.y * 0.55 + 6), bp.z - d.z * 24 + 4); wantLook = bp.clone(); k = 3.5;
      if (play.sim.hr && play.t > play.sim.hr.t) k = 1.2;
    } else { wantPos = new V3(focus.x * 0.3, 12 + far * 0.2, 18 + focus.z * 0.25); wantLook = focus; k = 2.5; }
  } else { wantPos = CAM_BAT.pos.clone(); wantLook = CAM_BAT.look.clone(); k = G.phase === "between" ? 3 : 8; }
  if (window.__camOverride) { wantPos = new V3().copy(window.__camOverride.pos); wantLook = new V3().copy(window.__camOverride.look); k = 50; if (window.__fov && camera.fov !== window.__fov) { camera.fov = window.__fov; camera.updateProjectionMatrix(); } }
  const a = 1 - Math.exp(-k * dt);
  cam.pos.lerp(wantPos, a); cam.look.lerp(wantLook, Math.min(1, a * 1.6));
  camera.position.copy(cam.pos);
  if (shake > 0) { camera.position.x += rand(-1, 1) * shake * 0.05; camera.position.y += rand(-1, 1) * shake * 0.05; shake = Math.max(0, shake - dt * 1.5); }
  camera.lookAt(cam.look);
}

/* ---------------- 2D overlay: swipe trail and pitch reticle ---------------- */
function project(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * SW, y: (1 - p.y) / 2 * SH, z: p.z }; }
function drawFx(t) {
  const g = fxc; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, SW, SH);
  if (G.phase === "pitch" && pitch) {
    // strike zone and where this pitch will cross, closing in as it arrives
    const z = TUNE.zone, a = project(new V3(-z.x, z.y1, 0)), b = project(new V3(z.x, z.y0, 0));
    g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1.5; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    if (pitch.t > 0) {
      const c = project(pitch.tgt), s = clamp(1 - pitch.t / pitch.T, 0, 1), rr = Math.abs(b.x - a.x) * 0.16;
      g.strokeStyle = `rgba(${getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb")},0.95)`;
      g.lineWidth = 2.5; g.beginPath(); g.arc(c.x, c.y, rr * (1 + s * 3), 0, Math.PI * 2); g.stroke();
      g.fillStyle = "rgba(255,255,255,0.9)"; g.beginPath(); g.arc(c.x, c.y, 3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 1.5; g.beginPath(); g.arc(c.x, c.y, rr, 0, Math.PI * 2); g.stroke();
    }
  }
  while (trail2d.length && trail2d[0].t < t - 0.28) trail2d.shift();
  if (trail2d.length > 1) {
    g.lineCap = "round"; g.lineJoin = "round";
    for (let i = 1; i < trail2d.length; i++) {
      const a = trail2d[i - 1], b = trail2d[i], f = 1 - (t - b.t) / 0.28;
      g.strokeStyle = `rgba(255,255,255,${0.85 * f})`; g.lineWidth = 3 + 9 * f;
      g.shadowColor = "rgba(" + getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb") + ",1)"; g.shadowBlur = 14;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.shadowBlur = 0;
  }
}

/* ---------------- main loop ---------------- */
let last = performance.now(), simT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (slowmo > 0) { slowmo -= dt; timeScale = 0.25; } else timeScale = 1;
  const sdt = dt * timeScale; simT += sdt;
  crowdU.uTime.value = simT; grade.uniforms.uTime.value = simT % 100; excite.v = Math.max(0, excite.v - dt * 0.18); crowdU.uExcite.value = excite.v;
  timer -= sdt;

  switch (G.phase) {
    case "title": case "over":
      fielders.forEach((f) => { poseReady(f.body, simT + f.phase); f.body.update(); });
      if (batter) swingPose(0, 0, 0, Math.sin(simT * 1.6) * 0.01);
      break;
    case "between":
      if (timer <= 0) { resetField(); batter.root.position.copy(BATTER_AT); batter.root.rotation.y = Math.PI / 2; bat.visible = true; setPhase("pre", 0.7); hint(G.batterNo === 1 && G.inning === 1 && G.balls + G.strikes === 0 ? "Swipe across the screen as the ball arrives" : ""); }
      break;
    case "pre":
      fielders.forEach((f) => { if (!f.isPitcher) { poseReady(f.body, simT + f.phase); f.body.update(); } });
      windPose(0); swingPose(0, 0, 0, Math.sin(simT * 2) * 0.012);
      if (timer <= 0) { pitch = pickPitch(); swing = null; setPhase("windup"); G.windT = 0; $("pitchInfo").classList.remove("on"); }
      break;
    case "windup": {
      G.windT += sdt; const W = 1.05, w = G.windT / W;
      windPose(Math.min(1, w)); swingPose(clamp((G.windT - 0.5) / 0.5, 0, 1) * 0.15);
      fielders.forEach((f) => { if (!f.isPitcher) { poseReady(f.body, simT + f.phase); f.body.update(); } });
      if (w >= 0.78) {
        setPhase("pitch"); pitch.t = 0; ball.visible = true; ballShadow.visible = true; trailOn = false; trailPts.length = 0;
        $("pitchName").textContent = pitch.type.name; $("pitchSpeed").textContent = pitch.mph + " mph"; $("pitchInfo").classList.add("on");
      }
      break;
    }
    case "pitch": {
      G.windT += sdt; windPose(Math.min(1, G.windT / 1.05));
      pitch.t += sdt;
      const p = pitchPos(pitch, pitch.t); placeBall(p); ball.rotation.x += sdt * 40;
      if (swing) {
        // swing runs load to contact in 'lead' seconds, then follows through
        const S = TUNE.swing, el = pitch.t - swing.t0;
        const u = el < S.lead ? lerp(0.15, 0.55, el / S.lead) : Math.min(1, 0.55 + (el - S.lead) / S.follow * 0.45);
        const aimY = clamp(pitch.tgt.y - 0.97, -0.35, 0.3), aimX = clamp(-pitch.tgt.x * 0.6, -0.2, 0.2);
        swingPose(u, aimY, aimX);
        if (!swing.done && pitch.t >= swing.tc) {
          swing.done = true; const c = contact();
          if (c) { launch(c); break; }
          else { readout([["Timing", swing.dt < 0 ? "Too early" : "Too late"]]); setTimeout(() => readout([]), 1100); }
        }
      } else swingPose(0.15, 0, 0);
      if (pitch.t >= pitch.T && !pitch.popped) { pitch.popped = true; }
      if (pitch.t >= pitch.T * 1.12) { audio.mitt(); ball.visible = false; ballShadow.visible = false; $("pitchInfo").classList.remove("on"); callPitch(); }
      break;
    }
    case "run":
      if (play) {
        stepPlay(sdt);
        // the swing finishes before the runner takes off
        if (!play.runner || !play.runner.started) { const el = play.t + TUNE.swing.lead; swingPose(Math.min(1, 0.55 + el / TUNE.swing.follow * 0.45)); }
        fielders.forEach((f) => { if (!f.moving && !(play.plan && play.plan.f === f) && f !== fielders[0]) { poseReady(f.body, simT + f.phase); f.body.update(); faceTo(f.body.root, ball.position.x, ball.position.z); } });
        if (play.endAt != null && play.t >= play.endAt) { fielders.forEach((f) => (f.moving = false)); finishPlay(); }
      }
      break;
  }
  if (play && play.t > 0 && G.phase === "run") ball.rotation.x += sdt * 30;
  { const dcam = camera.position.distanceTo(ball.position); ball.scale.setScalar(Math.max(1, dcam / 14)); }
  heroTick();
  updateTrail(); sparks.update(sdt);
  camUpdate(dt, simT);
  drawFx(nowS());
  composer.render();
  if (!window.__ok) { window.__ok = true; $("err").hidden = true; }
  fpsTick(now);
}
let fpsN = 0, fpsT0 = 0; const fpsEl = { v: 0 };
function fpsTick(now) { fpsN++; if (now - fpsT0 > 1000) { fpsEl.v = Math.round(fpsN * 1000 / (now - fpsT0)); fpsN = 0; fpsT0 = now; } }

/* ---------------- screens ---------------- */
$("rivalName").textContent = TUNE.rival.name;
function start() { audio.unlock(); $("title").hidden = true; $("over").hidden = true; resetField(); newGame(); }
$("play").addEventListener("click", start);
$("again").addEventListener("click", start);
addEventListener("resize", resize); resize();
makeBatter(2); resetField(); hud();
requestAnimationFrame(frame);

// test hook for the smoke test and for tuning
window.__bb = { G, TUNE, swingPose, windPose, poseRun, poseReady, poseCatch, fielders, get batter() { return batter; }, setPhase, get play() { return play; }, get pitch() { return pitch; }, fps: fpsEl, camera, cam, start,
  swingNow(power = 0.8, tilt = 20) { if (G.phase !== "pitch" || pitch.swung) return false; pitch.swung = true; swing = { t0: pitch.t, tc: pitch.t + TUNE.swing.lead, power, tilt }; return true; },
  tap };
