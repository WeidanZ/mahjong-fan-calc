import { describe, expect, it } from 'vitest';
import { codeToTile, parseTiles } from '../../engine/types';
import { parseDetectedMelds } from '../meldParser';
import { Detection } from '../postprocess';

function makeDet(
  x1: number,
  x2: number,
  tileCode: string,
  conf = 0.9
): Detection {
  return {
    tileId: codeToTile(tileCode),
    className: tileCode,
    confidence: conf,
    bbox: [x1, 40, x2, 120],
  };
}

describe('parseDetectedMelds', () => {
  it('groups gapped clusters into chow, pung, and kong melds', () => {
    const dets: Detection[] = [
      makeDet(10, 50, '1m'),
      makeDet(52, 92, '2m'),
      makeDet(94, 134, '3m'),

      makeDet(170, 210, '5z'),
      makeDet(212, 252, '5z'),
      makeDet(254, 294, '5z'),

      makeDet(330, 370, '7s'),
      makeDet(372, 412, '7s'),
      makeDet(414, 454, '7s'),
      makeDet(456, 496, '7s'),
    ];

    const res = parseDetectedMelds(dets);
    expect(res.ungroupedTiles).toEqual([]);
    expect(res.melds).toEqual([
      { type: 'chow', tiles: parseTiles('123m') },
      { type: 'pung', tiles: parseTiles('555z') },
      { type: 'kong_exposed', tiles: parseTiles('7777s') },
    ]);
  });

  it('parses contiguous melds without gaps and unsorted chow tiles', () => {
    const dets: Detection[] = [
      makeDet(0, 40, '4p'),
      makeDet(41, 81, '2p'),
      makeDet(82, 122, '3p'),
      makeDet(123, 163, '1z'),
      makeDet(164, 204, '1z'),
      makeDet(205, 245, '1z'),
    ];

    const res = parseDetectedMelds(dets);
    expect(res.ungroupedTiles).toEqual([]);
    expect(res.melds).toEqual([
      { type: 'chow', tiles: parseTiles('234p') },
      { type: 'pung', tiles: parseTiles('111z') },
    ]);
  });

  it('recovers 1-error misread or missed tiles inside isolated meld clusters', () => {
    // 1. 3-tile pung with 1 misread tile: [5s, 5s, 6s] -> pung 555s
    const fuzzyPung = parseDetectedMelds([
      makeDet(10, 50, '5s'),
      makeDet(52, 92, '5s'),
      makeDet(94, 134, '6s'),
    ]);
    expect(fuzzyPung.melds).toEqual([{ type: 'pung', tiles: parseTiles('555s') }]);
    expect(fuzzyPung.ungroupedTiles).toEqual([]);

    // 2. 3-tile chow with middle misread: [2m, 9p, 4m] -> chow 234m
    const fuzzyChowGap = parseDetectedMelds([
      makeDet(10, 50, '2m'),
      makeDet(52, 92, '9p'),
      makeDet(94, 134, '4m'),
    ]);
    expect(fuzzyChowGap.melds).toEqual([{ type: 'chow', tiles: parseTiles('234m') }]);

    // 3. 3-tile chow with right tile misread: [2m, 3m, 8p] -> chow 234m
    const fuzzyChowRight = parseDetectedMelds([
      makeDet(10, 50, '2m'),
      makeDet(52, 92, '3m'),
      makeDet(94, 134, '8p'),
    ]);
    expect(fuzzyChowRight.melds).toEqual([{ type: 'chow', tiles: parseTiles('234m') }]);

    // 4. 4-tile kong with 1 misread: [7p, 7p, 8p, 7p] -> kong_exposed 7777p
    const fuzzyKong = parseDetectedMelds([
      makeDet(10, 50, '7p'),
      makeDet(52, 92, '7p'),
      makeDet(94, 134, '8p'),
      makeDet(136, 176, '7p'),
    ]);
    expect(fuzzyKong.melds).toEqual([{ type: 'kong_exposed', tiles: parseTiles('7777p') }]);

    // 5. 2-tile cluster when 1 tile was missed: [1z, 1z] -> pung 111z; [4s, 6s] -> chow 456s
    const missedTwo = parseDetectedMelds([
      makeDet(10, 50, '1z'),
      makeDet(52, 92, '1z'),
      makeDet(150, 190, '4s'),
      makeDet(192, 232, '6s'),
    ]);
    expect(missedTwo.melds).toEqual([
      { type: 'pung', tiles: parseTiles('111z') },
      { type: 'chow', tiles: parseTiles('456s') },
    ]);
  });

  it('caps at 4 melds and reports unmatched unrelated tiles cleanly', () => {
    const dets: Detection[] = [
      makeDet(0, 40, '1m'),
      makeDet(42, 82, '9p'), // completely unrelated suits -> unmatched
      makeDet(120, 160, '2p'),
      makeDet(162, 202, '2p'),
      makeDet(204, 244, '2p'),
    ];

    const res = parseDetectedMelds(dets);
    expect(res.melds).toEqual([{ type: 'pung', tiles: parseTiles('222p') }]);
    expect(res.ungroupedTiles).toEqual([codeToTile('1m'), codeToTile('9p')]);
  });
});
