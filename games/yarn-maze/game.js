/* Yarn Ball Maze — finderfound.com/play.html
   Tilt the board, roll the yarn ball into the basket before the yarn unravels.
   Three.js for rendering, small custom tilt physics (circle vs grid walls), grid BFS cat AI. */
import * as THREE from "three";
import { LEVELS } from "./levels.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- tuning ---------- */
const WALL_H = 0.55;
const R_MAX = 0.36, R_MIN = 0.11;   // ball radius at full / empty yarn
const GRAV = 12, MAX_TILT = 0.24, DAMP = 0.9, MAX_SPEED = 5, RESTITUTION = 0.35;
const TRAIL_STEP = 0.06, TRAIL_MAX = 5000, TRAIL_W = 0.045;
const YARN_COLOR = 0xff5fa2, SPARE_COLOR = 0x4df2c2;

/* ---------- DOM ---------- */
const stage = $("ymStage");
const overlay = $("ymOverlay");
const fill = $("ymYarnFill"), pctEl = $("ymYarnPct");
const fx = $("ymFx");
const stick = $("ymStick");
const soundBtn = $("ymSound"), restartBtn = $("ymRestart"), tiltBtn = $("ymTilt");
const header = document.querySelector(".site-header");
function setHeaderVar() { document.documentElement.style.setProperty("--ym-hdr", (header ? header.offsetHeight : 0) + "px"); }
setHeaderVar();

/* ---------- renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  showCard("<h2>WebGL is off</h2><p>This game needs WebGL, which your browser or device has turned off. Try another browser.</p>");
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);
renderer.domElement.className = "ym-canvas";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02030a);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x221433, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(-5, 14, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);
const rim = new THREE.DirectionalLight(0xff2fd0, 0.35);
rim.position.set(6, 4, -8);
scene.add(rim);

const board = new THREE.Group();   // everything that tilts
scene.add(board);
let levelGroup = null;

/* ---------- textures ---------- */
const loader = new THREE.TextureLoader();
const texCache = {};
function pixelTex(url) {
  if (!texCache[url]) {
    texCache[url] = new Promise((res, rej) => loader.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      res(t);
    }, undefined, rej));
  }
  return texCache[url];
}
function yarnTexture(base, line) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = base; g.fillRect(0, 0, 256, 128);
  g.lineCap = "round";
  for (let i = 0; i < 80; i++) {
    g.strokeStyle = i % 4 === 0 ? "rgba(255,255,255,0.45)" : (i % 4 === 1 ? "rgba(0,0,0,0.25)" : line);
    g.lineWidth = 2 + (i % 3);
    g.beginPath();
    const y0 = Math.random() * 128, amp = 8 + Math.random() * 34, ph = Math.random() * 6.283;
    const f = (1 + (i % 2)) * Math.PI * 2 / 256;
    for (let x = 0; x <= 256; x += 8) { const y = y0 + Math.sin(x * f + ph) * amp; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}
function floorTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#3b3460"; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)"; g.fillRect(Math.random() * 64, Math.random() * 64, 1, 2); }
  g.strokeStyle = "rgba(77,242,194,0.10)"; g.lineWidth = 1; g.strokeRect(0.5, 0.5, 63, 63);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const yarnTex = yarnTexture("#ff5fa2", "#ff8cc0");
const spareTex = yarnTexture("#2fd3a8", "#7dffe0");

/* ---------- audio (default OFF) ---------- */
let soundOn = false;
const meows = [new Audio("assets/audio/meow1.mp3"), new Audio("assets/audio/meow2.mp3")];
const purr = new Audio("assets/audio/purr.mp3");
const bump = new Audio("assets/audio/collide.mp3");
[...meows, purr, bump].forEach((a) => { a.preload = "none"; });
let lastBump = 0, lastMeow = 0;
function play(a, vol) { if (!soundOn) return; a.volume = vol; a.currentTime = 0; a.play().catch(() => {}); }
function meow() { const now = performance.now(); if (now - lastMeow < 700) return; lastMeow = now; play(meows[(Math.random() * meows.length) | 0], 0.6); }
function bumpSound(strength) { const now = performance.now(); if (now - lastBump < 350) return; lastBump = now; play(bump, clamp(0.15 + strength * 0.1, 0.15, 0.5)); }
function purrFor(ms) { play(purr, 0.35); setTimeout(() => purr.pause(), ms); }
soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  soundBtn.textContent = soundOn ? "\u{1F50A} Sound On" : "\u{1F507} Sound Off";
  soundBtn.setAttribute("aria-pressed", String(soundOn));
  if (!soundOn) purr.pause();
});

