import * as THREE from "/vendor/three.module.min.js";

const PALETTE = [
  { id: "grass", label: "Grass", color: "#5da954" },
  { id: "path", label: "Path", color: "#d9c298" },
  { id: "water", label: "Water", color: "#3b82f6" },
  { id: "bridge", label: "Bridge", color: "#a16207" },
  { id: "tree", label: "Tree", color: "#166534" },
  { id: "rock", label: "Rock", color: "#64748b" },
  { id: "wall", label: "Wall", color: "#334155" },
  { id: "hazard", label: "Hazard", color: "#dc2626" },
  { id: "coin", label: "Coin", color: "#facc15" },
  { id: "enemy", label: "Enemy", color: "#f97316" },
  { id: "start", label: "Start", color: "#14b8a6" },
  { id: "goal", label: "Goal", color: "#2563eb" },
  { id: "raise", label: "Raise +1", color: "#0f172a" },
  { id: "lower", label: "Lower -1", color: "#94a3b8" },
];

const THEMES = {
  forest: {
    skyDay: 0xebe8e0,
    skyNight: 0x0f172a,
    grass: 0x64ad58,
    grassAlt: 0x5aa04f,
    path: 0xdcc69c,
    water: 0x3b82f6,
    tree: 0x1d6f3d,
    treeAlt: 0x15572f,
    rock: 0x64748b,
  },
  desert: {
    skyDay: 0xf4eadb,
    skyNight: 0x161426,
    grass: 0xe2be84,
    grassAlt: 0xd8b173,
    path: 0xc59a5d,
    water: 0x0ea5e9,
    tree: 0x4d7c0f,
    treeAlt: 0x3f6212,
    rock: 0x9a6b49,
  },
  snow: {
    skyDay: 0xe7eef5,
    skyNight: 0x0c162b,
    grass: 0xe2e8f0,
    grassAlt: 0xd8e1ec,
    path: 0xc4d0df,
    water: 0x38bdf8,
    tree: 0x1e4738,
    treeAlt: 0x16382b,
    rock: 0x74859a,
  },
};

const WALKABLE = new Set(["grass", "path", "bridge", "coin", "enemy", "start", "goal", "hazard"]);

// Lightweight Web Audio synth SFX (dry, subtle, zero external files)
class SoundEngine {
  constructor() { this.ctx = null; }
  ensure() {
    if (!this.ctx && typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }
  play(freq, dur = 0.08, type = "sine", gainVal = 0.08) {
    try {
      this.ensure();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(gainVal, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch {}
  }
  coin() { this.play(880, 0.09, "triangle", 0.1); setTimeout(() => this.play(1320, 0.12, "triangle", 0.09), 55); }
  hit() { this.play(160, 0.16, "sawtooth", 0.09); }
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.play(f, 0.18, "triangle", 0.1), i * 75)); }
  click() { this.play(620, 0.04, "sine", 0.05); }
}

const sfx = new SoundEngine();

// App state
const state = {
  level: null,
  examples: [],
  legend: [],
  brush: "bridge",
  mode: "2d", // "2d" | "3d" | "play"
  undoStack: [],
  redoStack: [],
  simResult: null,
  prevSimResult: null,
  simMarkdown: "",
  simPlaybackTime: 0,
  simPlaying: false,
  riseProgress: 1,
  focusRing: null,
  focusTimer: 0,
};

// DOM references
const el = {
  levelName: document.getElementById("level-name"),
  examplePill: document.getElementById("example-pill"),
  exampleSelect: document.getElementById("example-select"),
  btn2d: document.getElementById("btn-mode-2d"),
  btn3d: document.getElementById("btn-mode-3d"),
  btnPlay: document.getElementById("btn-play"),
  btnExportHtml: document.getElementById("btn-export-html"),
  paletteGrid: document.getElementById("palette-grid"),
  btnUndo: document.getElementById("btn-undo"),
  btnRedo: document.getElementById("btn-redo"),
  inputJson: document.getElementById("input-json"),
  inputPng: document.getElementById("input-png"),
  btnSaveJson: document.getElementById("btn-save-json"),
  btnLegend: document.getElementById("btn-legend"),
  legendBox: document.getElementById("legend-box"),
  themePills: document.getElementById("theme-pills"),
  weatherPills: document.getElementById("weather-pills"),
  timeSlider: document.getElementById("time-slider"),
  timeLabel: document.getElementById("time-label"),
  stage2d: document.getElementById("stage-2d"),
  stage3d: document.getElementById("stage-3d"),
  canvas2d: document.getElementById("canvas-2d"),
  threeMount: document.getElementById("three-mount"),
  playHud: document.getElementById("play-hud"),
  hudLives: document.getElementById("hud-lives"),
  hudCoins: document.getElementById("hud-coins"),
  hudTime: document.getElementById("hud-time"),
  btnRestartPlay: document.getElementById("btn-restart-play"),
  playBanner: document.getElementById("play-banner"),
  playBannerTitle: document.getElementById("play-banner-title"),
  playBannerBody: document.getElementById("play-banner-body"),
  btnBannerRetry: document.getElementById("btn-banner-retry"),
  stage3dHint: document.getElementById("stage-3d-hint"),
  btnRunBots: document.getElementById("btn-run-bots"),
  btnClearHeat: document.getElementById("btn-clear-heat"),
  deltaBadge: document.getElementById("delta-badge"),
  statRate: document.getElementById("stat-rate"),
  statMedian: document.getElementById("stat-median"),
  statFail: document.getElementById("stat-fail"),
  statCoins: document.getElementById("stat-coins"),
  troubleList: document.getElementById("trouble-list"),
  btnCopyMd: document.getElementById("btn-copy-md"),
  toast: document.getElementById("toast"),
};

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add("hidden"), 2400);
}

function pushUndo() {
  state.undoStack.push(structuredClone(state.level));
  if (state.undoStack.length > 40) state.undoStack.shift();
  state.redoStack.length = 0;
}

function canStep(fx, fy, tx, ty) {
  const L = state.level;
  if (tx < 0 || ty < 0 || tx >= L.width || ty >= L.height) return false;
  if (!WALKABLE.has(L.tiles[ty][tx])) return false;
  return Math.abs((L.heights[ty][tx] || 0) - (L.heights[fy][fx] || 0)) <= 1;
}

