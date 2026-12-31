import {
  DioramaDescriptor,
  LevelData,
  PNG_COLOR_LEGEND,
  ThemeId,
  TileType,
  VALID_THEMES,
  VALID_TILES,
  VALID_WEATHER,
  WeatherId,
} from "./types.js";

const TILE_SET = new Set<string>(VALID_TILES);
const THEME_SET = new Set<string>(VALID_THEMES);
const WEATHER_SET = new Set<string>(VALID_WEATHER);

export function isWalkableTile(tile: TileType): boolean {
  return (
    tile === "grass" ||
    tile === "path" ||
    tile === "bridge" ||
    tile === "coin" ||
    tile === "enemy" ||
    tile === "start" ||
    tile === "goal" ||
    tile === "hazard"
  );
}

export function isSolidTile(tile: TileType): boolean {
  return tile === "tree" || tile === "rock" || tile === "wall";
}

export function sanitizePlainText(value: unknown, fallback: string, maxLen = 120): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function createEmptyLevel(width = 24, height = 16, name = "Untitled Diorama"): LevelData {
  const w = Math.max(8, Math.min(48, Math.floor(width)));
  const h = Math.max(8, Math.min(32, Math.floor(height)));
  const tiles: TileType[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => "grass" as TileType)
  );
  const heights: number[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => 0)
  );
  tiles[Math.floor(h / 2)][2] = "start";
  tiles[Math.floor(h / 2)][w - 3] = "goal";
  return {
    version: 1,
    name: sanitizePlainText(name, "Untitled Diorama"),
    width: w,
    height: h,
    theme: "forest",
    timeOfDay: 0.22,
    weather: "clear",
    tiles,
    heights,
  };
}

export function validateLevel(raw: unknown): LevelData {
  if (!raw || typeof raw !== "object") {
    throw new Error("Level data must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;

  if (!Array.isArray(obj.tiles) || obj.tiles.length < 4 || obj.tiles.length > 32) {
    throw new Error("Level 'tiles' must be a 2D array with height between 4 and 32.");
  }

  const height = obj.tiles.length;
  const firstRow = obj.tiles[0];
  if (!Array.isArray(firstRow) || firstRow.length < 4 || firstRow.length > 48) {
    throw new Error("Level 'tiles' rows must have width between 4 and 48.");
  }
  const width = firstRow.length;

  const tiles: TileType[][] = [];
  for (let y = 0; y < height; y++) {
    const row = obj.tiles[y];
    if (!Array.isArray(row) || row.length !== width) {
      throw new Error(`Row ${y} in 'tiles' does not match width ${width}.`);
    }
    const cleanRow: TileType[] = [];
    for (let x = 0; x < width; x++) {
      const cell = row[x];
      if (typeof cell !== "string" || !TILE_SET.has(cell)) {
        throw new Error(`Invalid tile '${String(cell)}' at (${x}, ${y}).`);
      }
      cleanRow.push(cell as TileType);
    }
    tiles.push(cleanRow);
  }

  const heights: number[][] = [];
  const rawHeights = Array.isArray(obj.heights) ? obj.heights : null;
  for (let y = 0; y < height; y++) {
    const hRow: number[] = [];
    const srcRow = rawHeights && Array.isArray(rawHeights[y]) ? (rawHeights[y] as unknown[]) : null;
    for (let x = 0; x < width; x++) {
      const val = srcRow ? Number(srcRow[x]) : 0;
      const clamped = Number.isFinite(val) ? Math.max(0, Math.min(2, Math.round(val))) : 0;
      hRow.push(tiles[y][x] === "water" ? 0 : clamped);
    }
    heights.push(hRow);
  }

  const theme: ThemeId =
    typeof obj.theme === "string" && THEME_SET.has(obj.theme) ? (obj.theme as ThemeId) : "forest";
  const weather: WeatherId =
    typeof obj.weather === "string" && WEATHER_SET.has(obj.weather) ? (obj.weather as WeatherId) : "clear";
  const rawTime = typeof obj.timeOfDay === "number" && Number.isFinite(obj.timeOfDay) ? obj.timeOfDay : 0.22;
  const timeOfDay = Math.max(0, Math.min(1, rawTime));

  const isExampleData = obj.isExampleData === true;
  const exampleLabel = isExampleData
    ? sanitizePlainText(obj.exampleLabel, "Example data", 40)
    : undefined;

  return {
    version: 1,
    name: sanitizePlainText(obj.name, "Imported Diorama", 80),
    description:
      typeof obj.description === "string" ? sanitizePlainText(obj.description, "", 240) : undefined,
    isExampleData: isExampleData || undefined,
    exampleLabel,
    width,
    height,
    theme,
    timeOfDay,
    weather,
    tiles,
    heights,
  };
}

export function parseLevelJson(jsonText: string): LevelData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateLevel(parsed);
}

export function serializeLevelJson(level: LevelData): string {
  return JSON.stringify(validateLevel(level), null, 2) + "\n";
}

export function matchColorToTile(r: number, g: number, b: number): TileType {
  let bestTile: TileType = "grass";
  let bestDist = Infinity;
  for (const swatch of PNG_COLOR_LEGEND) {
    const dr = r - swatch.rgb[0];
    const dg = g - swatch.rgb[1];
    const db = b - swatch.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestTile = swatch.tile;
    }
  }
  return bestTile;
}

