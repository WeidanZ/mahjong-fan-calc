import { TileId } from '../engine/types';
import { YOLO_CLASS_NAMES, classIdToTileId, isFlowerClassId } from './labels';
import { MODEL_INPUT_SIZE } from './preprocess';

export interface Detection {
  tileId: TileId;
  className: string;
  confidence: number;
  /** [x1, y1, x2, y2] in image pixel coordinates */
  bbox: [number, number, number, number];
}

export interface FlowerDetection {
  className: string;
  confidence: number;
  bbox: [number, number, number, number];
}

export interface PostprocessParams {
  scale: number;
  padX: number;
  padY: number;
  origWidth: number;
  origHeight: number;
  confThreshold?: number;
  iouThreshold?: number;
}

export interface TiledSliceResult {
  detections: Detection[];
  offsetX: number;
  offsetY: number;
  sliceWidth: number;
  dropLeftEdge: boolean;
  dropRightEdge: boolean;
}

export function computeIoU(
  a: [number, number, number, number],
  b: [number, number, number, number]
): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]);
  const y2 = Math.min(a[3], b[3]);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const areaA = (a[2] - a[0]) * (a[3] - a[1]);
  const areaB = (b[2] - b[0]) * (b[3] - b[1]);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Class-agnostic Non-Maximum Suppression.
 * Each physical tile should produce at most one winning prediction box.
 */
export function classAgnosticNms<T extends { confidence: number; bbox: [number, number, number, number] }>(
  detections: T[],
  iouThreshold = 0.45
): T[] {
  const sorted = detections.slice().sort((a, b) => b.confidence - a.confidence);
  const kept: T[] = [];

  for (const det of sorted) {
    let suppressed = false;
    for (const k of kept) {
      if (computeIoU(det.bbox, k.bbox) > iouThreshold) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) {
      kept.push(det);
    }
  }
  return kept;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/**
 * Order detected tiles visually into rows (top-to-bottom, left-to-right within each row).
 * If vertical spread is <= 1.5 * medianHeight, treat as a single horizontal row.
 */
export function sortDetectionsVisually(detections: Detection[]): Detection[] {
  if (detections.length <= 1) return detections.slice();

  const heights = detections.map((d) => d.bbox[3] - d.bbox[1]);
  const medH = Math.max(1, median(heights));

  const withCenter = detections.map((d) => ({
    det: d,
    cx: (d.bbox[0] + d.bbox[2]) / 2,
    cy: (d.bbox[1] + d.bbox[3]) / 2,
  }));

  const minY = Math.min(...withCenter.map((x) => x.cy));
  const maxY = Math.max(...withCenter.map((x) => x.cy));

  if (maxY - minY <= 1.5 * medH) {
    return withCenter.sort((a, b) => a.cx - b.cx).map((x) => x.det);
  }

  const byY = withCenter.slice().sort((a, b) => a.cy - b.cy);
  const rows: Array<typeof withCenter> = [];
  for (const item of byY) {
    const lastRow = rows[rows.length - 1];
    if (!lastRow) {
      rows.push([item]);
    } else {
      const rowMeanY =
        lastRow.reduce((sum, r) => sum + r.cy, 0) / lastRow.length;
      if (Math.abs(item.cy - rowMeanY) <= 0.85 * medH) {
        lastRow.push(item);
      } else {
        rows.push([item]);
      }
    }
  }

  const ordered: Detection[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.cx - b.cx);
    for (const item of row) ordered.push(item.det);
  }
  return ordered;
}

/**
 * Merge detections from overlapping horizontal tiled slices back into full-image coordinates.
 * Drops partial boxes clipped at interior slice borders before deduplicating via class-agnostic NMS.
 */
export function mergeTiledDetections(
  slices: TiledSliceResult[],
  iouThreshold = 0.45
): Detection[] {
  const edgeMargin = 4;
  const merged: Detection[] = [];

  for (const slice of slices) {
    for (const det of slice.detections) {
      const [x1, y1, x2, y2] = det.bbox;
      if (slice.dropLeftEdge && x1 < edgeMargin) continue;
      if (slice.dropRightEdge && x2 > slice.sliceWidth - edgeMargin) continue;

      merged.push({
        tileId: det.tileId,
        className: det.className,
        confidence: det.confidence,
        bbox: [
          x1 + slice.offsetX,
          y1 + slice.offsetY,
          x2 + slice.offsetX,
          y2 + slice.offsetY,
        ],
      });
    }
  }

  return sortDetectionsVisually(classAgnosticNms(merged, iouThreshold));
}

export function invertBox180(
  bbox: [number, number, number, number],
  width: number,
  height: number
): [number, number, number, number] {
  return [
    Math.max(0, width - bbox[2]),
    Math.max(0, height - bbox[3]),
    Math.min(width, width - bbox[0]),
    Math.min(height, height - bbox[1]),
  ];
}

/**
 * Merge 0° and 180° detections (all expressed in 0° image coordinates).
 * Picks the dominant orientation by confidence sum, suppresses low-confidence
 * wrong-orientation phantoms, and recovers individually inverted tiles (>= 0.70 conf).
 */