function applyBrushAt(x, y, recordUndo = false) {
  const L = state.level;
  if (x < 0 || y < 0 || x >= L.width || y >= L.height) return false;
  if (recordUndo) pushUndo();

  if (state.brush === "raise") {
    if (L.tiles[y][x] === "water") return false;
    L.heights[y][x] = Math.min(2, (L.heights[y][x] || 0) + 1);
  } else if (state.brush === "lower") {
    L.heights[y][x] = Math.max(0, (L.heights[y][x] || 0) - 1);
  } else {
    if (state.brush === "start" || state.brush === "goal") {
      for (let ry = 0; ry < L.height; ry++) {
        for (let rx = 0; rx < L.width; rx++) {
          if (L.tiles[ry][rx] === state.brush) L.tiles[ry][rx] = "path";
        }
      }
    }
    if (L.tiles[y][x] === state.brush) return false;
    L.tiles[y][x] = state.brush;
    if (state.brush === "water") L.heights[y][x] = 0;
  }
  draw2D();
  if (threeCtx) rebuildDiorama(false);
  return true;
}

// ============================================================
// 2D PAINT CANVAS
// ============================================================
const ctx2d = el.canvas2d.getContext("2d");
const TILE_COLORS = Object.fromEntries(PALETTE.map((p) => [p.id, p.color]));
let tilePx = 32;
let hoverCell = null;
let painting2d = false;

function resize2D() {
  if (!state.level) return;
  const wrap = el.stage2d.getBoundingClientRect();
  const maxW = Math.max(320, wrap.width - 72);
  const maxH = Math.max(240, wrap.height - 96);
  tilePx = Math.max(18, Math.min(40, Math.floor(Math.min(maxW / state.level.width, maxH / state.level.height))));
  el.canvas2d.width = state.level.width * tilePx;
  el.canvas2d.height = state.level.height * tilePx;
  draw2D();
}

function draw2D() {
  if (!state.level) return;
  const L = state.level;
  const s = tilePx;
  ctx2d.clearRect(0, 0, el.canvas2d.width, el.canvas2d.height);

  for (let y = 0; y < L.height; y++) {
    for (let x = 0; x < L.width; x++) {
      const tile = L.tiles[y][x];
      const elev = L.heights[y][x] || 0;
      const px = x * s;
      const py = y * s;

      // Base fill
      ctx2d.fillStyle = tile === "water" ? "#3b82f6" : tile === "path" ? "#dfc89f" : tile === "bridge" ? "#a16207" : "#67b25b";
      ctx2d.fillRect(px, py, s, s);

      // Elevation tint
      if (elev > 0 && tile !== "water") {
        ctx2d.fillStyle = elev === 2 ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.11)";
        ctx2d.fillRect(px, py, s, s);
      }

      // Tile details
      if (tile === "water") {
        ctx2d.fillStyle = "rgba(255,255,255,0.24)";
        ctx2d.fillRect(px + s * 0.2, py + s * 0.42, s * 0.4, 2);
      } else if (tile === "bridge") {
        ctx2d.fillStyle = "#78350f";
        for (let b = 0; b < 3; b++) ctx2d.fillRect(px + 2, py + 4 + b * (s / 3.2), s - 4, 2);
      } else if (tile === "tree") {
        ctx2d.fillStyle = "#166534";
        ctx2d.beginPath();
        ctx2d.arc(px + s / 2, py + s / 2, s * 0.34, 0, Math.PI * 2);
        ctx2d.fill();
      } else if (tile === "rock") {
        ctx2d.fillStyle = "#64748b";
        ctx2d.beginPath();
        ctx2d.arc(px + s / 2, py + s / 2, s * 0.28, 0, Math.PI * 2);
        ctx2d.fill();
      } else if (tile === "wall") {
        ctx2d.fillStyle = "#334155";
        ctx2d.fillRect(px + 3, py + 3, s - 6, s - 6);
      } else if (tile === "hazard") {
        ctx2d.fillStyle = "#dc2626";
        ctx2d.beginPath();
        ctx2d.moveTo(px + s / 2, py + 5);
        ctx2d.lineTo(px + s - 5, py + s - 5);
        ctx2d.lineTo(px + 5, py + s - 5);
        ctx2d.closePath();
        ctx2d.fill();
      } else if (tile === "coin") {
        ctx2d.fillStyle = "#facc15";
        ctx2d.beginPath();
        ctx2d.arc(px + s / 2, py + s / 2, s * 0.26, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.strokeStyle = "#b45309";
        ctx2d.lineWidth = 1.5;
        ctx2d.stroke();
      } else if (tile === "enemy") {
        ctx2d.fillStyle = "#f97316";
        ctx2d.beginPath();
        ctx2d.moveTo(px + s / 2, py + 4);
        ctx2d.lineTo(px + s - 4, py + s / 2);
        ctx2d.lineTo(px + s / 2, py + s - 4);
        ctx2d.lineTo(px + 4, py + s / 2);
        ctx2d.closePath();
        ctx2d.fill();
      } else if (tile === "start" || tile === "goal") {
        ctx2d.fillStyle = tile === "start" ? "#14b8a6" : "#2563eb";
        ctx2d.fillRect(px + 4, py + 4, s - 8, s - 8);
        ctx2d.fillStyle = "#fff";
        ctx2d.font = "700 " + Math.max(10, Math.floor(s * 0.42)) + "px Inter, sans-serif";
        ctx2d.textAlign = "center";
        ctx2d.textBaseline = "middle";
        ctx2d.fillText(tile === "start" ? "S" : "G", px + s / 2, py + s / 2 + 1);
      }

      // Heatmap overlay in 2D if simulation ran
      if (state.simResult && state.simResult.heatmap.maxTrouble > 0) {
        const sc = state.simResult.heatmap.troubleScore[y]?.[x] || 0;
        if (sc > 0) {
          const alpha = Math.min(0.75, 0.25 + (sc / state.simResult.heatmap.maxTrouble) * 0.55);
          ctx2d.fillStyle = "rgba(220, 38, 38, " + alpha.toFixed(2) + ")";
          ctx2d.fillRect(px, py, s, s);
        }
      }

      // Subtle grid line
      ctx2d.strokeStyle = "rgba(15, 23, 42, 0.08)";
      ctx2d.lineWidth = 1;
      ctx2d.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);

      if (elev > 0 && tile !== "water") {
        ctx2d.fillStyle = "rgba(15,23,42,0.55)";
        ctx2d.font = "700 9px Inter, sans-serif";
        ctx2d.textAlign = "right";
        ctx2d.textBaseline = "top";
        ctx2d.fillText("+" + elev, px + s - 3, py + 2);
      }
    }
  }

  if (hoverCell) {
    ctx2d.strokeStyle = "#2563eb";
    ctx2d.lineWidth = 2.5;
    ctx2d.strokeRect(hoverCell.x * s + 1.5, hoverCell.y * s + 1.5, s - 3, s - 3);
  }
}

function cellFromPointer2D(evt) {
  const rect = el.canvas2d.getBoundingClientRect();
  const x = Math.floor((evt.clientX - rect.left) / tilePx);
  const y = Math.floor((evt.clientY - rect.top) / tilePx);
  if (!state.level || x < 0 || y < 0 || x >= state.level.width || y >= state.level.height) return null;
  return { x, y };
}

