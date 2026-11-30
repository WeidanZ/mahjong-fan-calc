import { TileId, codeToTile } from '../engine/types';

/**
 * Exact 42-class label list from `public/models/mahjong-tiles-cn.onnx`:
 * 0..8   : m1..m9 (万)
 * 9..17  : p1..p9 (筒)
 * 18..26 : s1..s9 (条)
 * 27..30 : E, S, W, N (东南西北)
 * 31..33 : C, F, P (中发白 -> MCR 7z, 6z, 5z)
 * 34..41 : f1..f4, g1..g4 (春夏秋冬梅兰竹菊花牌)
 */
export const YOLO_CLASS_NAMES: readonly string[] = [
  'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9',
  'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9',
  's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9',
  'E', 'S', 'W', 'N',
  'C', 'F', 'P',
  'f1', 'f2', 'f3', 'f4',
  'g1', 'g2', 'g3', 'g4',
];

const CLASS_TO_TILE_ID: ReadonlyArray<TileId | null> = [
  // 0..8: 1m..9m
  ...Array.from({ length: 9 }, (_, i) => codeToTile(`${i + 1}m`)),
  // 9..17: 1p..9p
  ...Array.from({ length: 9 }, (_, i) => codeToTile(`${i + 1}p`)),
  // 18..26: 1s..9s
  ...Array.from({ length: 9 }, (_, i) => codeToTile(`${i + 1}s`)),
  // 27..30: E, S, W, N -> 1z..4z
  codeToTile('1z'),
  codeToTile('2z'),
  codeToTile('3z'),
  codeToTile('4z'),
  // 31..33: C(红中=7z), F(发财=6z), P(白板=5z)
  codeToTile('7z'),
  codeToTile('6z'),
  codeToTile('5z'),
  // 34..41: Flowers & seasons (bonus tiles, not part of 14-tile hand)
  null, null, null, null,
  null, null, null, null,
];

export function isFlowerClassId(classId: number): boolean {
  return classId >= 34 && classId < YOLO_CLASS_NAMES.length;
}

export function classIdToTileId(classId: number): TileId | null {
  if (classId < 0 || classId >= CLASS_TO_TILE_ID.length) return null;
  return CLASS_TO_TILE_ID[classId];
}
