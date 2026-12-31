export type TileType =
  | "grass"
  | "path"
  | "water"
  | "bridge"
  | "tree"
  | "rock"
  | "wall"
  | "hazard"
  | "coin"
  | "enemy"
  | "start"
  | "goal";

export type ThemeId = "forest" | "desert" | "snow";
export type WeatherId = "clear" | "rain" | "snow";

export interface LevelData {
  version: 1;
  name: string;
  description?: string;
  isExampleData?: boolean;
  exampleLabel?: string;
  width: number;
  height: number;
  theme: ThemeId;
  timeOfDay: number; // 0 (morning) .. 1 (night)
  weather: WeatherId;
  tiles: TileType[][];
  heights: number[][]; // 0, 1, or 2
}

export interface ColorSwatch {
  tile: TileType;
  hex: string;
  rgb: [number, number, number];
  label: string;
}

export const VALID_TILES: readonly TileType[] = [
  "grass",
  "path",
  "water",
  "bridge",
  "tree",
  "rock",
  "wall",
  "hazard",
  "coin",
  "enemy",
  "start",
  "goal",
] as const;

export const VALID_THEMES: readonly ThemeId[] = ["forest", "desert", "snow"] as const;
export const VALID_WEATHER: readonly WeatherId[] = ["clear", "rain", "snow"] as const;

export const PNG_COLOR_LEGEND: readonly ColorSwatch[] = [
  { tile: "grass", hex: "#5da954", rgb: [93, 169, 84], label: "Grass" },
  { tile: "path", hex: "#d9c298", rgb: [217, 194, 152], label: "Path / Sand" },
  { tile: "water", hex: "#3b82f6", rgb: [59, 130, 246], label: "Water" },
  { tile: "bridge", hex: "#a16207", rgb: [161, 98, 7], label: "Bridge" },
  { tile: "tree", hex: "#166534", rgb: [22, 101, 52], label: "Tree" },
  { tile: "rock", hex: "#64748b", rgb: [100, 116, 139], label: "Rock" },
  { tile: "wall", hex: "#334155", rgb: [51, 65, 85], label: "Stone Wall" },
  { tile: "hazard", hex: "#dc2626", rgb: [220, 38, 38], label: "Hazard / Spikes" },
  { tile: "coin", hex: "#facc15", rgb: [250, 204, 21], label: "Coin" },
  { tile: "enemy", hex: "#f97316", rgb: [249, 115, 22], label: "Patrolling Enemy" },
  { tile: "start", hex: "#14b8a6", rgb: [20, 184, 166], label: "Start" },
  { tile: "goal", hex: "#2563eb", rgb: [37, 99, 235], label: "Goal Flag" },
] as const;

export interface DioramaInstance {
  x: number;
  y: number;
  elevation: number;
  tile: TileType;
}

export interface DioramaDescriptor {
  width: number;
  height: number;
  groundBlocks: DioramaInstance[];
  waterTiles: DioramaInstance[];
  bridges: DioramaInstance[];
  trees: DioramaInstance[];
  rocks: DioramaInstance[];
  walls: DioramaInstance[];
  hazards: DioramaInstance[];
  coins: DioramaInstance[];
  enemies: DioramaInstance[];
  start: { x: number; y: number; elevation: number } | null;
  goal: { x: number; y: number; elevation: number } | null;
}

export type BotPersona = "speedrunner" | "collector" | "wanderer";
export type BotOutcome = "completed" | "died" | "stuck";

export interface BotPoint {
  x: number;
  y: number;
  t: number; // seconds
}

export interface BotTrace {
  id: number;
  persona: BotPersona;
  seed: number;
  outcome: BotOutcome;
  timeSec: number;
  coinsCollected: number;
  deaths: number;
  failAt: { x: number; y: number; reason: string } | null;
  path: BotPoint[];
}

export interface TroubleSpot {
  x: number;
  y: number;
  tile: TileType;
  deaths: number;
  stuck: number;
  score: number;
  reason: string;
}

export interface HeatmapData {
  width: number;
  height: number;
  visits: number[][];
  deaths: number[][];
  stuck: number[][];
  troubleScore: number[][];
  maxTrouble: number;
}

export interface SimulationStats {
  totalBots: number;
  completed: number;
  died: number;
  stuck: number;
  completionRate: number; // 0..100 rounded to 1 decimal
  medianTimeSec: number | null;
  totalCoins: number;
  avgCoinsCollected: number;
  reachableGoal: boolean;
  unreachableCoins: { x: number; y: number }[];
  topTroubleSpots: TroubleSpot[];
}

export interface SimulationResult {
  seed: number;
  bots: BotTrace[];
  heatmap: HeatmapData;
  stats: SimulationStats;
}
