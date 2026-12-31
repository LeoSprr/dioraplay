import {
  BotOutcome,
  BotPersona,
  BotPoint,
  BotTrace,
  HeatmapData,
  LevelData,
  SimulationResult,
  TileType,
  TroubleSpot,
} from "./types.js";
import { isWalkableTile } from "./level.js";

export interface EnemyPatrol {
  id: number;
  originX: number;
  originY: number;
  axis: "x" | "y";
  min: number;
  max: number;
  speed: number; // tiles per second
  phase: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canStep(level: LevelData, fx: number, fy: number, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return false;
  const tile = level.tiles[ty][tx];
  if (!isWalkableTile(tile)) return false;
  const hFrom = level.heights[fy]?.[fx] ?? 0;
  const hTo = level.heights[ty]?.[tx] ?? 0;
  return Math.abs(hTo - hFrom) <= 1;
}

export function buildEnemyPatrols(level: LevelData): EnemyPatrol[] {
  const patrols: EnemyPatrol[] = [];
  let id = 0;
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.tiles[y][x] !== "enemy") continue;
      // Measure walkable span horizontally and vertically (up to 3 tiles each way)
      let minX = x;
      while (minX > Math.max(0, x - 3) && canStep(level, minX, y, minX - 1, y) && level.tiles[y][minX - 1] !== "hazard") {
        minX--;
      }
      let maxX = x;
      while (maxX < Math.min(level.width - 1, x + 3) && canStep(level, maxX, y, maxX + 1, y) && level.tiles[y][maxX + 1] !== "hazard") {
        maxX++;
      }
      let minY = y;
      while (minY > Math.max(0, y - 3) && canStep(level, x, minY, x, minY - 1) && level.tiles[minY - 1][x] !== "hazard") {
        minY--;
      }
      let maxY = y;
      while (maxY < Math.min(level.height - 1, y + 3) && canStep(level, x, maxY, x, maxY + 1) && level.tiles[maxY + 1][x] !== "hazard") {
        maxY++;
      }

      const spanX = maxX - minX;
      const spanY = maxY - minY;
      const axis: "x" | "y" = spanY > spanX ? "y" : "x";
      patrols.push({
        id: id++,
        originX: x,
        originY: y,
        axis,
        min: axis === "x" ? minX : minY,
        max: axis === "x" ? maxX : maxY,
        speed: 2.1,
        phase: (x * 0.7 + y * 1.1) % (Math.PI * 2),
      });
    }
  }
  return patrols;
}

export function getEnemyPosition(patrol: EnemyPatrol, timeSec: number): { x: number; y: number } {
  const span = patrol.max - patrol.min;
  if (span <= 0) return { x: patrol.originX, y: patrol.originY };
  const period = (span * 2) / patrol.speed;
  const cycle = ((timeSec + patrol.phase) % period + period) % period;
  const u = cycle / period;
  const offset = u < 0.5 ? u * 2 * span : (1 - (u - 0.5) * 2) * span;
  const pos = patrol.min + offset;
  return patrol.axis === "x" ? { x: pos, y: patrol.originY } : { x: patrol.originX, y: pos };
}

interface AStarOptions {
  avoidHazards?: boolean;
  hazardPenalty?: number;
  enemyPenalty?: number;
}