el.canvas2d.addEventListener("pointerdown", (e) => {
  const c = cellFromPointer2D(e);
  if (!c) return;
  painting2d = true;
  pushUndo();
  if (applyBrushAt(c.x, c.y, false)) sfx.click();
});
el.canvas2d.addEventListener("pointermove", (e) => {
  const c = cellFromPointer2D(e);
  hoverCell = c;
  if (painting2d && c) applyBrushAt(c.x, c.y, false);
  draw2D();
});
window.addEventListener("pointerup", () => { painting2d = false; });

// ============================================================
// 3D THREE.JS DIORAMA ENGINE
// ============================================================
let threeCtx = null;

const playState = {
  px: 2, py: 3,
  targetX: null, targetY: null,
  lives: 3, coins: 0, totalCoins: 0,
  elapsed: 0, invuln: 0, done: false,
  keys: new Set(),
};

function initThree() {
  if (threeCtx) return;
  const mount = el.threeMount;
  const w = mount.clientWidth || 960;
  const h = mount.clientHeight || 600;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 180);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.innerHTML = "";
  mount.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xfffbeb, 0x94a3b8, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff7ed, 1.5);
  sun.position.set(16, 26, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  scene.add(sun);

  const nightGlow = new THREE.PointLight(0x60a5fa, 0, 28);
  nightGlow.position.set(0, 6, 0);
  scene.add(nightGlow);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const heatmapGroup = new THREE.Group();
  scene.add(heatmapGroup);

  const ghostsGroup = new THREE.Group();
  scene.add(ghostsGroup);

  const fxGroup = new THREE.Group();
  scene.add(fxGroup);

  const weatherGroup = new THREE.Group();
  scene.add(weatherGroup);

  // Player mesh
  const playerGroup = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.34, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32 })
  );
  body.castShadow = true;
  body.position.y = 0.42;
  playerGroup.add(body);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.45 })
  );
  head.castShadow = true;
  head.position.y = 0.82;
  playerGroup.add(head);
  playerGroup.visible = false;
  scene.add(playerGroup);

  // Camera orbit state
  const orbit = {
    yaw: 0.56,
    pitch: 0.72,
    dist: 29.5,
    target: new THREE.Vector3(0, 0.5, 0),
    desiredTarget: new THREE.Vector3(0, 0.5, 0),
    desiredDist: 29.5,
    dragging: false,
    lastX: 0,
    lastY: 0,
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  threeCtx = {
    scene, camera, renderer, hemi, sun, nightGlow,
    worldGroup, heatmapGroup, ghostsGroup, fxGroup, weatherGroup, playerGroup,
    orbit, raycaster, pointer,
    pickables: [],
    waterMeshes: [],
    coinMeshes: [],
    enemyActors: [],
    riseItems: [],
    ghostMeshes: [],
    particles: [],
    weatherDrops: [],
    lanternLights: [],
  };

  const dom = renderer.domElement;
  dom.addEventListener("contextmenu", (e) => e.preventDefault());
  dom.addEventListener("pointerdown", (e) => {
    if (e.button === 2 || e.shiftKey) {
      orbit.dragging = true;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      return;
    }
    const rect = dom.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(threeCtx.pickables, false);
    if (hits.length > 0) {
      const { gx, gy } = hits[0].object.userData;
      if (state.mode === "play") {
        playState.targetX = gx;
        playState.targetY = gy;
      } else {
        if (applyBrushAt(gx, gy, true)) sfx.click();
      }
    }
  });
  window.addEventListener("pointermove", (e) => {
    if (!orbit.dragging) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.yaw -= dx * 0.007;
    orbit.pitch = Math.max(0.32, Math.min(1.28, orbit.pitch + dy * 0.006));
  });
  window.addEventListener("pointerup", () => { orbit.dragging = false; });
  dom.addEventListener("wheel", (e) => {
    e.preventDefault();
    orbit.desiredDist = Math.max(10, Math.min(40, orbit.desiredDist + e.deltaY * 0.015));
  }, { passive: false });

  window.addEventListener("resize", () => {
    resize2D();
    if (!threeCtx) return;
    const nw = el.threeMount.clientWidth || 960;
    const nh = el.threeMount.clientHeight || 600;
    threeCtx.camera.aspect = nw / nh;
    threeCtx.camera.updateProjectionMatrix();
    threeCtx.renderer.setSize(nw, nh);
  });

  startRenderLoop();
}

function clearGroup(group) {
  while (group.children.length > 0) {
    const child = group.children.pop();
    group.remove(child);
  }
}

function applyAtmosphere() {
  if (!threeCtx || !state.level) return;
  const theme = THEMES[state.level.theme] || THEMES.forest;
  const t = state.level.timeOfDay; // 0 morning .. 1 night

  const dayColor = new THREE.Color(theme.skyDay);
  const duskColor = new THREE.Color(0xd99b78);
  const nightColor = new THREE.Color(theme.skyNight);
  const bg = t < 0.55
    ? dayColor.clone().lerp(duskColor, Math.max(0, (t - 0.35) / 0.20) * 0.45)
    : duskColor.clone().lerp(nightColor, Math.min(1, (t - 0.55) / 0.30));

  threeCtx.scene.background = bg;
  threeCtx.hemi.intensity = 1.15 - t * 0.72;
  threeCtx.sun.intensity = 1.55 - t * 1.05;
  threeCtx.sun.color.setHex(t > 0.65 ? 0x93c5fd : t > 0.45 ? 0xfdba74 : 0xfff8eb);
  const sunAngle = 0.4 + t * 2.2;
  threeCtx.sun.position.set(Math.cos(sunAngle) * 20, 12 + Math.sin(sunAngle) * 16, 14);
  threeCtx.nightGlow.intensity = t > 0.55 ? (t - 0.55) * 4.5 : 0;

  for (const light of threeCtx.lanternLights) {
    light.intensity = t > 0.5 ? (t - 0.5) * 5.2 : 0.4;
  }

  // Update weather particles
  rebuildWeather();
}

function rebuildWeather() {
  if (!threeCtx || !state.level) return;
  clearGroup(threeCtx.weatherGroup);
  threeCtx.weatherDrops = [];
  if (state.level.weather === "clear") return;

  const isSnow = state.level.weather === "snow";
  const geo = isSnow ? new THREE.SphereGeometry(0.08, 6, 6) : new THREE.BoxGeometry(0.03, 0.38, 0.03);
  const mat = new THREE.MeshBasicMaterial({
    color: isSnow ? 0xffffff : 0x93c5fd,
    transparent: true,
    opacity: isSnow ? 0.85 : 0.55,
  });

  for (let i = 0; i < 110; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((Math.random() - 0.5) * 26, 2 + Math.random() * 14, (Math.random() - 0.5) * 20);
    m.userData = { speed: isSnow ? 1.8 + Math.random() * 1.2 : 11 + Math.random() * 4, drift: (Math.random() - 0.5) * 0.6 };
    threeCtx.weatherGroup.add(m);
    threeCtx.weatherDrops.push(m);
  }
}

