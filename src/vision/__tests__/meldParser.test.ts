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
    // Cluster 1: 1m 2m 3m (contiguous width ~40, gap 2)
    // Gap 30 (> 0.38*40 = 15.2)
    // Cluster 2: 5z 5z 5z
    // Gap 30
    // Cluster 3: 7s 7s 7s 7s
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

  it('caps at 4 melds and reports unmatched tiles cleanly', () => {
    const dets: Detection[] = [
      makeDet(0, 40, '1m'),
      makeDet(42, 82, '9m'), // invalid chow
      makeDet(120, 160, '2p'),
      makeDet(162, 202, '2p'),
      makeDet(204, 244, '2p'),
    ];

    const res = parseDetectedMelds(dets);
    expect(res.melds).toEqual([{ type: 'pung', tiles: parseTiles('222p') }]);
    expect(res.ungroupedTiles).toEqual(parseTiles('19m'));
  });
});