export function findGridPath(
  level: LevelData,
  start: { x: number; y: number },
  goal: { x: number; y: number },
  opts: AStarOptions = {}
): { x: number; y: number }[] | null {
  const W = level.width;
  const H = level.height;
  const key = (x: number, y: number) => y * W + x;
  const startKey = key(start.x, start.y);
  const goalKey = key(goal.x, goal.y);

  const open: number[] = [startKey];
  const inOpen = new Uint8Array(W * H);
  const closed = new Uint8Array(W * H);
  inOpen[startKey] = 1;

  const cameFrom = new Int32Array(W * H).fill(-1);
  const gScore = new Float32Array(W * H).fill(Infinity);
  const fScore = new Float32Array(W * H).fill(Infinity);

  gScore[startKey] = 0;
  fScore[startKey] = Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const hazardPenalty = opts.hazardPenalty ?? 6;
  const enemyPenalty = opts.enemyPenalty ?? 3.5;

  while (open.length > 0) {
    let bestIdx = 0;
    let bestKey = open[0];
    let bestF = fScore[bestKey];
    for (let i = 1; i < open.length; i++) {
      const k = open[i];
      if (fScore[k] < bestF) {
        bestF = fScore[k];
        bestKey = k;
        bestIdx = i;
      }
    }

    if (bestKey === goalKey) {
      const path: { x: number; y: number }[] = [];
      let cur = goalKey;
      while (cur !== -1) {
        path.push({ x: cur % W, y: Math.floor(cur / W) });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    open.splice(bestIdx, 1);
    inOpen[bestKey] = 0;
    closed[bestKey] = 1;

    const cx = bestKey % W;
    const cy = Math.floor(bestKey / W);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!canStep(level, cx, cy, nx, ny)) continue;
      const nKey = key(nx, ny);
      if (closed[nKey]) continue;

      const tile = level.tiles[ny][nx];
      if (opts.avoidHazards && tile === "hazard") continue;

      let stepCost = 1;
      if (tile === "hazard") stepCost += hazardPenalty;
      if (tile === "enemy") stepCost += enemyPenalty;
      if (tile === "path" || tile === "bridge") stepCost *= 0.92;

      const tentative = gScore[bestKey] + stepCost;
      if (tentative < gScore[nKey]) {
        cameFrom[nKey] = bestKey;
        gScore[nKey] = tentative;
        fScore[nKey] = tentative + Math.abs(goal.x - nx) + Math.abs(goal.y - ny);
        if (!inOpen[nKey]) {
          open.push(nKey);
          inOpen[nKey] = 1;
        }
      }
    }
  }

  return null;
}

export function findReachableTiles(
  level: LevelData,
  start: { x: number; y: number }
): Set<number> {
  const W = level.width;
  const visited = new Set<number>();
  const queue: { x: number; y: number }[] = [start];
  visited.add(start.y * W + start.x);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const k = ny * W + nx;
      if (visited.has(k)) continue;
      if (!canStep(level, cur.x, cur.y, nx, ny)) continue;
      visited.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

function findClosestReachableToTarget(
  level: LevelData,
  reachable: Set<number>,
  target: { x: number; y: number }
): { x: number; y: number } {
  const W = level.width;
  let best = { x: target.x, y: target.y };
  let bestDist = Infinity;
  for (const k of reachable) {
    const x = k % W;
    const y = Math.floor(k / W);
    const d = Math.hypot(target.x - x, target.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = { x, y };
    }
  }
  return best;
}

function locateTile(level: LevelData, target: TileType): { x: number; y: number } | null {
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.tiles[y][x] === target) return { x, y };
    }
  }
  return null;
}

function locateAllTiles(level: LevelData, target: TileType): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.tiles[y][x] === target) out.push({ x, y });
    }
  }
  return out;
}

export interface RunBotSwarmOptions {
  botCount?: number;
  seed?: number;
  maxTimeSec?: number;
}

