import { describe, expect, it } from 'vitest';
import { codeToTile } from '../../engine/types';
import { computeObjectCoverCrop } from '../guideBoxes';
import { YOLO_CLASS_NAMES, classIdToTileId } from '../labels';
import {
  Detection,
  classAgnosticNms,
  inferWinningTileIndex,
  mergeTiledDetections,
  parseYoloOutput,
  sortDetectionsVisually,
} from '../postprocess';
import { MODEL_INPUT_SIZE, imageDataToYoloTensor } from '../preprocess';

describe('Vision Labels, Preprocess & Postprocess', () => {
  it('maps all 37 model classes and normalizes red fives 0m/0p/0s to 5m/5p/5s', () => {
    expect(YOLO_CLASS_NAMES).toHaveLength(37);
    expect(classIdToTileId(0)).toBe(codeToTile('1m'));
    expect(classIdToTileId(34)).toBe(codeToTile('5m')); // 0m -> 5m
    expect(classIdToTileId(35)).toBe(codeToTile('5p')); // 0p -> 5p
    expect(classIdToTileId(36)).toBe(codeToTile('5s')); // 0s -> 5s
    expect(classIdToTileId(37)).toBeNull();
  });

  it('letterboxes image to 640x640 NCHW tensor with expected scale & padding', () => {
    const w = 1280;
    const h = 640;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Paint top-left 2x2 block pure red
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

    // Top-left padding pixel should be 114/255
    expect(prep.tensor[0]).toBeCloseTo(114 / 255, 3);

    // First image pixel at (0, 160) should be red (1, 0, 0)
    const idx = 160 * MODEL_INPUT_SIZE;
    const ch = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
    expect(prep.tensor[idx]).toBeCloseTo(1, 3);
    expect(prep.tensor[ch + idx]).toBeCloseTo(0, 3);
    expect(prep.tensor[2 * ch + idx]).toBeCloseTo(0, 3);
  });

  it('parses [1, 41, N] YOLO output, inverts letterbox, and applies class-agnostic NMS', () => {
    const numAnchors = 3;
    const channels = 4 + 37;
    const out = new Float32Array(channels * numAnchors);

    // Anchor 0: class 0 ('1m') with conf 0.9 at (320, 320, 40, 60)
    out[0 * numAnchors + 0] = 320;
    out[1 * numAnchors + 0] = 320;
    out[2 * numAnchors + 0] = 40;
    out[3 * numAnchors + 0] = 60;
    out[(4 + 0) * numAnchors + 0] = 0.9;

    // Anchor 1: overlapping class 4 ('2m') with lower conf 0.7 -> suppressed by class-agnostic NMS
    out[0 * numAnchors + 1] = 322;
    out[1 * numAnchors + 1] = 320;
    out[2 * numAnchors + 1] = 40;
    out[3 * numAnchors + 1] = 60;
    out[(4 + 4) * numAnchors + 1] = 0.7;

    // Anchor 2: non-overlapping class 34 ('0m' -> 5m) with conf 0.85 at (440, 320, 40, 60)
    out[0 * numAnchors + 2] = 440;
    out[1 * numAnchors + 2] = 320;
    out[2 * numAnchors + 2] = 40;
    out[3 * numAnchors + 2] = 60;
    out[(4 + 34) * numAnchors + 2] = 0.85;

    const dets = parseYoloOutput(out, [1, channels, numAnchors], {
      scale: 0.5,
      padX: 0,
      padY: 160,
      origWidth: 1280,
      origHeight: 640,
      confThreshold: 0.35,
      iouThreshold: 0.45,
    });

    expect(dets).toHaveLength(2);
    expect(dets[0].tileId).toBe(codeToTile('1m'));
    expect(dets[1].tileId).toBe(codeToTile('5m'));
    expect(dets[0].bbox[0]).toBeCloseTo(600);
    expect(dets[0].bbox[1]).toBeCloseTo(260);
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

    // Class-agnostic NMS keeps highest confidence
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
          makeDet(420, 460, '5p', 0.75), // overlaps with right slice
          makeDet(580, 599, '9s', 0.88), // clipped at right interior edge -> dropped
        ],
      },
      {
        offsetX: 400,
        offsetY: 100,
        sliceWidth: 600,
        dropLeftEdge: true,
        dropRightEdge: false,
        detections: [
          makeDet(1, 30, '1m', 0.8), // clipped at left interior edge -> dropped
          makeDet(20, 60, '5p', 0.92), // higher conf at x=420..460 -> wins NMS
          makeDet(180, 220, '9s', 0.91), // full tile at x=580..620
        ],
      },
    ]);

    expect(merged.map((d) => d.className)).toEqual(['1m', '5p', '9s']);
    expect(merged[1].confidence).toBeCloseTo(0.92);
    expect(merged[0].bbox[1]).toBe(110);
  });

  it('computes object-cover crops accurately for wider and taller sources', () => {
    // 1920x1080 (16:9) inside 800x600 (4:3) -> wider source, crop left/right
    const wider = computeObjectCoverCrop(1920, 1080, 800, 600);
    expect(wider.sh).toBe(1080);
    expect(wider.sw).toBeCloseTo(1440);
    expect(wider.sx).toBeCloseTo(240);
    expect(wider.sy).toBe(0);

    // 1080x1920 (9:16) inside 400x500 (4:5) -> taller source, crop top/bottom
    const taller = computeObjectCoverCrop(1080, 1920, 400, 500);
    expect(taller.sw).toBe(1080);
    expect(taller.sh).toBeCloseTo(1350);
    expect(taller.sx).toBe(0);
    expect(taller.sy).toBeCloseTo(285);
  });
});