/* ---------- level state ---------- */
let L, grid, cols, rows, levelIndex = 0;
let startCell, goalCell, pickupCell;
const ball = { x: 0, z: 0, vx: 0, vz: 0, r: R_MAX, slow: 0, mesh: null };
const tilt = { x: 0, z: 0 };
let yarn = 100, elapsed = 0, state = "loading", distance = 0;
let goalMesh, pickupMesh, pickupTaken = false;
let cats = [];
let trail = [];          // {x, z, cell}
let trailByCell = new Map();
let chewed = new Set();  // cells whose thread a cat already tugged
let trailGeo, trailPos, trailMesh;

const cellX = (c) => c - (cols - 1) / 2;
const cellZ = (r) => r - (rows - 1) / 2;
const toCell = (x, z) => ({ c: Math.round(x + (cols - 1) / 2), r: Math.round(z + (rows - 1) / 2) });
const isWall = (c, r) => r < 0 || r >= rows || c < 0 || c >= cols || grid[r][c] === "#";
const keyOf = (c, r) => r * cols + c;

function bfsField(c0, r0) {
  const d = new Int16Array(cols * rows).fill(-1), prev = new Int32Array(cols * rows).fill(-1);
  const q = [keyOf(c0, r0)]; d[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const k = q[h], c = k % cols, r = (k / cols) | 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (isWall(nc, nr)) continue;
      const nk = keyOf(nc, nr);
      if (d[nk] !== -1) continue;
      d[nk] = d[k] + 1; prev[nk] = k; q.push(nk);
    }
  }
  return { d, prev };
}
function pathFrom(field, c1, r1) {   // path from field origin to (c1,r1), as cell keys
  let k = keyOf(c1, r1); if (field.d[k] === -1) return null;
  const out = [];
  while (k !== -1) { out.push(k); k = field.prev[k]; }
  return out.reverse();
}

async function loadLevel(i) {
  levelIndex = i; L = LEVELS[i];
  grid = L.map; rows = grid.length; cols = grid[0].length;
  if (levelGroup) { board.remove(levelGroup); levelGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  levelGroup = new THREE.Group(); board.add(levelGroup);
  const spawns = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = grid[r][c];
    if (ch === "S") startCell = { c, r };
    else if (ch === "G") goalCell = { c, r };
    else if (ch === "Y") pickupCell = { c, r };
    else if (ch >= "1" && ch <= "9") spawns[+ch - 1] = { c, r };
  }

  // floor
  const ft = floorTexture(); ft.repeat.set(cols, rows);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), new THREE.MeshStandardMaterial({ map: ft, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; levelGroup.add(floor);
  // base slab under the board
  const slab = new THREE.Mesh(new THREE.BoxGeometry(cols + 0.3, 0.3, rows + 0.3), new THREE.MeshStandardMaterial({ color: 0x0b0e22, roughness: 0.8 }));
  slab.position.y = -0.16; slab.receiveShadow = true; levelGroup.add(slab);

  // walls (instanced, glowing tops)
  const wallCells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c] === "#") wallCells.push([c, r]);
  const side = new THREE.MeshStandardMaterial({ color: 0x161b3a, roughness: 0.7 });
  const top = new THREE.MeshStandardMaterial({ color: 0x1d2a4a, emissive: 0x4df2c2, emissiveIntensity: 0.22, roughness: 0.5 });
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, WALL_H, 1), [side, side, top, side, side, side], wallCells.length);
  const m = new THREE.Matrix4();
  wallCells.forEach(([c, r], idx) => { m.makeTranslation(cellX(c), WALL_H / 2, cellZ(r)); walls.setMatrixAt(idx, m); });
  walls.castShadow = true; walls.receiveShadow = true; levelGroup.add(walls);

  // goal basket
  goalMesh = new THREE.Group();
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xb8814a, roughness: 0.9, side: THREE.DoubleSide }));
  basket.position.y = 0.1;
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 28), new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.8 }));
  rimRing.rotation.x = Math.PI / 2; rimRing.position.y = 0.2;
  const cushion = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshStandardMaterial({ color: 0x4df2c2, emissive: 0x4df2c2, emissiveIntensity: 0.8 }));
  cushion.rotation.x = -Math.PI / 2; cushion.position.y = 0.03; cushion.name = "cushion";
  goalMesh.add(basket, rimRing, cushion);
  goalMesh.position.set(cellX(goalCell.c), 0, cellZ(goalCell.r));
  levelGroup.add(goalMesh);

  // spare yarn pickup
  pickupMesh = null;
  if (pickupCell) {
    pickupMesh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), new THREE.MeshStandardMaterial({ map: spareTex, roughness: 0.9, emissive: SPARE_COLOR, emissiveIntensity: 0.15 }));
    pickupMesh.castShadow = true;
    pickupMesh.position.set(cellX(pickupCell.c), 0.25, cellZ(pickupCell.r));
    levelGroup.add(pickupMesh);
  }

  // ball
  ball.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ map: yarnTex, roughness: 0.95 }));
  ball.mesh.castShadow = true;
  levelGroup.add(ball.mesh);

  // thread trail (flat ribbon on the floor)
  trailPos = new Float32Array(TRAIL_MAX * 6 * 3);
  trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setDrawRange(0, 0);
  trailMesh = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: YARN_COLOR, side: THREE.DoubleSide }));
  trailMesh.frustumCulled = false;
  levelGroup.add(trailMesh);

  // cats
  cats = [];
  for (let n = 0; n < L.cats.length; n++) {
    const def = L.cats[n], at = spawns[n] || goalCell;
    const tex = (await pixelTex(def.sheet)).clone();
    tex.needsUpdate = true;
    cats.push(new Cat(def, tex, at));
  }

  // shadow camera covers the board
  const half = Math.max(cols, rows) / 2 + 1;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 40 });
  sun.shadow.camera.updateProjectionMatrix();

  fitCamera();
  resetRun();
}

