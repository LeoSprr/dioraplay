#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { LevelData } from "./core/types.js";
import { parseLevelJson } from "./core/level.js";
import { decodePngToLevel } from "./core/png.js";
import { startDioraplayServer } from "./server.js";

function openBrowser(url: string): void {
  const cmd =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd"
        : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
    child.unref();
  } catch {
    // Headless or browser unavailable; URL is printed below
  }
}

function printHelp(): void {
  console.log(`dioraplay — paint a 2D map, raise it into a playable 3D diorama, test with 30 bots

Usage:
  dioraplay [level.json | map.png] [options]

Options:
  --port <number>   Preferred local port on 127.0.0.1 (default: 4173)
  --no-open         Do not automatically open the browser
  -h, --help        Show this help text
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let fileArg: string | null = null;
  let port = 4173;
  let shouldOpen = true;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      printHelp();
      return;
    } else if (a === "--no-open") {
      shouldOpen = false;
    } else if (a === "--port" && args[i + 1]) {
      const p = Number(args[++i]);
      if (Number.isFinite(p) && p >= 0 && p <= 65535) port = Math.floor(p);
    } else if (!a.startsWith("-") && !fileArg) {
      fileArg = a;
    }
  }

  let initialLevel: LevelData | null = null;
  if (fileArg) {
    const abs = path.resolve(process.cwd(), fileArg);
    if (!fs.existsSync(abs)) {
      console.error(`dioraplay: file not found: ${abs}`);
      process.exit(1);
    }
    const ext = path.extname(abs).toLowerCase();
    if (ext === ".png") {
      const bytes = new Uint8Array(fs.readFileSync(abs));
      initialLevel = decodePngToLevel(bytes, path.basename(abs, ext));
    } else {
      initialLevel = parseLevelJson(fs.readFileSync(abs, "utf8"));
    }
  }

  const { url } = await startDioraplayServer({ port, initialLevel });
  console.log(`dioraplay running at ${url}`);
  if (initialLevel) {
    console.log(`Loaded level: ${initialLevel.name} (${initialLevel.width}x${initialLevel.height})`);
  } else {
    console.log("Loaded default example level (Broken Crossing — Example data)");
  }
  if (shouldOpen) {
    openBrowser(url);
  }
}

main().catch((err) => {
  console.error("dioraplay error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
