import { TileId, codeToTile } from '../engine/types';

/**
 * Exact 37-class label list extracted from `public/models/mahjong-yolon-best.onnx` metadata:
 * {0: '1m', 1: '1p', 2: '1s', 3: '1z', 4: '2m', 5: '2p', 6: '2s', 7: '2z',
 *  8: '3m', 9: '3p', 10: '3s', 11: '3z', 12: '4m', 13: '4p', 14: '4s', 15: '4z',
 *  16: '5m', 17: '5p', 18: '5s', 19: '5z', 20: '6m', 21: '6p', 22: '6s', 23: '6z',
 *  24: '7m', 25: '7p', 26: '7s', 27: '7z', 28: '8m', 29: '8p', 30: '8s',
 *  31: '9m', 32: '9p', 33: '9s', 34: '0m', 35: '0p', 36: '0s'}
 */
export const YOLO_CLASS_NAMES: readonly string[] = [
  '1m', '1p', '1s', '1z',
  '2m', '2p', '2s', '2z',
  '3m', '3p', '3s', '3z',
  '4m', '4p', '4s', '4z',
  '5m', '5p', '5s', '5z',
  '6m', '6p', '6s', '6z',
  '7m', '7p', '7s', '7z',
  '8m', '8p', '8s',
  '9m', '9p', '9s',
  '0m', '0p', '0s',
];

/** Maps model class ID (0..36) to MCR TileId (0..33), normalizing red fives 0m/0p/0s -> 5m/5p/5s. */
export const YOLO_CLASS_TO_TILE_ID: readonly TileId[] = YOLO_CLASS_NAMES.map((name) =>
  codeToTile(name)
);

export function classIdToTileId(classId: number): TileId | null {
  if (classId < 0 || classId >= YOLO_CLASS_TO_TILE_ID.length) return null;
  return YOLO_CLASS_TO_TILE_ID[classId];
}
