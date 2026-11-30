import { decomposeHand, validateHandInput } from './decompose';
import { makeFan } from './fans';
import {
  FanMatch,
  HandDecomposition,
  HandInput,
  ScoreResult,
  SetGroup,
  TileId,
  isDragon,
  isGreenTile,
  isHonor,
  isReversibleTile,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  tileRank,
  tileSuitIndex,
} from './types';

function getAllTilesFromInput(input: HandInput): TileId[] {
  const tiles = input.concealed.slice();
  for (const m of input.melds) {
    tiles.push(...m.tiles);
  }
  return tiles;
}

function isNineGates(input: HandInput): boolean {
  if (input.melds.length > 0) return false;
  const suit = tileSuitIndex(input.winTile);
  if (suit === 3) return false;
  const rem = input.concealed.slice();
  const idx = rem.indexOf(input.winTile);
  if (idx === -1) return false;
  rem.splice(idx, 1);

  const counts = new Array<number>(9).fill(0);
  for (const t of rem) {
    if (tileSuitIndex(t) !== suit) return false;
    counts[tileRank(t) - 1]++;
  }
  const expected = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  return expected.every((v, i) => counts[i] === v);
}

// ---------- Chow-group optimizer (套算一次 + 不拆移 + 不得相同 + 就高不就低) ----------

type TwoChowFanId =
  | 'pure_double_chow'
  | 'mixed_double_chow'
  | 'short_straight'
  | 'two_terminal_chows';

function getTwoChowRelations(a: SetGroup, b: SetGroup): TwoChowFanId[] {
  const sa = tileSuitIndex(a.tiles[0]);
  const sb = tileSuitIndex(b.tiles[0]);
  const ra = tileRank(a.tiles[0]);
  const rb = tileRank(b.tiles[0]);
  const rels: TwoChowFanId[] = [];
  if (sa === sb) {
    if (ra === rb) rels.push('pure_double_chow');
    if (Math.abs(ra - rb) === 3) rels.push('short_straight');
    if ((ra === 1 && rb === 7) || (ra === 7 && rb === 1)) {
      rels.push('two_terminal_chows');
    }
  } else {
    if (ra === rb) rels.push('mixed_double_chow');
  }
  return rels;
}

function matchThreeChowFan(
  c1: SetGroup,
  c2: SetGroup,
  c3: SetGroup
): { id: string; points: number; excludesTwoChow?: Set<TwoChowFanId> } | null {
  const items = [
    { suit: tileSuitIndex(c1.tiles[0]), rank: tileRank(c1.tiles[0]) },
    { suit: tileSuitIndex(c2.tiles[0]), rank: tileRank(c2.tiles[0]) },
    { suit: tileSuitIndex(c3.tiles[0]), rank: tileRank(c3.tiles[0]) },
  ].sort((x, y) => (x.suit !== y.suit ? x.suit - y.suit : x.rank - y.rank));

  const sameSuit = items[0].suit === items[1].suit && items[1].suit === items[2].suit;
  if (sameSuit) {
    const ranks = items.map((x) => x.rank).sort((a, b) => a - b);
    if (ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
      return { id: 'pure_triple_chow', points: 24 };
    }
    if (ranks[0] === 1 && ranks[1] === 4 && ranks[2] === 7) {
      return { id: 'pure_straight', points: 16 };
    }
    if (
      (ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1) ||
      (ranks[1] === ranks[0] + 2 && ranks[2] === ranks[1] + 2)
    ) {
      return { id: 'pure_shifted_chows', points: 16 };
    }
    return null;
  }

  // Different suits: must cover all 3 suits 0, 1, 2
  const suits = new Set(items.map((x) => x.suit));
  if (suits.size !== 3) return null;
  const ranks = items.map((x) => x.rank).sort((a, b) => a - b);
  if (ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
    return { id: 'mixed_triple_chow', points: 8 };
  }
  if (ranks[0] === 1 && ranks[1] === 4 && ranks[2] === 7) {
    return { id: 'mixed_straight', points: 8 };
  }
  if (ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1) {
    return { id: 'mixed_shifted_chows', points: 6 };
  }
  return null;
}

interface ChowFanChoice {
  fanIds: string[];
  points: number;
  usedQuadrupleChowTiles?: TileId[];
  usedFourShiftedOrTerminal?: boolean;
}

