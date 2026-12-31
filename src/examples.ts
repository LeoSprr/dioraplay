import { LevelData, TileType } from "./core/types.js";

const CHAR_MAP: Record<string, TileType> = {
  ".": "grass",
  "p": "path",
  "~": "water",
  "=": "bridge",
  "T": "tree",
  "R": "rock",
  "#": "wall",
  "^": "hazard",
  "C": "coin",
  "E": "enemy",
  "S": "start",
  "G": "goal",
};

function parseAsciiLevel(
  rows: string[],
  heightRows: string[],
  meta: Omit<LevelData, "version" | "width" | "height" | "tiles" | "heights">
): LevelData {
  const height = rows.length;
  const width = rows[0].length;
  const tiles: TileType[][] = rows.map((row) =>
    row.split("").map((ch) => CHAR_MAP[ch] ?? "grass")
  );
  const heights: number[][] = heightRows.map((row) =>
    row.split("").map((ch) => Math.max(0, Math.min(2, Number(ch) || 0)))
  );
  return {
    version: 1,
    ...meta,
    width,
    height,
    tiles,
    heights,
  };
}

export const EXAMPLE_LEVELS: readonly LevelData[] = [
  parseAsciiLevel(
    [
      "TTT.....~~~.....TTT..RRR",
      "T...ppp.~~~..ppp...T...R",
      "..ppppp.~~~.ppCppp...T..",
      ".pSpppp.~~~.ppppppppp...",
      "..ppppp.~~~..ppppp..pp..",
      "T..pC..~~~~~...R...pCp.T",
      "...p...~~~~~......ppppp.",
      "..pp...~~~~~..T...ppppp.",
      "..pp..~~~~~~.....ppppp..",
      "..pp..~~~~~~..C..pp.pp..",
      ".Tpp..~~~~~~.....pp.pp.T",
      "..pp==^E^E^===pppp..pp..",
      "..pp..~~~~~~..pppp..pGp.",
      "T..p..~~~~~~..ppp...ppp.",
      "TT..R.~~~~~~.RR..T.....T",
      "TTT...~~~~~~....TTT..TTT",
    ],
    [
      "000000000000000000000111",
      "000000000000000000000001",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000001110",
      "000000000000000000001110",
      "000000000000000000001110",
      "000000000000000000000000",
      "000000000000000000000000",
    ],
    {
      name: "Broken Crossing",
      description:
        "Forest river map with a missing north bridge and a deadly south spike-and-enemy choke point. Place 3 bridge tiles at row 3 (x = 8..10) to open a safe route.",
      isExampleData: true,
      exampleLabel: "Example data",
      theme: "forest",
      timeOfDay: 0.2,
      weather: "clear",
    }
  ),
  parseAsciiLevel(
    [
      "RRRR....~~~~....RRRRRRRR",
      "R...ppp.~~~~.pppppp....R",
      "..pSppp======ppCppp..R..",
      "..ppppp.~~~~.pppppp.....",
      "...pC...~~~~....pp..R...",
      "R..pp..~~~~~~...pp......",
      "...pp..~~~~~~...pp..C...",
      "...pp...~~~~...ppp......",
      "..ppp...~~~~..ppEpp..R..",
      "..ppC...~~~~..ppppp.....",
      "..ppp=========ppppp.....",
      "..ppp...~~~~...pp^pp....",
      "R..pp...~~~~...ppppp..R.",
      "...ppp..~~~~....ppGp....",
      "RR..R...~~~~.....ppp..RR",
      "RRRR....~~~~....RRRRRRRR",
    ],
    [
      "222100000000000011222222",
      "110000000000000000111112",
      "000000000000000000000111",
      "000000000000000000000000",
      "000000000000000000000000",
      "100000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000000000",
      "000000000000000000111000",
      "100000000000000000111110",
      "000000000000000000111100",
      "110000000000000000000011",
      "222100000000000011111222",
    ],
    {
      name: "Canyon Coins",
      description:
        "Stepped desert mesa with twin oasis bridges and a guarded southern ridge.",
      isExampleData: true,
      exampleLabel: "Example data",
      theme: "desert",
      timeOfDay: 0.34,
      weather: "clear",
    }
  ),
  parseAsciiLevel(
    [
      "####....~~~~....########",
      "#..pppp.~~~~.pppppp....#",
      "#.pSppp.~~~~.ppCppp..T.#",
      "#..pppp======pppppp....#",
      "#.T..pp.~~~~....pp..#..#",
      "#....pp.~~~~....pp..#..#",
      "#..C.pp.~~~~.T..pp..#..#",
      "#....pp.~~~~...ppp.....#",
      "#..pppp.~~~~..ppEpp.T..#",
      "#..pp...~~~~..ppppp....#",
      "#..pp===p^^p==ppppp....#",
      "#..pp...~~~~...ppC.....#",
      "#.Tpp...~~~~...pppp....#",
      "#..pppp.~~~~....ppGp...#",
      "#....T..~~~~.....ppp..T#",
      "####....~~~~....########",
    ],
    [
      "111100000000000011111111",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000001001",
      "100000000000000000001001",
      "100000000000000000001001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000000001",
      "100000000000000000111001",
      "100000000000000000111001",
      "111100000000000011111111",
    ],
    {
      name: "Frost Citadel",
      description:
        "Snowy stone outpost with an icy moat, spike bridge, and dusk lighting.",
      isExampleData: true,
      exampleLabel: "Example data",
      theme: "snow",
      timeOfDay: 0.78,
      weather: "snow",
    }
  ),
];
