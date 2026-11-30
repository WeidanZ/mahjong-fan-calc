import { Meld, TileId, isHonor, tileRank, tileSuitIndex } from '../engine/types';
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
 * Recover a single meld from a small isolated cluster (size 2, 3, or 4)
 * when at most one tile was missed or misclassified inside the top melds guide box.
 */
function tryFuzzyClusterMeld(cluster: Detection[]): Meld | null {
  const n = cluster.length;

  if (n === 4) {
    const counts = new Map<TileId, number>();
    for (const d of cluster) {
      counts.set(d.tileId, (counts.get(d.tileId) ?? 0) + 1);
    }
    for (const [t, cnt] of counts.entries()) {
      if (cnt >= 3) {
        return { type: 'kong_exposed', tiles: [t, t, t, t] };
      }
    }
    return null;
  }

  if (n === 3) {
    const counts = new Map<TileId, number>();
    for (const d of cluster) {
      counts.set(d.tileId, (counts.get(d.tileId) ?? 0) + 1);
    }
    for (const [t, cnt] of counts.entries()) {
      if (cnt >= 2) {
        return { type: 'pung', tiles: [t, t, t] };
      }
    }

    // Check any pair of non-honor same-suit tiles that imply a chow
    const pairs: [number, number][] = [
      [0, 1],
      [0, 2],
      [1, 2],
    ];
    for (const [a, b] of pairs) {
      const ta = cluster[a].tileId;
      const tb = cluster[b].tileId;
      if (isHonor(ta) || isHonor(tb) || tileSuitIndex(ta) !== tileSuitIndex(tb)) {
        continue;
      }
      const low = Math.min(ta, tb);
      const high = Math.max(ta, tb);
      if (high - low === 2) {
        return { type: 'chow', tiles: [low, low + 1, high] };
      }
      if (high - low === 1) {
        const other = [0, 1, 2].find((k) => k !== a && k !== b)!;
        if (other < Math.min(a, b) && tileRank(low) > 1) {
          return { type: 'chow', tiles: [low - 1, low, high] };
        }
        if (tileRank(high) < 9) {
          return { type: 'chow', tiles: [low, high, high + 1] };
        }
        return { type: 'chow', tiles: [low - 1, low, high] };
      }
    }
    return null;
  }

  if (n === 2) {
    const t0 = cluster[0].tileId;
    const t1 = cluster[1].tileId;
    if (t0 === t1) {
      return { type: 'pung', tiles: [t0, t0, t0] };
    }
    if (!isHonor(t0) && !isHonor(t1) && tileSuitIndex(t0) === tileSuitIndex(t1)) {
      const low = Math.min(t0, t1);
      const high = Math.max(t0, t1);
      if (high - low === 2) {
        return { type: 'chow', tiles: [low, low + 1, high] };
      }
      if (high - low === 1) {
        if (tileRank(high) < 9) {
          return { type: 'chow', tiles: [low, high, high + 1] };
        }
        return { type: 'chow', tiles: [low - 1, low, high] };
      }
    }
    return null;
  }

  return null;
}

/**
 * Group top-guide-box detections left-to-right into melds (吃/碰/杠).
 * Splits into spatial clusters when horizontal gap exceeds 0.35 * medianWidth,
 * matches exact kongs/pungs/chows first, then recovers isolated clusters with 1 missed/misread tile.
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
  const gapThreshold = 0.35 * medW;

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
    const leftover: Detection[] = [];

    while (i < cluster.length) {
      if (melds.length >= 4) {
        ungroupedTiles.push(cluster[i].tileId);
        i++;
        continue;
      }

      // 1. Exact Kong (4 identical tiles)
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

      // 2. Exact Pung (3 identical tiles)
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

      // 3. Exact Chow (3 consecutive suit tiles)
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

      leftover.push(cluster[i]);
      i++;
    }

    // Attempt 1-error fuzzy recovery when the entire cluster failed exact matching
    if (
      leftover.length === cluster.length &&
      leftover.length >= 2 &&
      leftover.length <= 4 &&
      melds.length < 4
    ) {
      const recovered = tryFuzzyClusterMeld(leftover);
      if (recovered) {
        melds.push(recovered);
        continue;
      }
    }

    for (const d of leftover) {
      ungroupedTiles.push(d.tileId);
    }
  }

  return { melds, ungroupedTiles };
}