function rebuildDiorama(animateRise = false) {
  if (!threeCtx || !state.level) return;
  const L = state.level;
  const theme = THEMES[L.theme] || THEMES.forest;
  clearGroup(threeCtx.worldGroup);
  threeCtx.pickables = [];
  threeCtx.waterMeshes = [];
  threeCtx.coinMeshes = [];
  threeCtx.enemyActors = [];
  threeCtx.riseItems = [];
  threeCtx.lanternLights = [];

  const cx = (L.width - 1) / 2;
  const cz = (L.height - 1) / 2;

  // Diorama wooden base plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(L.width + 0.8, 0.65, L.height + 0.8),
    new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.9 })
  );
  plinth.position.set(0, -0.35, 0);
  plinth.receiveShadow = true;
  threeCtx.worldGroup.add(plinth);

  const boxGeo = new THREE.BoxGeometry(0.98, 1, 0.98);
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.52, 6);
  const crownGeo1 = new THREE.ConeGeometry(0.42, 0.92, 7);
  const crownGeo2 = new THREE.ConeGeometry(0.31, 0.68, 7);
  const rockGeo = new THREE.DodecahedronGeometry(0.34, 0);
  const wallGeo = new THREE.BoxGeometry(0.92, 0.92, 0.92);
  const spikeGeo = new THREE.ConeGeometry(0.15, 0.38, 4);
  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 14);
  const enemyGeo = new THREE.OctahedronGeometry(0.3, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const rockMat = new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 0.88 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.2 });
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.45, roughness: 0.22, emissive: 0xca8a04, emissiveIntensity: 0.25 });
  const enemyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, emissive: 0xc2410c, emissiveIntensity: 0.22 });
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.82 });

  for (let y = 0; y < L.height; y++) {
    for (let x = 0; x < L.width; x++) {
      const tile = L.tiles[y][x];
      const elev = L.heights[y][x] || 0;
      const wx = x - cx;
      const wz = y - cz;
      const isAlt = (x + y) % 2 === 0;
      const delay = ((x + y) / (L.width + L.height)) * 0.42;

      const isWater = tile === "water" || tile === "bridge";
      const h = isWater ? 0.34 : 0.62 + elev * 0.55;
      const color = isWater
        ? theme.water
        : tile === "path" || tile === "start" || tile === "goal"
          ? theme.path
          : isAlt
            ? theme.grass
            : theme.grassAlt;

      const ground = new THREE.Mesh(
        boxGeo,
        new THREE.MeshStandardMaterial({
          color,
          roughness: isWater ? 0.18 : 0.82,
          metalness: isWater ? 0.12 : 0.0,
        })
      );
      ground.scale.set(1, h, 1);
      ground.position.set(wx, h / 2, wz);
      ground.receiveShadow = true;
      ground.castShadow = !isWater;
      ground.userData = { gx: x, gy: y };
      threeCtx.worldGroup.add(ground);
      threeCtx.pickables.push(ground);
      if (isWater) {
        ground.userData.baseY = h / 2;
        ground.userData.phase = x * 0.6 + y * 0.8;
        threeCtx.waterMeshes.push(ground);
      }

      const topY = tile === "bridge" ? 0.62 : h;
      threeCtx.riseItems.push({ obj: ground, targetY: h / 2, targetScaleY: h, delay });

      if (tile === "bridge") {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.92), bridgeMat);
        deck.position.set(wx, 0.56, wz);
        deck.castShadow = true;
        deck.receiveShadow = true;
        deck.userData = { gx: x, gy: y };
        threeCtx.worldGroup.add(deck);
        threeCtx.pickables.push(deck);
        threeCtx.riseItems.push({ obj: deck, targetY: 0.56, targetScaleY: 1, delay: delay + 0.06 });
      } else if (tile === "tree") {
        const treeGroup = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 0.26;
        trunk.castShadow = true;
        treeGroup.add(trunk);
        const c1 = new THREE.Mesh(crownGeo1, new THREE.MeshStandardMaterial({ color: isAlt ? theme.tree : theme.treeAlt, roughness: 0.85 }));
        c1.position.y = 0.84;
        c1.castShadow = true;
        treeGroup.add(c1);
        const c2 = new THREE.Mesh(crownGeo2, new THREE.MeshStandardMaterial({ color: theme.tree, roughness: 0.85 }));
        c2.position.y = 1.32;
        c2.castShadow = true;
        treeGroup.add(c2);
        treeGroup.position.set(wx, topY, wz);
        threeCtx.worldGroup.add(treeGroup);
        threeCtx.riseItems.push({ obj: treeGroup, targetY: topY, targetScaleY: 1, delay: delay + 0.12 });
      } else if (tile === "rock") {
        const rock = new THREE.Mesh(rockGeo, rockMat);
        rock.position.set(wx, topY + 0.24, wz);
        rock.rotation.set(x * 0.5, y * 0.7, 0);
        rock.castShadow = true;
        threeCtx.worldGroup.add(rock);
        threeCtx.riseItems.push({ obj: rock, targetY: topY + 0.24, targetScaleY: 1, delay: delay + 0.1 });
      } else if (tile === "wall") {
        const wall = new THREE.Mesh(wallGeo, wallMat);
        wall.position.set(wx, topY + 0.46, wz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        threeCtx.worldGroup.add(wall);
        threeCtx.riseItems.push({ obj: wall, targetY: topY + 0.46, targetScaleY: 1, delay: delay + 0.08 });
      } else if (tile === "hazard") {
        const g = new THREE.Group();
        [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(([ox, oz]) => {
          const sp = new THREE.Mesh(spikeGeo, spikeMat);
          sp.position.set(ox, 0.19, oz);
          sp.castShadow = true;
          g.add(sp);
        });
        g.position.set(wx, topY, wz);
        threeCtx.worldGroup.add(g);
        threeCtx.riseItems.push({ obj: g, targetY: topY, targetScaleY: 1, delay: delay + 0.1 });
      } else if (tile === "coin") {
        const coin = new THREE.Mesh(coinGeo, coinMat);
        coin.rotation.z = Math.PI / 2;
        coin.position.set(wx, topY + 0.48, wz);
        coin.castShadow = true;
        coin.userData = { gx: x, gy: y, baseY: topY + 0.48, collected: false };
        threeCtx.worldGroup.add(coin);
        threeCtx.coinMeshes.push(coin);
        threeCtx.riseItems.push({ obj: coin, targetY: topY + 0.48, targetScaleY: 1, delay: delay + 0.14 });
      } else if (tile === "enemy") {
        let minX = x, maxX = x;
        while (minX > Math.max(0, x - 3) && canStep(minX, y, minX - 1, y) && L.tiles[y][minX - 1] !== "hazard") minX--;
        while (maxX < Math.min(L.width - 1, x + 3) && canStep(maxX, y, maxX + 1, y) && L.tiles[y][maxX + 1] !== "hazard") maxX++;
        const enemy = new THREE.Mesh(enemyGeo, enemyMat);
        enemy.position.set(wx, topY + 0.44, wz);
        enemy.castShadow = true;
        threeCtx.worldGroup.add(enemy);
        threeCtx.enemyActors.push({ mesh: enemy, gx: x, gy: y, minX, maxX, topY, phase: (x * 0.7 + y * 1.1) % (Math.PI * 2) });
        threeCtx.riseItems.push({ obj: enemy, targetY: topY + 0.44, targetScaleY: 1, delay: delay + 0.14 });
      } else if (tile === "start") {
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.4, 0.08, 16),
          new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x0d9488, emissiveIntensity: 0.35 })
        );
        pad.position.set(wx, topY + 0.05, wz);
        threeCtx.worldGroup.add(pad);
      } else if (tile === "goal") {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.35, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
        pole.position.y = 0.68;
        pole.castShadow = true;
        g.add(pole);
        const flag = new THREE.Mesh(
          new THREE.BoxGeometry(0.58, 0.34, 0.06),
          new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x2563eb, emissiveIntensity: 0.45 })
        );
        flag.position.set(0.29, 1.14, 0);
        g.add(flag);
        const lamp = new THREE.PointLight(0x60a5fa, 0.6, 7);
        lamp.position.set(0, 1.4, 0);
        g.add(lamp);
        threeCtx.lanternLights.push(lamp);
        g.position.set(wx, topY, wz);
        threeCtx.worldGroup.add(g);
        threeCtx.riseItems.push({ obj: g, targetY: topY, targetScaleY: 1, delay: delay + 0.16 });
      }
    }
  }

  state.riseProgress = animateRise ? 0 : 1;
  applyAtmosphere();
  rebuildHeatmap3D();
}