function resetRun() {
  ball.x = cellX(startCell.c); ball.z = cellZ(startCell.r); ball.vx = ball.vz = 0; ball.slow = 0;
  ball.mesh.quaternion.identity();
  tilt.x = tilt.z = 0; board.rotation.set(0, 0, 0);
  yarn = L.yarn; elapsed = 0; distance = 0;
  trail = []; trailByCell = new Map(); chewed = new Set(); trailGeo.setDrawRange(0, 0);
  pickupTaken = false; if (pickupMesh) pickupMesh.visible = true;
  cats.forEach((c) => c.reset());
  fx.innerHTML = "";
  addTrailPoint(ball.x, ball.z);
  updateBall(0);
  updateHud();
}

/* ---------- trail ---------- */
function addTrailPoint(x, z) {
  const n = trail.length;
  const cell = toCell(x, z), k = keyOf(cell.c, cell.r);
  trail.push({ x, z, k });
  if (!trailByCell.has(k)) trailByCell.set(k, []);
  trailByCell.get(k).push(n);
  if (n === 0 || n > TRAIL_MAX) return;
  const a = trail[n - 1];
  let dx = x - a.x, dz = z - a.z; const len = Math.hypot(dx, dz) || 1;
  const w = TRAIL_W * (0.8 + 0.4 * Math.sin(n * 0.9));
  const px = (-dz / len) * w, pz = (dx / len) * w, y = 0.012;
  const v = [a.x + px, y, a.z + pz, a.x - px, y, a.z - pz, x + px, y, z + pz,
             a.x - px, y, a.z - pz, x - px, y, z - pz, x + px, y, z + pz];
  trailPos.set(v, (n - 1) * 18);
  trailGeo.attributes.position.needsUpdate = true;
  trailGeo.setDrawRange(0, n * 6);
}

