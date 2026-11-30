import { describe, expect, it } from 'vitest';
import { parseTiles, codeToTile } from '../../engine/types';
import {
  TileRect,
  computeInsertIndexFromPoint,
  insertTileAt,
} from '../handInsert';

function makeRowRects(
  startIdx: number,
  count: number,
  y: number,
  w = 44,
  h = 62,
  gap = 6
): TileRect[] {
  return Array.from({ length: count }, (_, i) => {
    const left = 10 + i * (w + gap);
    return {
      idx: startIdx + i,
      left,
      right: left + w,
      top: y,
      bottom: y + h,
    };
  });
}

describe('handInsert helpers', () => {
  it('computes insertion index across single-row tiles (start, middle, end)', () => {
    const rects = makeRowRects(0, 4, 100);
    // Before first tile center (10 + 22 = 32)
    expect(computeInsertIndexFromPoint(15, 130, rects, 4)).toBe(0);
    // Between tile 1 (left=60, right=104, mid=82) and tile 2 (left=110, right=154, mid=132)
    expect(computeInsertIndexFromPoint(107, 130, rects, 4)).toBe(2);
    // Past last tile center
    expect(computeInsertIndexFromPoint(250, 130, rects, 4)).toBe(4);
  });

  it('computes insertion index accurately across multi-row wrapped layouts', () => {
    const row1 = makeRowRects(0, 6, 100);
    const row2 = makeRowRects(6, 3, 170);
    const all = [...row1, ...row2];

    // Row 1 end (right of index 5, at y=130)
    expect(computeInsertIndexFromPoint(350, 130, all, 9)).toBe(6);
    // Row 2 start (left of index 6, at y=200)
    expect(computeInsertIndexFromPoint(15, 200, all, 9)).toBe(6);
    // Row 2 middle (between index 6 and 7, at y=200)
    expect(computeInsertIndexFromPoint(58, 200, all, 9)).toBe(7);
    // Row 2 end (right of index 8, at y=200)
    expect(computeInsertIndexFromPoint(250, 200, all, 9)).toBe(9);
  });

  it('inserts tiles at start, middle, and end while keeping winIndex accurate', () => {
    const initial = parseTiles('1m3m4m5m');

    // Insert 2m at index 1 (middle), winIndex at 3 ('5m') shifts to 4
    const mid = insertTileAt(initial, 3, 1, codeToTile('2m'));
    expect(mid.next).toEqual(parseTiles('1m2m3m4m5m'));
    expect(mid.nextWinIndex).toBe(4);
    expect(mid.nextInsertIndex).toBe(2);

    // Insert 1m at index 0 (start), winIndex shifts again
    const start = insertTileAt(mid.next, mid.nextWinIndex, 0, codeToTile('1m'));
    expect(start.next).toEqual(parseTiles('1m1m2m3m4m5m'));
    expect(start.nextWinIndex).toBe(5);
    expect(start.nextInsertIndex).toBe(1);

    // Append 6m at end updates winIndex to last tile
    const end = insertTileAt(
      start.next,
      start.nextWinIndex,
      start.next.length,
      codeToTile('6m')
    );
    expect(end.next).toEqual(parseTiles('1m1m2m3m4m5m6m'));
    expect(end.nextWinIndex).toBe(6);
    expect(end.nextInsertIndex).toBe(7);
  });
});
