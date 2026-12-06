import { describe, expect, it } from 'vitest';
import { codeToTile } from '../../engine/types';
import { computeObjectCoverCrop, invertRect180 } from '../guideBoxes';
import { YOLO_CLASS_NAMES, classIdToTileId, isFlowerClassId } from '../labels';
import {
  Detection,
  classAgnosticNms,
  inferWinningTileIndex,
  invertBox180,
  mergeDualOrientationDetections,
  mergeTiledDetections,
  parseYoloOutput,
  parseYoloOutputWithFlowers,
  sortDetectionsVisually,
} from '../postprocess';
import { MODEL_INPUT_SIZE, imageDataToYoloTensor } from '../preprocess';

describe('Vision Labels, Preprocess & Postprocess', () => {
  it('maps all 42 Chinese Mahjong classes including C/F/P dragons and 8 flowers', () => {
    expect(YOLO_CLASS_NAMES).toHaveLength(42);
    expect(classIdToTileId(0)).toBe(codeToTile('1m'));
    expect(classIdToTileId(9)).toBe(codeToTile('1p'));
    expect(classIdToTileId(18)).toBe(codeToTile('1s'));
    expect(classIdToTileId(27)).toBe(codeToTile('1z')); // E
    expect(classIdToTileId(31)).toBe(codeToTile('7z')); // C -> 红中
    expect(classIdToTileId(32)).toBe(codeToTile('6z')); // F -> 发财
    expect(classIdToTileId(33)).toBe(codeToTile('5z')); // P -> 白板
    expect(isFlowerClassId(34)).toBe(true);
    expect(classIdToTileId(34)).toBeNull();
    expect(isFlowerClassId(41)).toBe(true);
    expect(classIdToTileId(41)).toBeNull();
    expect(classIdToTileId(42)).toBeNull();
  });

  it('letterboxes image to 640x640 NCHW tensor with expected scale & padding', () => {
    const w = 1280;
    const h = 640;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const i = (y * w + x) * 4;
      rgba[i] = 255;
      rgba[i + 3] = 255;
    }

    const prep = imageDataToYoloTensor(rgba, w, h);
    expect(prep.scale).toBeCloseTo(0.5);
    expect(prep.padX).toBe(0);
    expect(prep.padY).toBe(160);
    expect(prep.tensor.length).toBe(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE);

    expect(prep.tensor[0]).toBeCloseTo(114 / 255, 3);

    const idx = 160 * MODEL_INPUT_SIZE;
    const ch = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
    expect(prep.tensor[idx]).toBeCloseTo(1, 3);
    expect(prep.tensor[ch + idx]).toBeCloseTo(0, 3);
    expect(prep.tensor[2 * ch + idx]).toBeCloseTo(0, 3);
  });

  it('parses [1, 46, N] YOLO output, separates flowers, and applies class-agnostic NMS', () => {
    const numAnchors = 4;
    const channels = 4 + 42;
    const out = new Float32Array(channels * numAnchors);

    // Anchor 0: class 0 ('m1') with conf 0.9 at (320, 320, 40, 60)
    out[0 * numAnchors + 0] = 320;
    out[1 * numAnchors + 0] = 320;
    out[2 * numAnchors + 0] = 40;
    out[3 * numAnchors + 0] = 60;
    out[(4 + 0) * numAnchors + 0] = 0.9;

    // Anchor 1: overlapping class 1 ('m2') with lower conf 0.7 -> suppressed by class-agnostic NMS
    out[0 * numAnchors + 1] = 322;
    out[1 * numAnchors + 1] = 320;
    out[2 * numAnchors + 1] = 40;
    out[3 * numAnchors + 1] = 60;
    out[(4 + 1) * numAnchors + 1] = 0.7;

    // Anchor 2: class 31 ('C' -> 红中 7z) with conf 0.85 at (440, 320, 40, 60)
    out[0 * numAnchors + 2] = 440;
    out[1 * numAnchors + 2] = 320;
    out[2 * numAnchors + 2] = 40;
    out[3 * numAnchors + 2] = 60;
    out[(4 + 31) * numAnchors + 2] = 0.85;

    // Anchor 3: class 34 ('f1' flower) with conf 0.88 at (520, 320, 40, 60)
    out[0 * numAnchors + 3] = 520;
    out[1 * numAnchors + 3] = 320;
    out[2 * numAnchors + 3] = 40;
    out[3 * numAnchors + 3] = 60;
    out[(4 + 34) * numAnchors + 3] = 0.88;

    const params = {
      scale: 0.5,
      padX: 0,
      padY: 160,
      origWidth: 1280,
      origHeight: 640,
      confThreshold: 0.35,
      iouThreshold: 0.45,
    };

    const dets = parseYoloOutput(out, [1, channels, numAnchors], params);
    expect(dets).toHaveLength(2);
    expect(dets[0].tileId).toBe(codeToTile('1m'));
    expect(dets[1].tileId).toBe(codeToTile('7z'));
    expect(dets[0].bbox[0]).toBeCloseTo(600);
    expect(dets[0].bbox[1]).toBeCloseTo(260);

    const withFlowers = parseYoloOutputWithFlowers(out, [1, channels, numAnchors], params);
    expect(withFlowers.tiles).toHaveLength(2);
    expect(withFlowers.flowers).toHaveLength(1);
    expect(withFlowers.flowers[0].className).toBe('f1');
  });

  it('sorts multi-row tiles top-to-bottom, left-to-right and detects separated winning tile', () => {
    const makeDet = (x: number, y: number, tileCode: string, conf = 0.9): Detection => ({
      tileId: codeToTile(tileCode),
      className: tileCode,
      confidence: conf,
      bbox: [x, y, x + 40, y + 60],
    });

    const singleRow = sortDetectionsVisually([
      makeDet(300, 100, '3m'),
      makeDet(100, 102, '1m'),
      makeDet(150, 99, '2m'),
    ]);
    expect(singleRow.map((d) => d.className)).toEqual(['1m', '2m', '3m']);
    expect(inferWinningTileIndex(singleRow)).toBe(2);

    const twoRows = sortDetectionsVisually([
      makeDet(200, 220, '2p'),
      makeDet(100, 100, '1m'),
      makeDet(100, 220, '1p'),
      makeDet(200, 100, '2m'),
    ]);
    expect(twoRows.map((d) => d.className)).toEqual(['1m', '2m', '1p', '2p']);

    const nms = classAgnosticNms([
      makeDet(100, 100, '1m', 0.6),
      makeDet(102, 101, '2m', 0.95),
    ]);
    expect(nms).toHaveLength(1);
    expect(nms[0].className).toBe('2m');
  });

  it('merges overlapping tiled slices, drops clipped edge boxes, and deduplicates', () => {
    const makeDet = (
      x1: number,
      x2: number,
      code: string,
      conf: number
    ): Detection => ({
      tileId: codeToTile(code),
      className: code,
      confidence: conf,
      bbox: [x1, 10, x2, 70],
    });

    const merged = mergeTiledDetections([
      {
        offsetX: 0,
        offsetY: 100,
        sliceWidth: 600,
        dropLeftEdge: false,
        dropRightEdge: true,
        detections: [
          makeDet(40, 80, '1m', 0.9),
          makeDet(420, 460, '5p', 0.75),
          makeDet(580, 599, '9s', 0.88),
        ],
      },
      {
        offsetX: 400,
        offsetY: 100,
        sliceWidth: 600,
        dropLeftEdge: true,
        dropRightEdge: false,
        detections: [
          makeDet(1, 30, '1m', 0.8),
          makeDet(20, 60, '5p', 0.92),
          makeDet(180, 220, '9s', 0.91),
        ],
      },
    ]);

    expect(merged.map((d) => d.className)).toEqual(['1m', '5p', '9s']);
    expect(merged[1].confidence).toBeCloseTo(0.92);
    expect(merged[0].bbox[1]).toBe(110);
  });

  it('computes object-cover crops accurately for wider and taller sources', () => {
    const wider = computeObjectCoverCrop(1920, 1080, 800, 600);
    expect(wider.sh).toBe(1080);
    expect(wider.sw).toBeCloseTo(1440);
    expect(wider.sx).toBeCloseTo(240);
    expect(wider.sy).toBe(0);

    const taller = computeObjectCoverCrop(1080, 1920, 400, 500);
    expect(taller.sw).toBe(1080);
    expect(taller.sh).toBeCloseTo(1350);
    expect(taller.sx).toBe(0);
    expect(taller.sy).toBeCloseTo(285);
  });

  it('inverts bounding boxes and pixel rects across 180-degree rotation cleanly', () => {
    const box = invertBox180([10, 20, 50, 80], 400, 200);
    expect(box).toEqual([350, 120, 390, 180]);
    expect(invertBox180(box, 400, 200)).toEqual([10, 20, 50, 80]);

    const rect = invertRect180({ x: 16, y: 18, w: 368, h: 72 }, 400, 200);
    expect(rect).toEqual({ x: 16, y: 110, w: 368, h: 72 });
    expect(invertRect180(rect, 400, 200)).toEqual({ x: 16, y: 18, w: 368, h: 72 });
  });

  it('merges 0° and 180° detections: picks dominant orientation, drops phantoms, recovers mixed inverted tiles', () => {
    const box = (x: number, code: string, conf: number): Detection => ({
      tileId: codeToTile(code),
      className: code,
      confidence: conf,
      bbox: [x, 100, x + 40, 160],
    });

    // Case 1: Whole hand upside-down (180° dominates), low-conf 0° phantom at x=300 rejected
    const res180 = mergeDualOrientationDetections(
      [box(10, '2s', 0.61), box(300, '9s', 0.30)],
      [box(10, '1m', 0.94), box(60, '2m', 0.95), box(110, '3m', 0.92)]
    );
    expect(res180.dominant).toBe('180');
    expect(res180.detections.map((d) => d.className)).toEqual(['1m', '2m', '3m']);

    // Case 2: Mixed hand (3 upright tiles at 0° + 1 misread & 1 missed upside-down tile caught at 180°)
    const resMixed = mergeDualOrientationDetections(
      [
        box(10, '1p', 0.95),
        box(60, '2p', 0.94),
        box(110, '5s', 0.41),
        box(210, '5p', 0.93),
      ],
      [box(10, '9p', 0.55), box(110, '3p', 0.91), box(160, '4p', 0.92)]
    );
    expect(resMixed.dominant).toBe('0');
    expect(resMixed.detections.map((d) => d.className)).toEqual([
      '1p',
      '2p',
      '3p',
      '4p',
      '5p',
    ]);
  });
});