/* ---------- cats ---------- */
class Cat {
  constructor(def, tex, spawn) {
    this.def = def; this.spawn = spawn; this.tex = tex;
    tex.repeat.set(0.25, 0.25);
    this.mat = new THREE.SpriteMaterial({ map: tex, color: def.tint || 0xffffff, alphaTest: 0.3 });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.center.set(0.5, 0.1);
    this.sprite.scale.set(1.15, 1.15, 1);
    // soft colored ring under each cat so dark cats stay readable on the dark floor
    this.shadow = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 24), new THREE.MeshBasicMaterial({ color: def.ring || 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    levelGroup.add(this.sprite, this.shadow);
    this.reset();
  }
  reset() {
    this.x = cellX(this.spawn.c); this.z = cellZ(this.spawn.r);
    this.state = "rest"; this.timer = 1.5 + Math.random(); this.anim = Math.random();
    this.path = null; this.retarget = 0; this.wander = null; this.flip = false; this.moving = false;
    this.draw();
  }
  cell() { return toCell(this.x, this.z); }
  pickTarget() {
    const here = this.cell(), field = bfsField(here.c, here.r);
    const bc = toCell(ball.x, ball.z);
    const ballD = field.d[keyOf(bc.c, bc.r)];
    const toBall = { x: ball.x, z: ball.z, field, ball: true };
    if (this.def.behavior === "thread") {
      // nearest loose (old) thread in a cell no cat has tugged yet
      let best = null, bestD = 1e9;
      for (let i = 0; i < trail.length - 25; i += 4) {
        const p = trail[i];
        if (chewed.has(p.k)) continue;
        const d = field.d[p.k];
        if (d >= 0 && d < bestD) { bestD = d; best = p; }
      }
      if (best && bestD < ballD + 3) return { x: best.x, z: best.z, field, thread: true };
      return toBall;
    }
    if (this.def.behavior === "prowl") {
      if (ballD >= 0 && ballD <= 6) return toBall;
      if (!this.wander || (this.wander.c === here.c && this.wander.r === here.r)) {
        const opts = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!isWall(c, r) && field.d[keyOf(c, r)] > 2 && field.d[keyOf(c, r)] < 10) opts.push({ c, r });
        this.wander = opts.length ? opts[(Math.random() * opts.length) | 0] : here;
      }
      return { x: cellX(this.wander.c), z: cellZ(this.wander.r), field };
    }
    return toBall;
  }
  update(dt) {
    this.anim += dt;
    if (state !== "playing") { this.moving = false; this.draw(); return; }
    if (this.state === "pounce") {
      this.timer -= dt;
      if (this.timer <= 0) { this.state = "rest"; this.timer = this.def.rest || 2.5; }
    } else if (this.state === "rest") {
      this.timer -= dt;
      if (this.timer <= 0) { this.state = "hunt"; this.retarget = 0; }
    } else {
      this.retarget -= dt;
      if (this.retarget <= 0) {
        this.retarget = this.def.behavior === "thread" ? 0.8 : 0.3;
        this.target = this.pickTarget();
        const tc = toCell(this.target.x, this.target.z);
        this.path = pathFrom(this.target.field, tc.c, tc.r);
      }
      // live-follow the ball when chasing it
      let tx = this.target ? this.target.x : this.x, tz = this.target ? this.target.z : this.z;
      if (this.target && this.target.ball) { tx = ball.x; tz = ball.z; }
      const here = this.cell(), hk = keyOf(here.c, here.r);
      let wx = tx, wz = tz;
      if (this.path && this.path.length > 1) {
        const i = this.path.indexOf(hk);
        if (i >= 0 && i < this.path.length - 1) { const nk = this.path[i + 1]; wx = cellX(nk % cols); wz = cellZ((nk / cols) | 0); }
        else if (i < 0) { wx = cellX(here.c); wz = cellZ(here.r); this.retarget = 0; }
      }
      const dx = wx - this.x, dz = wz - this.z, d = Math.hypot(dx, dz);
      const step = Math.min(d, this.def.speed * dt);
      this.moving = d > 0.02;
      if (d > 1e-4) { this.x += (dx / d) * step; this.z += (dz / d) * step; }
      if (Math.abs(dx) > 0.03) this.flip = dx < 0;
      this.interact();
    }
    this.draw();
  }
  interact() {
    const dB = Math.hypot(ball.x - this.x, ball.z - this.z);
    if (dB < ball.r + 0.3) {         // swat the ball
      yarn -= L.swatCost;
      const nx = (ball.x - this.x) / (dB || 1), nz = (ball.z - this.z) / (dB || 1);
      ball.vx += nx * 2.4 + (Math.random() - 0.5); ball.vz += nz * 2.4 + (Math.random() - 0.5);
      ball.slow = 0.5;
      this.pounceThen("swatted the yarn! \u2212" + L.swatCost);
      return;
    }
    const here = this.cell(), hk = keyOf(here.c, here.r);
    if (this.def.behavior === "ball" || chewed.has(hk)) return;
    const idx = trailByCell.get(hk);
    if (!idx) return;
    for (let j = idx.length - 1; j >= 0; j--) {
      const i = idx[j];
      if (i > trail.length - 20) continue;   // only loose thread well behind the ball
      const p = trail[i];
      if (Math.hypot(p.x - this.x, p.z - this.z) < 0.25) {
        yarn -= L.tugCost;
        chewed.add(hk);
        const back = trail[Math.max(0, trail.length - 15)];
        const bx = back.x - ball.x, bz = back.z - ball.z, bl = Math.hypot(bx, bz) || 1;
        ball.vx += (bx / bl) * 1.6; ball.vz += (bz / bl) * 1.6; ball.slow = 0.6;
        this.pounceThen("tugged the thread! \u2212" + L.tugCost);
        return;
      }
    }
  }
  pounceThen(text) {
    this.state = "pounce"; this.timer = 0.6; this.anim = 0; this.path = null;
    floatText(this.def.name + " " + text, this.x, this.z);
    meow();
    updateHud(true);
  }
  draw() {
    let row = 1, fps = 4;               // idle
    if (this.state === "pounce") { row = 2; fps = 7; }
    else if (this.state === "hunt" && this.moving) { row = 0; fps = 8; }
    const f = Math.floor(this.anim * fps) % 4;
    this.tex.repeat.x = this.flip ? -0.25 : 0.25;
    this.tex.offset.x = this.flip ? (f + 1) * 0.25 : f * 0.25;
    this.tex.offset.y = 1 - (row + 1) * 0.25;
    this.sprite.position.set(this.x, 0, this.z);
    this.shadow.position.set(this.x, 0.011, this.z);
  }
}