function rebuildHeatmap3D() {
  if (!threeCtx || !state.level) return;
  clearGroup(threeCtx.heatmapGroup);
  if (!state.simResult || state.simResult.heatmap.maxTrouble <= 0) return;

  const L = state.level;
  const hm = state.simResult.heatmap;
  const cx = (L.width - 1) / 2;
  const cz = (L.height - 1) / 2;

  for (let y = 0; y < L.height; y++) {
    for (let x = 0; x < L.width; x++) {
      const score = hm.troubleScore[y]?.[x] || 0;
      if (score <= 0) continue;
      const ratio = Math.min(1, score / hm.maxTrouble);
      const tile = L.tiles[y][x];
      const elev = L.heights[y][x] || 0;
      const topY = tile === "water" ? 0.36 : tile === "bridge" ? 0.65 : 0.64 + elev * 0.55;

      const color = new THREE.Color().setHSL(0.11 - ratio * 0.11, 0.92, 0.52);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.36 + ratio * 0.44,
      });
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08 + ratio * 0.24, 0.94), mat);
      plate.position.set(x - cx, topY + 0.05 + ratio * 0.12, y - cz);
      threeCtx.heatmapGroup.add(plate);
    }
  }
}

function rebuildGhosts3D() {
  if (!threeCtx || !state.simResult) return;
  clearGroup(threeCtx.ghostsGroup);
  threeCtx.ghostMeshes = [];

  const personaColor = {
    speedrunner: 0x38bdf8,
    collector: 0xfacc15,
    wanderer: 0xf472b6,
  };
  const geo = new THREE.CapsuleGeometry(0.16, 0.26, 4, 8);
  for (const bot of state.simResult.bots) {
    const mat = new THREE.MeshStandardMaterial({
      color: personaColor[bot.persona] || 0x38bdf8,
      transparent: true,
      opacity: 0.68,
      roughness: 0.25,
      emissive: personaColor[bot.persona] || 0x38bdf8,
      emissiveIntensity: 0.25,
    });
    const m = new THREE.Mesh(geo, mat);
    threeCtx.ghostsGroup.add(m);
    threeCtx.ghostMeshes.push({ mesh: m, bot });
  }
}

function spawnCoinParticles(wx, wy, wz) {
  if (!threeCtx) return;
  const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  for (let i = 0; i < 10; i++) {
    const p = new THREE.Mesh(geo, mat);
    p.position.set(wx, wy, wz);
    const angle = (i / 10) * Math.PI * 2;
    p.userData = {
      vx: Math.cos(angle) * (1.8 + Math.random()),
      vy: 2.6 + Math.random() * 1.4,
      vz: Math.sin(angle) * (1.8 + Math.random()),
      life: 0.55,
    };
    threeCtx.fxGroup.add(p);
    threeCtx.particles.push(p);
  }
}

function focusCameraOnTile(gx, gy) {
  if (!threeCtx || !state.level) return;
  const cx = (state.level.width - 1) / 2;
  const cz = (state.level.height - 1) / 2;
  const wx = gx - cx;
  const wz = gy - cz;
  threeCtx.orbit.desiredTarget.set(wx, 0.7, wz);
  threeCtx.orbit.desiredDist = 14.5;

  if (state.focusRing) threeCtx.fxGroup.remove(state.focusRing);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.58, 24),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  const elev = state.level.heights[gy]?.[gx] || 0;
  ring.position.set(wx, 0.72 + elev * 0.55, wz);
  threeCtx.fxGroup.add(ring);
  state.focusRing = ring;
  state.focusTimer = 3.0;
}

function resetPlayMode() {
  if (!state.level || !threeCtx) return;
  const L = state.level;
  let start = { x: 1, y: 1 };
  for (let y = 0; y < L.height; y++) {
    for (let x = 0; x < L.width; x++) {
      if (L.tiles[y][x] === "start") start = { x, y };
    }
  }
  playState.px = start.x;
  playState.py = start.y;
  playState.targetX = null;
  playState.targetY = null;
  playState.lives = 3;
  playState.coins = 0;
  playState.totalCoins = threeCtx.coinMeshes.length;
  playState.elapsed = 0;
  playState.invuln = 0;
  playState.done = false;
  threeCtx.coinMeshes.forEach((c) => { c.userData.collected = false; c.visible = true; });
  el.playBanner.classList.add("hidden");
  updatePlayHud();
}

function updatePlayHud() {
  el.hudLives.textContent = String(Math.max(0, playState.lives));
  el.hudCoins.textContent = playState.coins + "/" + playState.totalCoins;
  el.hudTime.textContent = playState.elapsed.toFixed(1) + "s";
}

