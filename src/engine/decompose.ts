import {
  HandDecomposition,
  HandInput,
  Meld,
  SetGroup,
  TileId,
  WaitType,
  isHonor,
  isTerminalOrHonor,
  isValidTileId,
  makeSuitTile,
  tileRank,
  tileSuitIndex,
} from './types';

function countTiles(tiles: TileId[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const t of tiles) {
    counts[t]++;
  }
  return counts;
}

function cloneCounts(counts: number[]): number[] {
  return counts.slice();
}

export function validateHandInput(input: HandInput): string | null {
  if (!isValidTileId(input.winTile)) {
    return '和牌张无效';
  }
  if (input.melds.length > 4) {
    return '副露不能超过 4 组';
  }
  const expectedConcealed = 14 - input.melds.length * 3;
  if (input.concealed.length !== expectedConcealed) {
    return `手牌张数应为 ${expectedConcealed} 张（当前 ${input.concealed.length} 张）`;
  }

  const totalCounts = new Array<number>(34).fill(0);
  for (const t of input.concealed) {
    if (!isValidTileId(t)) return '手牌中包含无效牌';
    totalCounts[t]++;
  }
  if (totalCounts[input.winTile] === 0) {
    return '手牌中必须包含和牌张';
  }

  for (const meld of input.melds) {
    if (!validateMeld(meld)) {
      return '副露组合格式无效';
    }
    for (const t of meld.tiles) {
      totalCounts[t]++;
    }
  }

  for (let i = 0; i < 34; i++) {
    if (totalCounts[i] > 4) {
      return '同一种牌总数不能超过 4 张';
    }
  }
  return null;
}

function validateMeld(meld: Meld): boolean {
  if (meld.type === 'chow') {
    if (meld.tiles.length !== 3) return false;
    const s = [...meld.tiles].sort((a, b) => a - b);
    if (s.some((t) => !isValidTileId(t) || isHonor(t))) return false;
    return (
      tileSuitIndex(s[0]) === tileSuitIndex(s[1]) &&
      tileSuitIndex(s[1]) === tileSuitIndex(s[2]) &&
      s[1] === s[0] + 1 &&
      s[2] === s[1] + 1
    );
  }
  if (meld.type === 'pung') {
    return (
      meld.tiles.length === 3 &&
      isValidTileId(meld.tiles[0]) &&
      meld.tiles[0] === meld.tiles[1] &&
      meld.tiles[1] === meld.tiles[2]
    );
  }
  return (
    meld.tiles.length === 4 &&
    isValidTileId(meld.tiles[0]) &&
    meld.tiles.every((t) => t === meld.tiles[0])
  );
}

function meldToSetGroup(meld: Meld): SetGroup {
  const sorted = [...meld.tiles].sort((a, b) => a - b);
  return {
    kind: meld.type === 'chow' ? 'chow' : meld.type === 'pung' ? 'pung' : 'kong',
    tiles: sorted,
    isConcealed: meld.type === 'kong_concealed',
    isMeld: true,
    containsWinTile: false,
  };
}

/** Enumerate all unordered ways to partition `counts` into `numSets` sets (each chow or pung). */
function findAllSetPartitions(
  counts: number[],
  numSets: number
): Array<Array<{ kind: 'chow' | 'pung'; tiles: TileId[] }>> {
  if (numSets === 0) {
    return counts.every((c) => c === 0) ? [[]] : [];
  }

  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      first = i;
      break;
    }
  }
  if (first === -1) return [];

  const results: Array<Array<{ kind: 'chow' | 'pung'; tiles: TileId[] }>> = [];

  // Try pung on `first`
  if (counts[first] >= 3) {
    const next = cloneCounts(counts);
    next[first] -= 3;
    for (const rest of findAllSetPartitions(next, numSets - 1)) {
      results.push([{ kind: 'pung', tiles: [first, first, first] }, ...rest]);
    }
  }

  // Try chow starting at `first`
  if (!isHonor(first) && tileRank(first) <= 7) {
    const t2 = first + 1;
    const t3 = first + 2;
    if (counts[t2] >= 1 && counts[t3] >= 1) {
      const next = cloneCounts(counts);
      next[first] -= 1;
      next[t2] -= 1;
      next[t3] -= 1;
      for (const rest of findAllSetPartitions(next, numSets - 1)) {
        results.push([{ kind: 'chow', tiles: [first, t2, t3] }, ...rest]);
      }
    }
  }

  return results;
}