function optimizeChowFans(chows: SetGroup[], pair: TileId | null): ChowFanChoice {
  const k = chows.length;
  if (k <= 1) return { fanIds: [], points: 0 };

  let best: ChowFanChoice = { fanIds: [], points: 0 };
  const consider = (choice: ChowFanChoice) => {
    if (choice.points > best.points) {
      best = choice;
    }
  };

  // 1. Check 4-chow patterns
  if (k === 4) {
    const items = chows
      .map((c) => ({ suit: tileSuitIndex(c.tiles[0]), rank: tileRank(c.tiles[0]) }))
      .sort((a, b) => (a.suit !== b.suit ? a.suit - b.suit : a.rank - b.rank));

    const allSameSuit = items.every((x) => x.suit === items[0].suit);
    if (allSameSuit) {
      const ranks = items.map((x) => x.rank).sort((a, b) => a - b);
      // 一色双龙会: 123, 123, 789, 789 + pair 5 of same suit
      if (
        ranks[0] === 1 &&
        ranks[1] === 1 &&
        ranks[2] === 7 &&
        ranks[3] === 7 &&
        pair !== null &&
        tileSuitIndex(pair) === items[0].suit &&
        tileRank(pair) === 5
      ) {
        consider({
          fanIds: ['pure_terminal_chows'],
          points: 64,
          usedFourShiftedOrTerminal: true,
        });
      }
      // 一色四同顺
      if (ranks[0] === ranks[1] && ranks[1] === ranks[2] && ranks[2] === ranks[3]) {
        consider({
          fanIds: ['quadruple_chow'],
          points: 48,
          usedQuadrupleChowTiles: chows[0].tiles.slice(),
        });
      }
      // 一色四步高
      if (
        (ranks[1] === ranks[0] + 1 &&
          ranks[2] === ranks[1] + 1 &&
          ranks[3] === ranks[2] + 1) ||
        (ranks[1] === ranks[0] + 2 &&
          ranks[2] === ranks[1] + 2 &&
          ranks[3] === ranks[2] + 2)
      ) {
        consider({
          fanIds: ['four_pure_shifted_chows'],
          points: 32,
          usedFourShiftedOrTerminal: true,
        });
      }
    }

    // 三色双龙会: two suits each 123+789, third suit pair 5
    const bySuit = new Map<number, number[]>();
    for (const it of items) {
      const arr = bySuit.get(it.suit) ?? [];
      arr.push(it.rank);
      bySuit.set(it.suit, arr);
    }
    if (bySuit.size === 2 && pair !== null && !isHonor(pair) && tileRank(pair) === 5) {
      const pairSuit = tileSuitIndex(pair);
      if (!bySuit.has(pairSuit)) {
        const entries = [...bySuit.values()];
        if (
          entries.every((arr) => {
            const s = arr.slice().sort((a, b) => a - b);
            return s.length === 2 && s[0] === 1 && s[1] === 7;
          })
        ) {
          consider({
            fanIds: ['three_suited_terminal_chows'],
            points: 16,
            usedFourShiftedOrTerminal: true,
          });
        }
      }
    }
  }

  // 2. Check 3-chow patterns (for k = 3 or k = 4)
  if (k >= 3) {
    const triples: [number, number, number][] =
      k === 3
        ? [[0, 1, 2]]
        : [
            [0, 1, 2],
            [0, 1, 3],
            [0, 2, 3],
            [1, 2, 3],
          ];
    for (const [i, j, l] of triples) {
      const match = matchThreeChowFan(chows[i], chows[j], chows[l]);
      if (!match) continue;
      if (k === 3) {
        consider({ fanIds: [match.id], points: match.points });
      } else {
        const rem = [0, 1, 2, 3].find((idx) => idx !== i && idx !== j && idx !== l)!;
        // 套算一次: remaining chow may pair with AT MOST ONE chow from the 3-chow group
        consider({ fanIds: [match.id], points: match.points });
        for (const partner of [i, j, l]) {
          const rels = getTwoChowRelations(chows[rem], chows[partner]);
          for (const rel of rels) {
            consider({ fanIds: [match.id, rel], points: match.points + 1 });
          }
        }
      }
    }
  }

  // 3. Enumerate acyclic forests of 2-chow 1-fan relations (不得相同 + 套算一次)
  const possibleEdges: Array<{ u: number; v: number; type: TwoChowFanId }> = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      for (const rel of getTwoChowRelations(chows[i], chows[j])) {
        possibleEdges.push({ u: i, v: j, type: rel });
      }
    }
  }

  if (possibleEdges.length > 0) {
    const dfs = (
      edgeIdx: number,
      parent: number[],
      usedTypesPerVertex: Array<Set<TwoChowFanId>>,
      chosen: TwoChowFanId[]
    ) => {
      if (chosen.length > best.points) {
        best = { fanIds: chosen.slice(), points: chosen.length };
      }
      if (edgeIdx >= possibleEdges.length) return;

      // Pruning upper bound
      if (chosen.length + (k - 1 - chosen.length) <= best.points) return;

      const edge = possibleEdges[edgeIdx];
      // Option A: pick this edge if acyclic and no duplicate relation type on endpoints
      const find = (x: number): number => {
        while (parent[x] !== x) x = parent[x];
        return x;
      };
      const ru = find(edge.u);
      const rv = find(edge.v);
      if (
        ru !== rv &&
        !usedTypesPerVertex[edge.u].has(edge.type) &&
        !usedTypesPerVertex[edge.v].has(edge.type)
      ) {
        const nextParent = parent.slice();
        nextParent[ru] = rv;
        usedTypesPerVertex[edge.u].add(edge.type);
        usedTypesPerVertex[edge.v].add(edge.type);
        chosen.push(edge.type);
        dfs(edgeIdx + 1, nextParent, usedTypesPerVertex, chosen);
        chosen.pop();
        usedTypesPerVertex[edge.u].delete(edge.type);
        usedTypesPerVertex[edge.v].delete(edge.type);
      }

      // Option B: skip this edge
      dfs(edgeIdx + 1, parent, usedTypesPerVertex, chosen);
    };

    const initParent = Array.from({ length: k }, (_, i) => i);
    const initTypes = Array.from({ length: k }, () => new Set<TwoChowFanId>());
    dfs(0, initParent, initTypes, []);
  }

  return best;
}