export function runBotSwarm(level: LevelData, options: RunBotSwarmOptions = {}): SimulationResult {
  const botCount = Math.max(1, Math.min(60, options.botCount ?? 30));
  const baseSeed = options.seed ?? 20261231;
  const maxTimeSec = options.maxTimeSec ?? 22;

  const start = locateTile(level, "start") ?? { x: 1, y: Math.floor(level.height / 2) };
  const goal = locateTile(level, "goal") ?? { x: level.width - 2, y: Math.floor(level.height / 2) };
  const allCoins = locateAllTiles(level, "coin");
  const patrols = buildEnemyPatrols(level);

  const reachable = findReachableTiles(level, start);
  const reachableGoal = reachable.has(goal.y * level.width + goal.x);
  const unreachableCoins = allCoins.filter((c) => !reachable.has(c.y * level.width + c.x));

  const visits = Array.from({ length: level.height }, () => Array.from({ length: level.width }, () => 0));
  const deaths = Array.from({ length: level.height }, () => Array.from({ length: level.width }, () => 0));
  const stuck = Array.from({ length: level.height }, () => Array.from({ length: level.width }, () => 0));

  const personas: BotPersona[] = ["speedrunner", "collector", "wanderer"];
  const bots: BotTrace[] = [];

  const dt = 0.1; // 10 Hz deterministic physics tick
  const maxTicks = Math.floor(maxTimeSec / dt);

  for (let i = 0; i < botCount; i++) {
    const persona = personas[i % personas.length];
    const botSeed = (baseSeed + (i + 1) * 7919) >>> 0;
    const rng = mulberry32(botSeed);

    // Build waypoint sequence
    const waypoints: { x: number; y: number }[] = [];
    const targetCoins =
      persona === "collector"
        ? allCoins.filter((c) => reachable.has(c.y * level.width + c.x))
        : persona === "wanderer"
          ? allCoins.filter((c) => reachable.has(c.y * level.width + c.x) && rng() < 0.45)
          : [];

    // Greedy nearest-coin ordering
    let curPlan = { ...start };
    const remainingCoins = [...targetCoins];
    while (remainingCoins.length > 0) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let c = 0; c < remainingCoins.length; c++) {
        const d = Math.hypot(remainingCoins[c].x - curPlan.x, remainingCoins[c].y - curPlan.y);
        if (d < bestD) {
          bestD = d;
          bestIdx = c;
        }
      }
      const nextCoin = remainingCoins.splice(bestIdx, 1)[0];
      const seg = findGridPath(level, curPlan, nextCoin, {
        avoidHazards: persona === "collector",
        hazardPenalty: persona === "speedrunner" ? 2.5 : 8,
      });
      if (seg && seg.length > 1) {
        waypoints.push(...seg.slice(1));
        curPlan = nextCoin;
      }
    }

    // Final leg toward goal (or closest reachable edge if blocked)
    const finalTarget = reachableGoal ? goal : findClosestReachableToTarget(level, reachable, goal);
    const goalSeg =
      findGridPath(level, curPlan, finalTarget, {
        avoidHazards: persona === "collector" && rng() < 0.5,
        hazardPenalty: persona === "speedrunner" ? 1.8 : persona === "wanderer" ? 2.5 : 6,
        enemyPenalty: persona === "speedrunner" ? 1.2 : 3.2,
      }) ??
      findGridPath(level, curPlan, finalTarget, { avoidHazards: false, hazardPenalty: 2.0 });

    if (goalSeg && goalSeg.length > 1) {
      waypoints.push(...goalSeg.slice(1));
    }

    // Simulate tick-by-tick movement with persona noise, enemy collisions, hazards & stuck detection
    let px = start.x;
    let py = start.y;
    let lives = 3;
    let botDeaths = 0;
    let invulnTimer = 0;
    let wpIdx = 0;
    let stuckTimer = 0;
    let lastAnchorX = px;
    let lastAnchorY = py;
    const collectedCoinKeys = new Set<number>();
    const baseSpeed = persona === "speedrunner" ? 4.3 : persona === "collector" ? 3.5 : 3.1;
    const jitterAmp = persona === "wanderer" ? 0.34 : persona === "speedrunner" ? 0.14 : 0.18;
    const startDelay = (i % 5) * 0.18 + rng() * 0.12;

    const path: BotPoint[] = [{ x: px, y: py, t: 0 }];
    let outcome: BotOutcome = "stuck";
    let failAt: { x: number; y: number; reason: string } | null = null;
    let finalTime = maxTimeSec;

    for (let tick = 1; tick <= maxTicks; tick++) {
      const t = Number((tick * dt).toFixed(2));
      if (t < startDelay) {
        if (tick % 3 === 0) path.push({ x: px, y: py, t });
        continue;
      }

      if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);

      if (wpIdx < waypoints.length) {
        const target = waypoints[wpIdx];
        const dx = target.x - px;
        const dy = target.y - py;
        const dist = Math.hypot(dx, dy);
        const step = baseSpeed * dt;

        if (dist <= step) {
          px = target.x;
          py = target.y;
          wpIdx++;
        } else {
          // Slight seeded lateral wander for realistic playtester spread
          const nx = dx / dist;
          const ny = dy / dist;
          const wobble = (rng() - 0.5) * jitterAmp;
          const candX = px + (nx - ny * wobble) * step;
          const candY = py + (ny + nx * wobble) * step;
          const tx = Math.max(0, Math.min(level.width - 1, Math.round(candX)));
          const ty = Math.max(0, Math.min(level.height - 1, Math.round(candY)));
          const curTx = Math.max(0, Math.min(level.width - 1, Math.round(px)));
          const curTy = Math.max(0, Math.min(level.height - 1, Math.round(py)));
          if (canStep(level, curTx, curTy, tx, ty)) {
            px = candX;
            py = candY;
          } else {
            px += nx * step * 0.85;
            py += ny * step * 0.85;
          }
        }
      }

      const gx = Math.max(0, Math.min(level.width - 1, Math.round(px)));
      const gy = Math.max(0, Math.min(level.height - 1, Math.round(py)));
      visits[gy][gx]++;

      const curTile = level.tiles[gy][gx];
      if (curTile === "coin") {
        collectedCoinKeys.add(gy * level.width + gx);
      }

      // Check goal reached
      if (gx === goal.x && gy === goal.y) {
        outcome = "completed";
        finalTime = t;
        path.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), t });
        break;
      }

      // Check hazard / patrolling enemy hit
      if (invulnTimer <= 0) {
        let hitReason: string | null = null;
        if (curTile === "hazard") {
          hitReason = "Hazard tile";
        } else {
          for (const patrol of patrols) {
            const ep = getEnemyPosition(patrol, t);
            if (Math.hypot(ep.x - px, ep.y - py) < 0.62) {
              hitReason = "Patrolling enemy";
              break;
            }
          }
        }

        if (hitReason) {
          lives--;
          botDeaths++;
          deaths[gy][gx]++;
          invulnTimer = 0.75;
          if (lives <= 0) {
            outcome = "died";
            finalTime = t;
            failAt = { x: gx, y: gy, reason: hitReason };
            path.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), t });
            break;
          } else {
            // Knock back slightly along waypoints
            wpIdx = Math.max(0, wpIdx - 1);
          }
        }
      }

      // Stuck detection: measure actual movement progress so coin-detouring collectors aren't falsely flagged
      const moved = Math.hypot(px - lastAnchorX, py - lastAnchorY);
      if (moved >= 0.45) {
        lastAnchorX = px;
        lastAnchorY = py;
        stuckTimer = 0;
      } else {
        stuckTimer += dt;
      }

      if (!reachableGoal && wpIdx >= waypoints.length && stuckTimer >= 1.6) {
        outcome = "stuck";
        finalTime = t;
        stuck[gy][gx]++;
        failAt = { x: gx, y: gy, reason: "Blocked path (unreachable goal)" };
        path.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), t });
        break;
      }

      if (stuckTimer >= 4.2) {
        outcome = "stuck";
        finalTime = t;
        stuck[gy][gx]++;
        failAt = { x: gx, y: gy, reason: "Stalled / bottleneck" };
        path.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), t });
        break;
      }

      if (tick % 2 === 0) {
        path.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), t });
      }
    }

    if (outcome === "stuck" && !failAt) {
      const gx = Math.max(0, Math.min(level.width - 1, Math.round(px)));
      const gy = Math.max(0, Math.min(level.height - 1, Math.round(py)));
      stuck[gy][gx]++;
      failAt = { x: gx, y: gy, reason: reachableGoal ? "Timed out" : "Blocked path (unreachable goal)" };
    }

    bots.push({
      id: i + 1,
      persona,
      seed: botSeed,
      outcome,
      timeSec: Number(finalTime.toFixed(2)),
      coinsCollected: collectedCoinKeys.size,
      deaths: botDeaths,
      failAt,
      path,
    });
  }

  // Aggregate heatmap trouble score & top trouble spots
  const troubleScore: number[][] = Array.from({ length: level.height }, () =>
    Array.from({ length: level.width }, () => 0)
  );
  let maxTrouble = 0;
  const spots: TroubleSpot[] = [];

  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const d = deaths[y][x];
      const s = stuck[y][x];
      const score = d * 2 + s * 3;
      troubleScore[y][x] = score;
      if (score > maxTrouble) maxTrouble = score;
      if (score > 0) {
        const tile = level.tiles[y][x];
        let reason = "High failure rate";
        if (s > d) {
          // Check if adjacent to water
          const nearWater =
            (x > 0 && level.tiles[y][x - 1] === "water") ||
            (x + 1 < level.width && level.tiles[y][x + 1] === "water") ||
            (y > 0 && level.tiles[y - 1][x] === "water") ||
            (y + 1 < level.height && level.tiles[y + 1][x] === "water");
          reason = nearWater ? "Blocked by water gap (add bridge)" : "Dead end / unreachable goal";
        } else if (tile === "hazard") {
          reason = "Spike hazard deaths";
        } else {
          reason = "Patrolling enemy bottleneck";
        }
        spots.push({ x, y, tile, deaths: d, stuck: s, score, reason });
      }
    }
  }

  spots.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);

  const completedBots = bots.filter((b) => b.outcome === "completed");
  const diedCount = bots.filter((b) => b.outcome === "died").length;
  const stuckCount = bots.filter((b) => b.outcome === "stuck").length;
  const completionRate = Number(((completedBots.length / bots.length) * 100).toFixed(1));

  let medianTimeSec: number | null = null;
  if (completedBots.length > 0) {
    const times = completedBots.map((b) => b.timeSec).sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    medianTimeSec =
      times.length % 2 === 1
        ? times[mid]
        : Number(((times[mid - 1] + times[mid]) / 2).toFixed(2));
  }

  const avgCoinsCollected = Number(
    (bots.reduce((sum, b) => sum + b.coinsCollected, 0) / bots.length).toFixed(1)
  );

  const heatmap: HeatmapData = {
    width: level.width,
    height: level.height,
    visits,
    deaths,
    stuck,
    troubleScore,
    maxTrouble,
  };

  return {
    seed: baseSeed,
    bots,
    heatmap,
    stats: {
      totalBots: bots.length,
      completed: completedBots.length,
      died: diedCount,
      stuck: stuckCount,
      completionRate,
      medianTimeSec,
      totalCoins: allCoins.length,
      avgCoinsCollected,
      reachableGoal,
      unreachableCoins,
      topTroubleSpots: spots.slice(0, 5),
    },
  };
}