/** Can 14 tiles (including melds) form a winning hand? Used for wait calculation. */
function canFormAnyWinningHand(concealed: TileId[], melds: Meld[]): boolean {
  if (concealed.length !== 14 - melds.length * 3) return false;
  const counts = countTiles(concealed);
  if (counts.some((c) => c > 4)) return false;

  // Check total tile limits with melds
  const total = cloneCounts(counts);
  for (const m of melds) {
    for (const t of m.tiles) {
      total[t]++;
      if (total[t] > 4) return false;
    }
  }

  // 1. Standard 4 sets + 1 pair
  const neededSets = 4 - melds.length;
  for (let p = 0; p < 34; p++) {
    if (counts[p] >= 2) {
      const rem = cloneCounts(counts);
      rem[p] -= 2;
      if (findAllSetPartitions(rem, neededSets).length > 0) return true;
    }
  }

  // 2. Knitted straight + standard
  if (melds.length <= 1) {
    for (const perm of KNITTED_SUIT_PERMS) {
      const knitted = getKnittedTiles(perm);
      const rem = cloneCounts(counts);
      let ok = true;
      for (const t of knitted) {
        if (rem[t] === 0) {
          ok = false;
          break;
        }
        rem[t]--;
      }
      if (!ok) continue;
      const need = 1 - melds.length;
      for (let p = 0; p < 34; p++) {
        if (rem[p] >= 2) {
          const rem2 = cloneCounts(rem);
          rem2[p] -= 2;
          if (findAllSetPartitions(rem2, need).length > 0) return true;
        }
      }
    }
  }

  if (melds.length === 0) {
    // 3. Seven pairs
    if (counts.every((c) => c === 0 || c === 2 || c === 4)) return true;

    // 4. Thirteen orphans
    if (isThirteenOrphansCounts(counts)) return true;

    // 5. Knitted honors (全不靠 / 七星不靠)
    if (findKnittedHonorsMatch(counts) !== null) return true;
  }

  return false;
}

const KNITTED_SUIT_PERMS: ReadonlyArray<[0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2]> = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

function getKnittedTiles(perm: [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2]): TileId[] {
  return [
    makeSuitTile(perm[0], 1),
    makeSuitTile(perm[0], 4),
    makeSuitTile(perm[0], 7),
    makeSuitTile(perm[1], 2),
    makeSuitTile(perm[1], 5),
    makeSuitTile(perm[1], 8),
    makeSuitTile(perm[2], 3),
    makeSuitTile(perm[2], 6),
    makeSuitTile(perm[2], 9),
  ];
}

function isThirteenOrphansCounts(counts: number[]): boolean {
  let pairFound = false;
  for (let i = 0; i < 34; i++) {
    if (isTerminalOrHonor(i)) {
      if (counts[i] === 0) return false;
      if (counts[i] === 2) {
        if (pairFound) return false;
        pairFound = true;
      } else if (counts[i] !== 1) {
        return false;
      }
    } else if (counts[i] !== 0) {
      return false;
    }
  }
  return pairFound;
}

function findKnittedHonorsMatch(
  counts: number[]
): { suits: [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2]; tiles: TileId[] } | null {
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 1) return null;
  }
  for (const perm of KNITTED_SUIT_PERMS) {
    const allowedSuit = new Set(getKnittedTiles(perm));
    let ok = true;
    const tiles: TileId[] = [];
    for (let i = 0; i < 34; i++) {
      if (counts[i] === 1) {
        if (!isHonor(i) && !allowedSuit.has(i)) {
          ok = false;
          break;
        }
        tiles.push(i);
      }
    }
    if (ok && tiles.length === 14) {
      return { suits: perm, tiles };
    }
  }
  return null;
}

/**
 * Compute all tiles that can complete the hand when added to `concealedWithoutWin`.
 * Used to determine if the hand has a single unique wait (单听).
 */