/* ---------- floating text ---------- */
const tmpV = new THREE.Vector3();
function floatText(text, x, z) {
  const el = document.createElement("div");
  el.className = "ym-float"; el.textContent = text;
  el._wx = x; el._wz = z; el._t = 0;
  fx.appendChild(el);
}
function updateFloats(dt) {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const el of [...fx.children]) {
    el._t += dt;
    if (el._t > 1.4) { el.remove(); continue; }
    tmpV.set(el._wx, 0.9 + el._t * 0.5, el._wz);
    board.localToWorld(tmpV); tmpV.project(camera);
    el.style.transform = "translate(" + ((tmpV.x * 0.5 + 0.5) * w) + "px," + ((-tmpV.y * 0.5 + 0.5) * h) + "px) translate(-50%,-50%)";
    el.style.opacity = String(1 - Math.max(0, el._t - 0.9) / 0.5);
  }
}

/* ---------- input ---------- */
const keys = new Set();
const drag = { on: false, id: null, ox: 0, oy: 0, x: 0, z: 0 };
const hover = { x: 0, z: 0 };
const orient = { on: false, base: null, x: 0, z: 0 };
let autopilot = false;
const KEYMAP = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" };
window.addEventListener("keydown", (e) => {
  if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
  if (e.code === "Enter" || e.code === "Space") { if (state === "intro" || state === "paused") { startPlay(); e.preventDefault(); } else if (state === "won" || state === "lost") { restart(); e.preventDefault(); } }
  if (e.code === "KeyR" && state !== "intro") restart();
  if (e.code === "KeyM") soundBtn.click();
});
window.addEventListener("keyup", (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
window.addEventListener("blur", () => keys.clear());

const canvas = renderer.domElement;
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  drag.on = true; drag.id = e.pointerId; drag.ox = e.clientX; drag.oy = e.clientY; drag.x = drag.z = 0;
  canvas.setPointerCapture(e.pointerId);
  const r = stage.getBoundingClientRect();
  stick.style.left = (e.clientX - r.left) + "px"; stick.style.top = (e.clientY - r.top) + "px";
  stick.classList.add("on"); stick.firstElementChild.style.transform = "translate(-50%,-50%)";
});
canvas.addEventListener("pointermove", (e) => {
  if (drag.on && e.pointerId === drag.id) {
    const R = 60;
    let dx = e.clientX - drag.ox, dy = e.clientY - drag.oy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    drag.x = dx / R; drag.z = dy / R;
    stick.firstElementChild.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
  } else if (e.pointerType === "mouse") {
    const r = stage.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width - 0.5) * 2, ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
    const dz = (v) => Math.abs(v) < 0.08 ? 0 : clamp((v - Math.sign(v) * 0.08) / 0.55, -1, 1);
    hover.x = dz(nx); hover.z = dz(ny);
  }
});
function endDrag(e) { if (e.pointerId !== drag.id) return; drag.on = false; drag.x = drag.z = 0; stick.classList.remove("on"); }
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hover.x = hover.z = 0; });

function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  let x, z;
  if (ang === 90) { x = e.beta; z = -e.gamma; }
  else if (ang === -90 || ang === 270) { x = -e.beta; z = e.gamma; }
  else if (ang === 180) { x = -e.gamma; z = -e.beta; }
  else { x = e.gamma; z = e.beta; }
  if (!orient.base) orient.base = { x, z };
  orient.on = true;
  orient.x = clamp((x - orient.base.x) / 16, -1, 1);
  orient.z = clamp((z - orient.base.z) / 16, -1, 1);
}
let orientListening = false;
async function enableTilt() {
  try {
    const DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === "function") {
      const res = await DOE.requestPermission();
      if (res !== "granted") { floatTextCenter("Tilt not allowed \u2014 drag to steer instead"); return false; }
    }
    orient.base = null;   // (re)calibrate: the way you hold it now = flat
    if (!orientListening) { window.addEventListener("deviceorientation", onOrient); orientListening = true; }
    tiltBtn.textContent = "\u{1F4F1} Recalibrate";
    return true;
  } catch (err) { floatTextCenter("Tilt unavailable \u2014 drag to steer instead"); return false; }
}
function floatTextCenter(t) { const el = document.createElement("div"); el.className = "ym-toast"; el.textContent = t; stage.appendChild(el); setTimeout(() => el.remove(), 2600); }
const isTouch = ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
if (isTouch && "DeviceOrientationEvent" in window) { tiltBtn.hidden = false; tiltBtn.addEventListener("click", enableTilt); }