// ---------- Pung/Kong-group optimizer ----------

function matchThreePungFan(
  p1: SetGroup,
  p2: SetGroup,
  p3: SetGroup
): { id: string; points: number } | null {
  const items = [p1, p2, p3]
    .map((p) => ({ suit: tileSuitIndex(p.tiles[0]), rank: tileRank(p.tiles[0]) }))
    .sort((a, b) => (a.suit !== b.suit ? a.suit - b.suit : a.rank - b.rank));

  if (items.some((x) => x.suit === 3)) return null;

  if (items[0].suit === items[1].suit && items[1].suit === items[2].suit) {
    const ranks = items.map((x) => x.rank).sort((a, b) => a - b);
    if (ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1) {
      return { id: 'pure_shifted_pungs', points: 24 };
    }
    return null;
  }

  const suits = new Set(items.map((x) => x.suit));
  if (suits.size !== 3) return null;
  const ranks = items.map((x) => x.rank).sort((a, b) => a - b);
  if (ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
    return { id: 'triple_pung', points: 16 };
  }
  if (ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1) {
    return { id: 'mixed_shifted_pungs', points: 8 };
  }
  return null;
}

interface PungFanChoice {
  fanIds: string[];
  points: number;
}

function optimizePungFans(pungs: SetGroup[]): PungFanChoice {
  const suitPungs = pungs.filter((p) => !isHonor(p.tiles[0]));
  const k = suitPungs.length;
  if (k <= 1) return { fanIds: [], points: 0 };

  let best: PungFanChoice = { fanIds: [], points: 0 };
  const consider = (c: PungFanChoice) => {
    if (c.points > best.points) best = c;
  };

  // 4-pung: 一色四节高
  if (k === 4) {
    const s0 = tileSuitIndex(suitPungs[0].tiles[0]);
    if (suitPungs.every((p) => tileSuitIndex(p.tiles[0]) === s0)) {
      const ranks = suitPungs.map((p) => tileRank(p.tiles[0])).sort((a, b) => a - b);
      if (
        ranks[1] === ranks[0] + 1 &&
        ranks[2] === ranks[1] + 1 &&
        ranks[3] === ranks[2] + 1
      ) {
        consider({ fanIds: ['four_pure_shifted_pungs'], points: 48 });
      }
    }
  }

  // 3-pung patterns
  if (k >= 3) {
    const triples: [number, number, number][] =
      k === 3
        ? [[0, 1, 2]]
        : [
            [0, 1, 2],
            [0, 1, 3],
            [0, 2, 3],
            [1, 2, 3],
          ];
    for (const [i, j, l] of triples) {
      const m = matchThreePungFan(suitPungs[i], suitPungs[j], suitPungs[l]);
      if (!m) continue;
      if (k === 3) {
        consider({ fanIds: [m.id], points: m.points });
      } else {
        const rem = [0, 1, 2, 3].find((idx) => idx !== i && idx !== j && idx !== l)!;
        consider({ fanIds: [m.id], points: m.points });
        for (const partner of [i, j, l]) {
          if (
            tileSuitIndex(suitPungs[rem].tiles[0]) !==
              tileSuitIndex(suitPungs[partner].tiles[0]) &&
            tileRank(suitPungs[rem].tiles[0]) === tileRank(suitPungs[partner].tiles[0])
          ) {
            consider({ fanIds: [m.id, 'double_pung'], points: m.points + 2 });
          }
        }
      }
    }
  }

  // 2-pung 双同刻 (max disjoint pairs of same rank across different suits)
  const rankMap = new Map<number, number>();
  for (const p of suitPungs) {
    const r = tileRank(p.tiles[0]);
    rankMap.set(r, (rankMap.get(r) ?? 0) + 1);
  }
  const doubleIds: string[] = [];
  for (const cnt of rankMap.values()) {
    if (cnt === 2) {
      doubleIds.push('double_pung');
    } else if (cnt === 3) {
      // Three of same rank would have matched 三同刻(16), which beats 双同刻
      doubleIds.push('double_pung');
    }
  }
  consider({ fanIds: doubleIds, points: doubleIds.length * 2 });

  return best;
}

// ---------- Common hand properties & context fans ----------

