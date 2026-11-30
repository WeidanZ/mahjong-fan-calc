import * as ort from 'onnxruntime-web';
import { Meld, TileId } from '../engine/types';
import {
  HAND_GUIDE_BOX,
  MELDS_GUIDE_BOX,
  NormalizedBox,
  PixelRect,
  boxToPixelRect,
} from './guideBoxes';
import { parseDetectedMelds } from './meldParser';
import {
  Detection,
  FlowerDetection,
  classAgnosticNms,
  inferWinningTileIndex,
  parseYoloOutputWithFlowers,
  sortDetectionsVisually,
} from './postprocess';
import {
  MODEL_INPUT_SIZE,
  blobToCanvas,
  canvasRegionToYoloTensor,
} from './preprocess';

export interface DetectionResult {
  detections: Detection[];
  meldDetections: Detection[];
  handDetections: Detection[];
  imageUrl: string;
  origWidth: number;
  origHeight: number;
  suggestedMelds: Meld[];
  ungroupedMeldCount: number;
  suggestedHand: TileId[];
  suggestedWinIndex: number;
  detectedFlowerCount: number;
  guidedBoxes?: {
    melds: NormalizedBox;
    hand: NormalizedBox;
  };
}

const MODEL_CACHE_NAME = 'mahjong-tiles-cn-v2';

let sessionPromise: Promise<ort.InferenceSession> | null = null;
let inferenceChain: Promise<void> = Promise.resolve();

function serializeInference<T>(fn: () => Promise<T>): Promise<T> {
  const next = inferenceChain.then(fn, fn);
  inferenceChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getModelUrl(): string {
  return `${import.meta.env.BASE_URL}models/mahjong-tiles-cn.onnx`;
}

async function fetchModelWithProgress(
  url: string,
  onProgress?: (progress: number) => void
): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        onProgress?.(1);
        return await cached.arrayBuffer();
      }
    } catch {
      // Cache API unavailable; fall back to network fetch
    }
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`模型下载失败 (HTTP ${res.status})`);
  }

  const contentLength = Number(res.headers.get('content-length') ?? 0);
  if (!res.body || contentLength <= 0) {
    const buf = await res.arrayBuffer();
    onProgress?.(1);
    await storeInCache(url, buf);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(Math.min(0.99, loaded / contentLength));
    }
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.(1);
  await storeInCache(url, combined.buffer);
  return combined.buffer;
}

async function storeInCache(url: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    await cache.put(
      url,
      new Response(buffer, {
        headers: { 'Content-Type': 'application/octet-stream' },
      })
    );
  } catch {
    // Ignore cache errors
  }
}

export function getOrLoadSession(
  onProgress?: (progress: number) => void
): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      ort.env.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;

      const modelBuffer = await fetchModelWithProgress(getModelUrl(), onProgress);
      return await ort.InferenceSession.create(modelBuffer, {
        executionProviders: ['wasm'],
      });
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  } else {
    onProgress?.(1);
  }
  return sessionPromise;
}

interface RawInferenceRun {
  data: Float32Array;
  dims: readonly number[];
  scale: number;
  padX: number;
  padY: number;
  origWidth: number;
  origHeight: number;
  offsetX: number;
  offsetY: number;
}

async function runCropInference(
  session: ort.InferenceSession,
  canvas: HTMLCanvasElement,
  crop: PixelRect
): Promise<RawInferenceRun> {
  const prep = canvasRegionToYoloTensor(canvas, crop);
  return serializeInference(async () => {
    const inputTensor = new ort.Tensor('float32', prep.tensor, [
      1,
      3,
      MODEL_INPUT_SIZE,
      MODEL_INPUT_SIZE,
    ]);
    let outTensor: ort.Tensor | undefined;
    try {
      const outputs = await session.run({ [session.inputNames[0]]: inputTensor });
      outTensor = outputs[session.outputNames[0]];
      return {
        data: new Float32Array(outTensor.data as Float32Array),
        dims: [...outTensor.dims],
        scale: prep.scale,
        padX: prep.padX,
        padY: prep.padY,
        origWidth: prep.origWidth,
        origHeight: prep.origHeight,
        offsetX: crop.x,
        offsetY: crop.y,
      };
    } finally {
      inputTensor.dispose?.();
      outTensor?.dispose?.();
    }
  });
}

function decodeRunToFullCoords(
  run: RawInferenceRun,
  confThreshold: number
): { tiles: Detection[]; flowers: FlowerDetection[] } {
  const parsed = parseYoloOutputWithFlowers(run.data, run.dims, {
    scale: run.scale,
    padX: run.padX,
    padY: run.padY,
    origWidth: run.origWidth,
    origHeight: run.origHeight,
    confThreshold,
    iouThreshold: 0.45,
  });

  const translate = (b: [number, number, number, number]): [number, number, number, number] => [
    b[0] + run.offsetX,
    b[1] + run.offsetY,
    b[2] + run.offsetX,
    b[3] + run.offsetY,
  ];

  return {
    tiles: parsed.tiles.map((d) => ({ ...d, bbox: translate(d.bbox) })),
    flowers: parsed.flowers.map((f) => ({ ...f, bbox: translate(f.bbox) })),
  };
}