export function computeWaits(concealedWithoutWin: TileId[], melds: Meld[]): TileId[] {
  const waits: TileId[] = [];
  for (let t = 0; t < 34; t++) {
    if (canFormAnyWinningHand([...concealedWithoutWin, t], melds)) {
      waits.push(t);
    }
  }
  return waits;
}

function classifyChowWait(chowTiles: TileId[], winTile: TileId): WaitType {
  const r0 = tileRank(chowTiles[0]);
  const rw = tileRank(winTile);
  if (rw === r0 + 1) return 'closed';
  if ((r0 === 1 && rw === 3) || (r0 === 7 && rw === 7)) return 'edge';
  return 'other';
}

function serializeSet(s: SetGroup): string {
  return `${s.kind}:${s.tiles.join(',')}:${s.isConcealed ? 1 : 0}:${s.isMeld ? 1 : 0}:${s.containsWinTile ? 1 : 0}`;
}

export function decomposeHand(input: HandInput): HandDecomposition[] {
  const err = validateHandInput(input);
  if (err) return [];

  const counts = countTiles(input.concealed);
  const meldSets = input.melds.map(meldToSetGroup);
  const neededSets = 4 - input.melds.length;

  // Determine whether the hand has a single unique winning tile (for 边张/嵌张/单钓将)
  const concealedWithoutWin = input.concealed.slice();
  const winIdx = concealedWithoutWin.indexOf(input.winTile);
  concealedWithoutWin.splice(winIdx, 1);
  const waits = computeWaits(concealedWithoutWin, input.melds);
  const isUniqueWait = waits.length === 1 && waits[0] === input.winTile;

  const decompositions: HandDecomposition[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (d: HandDecomposition) => {
    const setKeys = d.sets.map(serializeSet).sort().join('|');
    const key = `${d.type}|${d.pair ?? -1}|${d.waitType}|${d.winTileInPair ? 1 : 0}|${d.winTileInKnitted ? 1 : 0}|${d.knittedSuits?.join(',') ?? ''}|${setKeys}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      decompositions.push(d);
    }
  };

  // 1. Standard 4 sets + 1 pair
  for (let p = 0; p < 34; p++) {
    if (counts[p] < 2) continue;
    const rem = cloneCounts(counts);
    rem[p] -= 2;
    const partitions = findAllSetPartitions(rem, neededSets);
    for (const part of partitions) {
      // Enumerate which component contains winTile
      // Case A: winTile is in pair
      if (p === input.winTile) {
        const sets: SetGroup[] = [
          ...meldSets,
          ...part.map((s) => ({
            kind: s.kind,
            tiles: s.tiles,
            isConcealed: true,
            isMeld: false,
            containsWinTile: false,
          })),
        ];
        pushUnique({
          type: 'standard',
          sets,
          pair: p,
          waitType: isUniqueWait ? 'pair_wait' : 'other',
          isUniqueWait,
          winTileInPair: true,
          winTileInKnitted: false,
        });
      }

      // Case B: winTile is in one of the concealed sets
      for (let idx = 0; idx < part.length; idx++) {
        if (!part[idx].tiles.includes(input.winTile)) continue;
        const target = part[idx];
        // On discard win, completing a pung makes that pung exposed (not 暗刻)
        const targetConcealed =
          target.kind === 'pung' ? input.context.isSelfDraw : true;
        const sets: SetGroup[] = [
          ...meldSets,
          ...part.map((s, j) => ({
            kind: s.kind,
            tiles: s.tiles,
            isConcealed: j === idx ? targetConcealed : true,
            isMeld: false,
            containsWinTile: j === idx,
          })),
        ];
        const wt: WaitType =
          isUniqueWait && target.kind === 'chow'
            ? classifyChowWait(target.tiles, input.winTile)
            : 'other';
        pushUnique({
          type: 'standard',
          sets,
          pair: p,
          waitType: wt,
          isUniqueWait,
          winTileInPair: false,
          winTileInKnitted: false,
        });
      }
    }
  }

  // 2. Knitted straight + 1 set (or 1 meld) + 1 pair
  if (input.melds.length <= 1) {
    for (const perm of KNITTED_SUIT_PERMS) {
      const knitted = getKnittedTiles(perm);
      const rem = cloneCounts(counts);
      let ok = true;
      for (const t of knitted) {
        if (rem[t] === 0) {
          ok = false;
          break;
        }
        rem[t]--;
      }
      if (!ok) continue;

      const need = 1 - input.melds.length;
      for (let p = 0; p < 34; p++) {
        if (rem[p] < 2) continue;
        const rem2 = cloneCounts(rem);
        rem2[p] -= 2;
        const partitions = findAllSetPartitions(rem2, need);
        for (const part of partitions) {
          const baseSets: SetGroup[] = [
            ...meldSets,
            ...part.map((s) => ({
              kind: s.kind,
              tiles: s.tiles,
              isConcealed: true,
              isMeld: false,
              containsWinTile: false,
            })),
          ];

          // Option 1: winTile in knitted straight
          if (knitted.includes(input.winTile)) {
            pushUnique({
              type: 'knitted_standard',
              sets: baseSets,
              pair: p,
              knittedSuits: perm,
              waitType: 'other',
              isUniqueWait,
              winTileInPair: false,
              winTileInKnitted: true,
            });
          }

          // Option 2: winTile in pair
          if (p === input.winTile) {
            pushUnique({
              type: 'knitted_standard',
              sets: baseSets,
              pair: p,
              knittedSuits: perm,
              waitType: isUniqueWait ? 'pair_wait' : 'other',
              isUniqueWait,
              winTileInPair: true,
              winTileInKnitted: false,
            });
          }

          // Option 3: winTile in the 1 remaining concealed set
          for (let idx = 0; idx < part.length; idx++) {
            if (!part[idx].tiles.includes(input.winTile)) continue;
            const target = part[idx];
            const targetConcealed =
              target.kind === 'pung' ? input.context.isSelfDraw : true;
            const sets: SetGroup[] = [
              ...meldSets,
              ...part.map((s, j) => ({
                kind: s.kind,
                tiles: s.tiles,
                isConcealed: j === idx ? targetConcealed : true,
                isMeld: false,
                containsWinTile: j === idx,
              })),
            ];
            const wt: WaitType =
              isUniqueWait && target.kind === 'chow'
                ? classifyChowWait(target.tiles, input.winTile)
                : 'other';
            pushUnique({
              type: 'knitted_standard',
              sets,
              pair: p,
              knittedSuits: perm,
              waitType: wt,
              isUniqueWait,
              winTileInPair: false,
              winTileInKnitted: false,
            });
          }
        }
      }
    }
  }

  // 3. Special hands (concealed only, 0 melds)
  if (input.melds.length === 0) {
    // Seven pairs
    if (counts.every((c) => c === 0 || c === 2 || c === 4)) {
      const pairs: TileId[] = [];
      for (let i = 0; i < 34; i++) {
        for (let k = 0; k < counts[i] / 2; k++) {
          pairs.push(i);
        }
      }
      pushUnique({
        type: 'seven_pairs',
        sets: [],
        pair: null,
        pairs,
        waitType: 'other',
        isUniqueWait,
        winTileInPair: true,
        winTileInKnitted: false,
      });
    }

    // Thirteen orphans
    if (isThirteenOrphansCounts(counts)) {
      let dup = 0;
      for (let i = 0; i < 34; i++) {
        if (counts[i] === 2) dup = i;
      }
      pushUnique({
        type: 'thirteen_orphans',
        sets: [],
        pair: dup,
        waitType: 'other',
        isUniqueWait,
        winTileInPair: false,
        winTileInKnitted: false,
      });
    }

    // Knitted honors (全不靠 / 七星不靠)
    const kh = findKnittedHonorsMatch(counts);
    if (kh) {
      pushUnique({
        type: 'knitted_honors',
        sets: [],
        pair: null,
        knittedSuits: kh.suits,
        knittedHonorsTiles: kh.tiles,
        waitType: 'other',
        isUniqueWait,
        winTileInPair: false,
        winTileInKnitted: true,
      });
    }
  }

  return decompositions;
}
