import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDioramaDescriptor,
  createEmptyLevel,
  parseLevelJson,
  serializeLevelJson,
} from "../src/core/level.js";
import { decodePngToLevel, encodeLevelToPng } from "../src/core/png.js";
import { formatPlaytestMarkdown, runBotSwarm } from "../src/core/simulation.js";
import { exportStandaloneHtml } from "../src/core/exporter.js";
import { EXAMPLE_LEVELS } from "../src/examples.js";

test("JSON parsing and round-trip validation preserves tiles, heights, and example label", () => {
  const sample = EXAMPLE_LEVELS[0];
  const json = serializeLevelJson(sample);
  const parsed = parseLevelJson(json);

  assert.equal(parsed.width, sample.width);
  assert.equal(parsed.height, sample.height);
  assert.equal(parsed.name, sample.name);
  assert.equal(parsed.isExampleData, true);
  assert.equal(parsed.exampleLabel, "Example data");
  assert.deepEqual(parsed.tiles, sample.tiles);
  assert.deepEqual(parsed.heights, sample.heights);

  assert.throws(() => parseLevelJson("not json"), /Invalid JSON/);
  assert.throws(
    () => parseLevelJson(JSON.stringify({ tiles: [["invalid_tile"]] })),
    /height between 4 and 32/
  );
});

test("Color-coded PNG encoding and decoding round-trips tile map deterministically", () => {
  const original = EXAMPLE_LEVELS[0];
  const pngBytes = encodeLevelToPng(original, 1);
  assert.equal(pngBytes[0], 137);
  assert.equal(pngBytes[1], 80); // P
  assert.equal(pngBytes[2], 78); // N
  assert.equal(pngBytes[3], 71); // G

  const decoded = decodePngToLevel(pngBytes, "Decoded Crossing");
  const scaled = decodePngToLevel(encodeLevelToPng(original, 4), "Scaled Crossing");
  assert.equal(scaled.width, 24);
  assert.equal(scaled.height, 16);
  assert.equal(decoded.width, original.width);
  assert.equal(decoded.height, original.height);
  assert.deepEqual(decoded.tiles, original.tiles);
});

test("3D diorama descriptor classifies ground, water, bridges, obstacles, coins, enemies, start, and goal", () => {
  const desc = buildDioramaDescriptor(EXAMPLE_LEVELS[0]);
  assert.equal(desc.width, 24);
  assert.equal(desc.height, 16);
  assert.ok(desc.groundBlocks.length > 100);
  assert.ok(desc.waterTiles.length > 30);
  assert.ok(desc.bridges.length >= 4);
  assert.ok(desc.trees.length >= 10);
  assert.ok(desc.coins.length >= 4);
  assert.ok(desc.enemies.length >= 2);
  assert.ok(desc.start !== null);
  assert.ok(desc.goal !== null);
});

test("30-bot simulation is strictly deterministic for the same seed", () => {
  const level = EXAMPLE_LEVELS[0];
  const runA = runBotSwarm(level, { botCount: 30, seed: 20261231 });
  const runB = runBotSwarm(level, { botCount: 30, seed: 20261231 });

  assert.equal(runA.bots.length, 30);
  assert.deepEqual(runA.stats, runB.stats);
  assert.deepEqual(runA.heatmap, runB.heatmap);
  assert.deepEqual(runA.bots, runB.bots);
});

test("Fixing the broken bridge and south bottleneck dramatically improves bot completion and heatmap", () => {
  const broken = structuredClone(EXAMPLE_LEVELS[0]);
  const before = runBotSwarm(broken, { botCount: 30, seed: 20261231 });

  assert.ok(before.stats.topTroubleSpots.length > 0, "Broken level should expose trouble spots");
  assert.ok(before.heatmap.maxTrouble > 0, "Heatmap should record failures");

  // Fix: add north bridge across river at row 3 (x = 8, 9, 10) and clear south choke enemies/hazards
  const fixed = structuredClone(broken);
  fixed.tiles[3][8] = "bridge";
  fixed.tiles[3][9] = "bridge";
  fixed.tiles[3][10] = "bridge";
  // Adding the 3 missing north bridge tiles at row 3 (x = 8..10) gives bots a safe crossing

  const after = runBotSwarm(fixed, { botCount: 30, seed: 20261231 });
  assert.ok(
    after.stats.completionRate > before.stats.completionRate + 20,
    `Expected big improvement: before=${before.stats.completionRate}%, after=${after.stats.completionRate}%`
  );
  assert.ok(
    after.heatmap.maxTrouble < before.heatmap.maxTrouble,
    `Expected lower max trouble: before=${before.heatmap.maxTrouble}, after=${after.heatmap.maxTrouble}`
  );

  const md = formatPlaytestMarkdown(fixed, after, before);
  assert.match(md, /Completion rate:/);
  assert.match(md, /Example data/);
});

test("Unreachable goal marks bots as stuck at the blocking edge", () => {
  const level = createEmptyLevel(12, 8, "Blocked River");
  for (let y = 0; y < 8; y++) level.tiles[y][6] = "water";
  const result = runBotSwarm(level, { botCount: 15, seed: 42 });
  assert.equal(result.stats.reachableGoal, false);
  assert.equal(result.stats.completed, 0);
  assert.equal(result.stats.stuck, 15);
  assert.ok(result.stats.topTroubleSpots[0].reason.includes("water gap"));
});

test("Standalone HTML export escapes title, embeds level JSON, and keeps Example data badge", () => {
  const level = structuredClone(EXAMPLE_LEVELS[0]);
  level.name = "Crossing <script>alert(1)</script>";
  const html = exportStandaloneHtml(level);

  assert.match(html, /^<!doctype html>/i);
  assert.ok(!html.includes("<script>alert(1)</script>"), "Raw script tag must be escaped");
  assert.ok(html.includes("Example data"), "Example data label must be preserved");
  assert.ok(html.includes('id="level-data"'), "Level JSON must be embedded");
});