function currentInput() {
  if (autopilot) return autoInput();
  if (keys.size) return { x: (keys.has("r") ? 1 : 0) - (keys.has("l") ? 1 : 0), z: (keys.has("d") ? 1 : 0) - (keys.has("u") ? 1 : 0) };
  if (drag.on) return { x: drag.x, z: drag.z };
  if (orient.on) return { x: orient.x, z: orient.z };
  return hover;
}
// test/demo helper: steer along the BFS path to the goal
function autoInput() {
  const bc = toCell(ball.x, ball.z);
  const field = bfsField(goalCell.c, goalCell.r);
  let k = keyOf(bc.c, bc.r), next = k, best = field.d[k];
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nk = keyOf(bc.c + dc, bc.r + dr);
    if (!isWall(bc.c + dc, bc.r + dr) && field.d[nk] >= 0 && field.d[nk] < best) { best = field.d[nk]; next = nk; }
  }
  const wx = cellX(next % cols), wz = cellZ((next / cols) | 0);
  let dx = wx - ball.x, dz = wz - ball.z;
  // stay centered on the cross axis so we turn cleanly
  const ax = Math.abs(dx) > Math.abs(dz);
  const ox = cellX(bc.c) - ball.x, oz = cellZ(bc.r) - ball.z;
  if (ax) dz = oz * 3; else dx = ox * 3;
  const dl = Math.hypot(dx, dz) || 1, sp = 2.2;
  return { x: clamp(((dx / dl) * sp - ball.vx) * 0.9, -1, 1), z: clamp(((dz / dl) * sp - ball.vz) * 0.9, -1, 1) };
}

/* ---------- physics ---------- */
function physics(dt) {
  const inp = currentInput();
  const k = Math.min(1, dt * 9);
  tilt.x += (clamp(inp.x, -1, 1) * MAX_TILT - tilt.x) * k;
  tilt.z += (clamp(inp.z, -1, 1) * MAX_TILT - tilt.z) * k;
  board.rotation.x = tilt.z * 0.6;     // visual tilt (slightly exaggerated feel, toned down for readability)
  board.rotation.z = -tilt.x * 0.6;
  if (state !== "playing") return;
  ball.vx += GRAV * Math.sin(tilt.x) * dt;
  ball.vz += GRAV * Math.sin(tilt.z) * dt;
  const damp = Math.exp(-(DAMP + (ball.slow > 0 ? 3 : 0)) * dt);
  ball.vx *= damp; ball.vz *= damp;
  ball.slow = Math.max(0, ball.slow - dt);
  let sp = Math.hypot(ball.vx, ball.vz);
  if (sp > MAX_SPEED) { ball.vx *= MAX_SPEED / sp; ball.vz *= MAX_SPEED / sp; sp = MAX_SPEED; }
  const steps = Math.max(1, Math.ceil((sp * dt) / 0.04));
  const ox = ball.x, oz = ball.z;
  for (let s = 0; s < steps; s++) {
    ball.x += (ball.vx * dt) / steps; ball.z += (ball.vz * dt) / steps;
    collide();
  }
  const moved = Math.hypot(ball.x - ox, ball.z - oz);
  distance += moved;
  // roll the mesh
  if (moved > 1e-5) {
    const ax = new THREE.Vector3(ball.z - oz, 0, -(ball.x - ox)).normalize();
    ball.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, moved / ball.r));
  }
  const last = trail[trail.length - 1];
  if (Math.hypot(ball.x - last.x, ball.z - last.z) > TRAIL_STEP) addTrailPoint(ball.x, ball.z);
  // the yarn is the timer: time always unwinds it, rolling unwinds it a bit faster
  yarn -= (L.drainPerSec * dt + L.drainPerUnit * moved);
}
function collide() {
  const c0 = Math.round(ball.x + (cols - 1) / 2), r0 = Math.round(ball.z + (rows - 1) / 2);
  const rad = ball.r;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const c = c0 + dc, r = r0 + dr;
    if (!isWall(c, r)) continue;
    const cx = cellX(c), cz = cellZ(r);
    const qx = clamp(ball.x, cx - 0.5, cx + 0.5), qz = clamp(ball.z, cz - 0.5, cz + 0.5);
    let dx = ball.x - qx, dz = ball.z - qz; let d = Math.hypot(dx, dz);
    if (d >= rad) continue;
    if (d < 1e-6) { dx = ball.x - cx; dz = ball.z - cz; d = Math.hypot(dx, dz) || 1; ball.x = cx + (dx / d) * (0.5 + rad); ball.z = cz + (dz / d) * (0.5 + rad); continue; }
    const nx = dx / d, nz = dz / d;
    ball.x += nx * (rad - d); ball.z += nz * (rad - d);
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn < 0) {
      ball.vx -= (1 + RESTITUTION) * vn * nx; ball.vz -= (1 + RESTITUTION) * vn * nz;
      if (-vn > 1.6) bumpSound(-vn);
    }
  }
}