function startRenderLoop() {
  let last = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!threeCtx || !state.level || state.mode === "2d") return;

    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const tSec = now / 1000;
    const L = state.level;
    const cx = (L.width - 1) / 2;
    const cz = (L.height - 1) / 2;

    // Spring-up "Make it 3D" animation
    if (state.riseProgress < 1) {
      state.riseProgress = Math.min(1, state.riseProgress + dt * 1.15);
      for (const item of threeCtx.riseItems) {
        const local = Math.max(0, Math.min(1, (state.riseProgress - item.delay) / 0.45));
        // Overshoot spring curve
        const s = local === 0 ? 0.001 : local >= 1 ? 1 : 1 - Math.exp(-7 * local) * Math.cos(9 * local);
        item.obj.scale.y = Math.max(0.001, item.targetScaleY * s);
      }
    }

    // Water shimmer
    for (const wm of threeCtx.waterMeshes) {
      wm.position.y = wm.userData.baseY + Math.sin(tSec * 2.6 + wm.userData.phase) * 0.025;
    }

    // Spinning coins
    for (const c of threeCtx.coinMeshes) {
      c.rotation.y += dt * 3.0;
      c.position.y = c.userData.baseY + Math.sin(tSec * 3.2 + c.userData.gx) * 0.06;
    }

    // Patrolling enemies
    const simTime = state.mode === "play" ? playState.elapsed : state.simPlaying ? state.simPlaybackTime : tSec;
    for (const e of threeCtx.enemyActors) {
      const span = e.maxX - e.minX;
      let ex = e.gx;
      if (span > 0) {
        const period = (span * 2) / 2.1;
        const cycle = ((simTime + e.phase) % period + period) % period;
        const u = cycle / period;
        ex = e.minX + (u < 0.5 ? u * 2 * span : (1 - (u - 0.5) * 2) * span);
      }
      e.currentX = ex;
      e.mesh.position.x = ex - cx;
      e.mesh.rotation.y += dt * 2.4;
    }

    // Weather particles
    for (const drop of threeCtx.weatherDrops) {
      drop.position.y -= drop.userData.speed * dt;
      drop.position.x += drop.userData.drift * dt;
      if (drop.position.y < 0.3) drop.position.y = 14 + Math.random() * 2;
    }

    // Coin burst particles
    for (let i = threeCtx.particles.length - 1; i >= 0; i--) {
      const p = threeCtx.particles[i];
      p.userData.life -= dt;
      p.position.x += p.userData.vx * dt;
      p.position.y += p.userData.vy * dt;
      p.position.z += p.userData.vz * dt;
      p.userData.vy -= 9.8 * dt;
      if (p.userData.life <= 0) {
        threeCtx.fxGroup.remove(p);
        threeCtx.particles.splice(i, 1);
      }
    }

    // Focus ring pulse
    if (state.focusRing) {
      state.focusTimer -= dt;
      const pulse = 1 + Math.sin(tSec * 8) * 0.14;
      state.focusRing.scale.set(pulse, pulse, 1);
      if (state.focusTimer <= 0) {
        threeCtx.fxGroup.remove(state.focusRing);
        state.focusRing = null;
      }
    }

    // Ghost bot swarm playback
    if (state.simPlaying && threeCtx.ghostMeshes.length > 0) {
      state.simPlaybackTime += dt * 2.4;
      let maxT = 0;
      for (const { mesh, bot } of threeCtx.ghostMeshes) {
        const pts = bot.path;
        if (!pts || pts.length === 0) continue;
        const lastPt = pts[pts.length - 1];
        if (lastPt.t > maxT) maxT = lastPt.t;
        const t = state.simPlaybackTime;
        if (t >= lastPt.t) {
          const elev = L.heights[Math.round(lastPt.y)]?.[Math.round(lastPt.x)] || 0;
          mesh.position.set(lastPt.x - cx, 0.85 + elev * 0.55, lastPt.y - cz);
          mesh.material.opacity = bot.outcome === "completed" ? 0.2 : 0.72;
        } else {
          // Interpolate
          let idx = 0;
          while (idx < pts.length - 2 && pts[idx + 1].t < t) idx++;
          const a = pts[idx], b = pts[idx + 1];
          const frac = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
          const bx = a.x + (b.x - a.x) * frac;
          const by = a.y + (b.y - a.y) * frac;
          const elev = L.heights[Math.round(by)]?.[Math.round(bx)] || 0;
          mesh.position.set(bx - cx, 0.85 + elev * 0.55, by - cz);
          mesh.material.opacity = 0.72;
        }
      }
      if (state.simPlaybackTime > maxT + 1.5) state.simPlaybackTime = 0;
    }

    // Playable mode physics
    if (state.mode === "play") {
      threeCtx.playerGroup.visible = true;
      if (!playState.done) {
        playState.elapsed += dt;
        if (playState.invuln > 0) playState.invuln -= dt;

        let dx = 0, dz = 0;
        if (playState.keys.has("w") || playState.keys.has("arrowup")) dz -= 1;
        if (playState.keys.has("s") || playState.keys.has("arrowdown")) dz += 1;
        if (playState.keys.has("a") || playState.keys.has("arrowleft")) dx -= 1;
        if (playState.keys.has("d") || playState.keys.has("arrowright")) dx += 1;

        if (dx || dz) {
          playState.targetX = null;
          playState.targetY = null;
        } else if (playState.targetX !== null) {
          dx = playState.targetX - playState.px;
          dz = playState.targetY - playState.py;
          if (Math.hypot(dx, dz) < 0.14) {
            playState.targetX = null;
            playState.targetY = null;
            dx = 0; dz = 0;
          }
        }

        if (dx || dz) {
          const len = Math.hypot(dx, dz);
          const nx = playState.px + (dx / len) * 4.5 * dt;
          const ny = playState.py + (dz / len) * 4.5 * dt;
          if (canStep(Math.round(playState.px), Math.round(playState.py), Math.round(nx), Math.round(ny))) {
            playState.px = nx;
            playState.py = ny;
          }
        }

        const gx = Math.round(playState.px);
        const gy = Math.round(playState.py);

        for (const c of threeCtx.coinMeshes) {
          if (!c.userData.collected && Math.hypot(c.userData.gx - playState.px, c.userData.gy - playState.py) < 0.62) {
            c.userData.collected = true;
            c.visible = false;
            playState.coins++;
            sfx.coin();
            spawnCoinParticles(c.position.x, c.position.y, c.position.z);
          }
        }

        if (playState.invuln <= 0) {
          let hit = L.tiles[gy]?.[gx] === "hazard";
          for (const e of threeCtx.enemyActors) {
            if (Math.hypot((e.currentX ?? e.gx) - playState.px, e.gy - playState.py) < 0.62) hit = true;
          }
          if (hit) {
            playState.lives--;
            playState.invuln = 0.85;
            sfx.hit();
            if (playState.lives <= 0) {
              playState.done = true;
              el.playBannerTitle.textContent = "Try Again";
              el.playBannerBody.textContent = "Out of lives after " + playState.elapsed.toFixed(1) + "s.";
              el.playBanner.classList.remove("hidden");
            }
          }
        }

        if (L.tiles[gy]?.[gx] === "goal") {
          playState.done = true;
          sfx.win();
          el.playBannerTitle.textContent = "Level Complete!";
          el.playBannerBody.textContent = "Cleared in " + playState.elapsed.toFixed(1) + "s with " + playState.coins + "/" + playState.totalCoins + " coins.";
          el.playBanner.classList.remove("hidden");
        }
        updatePlayHud();
      }

      const elev = L.heights[Math.round(playState.py)]?.[Math.round(playState.px)] || 0;
      const wx = playState.px - cx;
      const wz = playState.py - cz;
      threeCtx.playerGroup.position.set(wx, 0.62 + elev * 0.55, wz);
      threeCtx.orbit.desiredTarget.set(wx, 0.8, wz);
      threeCtx.orbit.desiredDist = 16.5;
    } else {
      threeCtx.playerGroup.visible = false;
    }

    // Smooth camera orbit follow
    const o = threeCtx.orbit;
    o.target.lerp(o.desiredTarget, 0.09);
    o.dist += (o.desiredDist - o.dist) * 0.09;
    threeCtx.camera.position.set(
      o.target.x + Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist,
      o.target.y + Math.sin(o.pitch) * o.dist,
      o.target.z + Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist
    );
    threeCtx.camera.lookAt(o.target);

    threeCtx.renderer.render(threeCtx.scene, threeCtx.camera);
  }
  requestAnimationFrame(tick);
}