export function mergeDualOrientationDetections(
  dets0: Detection[],
  dets180: Detection[],
  iouThreshold = 0.45
): { detections: Detection[]; dominant: '0' | '180' } {
  const domDedup0 = classAgnosticNms(dets0, iouThreshold);
  const domDedup180 = classAgnosticNms(dets180, iouThreshold);

  const sum0 = domDedup0.reduce((s, d) => s + d.confidence, 0);
  const sum180 = domDedup180.reduce((s, d) => s + d.confidence, 0);

  const dominant: '0' | '180' = sum180 > sum0 ? '180' : '0';
  const domList = dominant === '0' ? domDedup0 : domDedup180;
  const altList = dominant === '0' ? domDedup180 : domDedup0;

  const result = domList.slice();

  for (const alt of altList) {
    if (alt.confidence < 0.70) continue;

    let bestIdx = -1;
    let bestIou = 0;
    for (let i = 0; i < result.length; i++) {
      const iou = computeIoU(alt.bbox, result[i].bbox);
      if (iou > bestIou) {
        bestIou = iou;
        bestIdx = i;
      }
    }

    if (bestIou <= 0.25) {
      result.push(alt);
    } else if (bestIdx >= 0) {
      const dom = result[bestIdx];
      if (dom.confidence < 0.65 && alt.confidence > dom.confidence + 0.18) {
        result[bestIdx] = alt;
      }
    }
  }

  return {
    detections: sortDetectionsVisually(classAgnosticNms(result, iouThreshold)),
    dominant,
  };
}

/**
 * Heuristic to locate the winning tile index in visually sorted detections.
 */
export function inferWinningTileIndex(sortedDetections: Detection[]): number {
  if (sortedDetections.length === 0) return -1;
  if (sortedDetections.length === 1) return 0;

  const widths = sortedDetections.map((d) => d.bbox[2] - d.bbox[0]);
  const medW = Math.max(1, median(widths));

  const last = sortedDetections[sortedDetections.length - 1];
  const prev = sortedDetections[sortedDetections.length - 2];
  const gap = last.bbox[0] - prev.bbox[2];
  if (gap > 0.6 * medW) {
    return sortedDetections.length - 1;
  }
  return sortedDetections.length - 1;
}

/**
 * Parse YOLOv11 output tensor [1, 4 + nc, numAnchors] (channels-first),
 * returning both standard hand tiles and detected flower/season bonus tiles.
 */
export function parseYoloOutputWithFlowers(
  outputData: Float32Array,
  dims: readonly number[],
  params: PostprocessParams
): { tiles: Detection[]; flowers: FlowerDetection[] } {
  const numClasses = YOLO_CLASS_NAMES.length;
  const expectedChannels = 4 + numClasses;
  if (dims.length !== 3 || dims[0] !== 1 || dims[1] !== expectedChannels) {
    throw new Error(
      `Unexpected YOLO output shape [${dims.join(', ')}], expected [1, ${expectedChannels}, N]`
    );
  }

  const numAnchors = dims[2];
  const confThreshold = params.confThreshold ?? 0.3;
  const iouThreshold = params.iouThreshold ?? 0.45;
  const { scale, padX, padY, origWidth, origHeight } = params;

  type RawBox =
    | { kind: 'tile'; tileId: TileId; className: string; confidence: number; bbox: [number, number, number, number] }
    | { kind: 'flower'; className: string; confidence: number; bbox: [number, number, number, number] };

  const raw: RawBox[] = [];

  for (let a = 0; a < numAnchors; a++) {
    let bestClass = -1;
    let bestScore = confThreshold;
    for (let c = 0; c < numClasses; c++) {
      const score = outputData[(4 + c) * numAnchors + a];
      if (score > bestScore) {
        bestScore = score;
        bestClass = c;
      }
    }
    if (bestClass === -1) continue;

    const cx = outputData[0 * numAnchors + a];
    const cy = outputData[1 * numAnchors + a];
    const w = outputData[2 * numAnchors + a];
    const h = outputData[3 * numAnchors + a];

    const x1Model = Math.max(0, Math.min(MODEL_INPUT_SIZE, cx - w / 2));
    const y1Model = Math.max(0, Math.min(MODEL_INPUT_SIZE, cy - h / 2));
    const x2Model = Math.max(0, Math.min(MODEL_INPUT_SIZE, cx + w / 2));
    const y2Model = Math.max(0, Math.min(MODEL_INPUT_SIZE, cy + h / 2));

    const x1 = Math.max(0, Math.min(origWidth, (x1Model - padX) / scale));
    const y1 = Math.max(0, Math.min(origHeight, (y1Model - padY) / scale));
    const x2 = Math.max(0, Math.min(origWidth, (x2Model - padX) / scale));
    const y2 = Math.max(0, Math.min(origHeight, (y2Model - padY) / scale));

    if (x2 <= x1 || y2 <= y1) continue;

    if (isFlowerClassId(bestClass)) {
      raw.push({
        kind: 'flower',
        className: YOLO_CLASS_NAMES[bestClass],
        confidence: bestScore,
        bbox: [x1, y1, x2, y2],
      });
    } else {
      const tileId = classIdToTileId(bestClass);
      if (tileId === null) continue;
      raw.push({
        kind: 'tile',
        tileId,
        className: YOLO_CLASS_NAMES[bestClass],
        confidence: bestScore,
        bbox: [x1, y1, x2, y2],
      });
    }
  }

  const nmsed = classAgnosticNms(raw, iouThreshold);
  const tiles: Detection[] = [];
  const flowers: FlowerDetection[] = [];
  for (const item of nmsed) {
    if (item.kind === 'tile') {
      tiles.push({
        tileId: item.tileId,
        className: item.className,
        confidence: item.confidence,
        bbox: item.bbox,
      });
    } else {
      flowers.push({
        className: item.className,
        confidence: item.confidence,
        bbox: item.bbox,
      });
    }
  }

  return { tiles: sortDetectionsVisually(tiles), flowers };
}

export function parseYoloOutput(
  outputData: Float32Array,
  dims: readonly number[],
  params: PostprocessParams
): Detection[] {
  return parseYoloOutputWithFlowers(outputData, dims, params).tiles;
}
