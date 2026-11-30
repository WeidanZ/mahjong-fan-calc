import { Meld, TileId, isHonor, tileSuitIndex } from '../engine/types';
import { Detection } from './postprocess';

export interface ParsedMeldsResult {
  melds: Meld[];
  ungroupedTiles: TileId[];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function isConsecutiveChow(tiles: TileId[]): TileId[] | null {
  if (tiles.length !== 3) return null;
  const sorted = tiles.slice().sort((a, b) => a - b);
  if (sorted.some(isHonor)) return null;
  if (
    tileSuitIndex(sorted[0]) === tileSuitIndex(sorted[1]) &&
    tileSuitIndex(sorted[1]) === tileSuitIndex(sorted[2]) &&
    sorted[1] === sorted[0] + 1 &&
    sorted[2] === sorted[1] + 1
  ) {
    return sorted;
  }
  return null;
}

/**
 * Group top-guide-box detections left-to-right into melds (吃/碰/杠).
 * Splits into spatial clusters when horizontal gap exceeds 0.38 * medianWidth,
 * then greedily matches kongs (4 identical), pungs (3 identical), and chows (3 consecutive).
 */
export function parseDetectedMelds(detections: Detection[]): ParsedMeldsResult {
  if (detections.length === 0) {
    return { melds: [], ungroupedTiles: [] };
  }

  const sorted = detections.slice().sort((a, b) => {
    const cxA = (a.bbox[0] + a.bbox[2]) / 2;
    const cxB = (b.bbox[0] + b.bbox[2]) / 2;
    return cxA - cxB;
  });

  const medW = Math.max(
    1,
    median(sorted.map((d) => d.bbox[2] - d.bbox[0]))
  );
  const gapThreshold = 0.38 * medW;

  const clusters: Detection[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const gap = curr.bbox[0] - prev.bbox[2];
    if (gap > gapThreshold) {
      clusters.push([curr]);
    } else {
      clusters[clusters.length - 1].push(curr);
    }
  }

  const melds: Meld[] = [];
  const ungroupedTiles: TileId[] = [];

  for (const cluster of clusters) {
    let i = 0;
    while (i < cluster.length) {
      if (melds.length >= 4) {
        ungroupedTiles.push(cluster[i].tileId);
        i++;
        continue;
      }

      // 1. Kong (4 identical tiles)
      if (
        i + 3 < cluster.length &&
        cluster[i].tileId === cluster[i + 1].tileId &&
        cluster[i + 1].tileId === cluster[i + 2].tileId &&
        cluster[i + 2].tileId === cluster[i + 3].tileId
      ) {
        const t = cluster[i].tileId;
        melds.push({ type: 'kong_exposed', tiles: [t, t, t, t] });
        i += 4;
        continue;
      }

      // 2. Pung (3 identical tiles)
      if (
        i + 2 < cluster.length &&
        cluster[i].tileId === cluster[i + 1].tileId &&
        cluster[i + 1].tileId === cluster[i + 2].tileId
      ) {
        const t = cluster[i].tileId;
        melds.push({ type: 'pung', tiles: [t, t, t] });
        i += 3;
        continue;
      }

      // 3. Chow (3 consecutive suit tiles)
      if (i + 2 < cluster.length) {
        const chowTiles = isConsecutiveChow([
          cluster[i].tileId,
          cluster[i + 1].tileId,
          cluster[i + 2].tileId,
        ]);
        if (chowTiles) {
          melds.push({ type: 'chow', tiles: chowTiles });
          i += 3;
          continue;
        }
      }

      // Unmatched tile
      ungroupedTiles.push(cluster[i].tileId);
      i++;
    }
  }

  return { melds, ungroupedTiles };
}