function addContextFans(
  fans: string[],
  input: HandInput,
  options: {
    allowSelfDraw: boolean;
    allowLastTile: boolean;
  }
) {
  const ctx = input.context;
  if (ctx.isSelfDraw) {
    if (ctx.isLastDraw) {
      fans.push('last_tile_draw'); // excludes 自摸
    } else if (ctx.isKongWin) {
      fans.push('out_with_replacement'); // excludes 自摸
    } else if (options.allowSelfDraw) {
      fans.push('self_draw');
    }
  } else {
    if (ctx.isLastDiscard) {
      fans.push('last_tile_claim');
    }
    if (ctx.isRobbingKong) {
      fans.push('robbing_the_kong'); // excludes 和绝张
    }
  }
  if (ctx.isLastTileOfKind && !(ctx.isRobbingKong && !ctx.isSelfDraw) && options.allowLastTile) {
    fans.push('last_tile');
  }
}

function addTileRangeAndSuitFans(
  fans: string[],
  allTiles: TileId[],
  options: {
    skipNoHonors: boolean;
    skipOneVoidedSuit: boolean;
    skipAllTypes: boolean;
  }
) {
  const hasSuit = [false, false, false];
  let hasWind = false;
  let hasDragon = false;
  let minNumRank = 10;
  let maxNumRank = 0;

  for (const t of allTiles) {
    const s = tileSuitIndex(t);
    if (s < 3) {
      hasSuit[s] = true;
      const r = tileRank(t);
      if (r < minNumRank) minNumRank = r;
      if (r > maxNumRank) maxNumRank = r;
    } else if (isWind(t)) {
      hasWind = true;
    } else if (isDragon(t)) {
      hasDragon = true;
    }
  }

  const hasHonor = hasWind || hasDragon;
  const suitCount = (hasSuit[0] ? 1 : 0) + (hasSuit[1] ? 1 : 0) + (hasSuit[2] ? 1 : 0);

  // 绿一色
  const isGreen = allTiles.every(isGreenTile);
  if (isGreen) {
    fans.push('all_green');
  }

  // 推不倒
  const isReversible = allTiles.every(isReversibleTile);
  if (isReversible) {
    fans.push('reversible_tiles');
  }

  // 字一色 / 清一色 / 混一色 / 五门齐 / 缺一门 / 无字
  let isAllHonors = false;
  let isFullFlush = false;
  let isHalfFlush = false;

  if (suitCount === 0 && hasHonor) {
    isAllHonors = true;
    fans.push('all_honors');
  } else if (suitCount === 1 && !hasHonor) {
    isFullFlush = true;
    fans.push('full_flush');
  } else if (suitCount === 1 && hasHonor) {
    if (!isGreen) {
      // 绿一色不计混一色
      isHalfFlush = true;
      fans.push('half_flush');
    }
  } else if (suitCount === 3 && hasWind && hasDragon && !options.skipAllTypes) {
    fans.push('all_types');
  }

  if (
    suitCount === 2 &&
    !options.skipOneVoidedSuit &&
    !isFullFlush &&
    !isHalfFlush &&
    !isReversible
  ) {
    fans.push('one_voided_suit');
  }

  // Number-range fans (require no honors)
  let impliedNoHonors = isFullFlush || options.skipNoHonors;
  if (!hasHonor) {
    if (minNumRank >= 7 && maxNumRank <= 9) {
      fans.push('upper_tiles'); // 全大 excludes 大于五, 无字
      impliedNoHonors = true;
    } else if (minNumRank >= 6 && maxNumRank <= 9) {
      fans.push('upper_four'); // 大于五 excludes 无字
      impliedNoHonors = true;
    } else if (minNumRank >= 4 && maxNumRank <= 6) {
      fans.push('middle_tiles'); // 全中 excludes 断幺, 无字
      impliedNoHonors = true;
    } else if (minNumRank >= 1 && maxNumRank <= 3) {
      fans.push('lower_tiles'); // 全小 excludes 小于五, 无字
      impliedNoHonors = true;
    } else if (minNumRank >= 1 && maxNumRank <= 4) {
      fans.push('lower_four'); // 小于五 excludes 无字
      impliedNoHonors = true;
    }

    if (
      minNumRank >= 2 &&
      maxNumRank <= 8 &&
      !fans.includes('middle_tiles')
    ) {
      // 全双刻 / 全带五 check happens in standard/seven-pairs where appropriate;
      // mark 断幺 here and remove later if 全双刻/全带五 fires.
      fans.push('all_simples');
      impliedNoHonors = true;
    }

    if (!impliedNoHonors) {
      fans.push('no_honors');
    }
  }

  return { isAllHonors, isFullFlush, isHalfFlush, hasHonor };
}