function padRect(rect: PixelRect, canvasW: number, canvasH: number): PixelRect {
  const px = Math.round(rect.w * 0.02);
  const py = Math.round(rect.h * 0.06);
  const x0 = Math.max(0, rect.x - px);
  const y0 = Math.max(0, rect.y - py);
  const x1 = Math.min(canvasW, rect.x + rect.w + px);
  const y1 = Math.min(canvasH, rect.y + rect.h + py);
  return {
    x: x0,
    y: y0,
    w: Math.max(1, x1 - x0),
    h: Math.max(1, y1 - y0),
  };
}

/**
 * Guided two-zone recognition from an upright landscape canvas captured in CameraModal:
 * Pass 1: Full-frame inference (keeps tiles at natural YOLO trained scale).
 * Pass 2: Un-sliced guide-box refinement for top melds row & bottom hand row.
 * Merges both passes via class-agnostic NMS for highest accuracy.
 */
export async function detectGuidedMahjongCanvas(
  canvas: HTMLCanvasElement,
  imageUrl: string,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const w = canvas.width;
  const h = canvas.height;

  const meldsRect = boxToPixelRect(MELDS_GUIDE_BOX, w, h);
  const handRect = boxToPixelRect(HAND_GUIDE_BOX, w, h);
  const splitY =
    (((MELDS_GUIDE_BOX.y + MELDS_GUIDE_BOX.h) + HAND_GUIDE_BOX.y) / 2) * h;

  // Pass 1: Full frame
  const fullRun = await runCropInference(session, canvas, {
    x: 0,
    y: 0,
    w,
    h,
  });
  const fullDecoded = decodeRunToFullCoords(fullRun, 0.28);

  const p1Melds = fullDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 < splitY
  );
  const p1Hand = fullDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
  );

  // Pass 2a: Un-sliced top melds guide box refinement
  const meldsRun = await runCropInference(
    session,
    canvas,
    padRect(meldsRect, w, h)
  );
  const meldsDecoded = decodeRunToFullCoords(meldsRun, 0.30);
  const p2Melds = meldsDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 < splitY
  );

  const meldDetections = sortDetectionsVisually(
    classAgnosticNms([...p1Melds, ...p2Melds], 0.45)
  );
  const { melds: suggestedMelds, ungroupedTiles } =
    parseDetectedMelds(meldDetections);

  // Pass 2b: Un-sliced bottom hand guide box refinement
  const handRun = await runCropInference(
    session,
    canvas,
    padRect(handRect, w, h)
  );
  const handDecoded = decodeRunToFullCoords(handRun, 0.28);
  const p2Hand = handDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
  );

  const expectedConcealed = Math.max(2, 14 - suggestedMelds.length * 3);
  let mergedHand = sortDetectionsVisually(
    classAgnosticNms([...p1Hand, ...p2Hand], 0.45)
  );

  // If still fewer than expected concealed tiles, decode cached runs at 0.20 without extra inference
  if (mergedHand.length < expectedConcealed) {
    const lowP1 = decodeRunToFullCoords(fullRun, 0.20).tiles.filter(
      (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
    );
    const lowP2 = decodeRunToFullCoords(handRun, 0.20).tiles.filter(
      (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
    );
    mergedHand = sortDetectionsVisually(
      classAgnosticNms([...lowP1, ...lowP2], 0.45)
    );
  }

  const handDetections =
    mergedHand.length > expectedConcealed
      ? sortDetectionsVisually(
          mergedHand
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, expectedConcealed)
        )
      : mergedHand;

  const mergedFlowers = classAgnosticNms(
    [...fullDecoded.flowers, ...meldsDecoded.flowers, ...handDecoded.flowers],
    0.45
  );
  const detectedFlowerCount = Math.min(8, mergedFlowers.length);

  const suggestedHand = handDetections.map((d) => d.tileId);
  const suggestedWinIndex = inferWinningTileIndex(handDetections);

  return {
    detections: [...meldDetections, ...handDetections],
    meldDetections,
    handDetections,
    imageUrl,
    origWidth: w,
    origHeight: h,
    suggestedMelds,
    ungroupedMeldCount: ungroupedTiles.length,
    suggestedHand,
    suggestedWinIndex,
    detectedFlowerCount,
    guidedBoxes: {
      melds: MELDS_GUIDE_BOX,
      hand: HAND_GUIDE_BOX,
    },
  };
}

/**
 * General photo recognition for album uploads (full-frame pass without over-zooming).
 */
export async function detectMahjongTiles(
  imageFile: Blob,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const { canvas, width, height, objectUrl } = await blobToCanvas(imageFile);

  const run = await runCropInference(session, canvas, {
    x: 0,
    y: 0,
    w: width,
    h: height,
  });

  let decoded = decodeRunToFullCoords(run, 0.30);
  if (decoded.tiles.length < 14) {
    decoded = decodeRunToFullCoords(run, 0.20);
  }

  const handDetections =
    decoded.tiles.length > 14
      ? sortDetectionsVisually(
          decoded.tiles
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 14)
        )
      : decoded.tiles;

  return {
    detections: handDetections,
    meldDetections: [],
    handDetections,
    imageUrl: objectUrl,
    origWidth: width,
    origHeight: height,
    suggestedMelds: [],
    ungroupedMeldCount: 0,
    suggestedHand: handDetections.map((d) => d.tileId),
    suggestedWinIndex: inferWinningTileIndex(handDetections),
    detectedFlowerCount: Math.min(8, decoded.flowers.length),
  };
}