function updateBall(t) {
  const f = clamp(yarn / L.yarn, 0, 1);
  ball.r = R_MIN + (R_MAX - R_MIN) * f;
  ball.mesh.scale.setScalar(ball.r);
  ball.mesh.position.set(ball.x, ball.r, ball.z);
}

let lastPct = -1;
function updateHud(flash) {
  const pct = Math.max(0, Math.round((yarn / L.yarn) * 100));
  if (pct !== lastPct) { fill.style.width = pct + "%"; pctEl.textContent = pct + "%"; lastPct = pct; fill.classList.toggle("low", pct <= 25); }
  if (flash) { fill.classList.remove("hit"); void fill.offsetWidth; fill.classList.add("hit"); }
}

/* ---------- game flow ---------- */
function showCard(html) { overlay.innerHTML = "<div class=\"ym-card\">" + html + "</div>"; overlay.hidden = false; }
function hideCard() { overlay.hidden = true; }
function introCard() {
  const tilt = isTouch && "DeviceOrientationEvent" in window;
  showCard(
    "<h2>Yarn Ball <span class=\"ff-accent\">Maze</span></h2>" +
    "<p class=\"ym-sub\">" + L.name + "</p>" +
    "<ul class=\"ym-how\">" +
    "<li>\u{1F9F6} Roll the yarn ball into the <b>basket</b> before it unravels.</li>" +
    "<li>\u23F3 The yarn <b>is</b> the timer. It unwinds as time passes, and a bit faster when you roll fast.</li>" +
    "<li>\u{1F408} The cats chase the ball and the loose thread. A swat or a tug costs yarn.</li>" +
    "<li>\u2728 Grab the spare skein for extra yarn.</li>" +
    "<li>\u{1F3AE} " + (isTouch ? "Tilt your phone, or drag anywhere on the board to steer." : "Arrow keys / WASD, or move your mouse over the board, to tilt it.") + "</li>" +
    "</ul>" +
    "<div class=\"ym-actions\">" +
    (tilt ? "<button class=\"ff-btn ff-primary\" data-act=\"tilt\">start with phone tilt</button><button class=\"ff-btn\" data-act=\"start\">start (drag to steer)</button>"
          : "<button class=\"ff-btn ff-primary\" data-act=\"start\">start \u25B6</button>") +
    "</div>");
}
overlay.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "tilt") { await enableTilt(); startPlay(); }
  else if (act === "start" || act === "resume") startPlay();
  else if (act === "again") restart();
  else if (act === "next") { await loadLevel(levelIndex + 1); state = "intro"; introCard(); }
});
function startPlay() { hideCard(); state = "playing"; }
function restart() { resetRun(); hideCard(); state = "playing"; }
restartBtn.addEventListener("click", () => { if (state === "loading") return; restart(); restartBtn.blur(); });
function win() {
  state = "won";
  const pct = Math.max(0, Math.round((yarn / L.yarn) * 100));
  const bestKey = "ffYarnBest:" + L.id;
  const prev = parseFloat(localStorage.getItem(bestKey) || "0");
  const isBest = pct > prev;
  if (isBest) { try { localStorage.setItem(bestKey, String(pct)); } catch (e) {} }
  purrFor(2500);
  const hasNext = levelIndex + 1 < LEVELS.length;
  showCard("<h2>In the <span class=\"ff-accent\">basket!</span></h2>" +
    "<p class=\"ym-big\">" + pct + "% yarn left</p>" +
    "<p class=\"ym-sub\">" + elapsed.toFixed(1) + "s \u00b7 " + (isBest ? "new best!" : "best: " + Math.round(prev) + "%") + "</p>" +
    "<div class=\"ym-actions\">" + (hasNext ? "<button class=\"ff-btn ff-primary\" data-act=\"next\">next level \u2192</button>" : "") +
    "<button class=\"ff-btn" + (hasNext ? "" : " ff-primary") + "\" data-act=\"again\">play again</button></div>");
}
function lose() {
  state = "lost";
  meow();
  showCard("<h2>Unraveled!</h2>" +
    "<p class=\"ym-sub\">The yarn ran out after " + elapsed.toFixed(1) + "s. The cats are delighted.</p>" +
    "<p class=\"ym-tip\">Tip: steady tilts beat full tilts, and the spare skein buys you time.</p>" +
    "<div class=\"ym-actions\"><button class=\"ff-btn ff-primary\" data-act=\"again\">try again</button></div>");
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "playing") {
    state = "paused";
    showCard("<h2>Paused</h2><div class=\"ym-actions\"><button class=\"ff-btn ff-primary\" data-act=\"resume\">resume</button></div>");
  }
});

