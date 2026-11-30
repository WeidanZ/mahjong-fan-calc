/**
 * TileId 0..33:
 * 0..8   : 1m..9m (万 / Characters)
 * 9..17  : 1p..9p (筒 / Dots)
 * 18..26 : 1s..9s (条 / Bamboos)
 * 27..30 : 1z..4z (东南西北 / Winds)
 * 31..33 : 5z..7z (白发中 / Dragons)
 */
export type TileId = number;

export type Suit = 'm' | 'p' | 's' | 'z';

export type MeldType = 'chow' | 'pung' | 'kong_exposed' | 'kong_concealed';

export interface Meld {
  type: MeldType;
  tiles: TileId[];
}

export interface WinContext {
  isSelfDraw: boolean;
  prevalentWind: 0 | 1 | 2 | 3; // 0东 1南 2西 3北
  seatWind: 0 | 1 | 2 | 3;      // 0东 1南 2西 3北
  flowerCount: number;          // 0..8
  isLastTileOfKind: boolean;    // 和绝张
  isKongWin: boolean;           // 杠上开花
  isRobbingKong: boolean;       // 抢杠和
  isLastDraw: boolean;          // 妙手回春
  isLastDiscard: boolean;       // 海底捞月
}

export interface HandInput {
  concealed: TileId[]; // includes winTile; length = 14 - 3 * melds.length
  melds: Meld[];
  winTile: TileId;
  context: WinContext;
}

export interface SetGroup {
  kind: 'chow' | 'pung' | 'kong';
  tiles: TileId[]; // sorted
  isConcealed: boolean;
  isMeld: boolean;
  containsWinTile: boolean;
}

export type DecompositionType =
  | 'standard'
  | 'knitted_standard'
  | 'seven_pairs'
  | 'thirteen_orphans'
  | 'knitted_honors';

export type WaitType = 'edge' | 'closed' | 'pair_wait' | 'other';

export interface HandDecomposition {
  type: DecompositionType;
  sets: SetGroup[];           // 4 sets for standard, 1 set + knitted for knitted_standard, 0 otherwise
  pair: TileId | null;        // pair tile id for standard / knitted_standard
  pairs?: TileId[];           // 7 pair tile ids for seven_pairs
  knittedSuits?: [number, number, number]; // suit order for (1,4,7), (2,5,8), (3,6,9)
  knittedHonorsTiles?: TileId[];
  waitType: WaitType;
  isUniqueWait: boolean;
  winTileInPair: boolean;
  winTileInKnitted: boolean;
}

export interface FanMatch {
  id: string;
  name: string;
  points: number;
  count: number;
  description: string;
}

export interface ScoreResult {
  valid: boolean;
  error?: string;
  totalFan: number;
  fanExcludingFlowers: number;
  meetsMinimum: boolean;
  fans: FanMatch[];
  bestDecomposition?: HandDecomposition;
}

export const DEFAULT_WIN_CONTEXT: WinContext = {
  isSelfDraw: true,
  prevalentWind: 0,
  seatWind: 0,
  flowerCount: 0,
  isLastTileOfKind: false,
  isKongWin: false,
  isRobbingKong: false,
  isLastDraw: false,
  isLastDiscard: false,
};

const ZH_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_NAMES = ['东', '南', '西', '北'];
const DRAGON_NAMES = ['白', '发', '中'];

export function isValidTileId(id: number): boolean {
  return Number.isInteger(id) && id >= 0 && id <= 33;
}

export function tileSuitIndex(id: TileId): 0 | 1 | 2 | 3 {
  if (id < 9) return 0;
  if (id < 18) return 1;
  if (id < 27) return 2;
  return 3;
}

export function tileSuit(id: TileId): Suit {
  const idx = tileSuitIndex(id);
  return idx === 0 ? 'm' : idx === 1 ? 'p' : idx === 2 ? 's' : 'z';
}

/** 1..9 for suit tiles, 1..7 for honors */
export function tileRank(id: TileId): number {
  if (id < 27) return (id % 9) + 1;
  return id - 27 + 1;
}

export function makeSuitTile(suitIndex: 0 | 1 | 2, rank: number): TileId {
  return suitIndex * 9 + (rank - 1);
}

export function isHonor(id: TileId): boolean {
  return id >= 27;
}

export function isWind(id: TileId): boolean {
  return id >= 27 && id <= 30;
}

export function isDragon(id: TileId): boolean {
  return id >= 31 && id <= 33;
}

export function isTerminal(id: TileId): boolean {
  if (id >= 27) return false;
  const r = tileRank(id);
  return r === 1 || r === 9;
}

export function isTerminalOrHonor(id: TileId): boolean {
  return isHonor(id) || isTerminal(id);
}

// 2s, 3s, 4s, 6s, 8s, 发(32)
const GREEN_TILE_SET = new Set<TileId>([19, 20, 21, 23, 25, 32]);
export function isGreenTile(id: TileId): boolean {
  return GREEN_TILE_SET.has(id);
}

// 1p,2p,3p,4p,5p,8p,9p, 2s,4s,5s,6s,8s,9s, 白(31)
const REVERSIBLE_TILE_SET = new Set<TileId>([
  9, 10, 11, 12, 13, 16, 17,
  19, 21, 22, 23, 25, 26,
  31,
]);
export function isReversibleTile(id: TileId): boolean {
  return REVERSIBLE_TILE_SET.has(id);
}

export function tileToCode(id: TileId): string {
  return `${tileRank(id)}${tileSuit(id)}`;
}

export function codeToTile(code: string): TileId {
  const trimmed = code.trim().toLowerCase();
  const match = /^([0-9])([mpsz])$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid tile code: ${code}`);
  }
  const rawRank = Number(match[1]);
  const suit = match[2] as Suit;
  const rank = rawRank === 0 ? 5 : rawRank;
  if (suit === 'm') {
    if (rank < 1 || rank > 9) throw new Error(`Invalid tile code: ${code}`);
    return rank - 1;
  }
  if (suit === 'p') {
    if (rank < 1 || rank > 9) throw new Error(`Invalid tile code: ${code}`);
    return 9 + rank - 1;
  }
  if (suit === 's') {
    if (rank < 1 || rank > 9) throw new Error(`Invalid tile code: ${code}`);
    return 18 + rank - 1;
  }
  if (rank < 1 || rank > 7) throw new Error(`Invalid tile code: ${code}`);
  return 27 + rank - 1;
}

export function parseTiles(str: string): TileId[] {
  const cleaned = str.replace(/[\s,]+/g, '');
  const result: TileId[] = [];
  let digits: number[] = [];
  for (const ch of cleaned) {
    if (ch >= '0' && ch <= '9') {
      digits.push(Number(ch));
    } else if (ch === 'm' || ch === 'p' || ch === 's' || ch === 'z') {
      for (const d of digits) {
        result.push(codeToTile(`${d}${ch}`));
      }
      digits = [];
    } else {
      throw new Error(`Unexpected character '${ch}' in tile string '${str}'`);
    }
  }
  if (digits.length > 0) {
    throw new Error(`Trailing digits without suit in tile string '${str}'`);
  }
  return result;
}

export function tileToLabel(id: TileId): string {
  if (id < 9) return `${ZH_NUMERALS[id]}万`;
  if (id < 18) return `${ZH_NUMERALS[id - 9]}筒`;
  if (id < 27) return `${ZH_NUMERALS[id - 18]}条`;
  if (id < 31) return WIND_NAMES[id - 27];
  return DRAGON_NAMES[id - 31];
}
