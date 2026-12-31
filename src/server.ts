import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { LevelData, PNG_COLOR_LEGEND } from "./core/types.js";
import { parseLevelJson, validateLevel } from "./core/level.js";
import { decodePngToLevel } from "./core/png.js";
import { formatPlaytestMarkdown, runBotSwarm } from "./core/simulation.js";
import { exportStandaloneHtml } from "./core/exporter.js";
import { EXAMPLE_LEVELS } from "./examples.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "../../src/web");
const require = createRequire(import.meta.url);

function resolveThreeBuildDir(): string {
  return path.dirname(require.resolve("three"));
}

let cachedThreeBundle: { moduleSource: string; coreSource: string } | null = null;
function getThreeBundle(): { moduleSource: string; coreSource: string } {
  if (!cachedThreeBundle) {
    const dir = resolveThreeBuildDir();
    const modFile = fs.existsSync(path.join(dir, "three.module.min.js"))
      ? "three.module.min.js"
      : "three.module.js";
    const coreFile = fs.existsSync(path.join(dir, "three.core.min.js"))
      ? "three.core.min.js"
      : "three.core.js";
    cachedThreeBundle = {
      moduleSource: fs.readFileSync(path.join(dir, modFile), "utf8"),
      coreSource: fs.existsSync(path.join(dir, coreFile))
        ? fs.readFileSync(path.join(dir, coreFile), "utf8")
        : "",
    };
  }
  return cachedThreeBundle;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function readBody(req: http.IncomingMessage, maxBytes = 8 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request payload too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

export interface ServerOptions {
  port?: number;
  initialLevel?: LevelData | null;
}

export function createDioraplayServer(options: ServerOptions = {}): http.Server {
  const initialLevel = options.initialLevel ?? null;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;

      if (req.method === "GET" && pathname === "/vendor/three.module.min.js") {
        const body = getThreeBundle().moduleSource;
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        });
        res.end(body);
        return;
      }

      if (req.method === "GET" && pathname === "/vendor/three.core.min.js") {
        const body = getThreeBundle().coreSource;
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        });
        res.end(body);
        return;
      }

      if (req.method === "GET" && pathname === "/api/bootstrap") {
        sendJson(res, 200, {
          initialLevel: initialLevel ?? EXAMPLE_LEVELS[0],
          examples: EXAMPLE_LEVELS,
          legend: PNG_COLOR_LEGEND,
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/import/json") {
        const raw = await readBody(req);
        const level = parseLevelJson(raw);
        sendJson(res, 200, { level });
        return;
      }

      if (req.method === "POST" && pathname === "/api/import/png") {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as { base64?: string; name?: string };
        if (typeof parsed.base64 !== "string" || !parsed.base64) {
          sendJson(res, 400, { error: "Missing 'base64' PNG data." });
          return;
        }
        const cleaned = parsed.base64.replace(/^data:image\/png;base64,/, "");
        const bytes = new Uint8Array(Buffer.from(cleaned, "base64"));
        const level = decodePngToLevel(bytes, parsed.name || "PNG Imported Diorama");
        sendJson(res, 200, { level });
        return;
      }

      if (req.method === "POST" && pathname === "/api/simulate") {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as {
          level?: unknown;
          seed?: number;
          botCount?: number;
          previousStats?: unknown;
        };
        const level = validateLevel(parsed.level);
        const result = runBotSwarm(level, {
          seed: typeof parsed.seed === "number" ? parsed.seed : 20261231,
          botCount: typeof parsed.botCount === "number" ? parsed.botCount : 30,
        });
        const markdown = formatPlaytestMarkdown(level, result);
        sendJson(res, 200, { result, markdown });
        return;
      }

      if (req.method === "POST" && pathname === "/api/export/html") {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as { level?: unknown };
        const level = validateLevel(parsed.level);
        const html = exportStandaloneHtml(level, getThreeBundle());
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="${level.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "dioraplay-level"}.html"`,
        });
        res.end(html);
        return;
      }

      // Static web assets
      if (req.method === "GET") {
        const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
        const target = path.resolve(WEB_DIR, rel);
        if (!target.startsWith(WEB_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not found");
          return;
        }
        const ext = path.extname(target);
        res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
        res.end(fs.readFileSync(target));
        return;
      }

      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method not allowed");
    } catch (err) {
      console.error("dioraplay server error:", err);
      if (!res.headersSent) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
      }
    }
  });
}

export async function startDioraplayServer(
  options: ServerOptions = {}
): Promise<{ server: http.Server; url: string; port: number }> {
  const server = createDioraplayServer(options);
  const requestedPort = options.port ?? 4173;

  return new Promise((resolve, reject) => {
    const tryListen = (port: number) => {
      server.once("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE" && port !== 0) {
          tryListen(0);
        } else {
          reject(err);
        }
      });
      server.listen(port, "127.0.0.1", () => {
        const addr = server.address();
        const actualPort = typeof addr === "object" && addr ? addr.port : port;
        resolve({
          server,
          port: actualPort,
          url: `http://127.0.0.1:${actualPort}`,
        });
      });
    };
    tryListen(requestedPort);
  });
}
