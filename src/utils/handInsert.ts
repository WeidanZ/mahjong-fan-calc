import { TileId } from '../engine/types';

export interface TileRect {
  idx: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Given a pointer coordinate (clientX, clientY) and the bounding rects of existing
 * concealed hand tiles, return the insertion index in [0..totalTiles].
 * Supports both single-row and multi-row wrapped flex layouts.
 */
export function computeInsertIndexFromPoint(
  clientX: number,
  clientY: number,
  tileRects: TileRect[],
  totalTiles: number
): number {
  if (tileRects.length === 0 || totalTiles <= 0) return 0;

  const byY = tileRects
    .slice()
    .sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);

  // Cluster tiles into visual rows
  const rows: TileRect[][] = [[byY[0]]];
  for (let i = 1; i < byY.length; i++) {
    const item = byY[i];
    const lastRow = rows[rows.length - 1];
    const rowCenterY =
      lastRow.reduce((sum, r) => sum + (r.top + r.bottom) / 2, 0) / lastRow.length;
    const rowAvgH =
      lastRow.reduce((sum, r) => sum + Math.max(1, r.bottom - r.top), 0) /
      lastRow.length;
    const itemCenterY = (item.top + item.bottom) / 2;

    if (Math.abs(itemCenterY - rowCenterY) <= rowAvgH * 0.6) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  // Pick the row closest vertically to clientY
  let bestRow = rows[0];
  let bestDist = Infinity;
  for (const row of rows) {
    const rowTop = Math.min(...row.map((r) => r.top));
    const rowBottom = Math.max(...row.map((r) => r.bottom));
    const dist =
      clientY < rowTop
        ? rowTop - clientY
        : clientY > rowBottom
          ? clientY - rowBottom
          : 0;
    if (dist < bestDist) {
      bestDist = dist;
      bestRow = row;
    }
  }

  const sortedRow = bestRow.slice().sort((a, b) => a.left - b.left);
  for (const rect of sortedRow) {
    const midX = (rect.left + rect.right) / 2;
    if (clientX < midX) {
      return Math.max(0, Math.min(totalTiles, rect.idx));
    }
  }

  const lastIdx = sortedRow[sortedRow.length - 1].idx;
  return Math.max(0, Math.min(totalTiles, lastIdx + 1));
}

/**
 * Insert `tileId` at `insertIndex` inside `concealed`, keeping `winIndex` consistent
 * and advancing `nextInsertIndex` to `pos + 1` for consecutive insertions.
 */
export function insertTileAt(
  concealed: TileId[],
  winIndex: number,
  insertIndex: number,
  tileId: TileId
): { next: TileId[]; nextWinIndex: number; nextInsertIndex: number } {
  const pos = Math.max(0, Math.min(concealed.length, insertIndex));
  const next = concealed.slice();
  next.splice(pos, 0, tileId);

  let nextWinIndex: number;
  if (winIndex < 0) {
    nextWinIndex = pos;
  } else if (pos <= winIndex) {
    nextWinIndex = winIndex + 1;
  } else if (pos === concealed.length) {
    nextWinIndex = next.length - 1;
  } else {
    nextWinIndex = winIndex;
  }

  return {
    next,
    nextWinIndex,
    nextInsertIndex: pos + 1,
  };
}
