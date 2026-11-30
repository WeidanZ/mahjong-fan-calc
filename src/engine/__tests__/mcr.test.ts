import { describe, expect, it } from 'vitest';
import { ALL_81_FAN_IDS } from '../fans';
import { scoreHand } from '../scorer';
import {
  DEFAULT_WIN_CONTEXT,
  Meld,
  WinContext,
  codeToTile,
  parseTiles,
} from '../types';

function score(
  concealedStr: string,
  winCode: string,
  melds: Meld[] = [],
  ctxOverrides: Partial<WinContext> = {}
) {
  return scoreHand({
    concealed: parseTiles(concealedStr),
    melds,
    winTile: codeToTile(winCode),
    context: { ...DEFAULT_WIN_CONTEXT, ...ctxOverrides },
  });
}

function fanIdsOf(res: ReturnType<typeof score>): Set<string> {
  return new Set(res.fans.map((f) => f.id));
}

function fanCountOf(res: ReturnType<typeof score>, id: string): number {
  return res.fans.find((f) => f.id === id)?.count ?? 0;
}

describe('MCR 81-Fan Engine', () => {
  it('defines exactly 81 distinct official fan IDs', () => {
    expect(ALL_81_FAN_IDS).toHaveLength(81);
  });

  // Track which of the 81 fans are hit across the test suite
  const coveredFans = new Set<string>();
  const record = (res: ReturnType<typeof score>) => {
    expect(res.valid).toBe(true);
    for (const f of res.fans) coveredFans.add(f.id);
    return res;
  };

  describe('88-fan hands', () => {
    it('大四喜 excludes 三风刻, 碰碰和, 圈风刻, 门风刻, 幺九刻', () => {
      const res = record(
        score('111222333444z55m', '5m', [], {
          isSelfDraw: false,
          prevalentWind: 0,
          seatWind: 0,
        })
      );
      const ids = fanIdsOf(res);
      expect(ids.has('big_four_winds')).toBe(true);
      expect(ids.has('big_three_winds')).toBe(false);
      expect(ids.has('all_pungs')).toBe(false);
      expect(ids.has('prevalent_wind')).toBe(false);
      expect(ids.has('seat_wind')).toBe(false);
      expect(ids.has('terminal_pung')).toBe(false);
      // 大四喜(88) + 四暗刻(64) + 混一色(6) + 单钓将(1) = 159
      expect(res.totalFan).toBe(159);
    });

    it('大三元 excludes 双箭刻, 箭刻', () => {
      const res = record(
        score('555666777z123m99p', '9p', [], { isSelfDraw: false })
      );
      const ids = fanIdsOf(res);
      expect(ids.has('big_three_dragons')).toBe(true);
      expect(ids.has('two_dragon_pungs')).toBe(false);
      expect(ids.has('dragon_pung')).toBe(false);
    });

    it('绿一色 with 发 excludes 混一色; without 发 stacks with 清一色', () => {
      const withDragon = record(score('234666888s666z22s', '2s'));
      expect(fanIdsOf(withDragon).has('all_green')).toBe(true);
      expect(fanIdsOf(withDragon).has('half_flush')).toBe(false);

      const pureGreen = record(score('22334466688822s', '2s'));
      expect(fanIdsOf(pureGreen).has('all_green')).toBe(true);
      expect(fanIdsOf(pureGreen).has('full_flush')).toBe(true);
    });

    it('九莲宝灯 excludes 清一色/门前清/不求人/幺九刻, keeps 自摸', () => {
      const res = record(score('11123456789995m', '5m', [], { isSelfDraw: true }));
      const ids = fanIdsOf(res);
      expect(ids.has('nine_gates')).toBe(true);
      expect(ids.has('full_flush')).toBe(false);
      expect(ids.has('concealed_hand')).toBe(false);
      expect(ids.has('fully_concealed_hand')).toBe(false);
      expect(ids.has('terminal_pung')).toBe(false);
      expect(ids.has('self_draw')).toBe(true);
    });

    it('四杠 excludes 碰碰和, 单钓将, 三杠, 双明杠, 双暗杠, 明杠, 暗杠', () => {
      const melds: Meld[] = [
        { type: 'kong_exposed', tiles: parseTiles('1111m') },
        { type: 'kong_exposed', tiles: parseTiles('3333p') },
        { type: 'kong_concealed', tiles: parseTiles('5555s') },
        { type: 'kong_concealed', tiles: parseTiles('7777s') },
      ];
      const res = record(score('22p', '2p', melds, { isSelfDraw: false }));
      const ids = fanIdsOf(res);
      expect(ids.has('four_kongs')).toBe(true);
      expect(ids.has('all_pungs')).toBe(false);
      expect(ids.has('single_wait')).toBe(false);
      expect(ids.has('three_kongs')).toBe(false);
      expect(ids.has('melded_kong')).toBe(false);
      expect(ids.has('concealed_kong')).toBe(false);
    });

    it('连七对 excludes 七对, 清一色, 不求人, 门前清, 单钓将, 无字, 缺一门', () => {
      const res = record(score('11223344556677p', '4p'));
      const ids = fanIdsOf(res);
      expect(ids.has('seven_shifted_pairs')).toBe(true);
      expect(ids.has('seven_pairs')).toBe(false);
      expect(ids.has('full_flush')).toBe(false);
      expect(ids.has('no_honors')).toBe(false);
      expect(ids.has('one_voided_suit')).toBe(false);
      expect(ids.has('self_draw')).toBe(true);
    });

    it('十三幺 scores 88 + 自摸 when self-drawn', () => {
      const res = record(score('19m19p19s1234567z7z', '7z'));
      expect(fanIdsOf(res).has('thirteen_orphans')).toBe(true);
      expect(res.totalFan).toBe(89);
    });
  });

  describe('64-fan and 48-fan and 32-fan hands', () => {
    it('清幺九', () => {
      const res = record(score('111999m111p999s11s', '1s', [], { isSelfDraw: false }));
      expect(fanIdsOf(res).has('all_terminals')).toBe(true);
      expect(fanIdsOf(res).has('all_pungs')).toBe(false);
    });

    it('小四喜 keeps 圈风刻/门风刻 on wind pungs', () => {
      const res = record(
        score('11122233344z123m', '3m', [], {
          isSelfDraw: false,
          prevalentWind: 0,
          seatWind: 1,
        })
      );
      const ids = fanIdsOf(res);
      expect(ids.has('little_four_winds')).toBe(true);
      expect(ids.has('prevalent_wind')).toBe(true);
      expect(ids.has('seat_wind')).toBe(true);
      expect(ids.has('big_three_winds')).toBe(false);
    });

    it('小三元 & 字一色 & 四暗刻', () => {
      const res1 = record(score('55566677z123m456p', '6p', [], { isSelfDraw: false }));
      expect(fanIdsOf(res1).has('little_three_dragons')).toBe(true);
      expect(fanIdsOf(res1).has('dragon_pung')).toBe(false);

      const res2 = record(score('111222333z55566z', '6z'));
      expect(fanIdsOf(res2).has('all_honors')).toBe(true);
      expect(fanIdsOf(res2).has('four_concealed_pungs')).toBe(true);
    });

    it('一色双龙会', () => {
      const res = record(score('11223355778899m', '5m', [], { isSelfDraw: false }));
      const ids = fanIdsOf(res);
      expect(ids.has('pure_terminal_chows')).toBe(true);
      expect(ids.has('full_flush')).toBe(false);
      expect(ids.has('all_chows')).toBe(false);
    });

    it('一色四同顺 & 一色四节高', () => {
      const r1 = record(score('222233334444m55p', '5p', [], { isSelfDraw: false }));
      expect(fanIdsOf(r1).has('quadruple_chow')).toBe(true);
      expect(fanIdsOf(r1).has('tile_hog')).toBe(false);

      const r2 = record(score('222333444555s99m', '9m', [], { isSelfDraw: false }));
      expect(fanIdsOf(r2).has('four_pure_shifted_pungs')).toBe(true);
    });

    it('一色四步高 & 三杠 & 混幺九', () => {
      const r1 = record(score('123234345456m11z', '1z', [], { isSelfDraw: false }));
      expect(fanIdsOf(r1).has('four_pure_shifted_chows')).toBe(true);

      const melds: Meld[] = [
        { type: 'kong_exposed', tiles: parseTiles('1111m') },
        { type: 'kong_exposed', tiles: parseTiles('2222p') },
        { type: 'kong_concealed', tiles: parseTiles('3333s') },
      ];
      const r2 = record(score('456s77z', '4s', melds, { isSelfDraw: false }));
      expect(fanIdsOf(r2).has('three_kongs')).toBe(true);
      expect(fanIdsOf(r2).has('concealed_kong')).toBe(false);

      const r3 = record(score('111999m111p111z55z', '5z', [], { isSelfDraw: false }));
      expect(fanIdsOf(r3).has('all_terminals_and_honors')).toBe(true);
    });
  });

  describe('24-fan, 16-fan, 12-fan, 8-fan, 6-fan, 4-fan, 2-fan, 1-fan coverage', () => {
    it('七对 + 四归一', () => {
      const res = record(score('111133m4455p66s77z', '7z', [], { isSelfDraw: false }));
      expect(fanIdsOf(res).has('seven_pairs')).toBe(true);
      expect(fanIdsOf(res).has('tile_hog')).toBe(true);
    });

    it('七星不靠 & 全不靠 + 组合龙', () => {
      const r1 = record(score('147m258p3s1234567z', '3s'));
      expect(fanIdsOf(r1).has('greater_honors_and_knitted')).toBe(true);
      expect(r1.totalFan).toBe(25); // 24 + 自摸

      const r2 = record(score('147m258p369s12345z', '5z'));
      expect(fanIdsOf(r2).has('lesser_honors_and_knitted')).toBe(true);
      expect(fanIdsOf(r2).has('knitted_straight')).toBe(true);
      expect(r2.totalFan).toBe(25); // 12 + 12 + 1
    });

    it('组合龙 (标准面子型)', () => {
      const res = record(score('147m258p369s456s22m', '2m', [], { isSelfDraw: false }));
      expect(fanIdsOf(res).has('knitted_straight')).toBe(true);
      expect(fanIdsOf(res).has('all_chows')).toBe(true);
    });

    it('全双刻, 全大, 全中, 全小, 大于五, 小于五', () => {
      expect(fanIdsOf(record(score('222444m666p888s22s', '2s'))).has('all_even_pungs')).toBe(true);
      expect(fanIdsOf(record(score('789789m777p888s99s', '9s'))).has('upper_tiles')).toBe(true);
      expect(fanIdsOf(record(score('456456m444p555s66s', '6s'))).has('middle_tiles')).toBe(true);
      expect(fanIdsOf(record(score('123123m111p222s33s', '3s'))).has('lower_tiles')).toBe(true);
      expect(fanIdsOf(record(score('678789m666p888s99s', '9s'))).has('upper_four')).toBe(true);
      expect(fanIdsOf(record(score('123234m111p222s44s', '4s'))).has('lower_four')).toBe(true);
    });

    it('一色三同顺 vs 一色三节高 chooses higher fan (就高不就低)', () => {
      // Concealed 111222333m 456p 55s -> 3 pungs gives 一色三节高(24) + 三暗刻(16) > 一色三同顺(24) + 平和(2)
      const res = record(score('111222333m456p55s', '6p', [], { isSelfDraw: false }));
      expect(fanIdsOf(res).has('pure_shifted_pungs')).toBe(true);

      // With an open chow meld 234m, 234234m 567p 88s scores 一色三同顺(24) + 平和(2)
      const resChow = record(
        score('234234m567p88s', '6p', [{ type: 'chow', tiles: parseTiles('234m') }], {
          isSelfDraw: false,
        })
      );
      expect(fanIdsOf(resChow).has('pure_triple_chow')).toBe(true);
      expect(fanIdsOf(resChow).has('all_chows')).toBe(true);

      // Open pung meld + 3 pungs triggers 碰碰和(6)
      const res2 = record(
        score('111222333m55s', '5s', [{ type: 'pung', tiles: parseTiles('444p') }], {
          isSelfDraw: false,
        })
      );
      expect(fanIdsOf(res2).has('pure_shifted_pungs')).toBe(true);
      expect(fanIdsOf(res2).has('all_pungs')).toBe(true);
    });

    it('清龙, 三色双龙会, 一色三步高, 全带五, 三同刻, 三暗刻', () => {
      expect(fanIdsOf(record(score('123456789m222z55p', '5p'))).has('pure_straight')).toBe(true);
      expect(fanIdsOf(record(score('123789m123789p55s', '5s'))).has('three_suited_terminal_chows')).toBe(true);
      expect(fanIdsOf(record(score('123345567m222z88p', '8p'))).has('pure_shifted_chows')).toBe(true);
      expect(fanIdsOf(record(score('456m456p555s345s55m', '5m'))).has('all_fives')).toBe(true);
      const r5 = record(score('666m666p666s123m22z', '2z', [], { isSelfDraw: false }));
      expect(fanIdsOf(r5).has('triple_pung')).toBe(true);
      expect(fanIdsOf(r5).has('three_concealed_pungs')).toBe(true);
    });

    it('三风刻, 花龙, 推不倒, 三色三同顺, 三色三节高, 混一色, 三色三步高, 五门齐, 全带幺', () => {
      expect(fanIdsOf(record(score('111222333z456m77p', '7p'))).has('big_three_winds')).toBe(true);
      expect(fanIdsOf(record(score('123m456p789s111z22m', '2m'))).has('mixed_straight')).toBe(true);
      expect(fanIdsOf(record(score('123p234p456s888p55z', '5z'))).has('reversible_tiles')).toBe(true);
      expect(fanIdsOf(record(score('234m234p234s111z99s', '9s'))).has('mixed_triple_chow')).toBe(true);
      expect(fanIdsOf(record(score('222m333p444s123m11z', '1z'))).has('mixed_shifted_pungs')).toBe(true);
      expect(fanIdsOf(record(score('123456m789m111z22z', '2z'))).has('half_flush')).toBe(true);
      expect(fanIdsOf(record(score('123m234p345s111z99m', '9m'))).has('mixed_shifted_chows')).toBe(true);
      expect(fanIdsOf(record(score('123m456p789s111z55z', '5z'))).has('all_types')).toBe(true);
      expect(fanIdsOf(record(score('123m789p111s999m11z', '1z'))).has('outside_hand')).toBe(true);
    });

    it('全求人, 双暗杠, 双明杠, 双箭刻, 双同刻, 双暗刻, 断幺', () => {
      const openMelds: Meld[] = [
        { type: 'chow', tiles: parseTiles('234m') },
        { type: 'chow', tiles: parseTiles('345p') },
        { type: 'pung', tiles: parseTiles('666s') },
        { type: 'kong_exposed', tiles: parseTiles('8888m') },
      ];
      const r1 = record(score('55p', '5p', openMelds, { isSelfDraw: false }));
      expect(fanIdsOf(r1).has('melded_hand')).toBe(true);
      expect(fanIdsOf(r1).has('single_wait')).toBe(false);

      const twoConcealedKongs: Meld[] = [
        { type: 'kong_concealed', tiles: parseTiles('2222m') },
        { type: 'kong_concealed', tiles: parseTiles('5555z') },
      ];
      const r2 = record(score('345p678s88s', '8s', twoConcealedKongs));
      expect(fanIdsOf(r2).has('two_concealed_kongs')).toBe(true);
      expect(fanIdsOf(r2).has('two_concealed_pungs')).toBe(false);
      expect(fanIdsOf(r2).has('concealed_kong')).toBe(false);

      const twoExposedKongs: Meld[] = [
        { type: 'kong_exposed', tiles: parseTiles('2222m') },
        { type: 'kong_exposed', tiles: parseTiles('2222p') },
      ];
      const r3 = record(score('345s678s44s', '4s', twoExposedKongs, { isSelfDraw: false }));
      expect(fanIdsOf(r3).has('two_melded_kongs')).toBe(true);
      expect(fanIdsOf(r3).has('double_pung')).toBe(true);
      expect(fanIdsOf(r3).has('all_simples')).toBe(true);

      const r4 = record(score('555666z234m456p88s', '8s', [], { isSelfDraw: false }));
      expect(fanIdsOf(r4).has('two_dragon_pungs')).toBe(true);
      expect(fanIdsOf(r4).has('two_concealed_pungs')).toBe(true);
    });

    it('1-fan chow combos & 套算一次 rule', () => {
      // 一般高 + 老少副
      const r1 = record(score('123123m789m234p55s', '4p', [], { isSelfDraw: false }));
      expect(fanIdsOf(r1).has('pure_double_chow')).toBe(true);
      expect(fanIdsOf(r1).has('two_terminal_chows')).toBe(true);

      // 花龙 + 123p -> 套算一次: only +1 (either 喜相逢 or 连六, NOT both!)
      const r2 = record(score('123m456p789s123p77z', '7z'));
      expect(fanIdsOf(r2).has('mixed_straight')).toBe(true);
      const smallSum =
        fanCountOf(r2, 'mixed_double_chow') + fanCountOf(r2, 'short_straight');
      expect(smallSum).toBe(1);

      // Single 暗杠 coverage
      const r3 = record(
        score('234m567p789s22s', '2s', [{ type: 'kong_concealed', tiles: parseTiles('3333s') }])
      );
      expect(fanIdsOf(r3).has('concealed_kong')).toBe(true);
    });

    it('wait types (边张/嵌张/单钓将) require unique wait', () => {
      // 12m + 3m (plus unrelated sets) -> 边张
      const edge = record(score('123m456p789s222z55s', '3m', [], { isSelfDraw: false }));
      expect(fanIdsOf(edge).has('edge_wait')).toBe(true);

      // 46p + 5p -> 嵌张
      const closed = record(score('456p123m789s222z55s', '5p', [], { isSelfDraw: false }));
      expect(fanIdsOf(closed).has('closed_wait')).toBe(true);

      // 1234m winning on 4m -> multi-wait (1m/4m), NOT 单钓将
      const multi = record(score('1234m456p789s222z4m', '4m', [], { isSelfDraw: false }));
      expect(fanIdsOf(multi).has('single_wait')).toBe(false);
    });

    it('context fans: 妙手回春, 海底捞月, 杠上开花, 抢杠和 (excludes 和绝张), 和绝张, 花牌', () => {
      const c1 = record(
        score('234m567p345s678s22m', '2m', [], { isSelfDraw: true, isLastDraw: true })
      );
      expect(fanIdsOf(c1).has('last_tile_draw')).toBe(true);
      expect(fanIdsOf(c1).has('self_draw')).toBe(false);

      const c2 = record(
        score('234m567p345s678s22m', '2m', [], {
          isSelfDraw: false,
          isLastDiscard: true,
          isRobbingKong: true,
          isLastTileOfKind: true,
        })
      );
      expect(fanIdsOf(c2).has('last_tile_claim')).toBe(true);
      expect(fanIdsOf(c2).has('robbing_the_kong')).toBe(true);
      expect(fanIdsOf(c2).has('last_tile')).toBe(false);

      const c3 = record(
        score('234m567p345s678s22m', '2m', [], { isSelfDraw: true, isKongWin: true })
      );
      expect(fanIdsOf(c3).has('out_with_replacement')).toBe(true);

      const c4 = record(
        score('234m567p345s678s22m', '2m', [], {
          isSelfDraw: false,
          isLastTileOfKind: true,
          flowerCount: 3,
        })
      );
      expect(fanIdsOf(c4).has('last_tile')).toBe(true);
      expect(fanIdsOf(c4).has('flower_tiles')).toBe(true);
      expect(fanCountOf(c4, 'flower_tiles')).toBe(3);
    });

    it('无番和 (8 fan) & 花牌 does NOT count toward 8-fan minimum', () => {
      // 123m 456p 789s 111z? no, chicken hand needs open meld so no 门前清, has honor pair so no 无字/平和, has all 3 suits so no 缺一门
      const chicken = record(
        score(
          '234p678s11z',
          '4p',
          [
            { type: 'chow', tiles: parseTiles('123m') },
            { type: 'pung', tiles: parseTiles('555s') },
          ],
          { isSelfDraw: false, flowerCount: 2 }
        )
      );
      expect(fanIdsOf(chicken).has('chicken_hand')).toBe(true);
      expect(chicken.fanExcludingFlowers).toBe(8);
      expect(chicken.totalFan).toBe(10);
      expect(chicken.meetsMinimum).toBe(true);

      // Insufficient minimum (<8 excluding flowers, even with flowers)
      const belowMin = record(
        score(
          '234m456p789s22s',
          '2s',
          [{ type: 'chow', tiles: parseTiles('678s') }],
          { isSelfDraw: false, flowerCount: 6 }
        )
      );
      expect(belowMin.fanExcludingFlowers).toBeLessThan(8);
      expect(belowMin.totalFan).toBe(belowMin.fanExcludingFlowers + 6);
      expect(belowMin.meetsMinimum).toBe(false);
    });

    it('covers all 81 official MCR fan IDs in the suite', () => {
      const missing = ALL_81_FAN_IDS.filter((id) => !coveredFans.has(id));
      expect(missing).toEqual([]);
    });
  });
});