function finalizeFans(rawFanIds: string[], flowerCount: number): {
  fans: FanMatch[];
  fanExcludingFlowers: number;
  totalFan: number;
} {
  const counts = new Map<string, number>();
  for (const id of rawFanIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  let fanExcludingFlowers = 0;
  const fans: FanMatch[] = [];
  for (const [id, count] of counts.entries()) {
    const m = makeFan(id, count);
    fans.push(m);
    fanExcludingFlowers += m.points * m.count;
  }

  if (fanExcludingFlowers === 0) {
    const ch = makeFan('chicken_hand', 1);
    fans.push(ch);
    fanExcludingFlowers = ch.points;
  }

  let totalFan = fanExcludingFlowers;
  if (flowerCount > 0) {
    const fl = makeFan('flower_tiles', flowerCount);
    fans.push(fl);
    totalFan += fl.points * fl.count;
  }

  fans.sort((a, b) => (b.points !== a.points ? b.points - a.points : a.name.localeCompare(b.name)));
  return { fans, fanExcludingFlowers, totalFan };
}

function evaluateStandard(decomp: HandDecomposition, input: HandInput): {
  fans: FanMatch[];
  fanExcludingFlowers: number;
  totalFan: number;
} {
  const allTiles = getAllTilesFromInput(input);
  let fanIds: string[] = [];

  const nineGates = isNineGates(input);
  const kongs = decomp.sets.filter((s) => s.kind === 'kong');
  const exposedKongs = kongs.filter((s) => !s.isConcealed);
  const concealedKongs = kongs.filter((s) => s.isConcealed);
  const pungsAndKongs = decomp.sets.filter((s) => s.kind === 'pung' || s.kind === 'kong');
  const chows = decomp.sets.filter((s) => s.kind === 'chow');
  const hasOpenMeld = decomp.sets.some((s) => s.isMeld && !s.isConcealed);

  // 1. Nine gates
  if (nineGates) {
    fanIds.push('nine_gates');
  }

  // 2. Tile-range / flush fans
  const rangeInfo = addTileRangeAndSuitFans(fanIds, allTiles, {
    skipNoHonors: nineGates,
    skipOneVoidedSuit: nineGates,
    skipAllTypes: false,
  });
  if (nineGates) {
    // 九莲宝灯 excludes 清一色 (and transitively 无字/缺一门)
    fanIds = fanIds.filter(
      (id) => id !== 'full_flush' && id !== 'no_honors' && id !== 'one_voided_suit'
    );
  }

  // 3. Concealed hand / 不求人 / 门前清 / 全求人
  const concealedPungCount = pungsAndKongs.filter((s) => s.isConcealed).length;
  const isFourConcealed = concealedPungCount === 4;
  const isMeldedHand =
    decomp.sets.length === 4 &&
    decomp.sets.every((s) => s.isMeld && !s.isConcealed) &&
    !input.context.isSelfDraw;

  let allowSelfDraw = true;
  if (isFourConcealed) {
    fanIds.push('four_concealed_pungs');
  } else if (!hasOpenMeld) {
    if (input.context.isSelfDraw) {
      if (!nineGates) {
        fanIds.push('fully_concealed_hand'); // 不求人 excludes 门前清, 自摸
        allowSelfDraw = false;
      }
    } else if (!nineGates) {
      fanIds.push('concealed_hand'); // 门前清
    }
  } else if (isMeldedHand) {
    fanIds.push('melded_hand'); // 全求人 excludes 单钓将
  }

  // 4. Concealed pungs (三暗刻 / 双暗刻) & Kongs (四杠 / 三杠 / 双暗杠 / 双明杠 / 暗杠 / 明杠)
  const totalKongs = kongs.length;
  if (totalKongs === 4) {
    fanIds.push('four_kongs');
  } else if (totalKongs === 3) {
    fanIds.push('three_kongs');
  } else if (concealedKongs.length === 2) {
    fanIds.push('two_concealed_kongs'); // excludes 双暗刻, 暗杠
  } else if (exposedKongs.length === 2) {
    fanIds.push('two_melded_kongs'); // excludes 明杠
  } else {
    if (concealedKongs.length === 1) fanIds.push('concealed_kong');
    if (exposedKongs.length === 1) fanIds.push('melded_kong');
  }

  if (!isFourConcealed) {
    if (concealedPungCount === 3) {
      fanIds.push('three_concealed_pungs');
    } else if (concealedPungCount === 2 && concealedKongs.length !== 2) {
      fanIds.push('two_concealed_pungs');
    }
  }

  // 5. All-pungs / Terminals / Honors / Even-pungs / Winds / Dragons
  const isAllPungs = pungsAndKongs.length === 4;
  const windPungs = pungsAndKongs.filter((s) => isWind(s.tiles[0]));
  const dragonPungs = pungsAndKongs.filter((s) => isDragon(s.tiles[0]));
  const pairIsWind = decomp.pair !== null && isWind(decomp.pair);
  const pairIsDragon = decomp.pair !== null && isDragon(decomp.pair);

  const isBigFourWinds = windPungs.length === 4;
  const isLittleFourWinds = windPungs.length === 3 && pairIsWind;
  const isBigThreeWinds = windPungs.length === 3 && !pairIsWind;

  if (isBigFourWinds) {
    fanIds.push('big_four_winds');
  } else if (isLittleFourWinds) {
    fanIds.push('little_four_winds');
  } else if (isBigThreeWinds) {
    fanIds.push('big_three_winds');
  }

  if (!isBigFourWinds) {
    for (const wp of windPungs) {
      const wIdx = wp.tiles[0] - 27;
      let countedHonorWind = false;
      if (wIdx === input.context.prevalentWind) {
        fanIds.push('prevalent_wind');
        countedHonorWind = true;
      }
      if (wIdx === input.context.seatWind) {
        fanIds.push('seat_wind');
        countedHonorWind = true;
      }
      if (
        !countedHonorWind &&
        !isLittleFourWinds &&
        !isBigThreeWinds &&
        !rangeInfo.isAllHonors
      ) {
        // Check later against 混幺九
        fanIds.push('terminal_pung');
      }
    }
  }

  const isBigThreeDragons = dragonPungs.length === 3;
  const isLittleThreeDragons = dragonPungs.length === 2 && pairIsDragon;
  if (isBigThreeDragons) {
    fanIds.push('big_three_dragons');
  } else if (isLittleThreeDragons) {
    fanIds.push('little_three_dragons');
  } else if (dragonPungs.length === 2) {
    fanIds.push('two_dragon_pungs');
  } else if (dragonPungs.length === 1) {
    fanIds.push('dragon_pung');
  }

  // 清幺九 / 混幺九 / 全双刻 / 碰碰和
  const allTerminalsOnly = allTiles.every(isTerminal);
  const allTermsOrHonors = allTiles.every(isTerminalOrHonor);
  const isAllTerminals = isAllPungs && allTerminalsOnly;
  const isMixedTerminalsAndHonors =
    isAllPungs && allTermsOrHonors && !allTerminalsOnly && !rangeInfo.isAllHonors;
  const isAllEvenPungs =
    isAllPungs &&
    allTiles.every((t) => !isHonor(t) && tileRank(t) % 2 === 0);

  if (isAllTerminals) {
    fanIds.push('all_terminals'); // excludes 碰碰和, 混幺九, 全带幺, 双同刻, 幺九刻, 无字
    fanIds = fanIds.filter((id) => id !== 'no_honors' && id !== 'terminal_pung');
  } else if (isMixedTerminalsAndHonors) {
    fanIds.push('all_terminals_and_honors'); // excludes 碰碰和, 全带幺, 幺九刻
    fanIds = fanIds.filter((id) => id !== 'terminal_pung');
  } else if (isAllEvenPungs) {
    fanIds.push('all_even_pungs'); // excludes 碰碰和, 断幺, 无字
    fanIds = fanIds.filter((id) => id !== 'all_simples' && id !== 'no_honors');
  } else if (
    isAllPungs &&
    !isBigFourWinds &&
    totalKongs !== 4 &&
    !rangeInfo.isAllHonors &&
    !isFourConcealed
  ) {
    // Check 一色四节高 below before finalizing 碰碰和
    fanIds.push('all_pungs');
  }

  // Terminal pungs (for 1/9 pungs)
  if (!isAllTerminals && !isMixedTerminalsAndHonors && !nineGates) {
    for (const p of pungsAndKongs) {
      if (isTerminal(p.tiles[0])) {
        fanIds.push('terminal_pung');
      }
    }
  }

  // 6. Pung pattern optimizer (一色四节高, 一色三节高, 三同刻, 三色三节高, 双同刻)
  const pungChoice = optimizePungFans(pungsAndKongs);
  for (const id of pungChoice.fanIds) {
    if (isAllTerminals && id === 'double_pung') continue;
    fanIds.push(id);
  }
  if (pungChoice.fanIds.includes('four_pure_shifted_pungs')) {
    // 一色四节高 excludes 碰碰和
    fanIds = fanIds.filter((id) => id !== 'all_pungs');
  }

  // 7. Chow pattern optimizer (一色双龙会, 一色四同顺, 一色四步高, 三色双龙会, 三番顺子, 二番顺子)
  const chowChoice = optimizeChowFans(chows, decomp.pair);
  // Check conflict between 一色三节高 and 一色三同顺 (already separated by set decomposition)
  for (const id of chowChoice.fanIds) {
    fanIds.push(id);
  }
  if (chowChoice.fanIds.includes('pure_terminal_chows')) {
    // 一色双龙会 excludes 平和, 七对, 清一色, 一般高, 老少副, 无字, 缺一门
    fanIds = fanIds.filter(
      (id) => id !== 'full_flush' && id !== 'no_honors' && id !== 'one_voided_suit'
    );
  }
  if (chowChoice.fanIds.includes('three_suited_terminal_chows')) {
    // 三色双龙会 excludes 喜相逢, 老少副, 无字, 平和
    fanIds = fanIds.filter((id) => id !== 'no_honors');
  }

  // 8. 平和 (all_chows) & 全带幺 (outside_hand) & 全带五 (all_fives)
  const isAllChows =
    chows.length === 4 &&
    decomp.pair !== null &&
    !isHonor(decomp.pair) &&
    !chowChoice.fanIds.includes('pure_terminal_chows') &&
    !chowChoice.fanIds.includes('three_suited_terminal_chows');
  if (isAllChows) {
    fanIds.push('all_chows'); // excludes 无字
    fanIds = fanIds.filter((id) => id !== 'no_honors');
  }

  const everyGroupHas5 =
    decomp.pair !== null &&
    !isHonor(decomp.pair) &&
    tileRank(decomp.pair) === 5 &&
    decomp.sets.every((s) => s.tiles.some((t) => !isHonor(t) && tileRank(t) === 5));
  if (everyGroupHas5) {
    fanIds.push('all_fives'); // excludes 断幺, 无字
    fanIds = fanIds.filter((id) => id !== 'all_simples' && id !== 'no_honors');
  }

  const everyGroupHasTerminalOrHonor =
    decomp.pair !== null &&
    isTerminalOrHonor(decomp.pair) &&
    decomp.sets.every((s) => s.tiles.some(isTerminalOrHonor));
  if (
    everyGroupHasTerminalOrHonor &&
    !isAllTerminals &&
    !isMixedTerminalsAndHonors &&
    !rangeInfo.isAllHonors
  ) {
    fanIds.push('outside_hand');
  }

  // 9. 四归一 (tile_hog): count tiles appearing 4 times NOT as a kong and NOT in 一色四同顺
  const quadExcluded = new Set(chowChoice.usedQuadrupleChowTiles ?? []);
  const kongTiles = new Set(kongs.map((k) => k.tiles[0]));
  const tileCounts = new Array<number>(34).fill(0);
  for (const t of allTiles) tileCounts[t]++;
  for (let t = 0; t < 34; t++) {
    if (tileCounts[t] === 4 && !kongTiles.has(t) && !quadExcluded.has(t)) {
      fanIds.push('tile_hog');
    }
  }

  // 10. Wait fans (边张 / 嵌张 / 单钓将)
  if (decomp.waitType === 'edge') {
    fanIds.push('edge_wait');
  } else if (decomp.waitType === 'closed') {
    fanIds.push('closed_wait');
  } else if (
    decomp.waitType === 'pair_wait' &&
    !isMeldedHand &&
    totalKongs !== 4
  ) {
    fanIds.push('single_wait');
  }

  // 11. Context fans
  addContextFans(fanIds, input, {
    allowSelfDraw,
    allowLastTile: true,
  });

  return finalizeFans(fanIds, input.context.flowerCount);
}

function evaluateKnittedStandard(decomp: HandDecomposition, input: HandInput): {
  fans: FanMatch[];
  fanExcludingFlowers: number;
  totalFan: number;
} {
  const allTiles = getAllTilesFromInput(input);
  let fanIds: string[] = ['knitted_straight'];

  const hasOpenMeld = decomp.sets.some((s) => s.isMeld && !s.isConcealed);
  let allowSelfDraw = true;
  if (!hasOpenMeld) {
    if (input.context.isSelfDraw) {
      fanIds.push('fully_concealed_hand');
      allowSelfDraw = false;
    } else {
      fanIds.push('concealed_hand');
    }
  }

  const hasHonor = allTiles.some(isHonor);
  const hasWind = allTiles.some(isWind);
  const hasDragon = allTiles.some(isDragon);
  if (hasWind && hasDragon) {
    fanIds.push('all_types');
  }

  const remainingSet = decomp.sets[0];
  if (remainingSet) {
    if (remainingSet.kind === 'kong') {
      fanIds.push(remainingSet.isConcealed ? 'concealed_kong' : 'melded_kong');
    }
    if (remainingSet.kind === 'pung' || remainingSet.kind === 'kong') {
      const t = remainingSet.tiles[0];
      if (isDragon(t)) {
        fanIds.push('dragon_pung');
      } else if (isWind(t)) {
        const w = t - 27;
        let used = false;
        if (w === input.context.prevalentWind) {
          fanIds.push('prevalent_wind');
          used = true;
        }
        if (w === input.context.seatWind) {
          fanIds.push('seat_wind');
          used = true;
        }
        if (!used) fanIds.push('terminal_pung');
      } else if (isTerminal(t)) {
        fanIds.push('terminal_pung');
      }
    } else if (
      remainingSet.kind === 'chow' &&
      decomp.pair !== null &&
      !isHonor(decomp.pair)
    ) {
      fanIds.push('all_chows');
    }
  }

  if (!hasHonor && !fanIds.includes('all_chows')) {
    fanIds.push('no_honors');
  }

  // Wait fans on the remaining set / pair
  if (decomp.waitType === 'edge') fanIds.push('edge_wait');
  else if (decomp.waitType === 'closed') fanIds.push('closed_wait');
  else if (decomp.waitType === 'pair_wait') fanIds.push('single_wait');

  addContextFans(fanIds, input, { allowSelfDraw, allowLastTile: true });

  // Clear 无字 if 平和 was awarded
  if (fanIds.includes('all_chows')) {
    fanIds = fanIds.filter((id) => id !== 'no_honors');
  }

  return finalizeFans(fanIds, input.context.flowerCount);
}

function evaluateSpecialHand(decomp: HandDecomposition, input: HandInput): {
  fans: FanMatch[];
  fanExcludingFlowers: number;
  totalFan: number;
} {
  const allTiles = getAllTilesFromInput(input);
  let fanIds: string[] = [];

  if (decomp.type === 'thirteen_orphans') {
    fanIds.push('thirteen_orphans');
    addContextFans(fanIds, input, { allowSelfDraw: true, allowLastTile: true });
    return finalizeFans(fanIds, input.context.flowerCount);
  }

  if (decomp.type === 'knitted_honors') {
    const honorCount = allTiles.filter(isHonor).length;
    if (honorCount === 7) {
      fanIds.push('greater_honors_and_knitted'); // 七星不靠 24
    } else {
      fanIds.push('lesser_honors_and_knitted'); // 全不靠 12
      if (allTiles.filter((t) => !isHonor(t)).length === 9) {
        fanIds.push('knitted_straight'); // 组合龙 12
      }
    }
    addContextFans(fanIds, input, { allowSelfDraw: true, allowLastTile: true });
    return finalizeFans(fanIds, input.context.flowerCount);
  }

  // Seven pairs (连七对 vs 七对)
  const pairs = (decomp.pairs ?? []).slice().sort((a, b) => a - b);
  const allSameSuit =
    !isHonor(pairs[0]) &&
    pairs.every((p) => tileSuitIndex(p) === tileSuitIndex(pairs[0]));
  const isConsecutive =
    allSameSuit &&
    pairs.every((p, idx) => idx === 0 || tileRank(p) === tileRank(pairs[idx - 1]) + 1);

  if (isConsecutive) {
    fanIds.push('seven_shifted_pairs');
    addTileRangeAndSuitFans(fanIds, allTiles, {
      skipNoHonors: true,
      skipOneVoidedSuit: true,
      skipAllTypes: false,
    });
    // 连七对 excludes 清一色, 无字, 缺一门
    fanIds = fanIds.filter(
      (id) => id !== 'full_flush' && id !== 'no_honors' && id !== 'one_voided_suit'
    );
  } else {
    fanIds.push('seven_pairs');
    const rangeInfo = addTileRangeAndSuitFans(fanIds, allTiles, {
      skipNoHonors: false,
      skipOneVoidedSuit: false,
      skipAllTypes: false,
    });

    // 混幺九 for seven pairs of terminals + honors
    const allTermsOrHonors = allTiles.every(isTerminalOrHonor);
    const hasTerm = allTiles.some(isTerminal);
    if (allTermsOrHonors && hasTerm && !rangeInfo.isAllHonors) {
      fanIds.push('all_terminals_and_honors');
    }

    // 四归一 for 4-of-a-kind pairs
    const counts = new Array<number>(34).fill(0);
    for (const t of allTiles) counts[t]++;
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 4) fanIds.push('tile_hog');
    }
  }

  addContextFans(fanIds, input, { allowSelfDraw: true, allowLastTile: true });
  return finalizeFans(fanIds, input.context.flowerCount);
}