export function formatPlaytestMarkdown(
  level: LevelData,
  result: SimulationResult,
  previous?: SimulationResult | null
): string {
  const s = result.stats;
  const exTag = level.isExampleData ? " (" + (level.exampleLabel ?? "Example data") + ")" : "";
  const prevTag = previous ? " (was " + previous.stats.completionRate + "%)" : "";
  const medianStr = s.medianTimeSec !== null ? s.medianTimeSec + "s" : "N/A (no finishers)";
  const lines: string[] = [
    "# Playtest Report — " + level.name + exTag,
    "",
    "- **Simulated playtesters:** " + s.totalBots + " deterministic bots (seed `" + result.seed + "`)",
    "- **Completion rate:** " + s.completionRate + "% (" + s.completed + "/" + s.totalBots + ")" + prevTag,
    "- **Died / Stuck:** " + s.died + " died, " + s.stuck + " stuck",
    "- **Median clear time:** " + medianStr,
    "- **Goal reachable:** " + (s.reachableGoal ? "Yes" : "No"),
    "- **Coins:** " + s.avgCoinsCollected + " avg collected / " + s.totalCoins + " total (" + s.unreachableCoins.length + " unreachable)",
    "",
    "## Top Trouble Spots",
  ];

  if (s.topTroubleSpots.length === 0) {
    lines.push("- None detected. All bots navigated cleanly.");
  } else {
    for (const spot of s.topTroubleSpots) {
      lines.push(
        "- **(" + spot.x + ", " + spot.y + ")** [" + spot.tile + "] — " + spot.reason + " (" + spot.deaths + " hits, " + spot.stuck + " stuck)"
      );
    }
  }

  return lines.join("\n") + "\n";
}