// ============================================================
// UI WIRING
// ============================================================
function setMode(mode) {
  const was2d = state.mode === "2d";
  state.mode = mode;
  el.btn2d.classList.toggle("active", mode === "2d");
  el.btn3d.classList.toggle("active", mode === "3d");
  el.btnPlay.classList.toggle("active", mode === "play");

  if (mode === "2d") {
    el.stage2d.classList.remove("hidden");
    el.stage3d.classList.add("hidden");
    el.playHud.classList.add("hidden");
    resize2D();
  } else {
    el.stage2d.classList.add("hidden");
    el.stage3d.classList.remove("hidden");
    initThree();
    if (was2d) {
      rebuildDiorama(true);
    }
    if (mode === "play") {
      el.playHud.classList.remove("hidden");
      el.stage3dHint.textContent = "Move with WASD / Arrow keys or click a tile · Collect coins and reach the blue flag";
      resetPlayMode();
    } else {
      el.playHud.classList.add("hidden");
      el.playBanner.classList.add("hidden");
      el.stage3dHint.textContent = "Click tiles to edit in 3D · Right-drag to orbit · Scroll to zoom";
      threeCtx.orbit.desiredTarget.set(0, 0.5, 0);
      threeCtx.orbit.desiredDist = 29.5;
    }
  }
}

function updateLevelChrome() {
  const L = state.level;
  el.levelName.textContent = L.name;
  el.examplePill.textContent = L.exampleLabel || "Example data";
  el.examplePill.classList.toggle("hidden", !L.isExampleData);
  el.timeSlider.value = String(L.timeOfDay);
  el.timeLabel.textContent = L.timeOfDay < 0.32 ? "Morning" : L.timeOfDay < 0.58 ? "Afternoon" : L.timeOfDay < 0.78 ? "Sunset" : "Night";
  el.themePills.querySelectorAll(".pill").forEach((b) => b.classList.toggle("active", b.dataset.theme === L.theme));
  el.weatherPills.querySelectorAll(".pill").forEach((b) => b.classList.toggle("active", b.dataset.weather === L.weather));
}

function renderSimulationPanel() {
  const res = state.simResult;
  if (!res) {
    el.statRate.textContent = "—";
    el.statMedian.textContent = "—";
    el.statFail.textContent = "—";
    el.statCoins.textContent = "—";
    el.deltaBadge.classList.add("hidden");
    el.troubleList.innerHTML = '<p class="empty-note">Run 30 playtesters to see where simulated bots get stuck or die.</p>';
    return;
  }

  const s = res.stats;
  el.statRate.textContent = s.completionRate.toFixed(1) + "%";
  el.statMedian.textContent = s.medianTimeSec !== null ? s.medianTimeSec.toFixed(1) + "s" : "—";
  el.statFail.textContent = s.died + " / " + s.stuck;
  el.statCoins.textContent = s.avgCoinsCollected + "/" + s.totalCoins;

  if (state.prevSimResult) {
    const diff = Number((s.completionRate - state.prevSimResult.stats.completionRate).toFixed(1));
    if (diff !== 0) {
      el.deltaBadge.textContent = (diff > 0 ? "+" : "") + diff + "%";
      el.deltaBadge.classList.toggle("down", diff < 0);
      el.deltaBadge.classList.remove("hidden");
    } else {
      el.deltaBadge.classList.add("hidden");
    }
  } else {
    el.deltaBadge.classList.add("hidden");
  }

  el.troubleList.innerHTML = "";
  if (s.topTroubleSpots.length === 0) {
    const ok = document.createElement("div");
    ok.className = "good-note";
    ok.textContent = "All " + s.totalBots + " simulated playtesters navigated cleanly with zero trouble spots.";
    el.troubleList.appendChild(ok);
  } else {
    for (const spot of s.topTroubleSpots) {
      const btn = document.createElement("button");
      btn.className = "trouble-item";
      const head = document.createElement("div");
      head.className = "trouble-head";
      const coord = document.createElement("span");
      coord.textContent = "Tile (" + spot.x + ", " + spot.y + ")";
      const counts = document.createElement("span");
      counts.textContent = spot.deaths + " hits · " + spot.stuck + " stuck";
      head.append(coord, counts);
      const reason = document.createElement("div");
      reason.className = "trouble-reason";
      reason.textContent = spot.reason;
      btn.append(head, reason);
      btn.addEventListener("click", () => {
        if (state.mode === "2d") setMode("3d");
        focusCameraOnTile(spot.x, spot.y);
      });
      el.troubleList.appendChild(btn);
    }
  }
}