export function scoreHand(input: HandInput): ScoreResult {
  const err = validateHandInput(input);
  if (err) {
    return {
      valid: false,
      error: err,
      totalFan: 0,
      fanExcludingFlowers: 0,
      meetsMinimum: false,
      fans: [],
    };
  }

  const decompositions = decomposeHand(input);
  if (decompositions.length === 0) {
    return {
      valid: false,
      error: '牌形未构成合法和牌',
      totalFan: 0,
      fanExcludingFlowers: 0,
      meetsMinimum: false,
      fans: [],
    };
  }

  let best:
    | {
        decomp: HandDecomposition;
        fans: FanMatch[];
        fanExcludingFlowers: number;
        totalFan: number;
      }
    | undefined;

  for (const decomp of decompositions) {
    const res =
      decomp.type === 'standard'
        ? evaluateStandard(decomp, input)
        : decomp.type === 'knitted_standard'
          ? evaluateKnittedStandard(decomp, input)
          : evaluateSpecialHand(decomp, input);

    if (
      !best ||
      res.totalFan > best.totalFan ||
      (res.totalFan === best.totalFan && res.fans.length < best.fans.length)
    ) {
      best = { decomp, ...res };
    }
  }

  const finalBest = best!;
  return {
    valid: true,
    totalFan: finalBest.totalFan,
    fanExcludingFlowers: finalBest.fanExcludingFlowers,
    meetsMinimum: finalBest.fanExcludingFlowers >= 8,
    fans: finalBest.fans,
    bestDecomposition: finalBest.decomp,
  };
}
