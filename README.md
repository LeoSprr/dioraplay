# dioraplay

Paint a 2D tile map, raise it into a playable Three.js 3D diorama with one click, stress-test it with **30 deterministic playtest bots** and a live failure heatmap, and export the whole game as a single offline HTML file.

No AI model, no account, no cloud, no GPU required.

![dioraplay demo — Example level data shown](assets/demo.gif)

*Demo uses the included `Broken Crossing` level (**Example data**).*

## Why

Coding agents and level prototypes can build a map in minutes, yet a single missing bridge or tight enemy patrol can make it unplayable. Instead of re-prompting or opening a heavy game engine, **dioraplay** lets you paint or import a map, play it immediately, watch 30 simulated playtesters expose the exact trouble tiles, fix the map live, and share a standalone HTML file with beta testers.

## Quick Start

Requires **Node.js 20+**.

Run directly from GitHub:

```bash
npx github:LeoSprr/dioraplay
```

Or clone and run locally:

```bash
git clone https://github.com/LeoSprr/dioraplay.git
cd dioraplay
npm install
npm start
```

Open a specific JSON level or color-coded PNG map directly:

```bash
npx github:LeoSprr/dioraplay examples/broken-crossing.json
npx github:LeoSprr/dioraplay examples/broken-crossing.png --port 4173
```

## Features

| Feature | Details |
|---|---|
| **2D Paint & 3D Edit** | 24×16 (or custom up to 48×32) tile grid with grass, path, water, bridge, tree, rock, wall, hazard, coin, patrolling enemy, start, goal, and 3 elevation levels (`0..2`). Undo/redo included. |
| **One-click 3D Diorama** | Low-poly procedural Three.js scene with spring-up rise animation, animated water, spinning coins, shadows, orbit/zoom, and click-to-edit directly in 3D. |
| **Instant Play Mode** | WASD / Arrow keys or click-to-move character with shared collision rules, 3 lives, coin counter, timer, particle bursts, and Web Audio synth SFX. |
| **30 Simulated Playtesters** | Seeded deterministic bot swarm (speedrunners, coin collectors, and noisy wanderers) using A* pathfinding and the exact same physics/enemy rules as the player. |
| **Heatmap & Trouble Spots** | 3D/2D failure heatmap showing deaths and stuck tiles, completion rate with before/after delta, median clear time, unreachable coin detection, and click-to-focus camera. |
| **Agent-Ready Markdown Report** | Copy a structured playtest summary (stats + top trouble coordinates) straight into a coding agent. |
| **Atmosphere & Mood** | Forest, Desert, and Snow themes, continuous Day–Night lighting slider, and Clear / Rain / Snow weather particles. |
| **Single-File HTML Export** | Downloads a self-contained offline playable HTML file with Three.js embedded (preserves `Example data` labels when exporting example maps). |
| **JSON & Color-Coded PNG Import** | Deterministic schema-validated JSON and pixel color-legend PNG importer (no AI image guessing). |

## Map Format

Levels are plain JSON (`examples/broken-crossing.json`, `examples/canyon-coins.json`, `examples/frost-citadel.json` — all marked as **Example data**). A coding agent can generate or edit a level by writing:

```json
{
  "version": 1,
  "name": "River Trial",
  "width": 12,
  "height": 8,
  "theme": "forest",
  "timeOfDay": 0.22,
  "weather": "clear",
  "tiles": [
    ["tree","grass","grass","water","grass","grass","grass","grass","grass","grass","grass","tree"],
    ["grass","start","path","bridge","path","coin","path","enemy","path","path","goal","grass"]
  ],
  "heights": [
    [0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,1,0]
  ]
}
```

Supported tile names: `grass`, `path`, `water`, `bridge`, `tree`, `rock`, `wall`, `hazard`, `coin`, `enemy`, `start`, `goal`.

For deterministic PNG import (such as `examples/broken-crossing.png`), click **PNG Legend** in the left sidebar to see the exact RGB swatch for each tile type.

## Development & Tests

```bash
npm test
```

Runs unit tests covering JSON schema validation, color-coded PNG round-trip encoding/decoding, 3D diorama descriptor generation, seeded bot determinism, before/after heatmap improvement, unreachable-goal detection, and XSS-safe HTML export.

A sample GitHub Actions workflow is provided in `examples/ci.yml`.

## License & Credits

- **License:** [MIT](LICENSE)
- **3D Rendering:** [Three.js](https://threejs.org/) (MIT License) — served locally from `node_modules` with no CDN dependency.
