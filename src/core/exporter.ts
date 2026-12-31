import { LevelData } from "./types.js";
import { validateLevel } from "./level.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\//g, "\\/");
}

export interface ThreeBundle {
  moduleSource: string;
  coreSource?: string;
}

export function exportStandaloneHtml(level: LevelData, threeBundle?: string | ThreeBundle): string {
  const clean = validateLevel(level);
  const title = escapeHtml(clean.name);
  const exampleBadge = clean.isExampleData
    ? `<span class="badge">${escapeHtml(clean.exampleLabel ?? "Example data")}</span>`
    : "";
  const levelJson = safeJsonForScript(clean);

  // If Three.js source is provided (the normal server export path), bundle it via Blob URL
  // so the exported single HTML file works 100% offline with full 3D WebGL graphics.
  const modSrc = typeof threeBundle === "string" ? threeBundle : threeBundle?.moduleSource ?? "";
  const coreSrc = typeof threeBundle === "string" ? "" : threeBundle?.coreSource ?? "";
  const hasThree = modSrc.length > 1000;
  const threeBase64 = hasThree ? Buffer.from(modSrc, "utf8").toString("base64") : "";
  const coreBase64 = coreSrc.length > 1000 ? Buffer.from(coreSrc, "utf8").toString("base64") : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — dioraplay</title>
  <style>
    :root { --bg: #f6f4ef; --panel: rgba(255,255,255,0.92); --ink: #18181b; --muted: #52525b; --accent: #2563eb; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; background: var(--bg); color: var(--ink); overflow: hidden; height: 100vh; }
    #stage { width: 100vw; height: 100vh; display: block; }
    .hud { position: fixed; top: 16px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: center; pointer-events: none; z-index: 10; gap: 12px; flex-wrap: wrap; }
    .card { pointer-events: auto; background: var(--panel); backdrop-filter: blur(8px); border: 1px solid rgba(24,24,27,0.08); border-radius: 12px; padding: 10px 14px; display: flex; align-items: center; gap: 12px; box-shadow: 0 8px 24px rgba(15,23,42,0.08); }
    .title { font-weight: 700; font-size: 15px; }
    .badge { font-size: 11px; font-weight: 600; background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 999px; }
    .stat { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .stat strong { color: var(--ink); }
    button { border: 1px solid rgba(24,24,27,0.14); background: #fff; color: var(--ink); border-radius: 8px; padding: 6px 11px; font-size: 13px; font-weight: 600; cursor: pointer; }
    button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    .banner { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(15,23,42,0.42); z-index: 20; }
    .banner.show { display: flex; }
    .banner-box { background: #fff; border-radius: 16px; padding: 28px 32px; text-align: center; max-width: 360px; box-shadow: 0 20px 50px rgba(0,0,0,0.22); }
    .banner-box h2 { font-size: 22px; margin-bottom: 8px; }
    .banner-box p { font-size: 14px; color: var(--muted); margin-bottom: 18px; }
    .hint { position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%); background: var(--panel); padding: 7px 14px; border-radius: 999px; font-size: 12px; color: var(--muted); border: 1px solid rgba(24,24,27,0.08); }
  </style>
</head>
<body>
  <div id="stage"></div>
  <div class="hud">
    <div class="card">
      <span class="title">${title}</span>
      ${exampleBadge}
      <span class="stat">Lives: <strong id="hud-lives">3</strong></span>
      <span class="stat">Coins: <strong id="hud-coins">0/0</strong></span>
      <span class="stat">Time: <strong id="hud-time">0.0s</strong></span>
    </div>
    <div class="card">
      <button id="btn-mood">Day / Night</button>
      <button id="btn-restart" class="primary">Restart</button>
    </div>
  </div>
  <div id="banner" class="banner">
    <div class="banner-box">
      <h2 id="banner-title">Level Complete</h2>
      <p id="banner-msg"></p>
      <button id="btn-play-again" class="primary">Play Again</button>
    </div>
  </div>
  <div class="hint">Move with WASD / Arrow keys · Exported offline by dioraplay</div>

  <script id="level-data" type="application/json">${levelJson}</script>
  <script type="module">
    const LEVEL = JSON.parse(document.getElementById("level-data").textContent);
    const THREE_B64 = "${threeBase64}";
    const CORE_B64 = "${coreBase64}";

    const WALKABLE = new Set(["grass","path","bridge","coin","enemy","start","goal","hazard"]);
    function canStep(fx, fy, tx, ty) {
      if (tx < 0 || ty < 0 || tx >= LEVEL.width || ty >= LEVEL.height) return false;
      if (!WALKABLE.has(LEVEL.tiles[ty][tx])) return false;
      return Math.abs((LEVEL.heights[ty][tx] || 0) - (LEVEL.heights[fy][fx] || 0)) <= 1;
    }

    async function loadThree() {
      if (!THREE_B64) return null;
      let modText = atob(THREE_B64);
      if (CORE_B64) {
        const coreText = atob(CORE_B64);
        const coreUrl = URL.createObjectURL(new Blob([coreText], { type: "application/javascript" }));
        modText = modText.replace(/["']\.\/three\.core(?:\.min)?\.js["']/g, JSON.stringify(coreUrl));
      }
      const url = URL.createObjectURL(new Blob([modText], { type: "application/javascript" }));
      return import(url);
    }

    const THREE = await loadThree();
    const stage = document.getElementById("stage");
    const hudLives = document.getElementById("hud-lives");
    const hudCoins = document.getElementById("hud-coins");
    const hudTime = document.getElementById("hud-time");
    const banner = document.getElementById("banner");
    const bannerTitle = document.getElementById("banner-title");
    const bannerMsg = document.getElementById("banner-msg");

    if (THREE) {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 160);
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      stage.appendChild(renderer.domElement);

      const hemi = new THREE.HemisphereLight(0xfffbeb, 0x94a3b8, 1.0);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff7ed, 1.45);
      sun.position.set(14, 24, 12);
      sun.castShadow = true;
      scene.add(sun);

      let nightMode = LEVEL.timeOfDay > 0.6;
      function applyMood() {
        scene.background = new THREE.Color(nightMode ? 0x0f172a : 0xebe8e0);
        hemi.intensity = nightMode ? 0.45 : 1.05;
        sun.intensity = nightMode ? 0.55 : 1.45;
        sun.color.setHex(nightMode ? 0x93c5fd : 0xfff7ed);
      }
      applyMood();

      const palette = {
        forest: { grass: 0x62a856, path: 0xd8c39a, water: 0x3b82f6, tree: 0x1f6f3d },
        desert: { grass: 0xddb87c, path: 0xc89f63, water: 0x0ea5e9, tree: 0x4d7c0f },
        snow:   { grass: 0xe2e8f0, path: 0xcbd5e1, water: 0x38bdf8, tree: 0x1e4033 }
      }[LEVEL.theme] || { grass: 0x62a856, path: 0xd8c39a, water: 0x3b82f6, tree: 0x1f6f3d };

      const cx = LEVEL.width / 2;
      const cz = LEVEL.height / 2;
      const coinMeshes = [];
      const enemies = [];
      let start = { x: 1, y: 1 };
      let goal = { x: LEVEL.width - 2, y: LEVEL.height - 2 };

      for (let y = 0; y < LEVEL.height; y++) {
        for (let x = 0; x < LEVEL.width; x++) {
          const tile = LEVEL.tiles[y][x];
          const elev = LEVEL.heights[y][x] || 0;
          const h = tile === "water" ? 0.35 : 0.6 + elev * 0.55;
          const color = tile === "water" ? palette.water : tile === "path" ? palette.path : tile === "bridge" ? 0xa16207 : palette.grass;
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.98, h, 0.98),
            new THREE.MeshStandardMaterial({ color, roughness: tile === "water" ? 0.2 : 0.82 })
          );
          box.position.set(x - cx, h / 2, y - cz);
          box.receiveShadow = true;
          scene.add(box);

          const topY = h;
          if (tile === "tree") {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.55, 6), new THREE.MeshStandardMaterial({ color: 0x78350f }));
            trunk.position.set(x - cx, topY + 0.27, y - cz);
            scene.add(trunk);
            const crown = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, 7), new THREE.MeshStandardMaterial({ color: palette.tree }));
            crown.position.set(x - cx, topY + 0.9, y - cz);
            scene.add(crown);
          } else if (tile === "rock" || tile === "wall") {
            const m = new THREE.Mesh(
              tile === "wall" ? new THREE.BoxGeometry(0.92, 0.95, 0.92) : new THREE.DodecahedronGeometry(0.36, 0),
              new THREE.MeshStandardMaterial({ color: tile === "wall" ? 0x475569 : 0x64748b, roughness: 0.9 })
            );
            m.position.set(x - cx, topY + (tile === "wall" ? 0.47 : 0.26), y - cz);
            scene.add(m);
          } else if (tile === "hazard") {
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.42, 4), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
            m.position.set(x - cx, topY + 0.2, y - cz);
            scene.add(m);
          } else if (tile === "coin") {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.4, roughness: 0.25 }));
            m.rotation.z = Math.PI / 2;
            m.position.set(x - cx, topY + 0.45, y - cz);
            m.userData = { gx: x, gy: y, collected: false };
            scene.add(m);
            coinMeshes.push(m);
          } else if (tile === "enemy") {
            let minX = x, maxX = x;
            while (minX > Math.max(0, x - 3) && canStep(minX, y, minX - 1, y)) minX--;
            while (maxX < Math.min(LEVEL.width - 1, x + 3) && canStep(maxX, y, maxX + 1, y)) maxX++;
            const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 }));
            m.position.set(x - cx, topY + 0.42, y - cz);
            scene.add(m);
            enemies.push({ mesh: m, x, y, minX, maxX, topY, phase: x * 0.7 + y });
          } else if (tile === "start") {
            start = { x, y };
          } else if (tile === "goal") {
            goal = { x, y };
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
            pole.position.set(x - cx, topY + 0.65, y - cz);
            scene.add(pole);
            const flag = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.34, 0.06), new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.35 }));
            flag.position.set(x - cx + 0.28, topY + 1.1, y - cz);
            scene.add(flag);
          }
        }
      }

      const player = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.24, 0.36, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })
      );
      scene.add(player);

      let px = start.x, py = start.y, lives = 3, coins = 0, elapsed = 0, invuln = 0, done = false;
      const keys = new Set();
      window.addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
      window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

      function resetGame() {
        px = start.x; py = start.y; lives = 3; coins = 0; elapsed = 0; invuln = 0; done = false;
        coinMeshes.forEach((c) => { c.userData.collected = false; c.visible = true; });
        banner.classList.remove("show");
      }

      document.getElementById("btn-restart").onclick = resetGame;
      document.getElementById("btn-play-again").onclick = resetGame;
      document.getElementById("btn-mood").onclick = () => { nightMode = !nightMode; applyMood(); };
      window.addEventListener("resize", () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      });

      let last = performance.now();
      function loop(now) {
        requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!done) {
          elapsed += dt;
          if (invuln > 0) invuln -= dt;
          let dx = 0, dz = 0;
          if (keys.has("w") || keys.has("arrowup")) dz -= 1;
          if (keys.has("s") || keys.has("arrowdown")) dz += 1;
          if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
          if (keys.has("d") || keys.has("arrowright")) dx += 1;
          if (dx || dz) {
            const len = Math.hypot(dx, dz);
            const nx = px + (dx / len) * 4.4 * dt;
            const ny = py + (dz / len) * 4.4 * dt;
            if (canStep(Math.round(px), Math.round(py), Math.round(nx), Math.round(ny))) {
              px = nx; py = ny;
            }
          }
          const gx = Math.round(px), gy = Math.round(py);
          for (const c of coinMeshes) {
            c.rotation.y += dt * 3;
            if (!c.userData.collected && Math.hypot(c.userData.gx - px, c.userData.gy - py) < 0.6) {
              c.userData.collected = true;
              c.visible = false;
              coins++;
            }
          }
          for (const e of enemies) {
            const span = e.maxX - e.minX;
            const ex = span > 0 ? e.minX + (0.5 + 0.5 * Math.sin(elapsed * 2.1 + e.phase)) * span : e.x;
            e.mesh.position.x = ex - cx;
            if (invuln <= 0 && Math.hypot(ex - px, e.y - py) < 0.62) {
              lives--; invuln = 0.85;
              if (lives <= 0) { done = true; bannerTitle.textContent = "Try Again"; bannerMsg.textContent = "You ran out of lives after " + elapsed.toFixed(1) + "s."; banner.classList.add("show"); }
            }
          }
          if (invuln <= 0 && LEVEL.tiles[gy]?.[gx] === "hazard") {
            lives--; invuln = 0.85; px = start.x; py = start.y;
            if (lives <= 0) { done = true; bannerTitle.textContent = "Try Again"; bannerMsg.textContent = "Hit a hazard after " + elapsed.toFixed(1) + "s."; banner.classList.add("show"); }
          }
          if (gx === goal.x && gy === goal.y) {
            done = true; bannerTitle.textContent = "Level Complete!"; bannerMsg.textContent = "Cleared in " + elapsed.toFixed(1) + "s with " + coins + "/" + coinMeshes.length + " coins."; banner.classList.add("show");
          }
        }
        const elev = LEVEL.heights[Math.round(py)]?.[Math.round(px)] || 0;
        player.position.set(px - cx, 0.6 + elev * 0.55 + 0.42, py - cz);
        camera.position.lerp(new THREE.Vector3(player.position.x + 7.5, 11.5, player.position.z + 10.5), 0.08);
        camera.lookAt(player.position.x, 0.6, player.position.z);
        hudLives.textContent = String(Math.max(0, lives));
        hudCoins.textContent = coins + "/" + coinMeshes.length;
        hudTime.textContent = elapsed.toFixed(1) + "s";
        renderer.render(scene, camera);
      }
      requestAnimationFrame(loop);
    }
  </script>
</body>
</html>
`;
}
