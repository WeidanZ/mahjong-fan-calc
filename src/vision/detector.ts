import * as ort from 'onnxruntime-web';
import { Meld, TileId } from '../engine/types';
import {
  HAND_GUIDE_BOX,
  MELDS_GUIDE_BOX,
  NormalizedBox,
  PixelRect,
  boxToPixelRect,
  invertRect180,
} from './guideBoxes';
import { parseDetectedMelds } from './meldParser';
import {
  Detection,
  FlowerDetection,
  classAgnosticNms,
  inferWinningTileIndex,
  invertBox180,
  mergeDualOrientationDetections,
  parseYoloOutputWithFlowers,
  sortDetectionsVisually,
} from './postprocess';
import {
  MODEL_INPUT_SIZE,
  blobToCanvas,
  canvasRegionToYoloTensor,
  createRotated180Canvas,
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

  const translate = (
    b: [number, number, number, number]
  ): [number, number, number, number] => [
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

function decodeRunToFullCoords180(
  run: RawInferenceRun,
  canvasW: number,
  canvasH: number,
  confThreshold: number
): { tiles: Detection[]; flowers: FlowerDetection[] } {
  const decoded = decodeRunToFullCoords(run, confThreshold);
  return {
    tiles: decoded.tiles.map((d) => ({
      ...d,
      bbox: invertBox180(d.bbox, canvasW, canvasH),
    })),
    flowers: decoded.flowers.map((f) => ({
      ...f,
      bbox: invertBox180(f.bbox, canvasW, canvasH),
    })),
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
 * Pass 1: Full-frame inference in both 0° and 180° (supports upright, upside-down, and mixed tiles).
 * Pass 2: Un-sliced guide-box refinement per zone on its dominant orientation (plus opposite orientation if needed).
 */
export async function detectGuidedMahjongCanvas(
  canvas: HTMLCanvasElement,
  imageUrl: string,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const w = canvas.width;
  const h = canvas.height;
  const canvas180 = createRotated180Canvas(canvas);

  const meldsRect = padRect(boxToPixelRect(MELDS_GUIDE_BOX, w, h), w, h);
  const handRect = padRect(boxToPixelRect(HAND_GUIDE_BOX, w, h), w, h);
  const splitY =
    (((MELDS_GUIDE_BOX.y + MELDS_GUIDE_BOX.h) + HAND_GUIDE_BOX.y) / 2) * h;

  // Pass 1: Full frame at 0° and 180°
  const fullRun0 = await runCropInference(session, canvas, { x: 0, y: 0, w, h });
  const fullRun180 = await runCropInference(session, canvas180, {
    x: 0,
    y: 0,
    w,
    h,
  });

  const full0 = decodeRunToFullCoords(fullRun0, 0.28);
  const full180 = decodeRunToFullCoords180(fullRun180, w, h, 0.28);

  const p1Melds0 = full0.tiles.filter((d) => (d.bbox[1] + d.bbox[3]) / 2 < splitY);
  const p1Melds180 = full180.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 < splitY
  );
  const p1Hand0 = full0.tiles.filter((d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY);
  const p1Hand180 = full180.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
  );

  const { dominant: meldsDominant } = mergeDualOrientationDetections(
    p1Melds0,
    p1Melds180
  );
  const { dominant: handDominant } = mergeDualOrientationDetections(
    p1Hand0,
    p1Hand180
  );

  // Pass 2a: Un-sliced top melds guide box refinement on its dominant orientation
  const meldsRun =
    meldsDominant === '0'
      ? await runCropInference(session, canvas, meldsRect)
      : await runCropInference(session, canvas180, invertRect180(meldsRect, w, h));

  const p2MeldsDecoded =
    meldsDominant === '0'
      ? decodeRunToFullCoords(meldsRun, 0.30)
      : decodeRunToFullCoords180(meldsRun, w, h, 0.30);
  const p2Melds = p2MeldsDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 < splitY
  );

  const allMelds0 = meldsDominant === '0' ? [...p1Melds0, ...p2Melds] : p1Melds0;
  const allMelds180 =
    meldsDominant === '180' ? [...p1Melds180, ...p2Melds] : p1Melds180;

  const { detections: meldDetections } = mergeDualOrientationDetections(
    allMelds0,
    allMelds180
  );
  const { melds: suggestedMelds, ungroupedTiles } =
    parseDetectedMelds(meldDetections);

  // Pass 2b: Un-sliced bottom hand guide box refinement on its dominant orientation
  const handRunDom =
    handDominant === '0'
      ? await runCropInference(session, canvas, handRect)
      : await runCropInference(session, canvas180, invertRect180(handRect, w, h));

  const p2HandDomDecoded =
    handDominant === '0'
      ? decodeRunToFullCoords(handRunDom, 0.28)
      : decodeRunToFullCoords180(handRunDom, w, h, 0.28);
  const p2HandDom = p2HandDomDecoded.tiles.filter(
    (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
  );

  let allHand0 = handDominant === '0' ? [...p1Hand0, ...p2HandDom] : p1Hand0;
  let allHand180 =
    handDominant === '180' ? [...p1Hand180, ...p2HandDom] : p1Hand180;

  let mergedHandResult = mergeDualOrientationDetections(allHand0, allHand180);
  const expectedConcealed = Math.max(2, 14 - suggestedMelds.length * 3);

  // If missing tiles or low-confidence detections exist, also run opposite orientation on hand box
  let handRunAlt: RawInferenceRun | null = null;
  let p2HandAltFlowers: FlowerDetection[] = [];
  if (
    mergedHandResult.detections.length < expectedConcealed ||
    mergedHandResult.detections.some((d) => d.confidence < 0.65)
  ) {
    handRunAlt =
      handDominant === '0'
        ? await runCropInference(session, canvas180, invertRect180(handRect, w, h))
        : await runCropInference(session, canvas, handRect);
    const p2HandAltDecoded =
      handDominant === '0'
        ? decodeRunToFullCoords180(handRunAlt, w, h, 0.28)
        : decodeRunToFullCoords(handRunAlt, 0.28);
    p2HandAltFlowers = p2HandAltDecoded.flowers;
    const p2HandAlt = p2HandAltDecoded.tiles.filter(
      (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
    );
    if (handDominant === '0') {
      allHand180 = [...allHand180, ...p2HandAlt];
    } else {
      allHand0 = [...allHand0, ...p2HandAlt];
    }
    mergedHandResult = mergeDualOrientationDetections(allHand0, allHand180);
  }

  let mergedHand = mergedHandResult.detections;

  // Low-threshold (0.20) fallback on cached runs if still fewer than expected concealed tiles
  if (mergedHand.length < expectedConcealed) {
    const low0 = [
      ...decodeRunToFullCoords(fullRun0, 0.20).tiles.filter(
        (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
      ),
      ...(handDominant === '0'
        ? decodeRunToFullCoords(handRunDom, 0.20).tiles.filter(
            (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
          )
        : handRunAlt
          ? decodeRunToFullCoords(handRunAlt, 0.20).tiles.filter(
              (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
            )
          : []),
    ];
    const low180 = [
      ...decodeRunToFullCoords180(fullRun180, w, h, 0.20).tiles.filter(
        (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
      ),
      ...(handDominant === '180'
        ? decodeRunToFullCoords180(handRunDom, w, h, 0.20).tiles.filter(
            (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
          )
        : handRunAlt
          ? decodeRunToFullCoords180(handRunAlt, w, h, 0.20).tiles.filter(
              (d) => (d.bbox[1] + d.bbox[3]) / 2 >= splitY
            )
          : []),
    ];
    mergedHand = mergeDualOrientationDetections(low0, low180).detections;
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

  const domFlowers = [
    ...(handDominant === '0' ? full0.flowers : full180.flowers),
    ...p2MeldsDecoded.flowers,
    ...p2HandDomDecoded.flowers,
    ...p2HandAltFlowers.filter((f) => f.confidence >= 0.70),
  ];
  const mergedFlowers = classAgnosticNms(domFlowers, 0.45);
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
 * General photo recognition for album uploads (full-frame 0° + 180° dual-orientation).
 */
export async function detectMahjongTiles(
  imageFile: Blob,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const { canvas, width, height, objectUrl } = await blobToCanvas(imageFile);
  const canvas180 = createRotated180Canvas(canvas);

  const run0 = await runCropInference(session, canvas, {
    x: 0,
    y: 0,
    w: width,
    h: height,
  });
  const run180 = await runCropInference(session, canvas180, {
    x: 0,
    y: 0,
    w: width,
    h: height,
  });

  let dec0 = decodeRunToFullCoords(run0, 0.30);
  let dec180 = decodeRunToFullCoords180(run180, width, height, 0.30);
  let merged = mergeDualOrientationDetections(dec0.tiles, dec180.tiles);

  if (merged.detections.length < 14) {
    dec0 = decodeRunToFullCoords(run0, 0.20);
    dec180 = decodeRunToFullCoords180(run180, width, height, 0.20);
    merged = mergeDualOrientationDetections(dec0.tiles, dec180.tiles);
  }

  const handDetections =
    merged.detections.length > 14
      ? sortDetectionsVisually(
          merged.detections
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 14)
        )
      : merged.detections;

  const flowers = merged.dominant === '0' ? dec0.flowers : dec180.flowers;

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
    detectedFlowerCount: Math.min(8, flowers.length),
  };
}