async function runPlaytesters() {
  el.btnRunBots.disabled = true;
  el.btnRunBots.textContent = "Running 30 bots…";
  try {
    const resp = await fetch("/api/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: state.level, seed: 20261231, botCount: 30 }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Simulation failed");

    state.prevSimResult = state.simResult;
    state.simResult = data.result;
    state.simMarkdown = data.markdown;
    state.simPlaybackTime = 0;
    state.simPlaying = true;

    if (state.mode === "2d") setMode("3d");
    rebuildHeatmap3D();
    rebuildGhosts3D();
    draw2D();
    renderSimulationPanel();
    sfx.click();
    showToast("30 playtesters finished: " + data.result.stats.completionRate + "% completed");
  } catch (err) {
    showToast("Error: " + err.message);
  } finally {
    el.btnRunBots.disabled = false;
    el.btnRunBots.textContent = "Run 30 playtesters";
  }
}

function loadLevel(level) {
  state.level = structuredClone(level);
  state.undoStack = [];
  state.redoStack = [];
  state.simResult = null;
  state.prevSimResult = null;
  state.simPlaying = false;
  updateLevelChrome();
  renderSimulationPanel();
  resize2D();
  if (threeCtx) {
    clearGroup(threeCtx.ghostsGroup);
    rebuildDiorama(state.mode !== "2d");
  }
}

// Build palette buttons
for (const item of PALETTE) {
  const btn = document.createElement("button");
  btn.className = "tile-btn" + (item.id === state.brush ? " active" : "");
  btn.dataset.brush = item.id;
  const sw = document.createElement("span");
  sw.className = "swatch";
  sw.style.background = item.color;
  const lbl = document.createElement("span");
  lbl.textContent = item.label;
  btn.append(sw, lbl);
  btn.addEventListener("click", () => {
    state.brush = item.id;
    el.paletteGrid.querySelectorAll(".tile-btn").forEach((b) => b.classList.toggle("active", b.dataset.brush === item.id));
    sfx.click();
  });
  el.paletteGrid.appendChild(btn);
}

// Event listeners
el.btn2d.addEventListener("click", () => setMode("2d"));
el.btn3d.addEventListener("click", () => setMode("3d"));
el.btnPlay.addEventListener("click", () => setMode("play"));
el.btnRestartPlay.addEventListener("click", resetPlayMode);
el.btnBannerRetry.addEventListener("click", resetPlayMode);
el.btnRunBots.addEventListener("click", runPlaytesters);

el.btnClearHeat.addEventListener("click", () => {
  state.simResult = null;
  state.simPlaying = false;
  if (threeCtx) {
    clearGroup(threeCtx.heatmapGroup);
    clearGroup(threeCtx.ghostsGroup);
  }
  draw2D();
  renderSimulationPanel();
});

el.btnUndo.addEventListener("click", () => {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(structuredClone(state.level));
  state.level = state.undoStack.pop();
  updateLevelChrome();
  draw2D();
  if (threeCtx) rebuildDiorama(false);
});

el.btnRedo.addEventListener("click", () => {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(structuredClone(state.level));
  state.level = state.redoStack.pop();
  updateLevelChrome();
  draw2D();
  if (threeCtx) rebuildDiorama(false);
});

el.themePills.addEventListener("click", (e) => {
  const btn = e.target.closest(".pill");
  if (!btn) return;
  state.level.theme = btn.dataset.theme;
  updateLevelChrome();
  if (threeCtx) rebuildDiorama(false);
});

el.weatherPills.addEventListener("click", (e) => {
  const btn = e.target.closest(".pill");
  if (!btn) return;
  state.level.weather = btn.dataset.weather;
  updateLevelChrome();
  applyAtmosphere();
});

el.timeSlider.addEventListener("input", () => {
  state.level.timeOfDay = Number(el.timeSlider.value);
  updateLevelChrome();
  applyAtmosphere();
});

el.btnLegend.addEventListener("click", () => {
  el.legendBox.classList.toggle("hidden");
});

el.btnSaveJson.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state.level, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (state.level.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "level") + ".json";
  a.click();
  showToast("Saved JSON level");
});

el.inputJson.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const resp = await fetch("/api/import/json", { method: "POST", body: text });
  const data = await resp.json();
  if (!resp.ok) { showToast("Import failed: " + data.error); return; }
  loadLevel(data.level);
  showToast("Imported JSON: " + data.level.name);
});

el.inputPng.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const resp = await fetch("/api/import/png", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base64: btoa(bin), name: file.name.replace(/\.png$/i, "") }),
  });
  const data = await resp.json();
  if (!resp.ok) { showToast("PNG import failed: " + data.error); return; }
  loadLevel(data.level);
  showToast("Imported PNG: " + data.level.name);
});

el.btnCopyMd.addEventListener("click", async () => {
  if (!state.simMarkdown) {
    showToast("Run 30 playtesters first");
    return;
  }
  try {
    await navigator.clipboard.writeText(state.simMarkdown);
    showToast("Copied Markdown report for coding agents");
  } catch {
    showToast("Report ready in console");
  }
});

el.btnExportHtml.addEventListener("click", async () => {
  el.btnExportHtml.disabled = true;
  el.btnExportHtml.textContent = "Exporting…";
  try {
    const resp = await fetch("/api/export/html", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: state.level }),
    });
    if (!resp.ok) throw new Error("Export failed");
    const html = await resp.text();
    const blob = new Blob([html], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (state.level.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "dioraplay") + ".html";
    a.click();
    showToast("Exported standalone offline HTML game");
  } catch (err) {
    showToast("Export failed: " + err.message);
  } finally {
    el.btnExportHtml.disabled = false;
    el.btnExportHtml.textContent = "Export HTML";
  }
});

el.exampleSelect.addEventListener("change", () => {
  const idx = Number(el.exampleSelect.value);
  if (state.examples[idx]) loadLevel(state.examples[idx]);
});

window.addEventListener("keydown", (e) => playState.keys.add(e.key.toLowerCase()));
window.addEventListener("keyup", (e) => playState.keys.delete(e.key.toLowerCase()));

// Expose clean hook for automated screenshots & demo capture
window.__DIORAPLAY__ = {
  state,
  setMode,
  applyBrushAt,
  runPlaytesters,
  focusCameraOnTile,
  loadLevel,
  applyAtmosphere,
  rebuildDiorama,
  getThree: () => threeCtx,
};

// Bootstrap
(async () => {
  const resp = await fetch("/api/bootstrap");
  const data = await resp.json();
  state.examples = data.examples;
  state.legend = data.legend;

  data.examples.forEach((ex, i) => {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = ex.name + (ex.isExampleData ? " (Example)" : "");
    el.exampleSelect.appendChild(opt);
  });

  for (const sw of data.legend) {
    const div = document.createElement("div");
    div.className = "legend-item";
    const c = document.createElement("span");
    c.className = "swatch";
    c.style.background = sw.hex;
    const t = document.createElement("span");
    t.textContent = sw.label;
    div.append(c, t);
    el.legendBox.appendChild(div);
  }

  loadLevel(data.initialLevel);
})();