/* ---------- camera fit ---------- */
function fitCamera() {
  setHeaderVar();
  const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const portrait = w < h;
  const elev = (portrait ? 72 : 60) * Math.PI / 180;
  const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
  const target = new THREE.Vector3(0, 0, portrait ? 0.3 : 0.6);
  const hx = cols / 2 + 0.4, hz = rows / 2 + 0.4;
  const corners = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, WALL_H]) corners.push(new THREE.Vector3(sx * hx, y, sz * hz));
  const topPad = 0.78, sidePad = 0.94;   // keep room for the HUD at the top
  let lo = 3, hi = 120;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(dir, mid); camera.lookAt(target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const ok = corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) < sidePad && p.y < topPad && p.y > -0.96; });
    if (ok) hi = mid; else lo = mid;
  }
  camera.position.copy(target).addScaledVector(dir, hi); camera.lookAt(target); camera.updateProjectionMatrix();
}
window.addEventListener("resize", () => { if (L) fitCamera(); });

/* ---------- main loop ---------- */
let lastT = performance.now(), frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (now - lastT) / 1000); lastT = now;
  frames++;
  if (!L || state === "loading") return;
  physics(dt);
  if (state === "playing") {
    elapsed += dt;
    // spare yarn
    if (pickupMesh && !pickupTaken && Math.hypot(ball.x - pickupMesh.position.x, ball.z - pickupMesh.position.z) < ball.r + 0.2) {
      pickupTaken = true; pickupMesh.visible = false;
      yarn = Math.min(L.yarn, yarn + L.pickup);
      floatText("+ spare yarn!", pickupMesh.position.x, pickupMesh.position.z);
      purrFor(1200);
    }
    if (Math.hypot(ball.x - goalMesh.position.x, ball.z - goalMesh.position.z) < 0.38) { updateBall(); updateHud(); win(); }
    else if (yarn <= 0) { yarn = 0; updateBall(); updateHud(); lose(); }
  }
  cats.forEach((c) => c.update(dt));
  if (pickupMesh) { pickupMesh.position.y = 0.25 + Math.sin(now / 300) * 0.05; pickupMesh.rotation.y += dt * 1.5; }
  const cush = goalMesh.getObjectByName("cushion"); cush.material.emissiveIntensity = 0.55 + Math.sin(now / 250) * 0.3;
  updateBall();
  updateHud();
  updateFloats(dt);
  renderer.render(scene, camera);
}

/* ---------- boot ---------- */
loadLevel(0).then(() => {
  state = "intro"; introCard();
  window.__ymReady = true;
}).catch((err) => {
  console.error(err);
  showCard("<h2>Couldn't load the game</h2><p>Refresh to try again.</p>");
});
requestAnimationFrame(frame);

// Small hook for automated tests / demos (read-only state plus autopilot).
window.__yarnMaze = {
  get state() { return { state, yarn: +yarn.toFixed(2), radius: +ball.r.toFixed(3), x: +ball.x.toFixed(3), z: +ball.z.toFixed(3), trail: trail.length, elapsed: +elapsed.toFixed(2), frames, cats: cats.map((c) => ({ name: c.def.name, state: c.state, x: +c.x.toFixed(2), z: +c.z.toFixed(2) })), pickupTaken }; },
  autopilot(on) { autopilot = !!on; },
  setYarn(v) { yarn = v; }
};