export function parseColorCodedRgba(
  rgba: Uint8Array,
  imgWidth: number,
  imgHeight: number,
  name = "PNG Imported Diorama"
): LevelData {
  if (imgWidth < 4 || imgHeight < 4) {
    throw new Error("PNG image must be at least 4x4 pixels.");
  }
  if (rgba.length < imgWidth * imgHeight * 4) {
    throw new Error("RGBA buffer is smaller than image dimensions.");
  }

  // Downsample larger images cleanly to <= 32x24 using nearest center pixel
  const targetW = imgWidth > 48 ? 24 : imgWidth;
  const targetH = imgHeight > 32 ? 16 : imgHeight;

  const tiles: TileType[][] = [];
  const heights: number[][] = [];

  for (let y = 0; y < targetH; y++) {
    const row: TileType[] = [];
    const hRow: number[] = [];
    const srcY = Math.min(imgHeight - 1, Math.floor(((y + 0.5) / targetH) * imgHeight));
    for (let x = 0; x < targetW; x++) {
      const srcX = Math.min(imgWidth - 1, Math.floor(((x + 0.5) / targetW) * imgWidth));
      const idx = (srcY * imgWidth + srcX) * 4;
      const a = rgba[idx + 3];
      if (a < 32) {
        row.push("grass");
      } else {
        row.push(matchColorToTile(rgba[idx], rgba[idx + 1], rgba[idx + 2]));
      }
      hRow.push(0);
    }
    tiles.push(row);
    heights.push(hRow);
  }

  return {
    version: 1,
    name: sanitizePlainText(name, "PNG Imported Diorama", 80),
    width: targetW,
    height: targetH,
    theme: "forest",
    timeOfDay: 0.22,
    weather: "clear",
    tiles,
    heights,
  };
}

export function buildDioramaDescriptor(level: LevelData): DioramaDescriptor {
  const groundBlocks = [];
  const waterTiles = [];
  const bridges = [];
  const trees = [];
  const rocks = [];
  const walls = [];
  const hazards = [];
  const coins = [];
  const enemies = [];
  let start: { x: number; y: number; elevation: number } | null = null;
  let goal: { x: number; y: number; elevation: number } | null = null;

  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const tile = level.tiles[y][x];
      const elevation = level.heights[y]?.[x] ?? 0;
      const item = { x, y, elevation, tile };

      if (tile === "water") {
        waterTiles.push(item);
      } else if (tile === "bridge") {
        waterTiles.push({ x, y, elevation: 0, tile: "water" as TileType });
        bridges.push(item);
      } else {
        groundBlocks.push(item);
      }

      if (tile === "tree") trees.push(item);
      else if (tile === "rock") rocks.push(item);
      else if (tile === "wall") walls.push(item);
      else if (tile === "hazard") hazards.push(item);
      else if (tile === "coin") coins.push(item);
      else if (tile === "enemy") enemies.push(item);
      else if (tile === "start" && !start) start = { x, y, elevation };
      else if (tile === "goal" && !goal) goal = { x, y, elevation };
    }
  }

  return {
    width: level.width,
    height: level.height,
    groundBlocks,
    waterTiles,
    bridges,
    trees,
    rocks,
    walls,
    hazards,
    coins,
    enemies,
    start,
    goal,
  };
}
