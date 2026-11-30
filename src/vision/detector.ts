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
  TiledSliceResult,
  classAgnosticNms,
  inferWinningTileIndex,
  mergeTiledDetections,
  parseYoloOutput,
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
  guidedBoxes?: {
    melds: NormalizedBox;
    hand: NormalizedBox;
  };
}

const MODEL_CACHE_NAME = 'mahjong-yolo-v1';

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
  return `${import.meta.env.BASE_URL}models/mahjong-yolon-best.onnx`;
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

async function runCropInference(
  session: ort.InferenceSession,
  canvas: HTMLCanvasElement,
  crop: PixelRect
): Promise<{
  data: Float32Array;
  dims: readonly number[];
  scale: number;
  padX: number;
  padY: number;
  origWidth: number;
  origHeight: number;
}> {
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
      };
    } finally {
      inputTensor.dispose?.();
      outTensor?.dispose?.();
    }
  });
}

/**
 * Run YOLOv11n on a horizontal strip using 2 overlapping slices (left 60%, right 60%)
 * so each tile receives ~2x pixel resolution inside the 640x640 model input.
 */
async function runTiledStripInference(
  session: ort.InferenceSession,
  canvas: HTMLCanvasElement,
  stripRect: PixelRect,
  confThreshold: number,
  allowRetryThreshold?: number,
  expectedCount?: number
): Promise<Detection[]> {
  // Pad slightly around the guide box so edge tiles aren't clipped
  const padX = Math.round(stripRect.w * 0.02);
  const padY = Math.round(stripRect.h * 0.06);
  const x0 = Math.max(0, stripRect.x - padX);
  const y0 = Math.max(0, stripRect.y - padY);
  const x1 = Math.min(canvas.width, stripRect.x + stripRect.w + padX);
  const y1 = Math.min(canvas.height, stripRect.y + stripRect.h + padY);
  const paddedW = Math.max(1, x1 - x0);
  const paddedH = Math.max(1, y1 - y0);

  const leftSliceW = Math.max(1, Math.round(paddedW * 0.6));
  const rightSliceX = x0 + Math.floor(paddedW * 0.4);
  const rightSliceW = Math.max(1, x1 - rightSliceX);

  const sliceDefs = [
    {
      rect: { x: x0, y: y0, w: leftSliceW, h: paddedH },
      dropLeftEdge: false,
      dropRightEdge: true,
    },
    {
      rect: { x: rightSliceX, y: y0, w: rightSliceW, h: paddedH },
      dropLeftEdge: true,
      dropRightEdge: false,
    },
  ];

  const rawRuns: Array<Awaited<ReturnType<typeof runCropInference>>> = [];
  for (const s of sliceDefs) {
    rawRuns.push(await runCropInference(session, canvas, s.rect));
  }

  const decodeAtThreshold = (thresh: number): Detection[] => {
    const slices: TiledSliceResult[] = rawRuns.map((run, idx) => ({
      detections: parseYoloOutput(run.data, run.dims, {
        scale: run.scale,
        padX: run.padX,
        padY: run.padY,
        origWidth: run.origWidth,
        origHeight: run.origHeight,
        confThreshold: thresh,
        iouThreshold: 0.45,
      }),
      offsetX: sliceDefs[idx].rect.x,
      offsetY: sliceDefs[idx].rect.y,
      sliceWidth: sliceDefs[idx].rect.w,
      dropLeftEdge: sliceDefs[idx].dropLeftEdge,
      dropRightEdge: sliceDefs[idx].dropRightEdge,
    }));

    const merged = mergeTiledDetections(slices, 0.45);
    // Filter to detections whose centers lie inside the guide box (with small margin)
    const tolX = stripRect.w * 0.02;
    const tolY = stripRect.h * 0.08;
    const inside = merged.filter((d) => {
      const cx = (d.bbox[0] + d.bbox[2]) / 2;
      const cy = (d.bbox[1] + d.bbox[3]) / 2;
      return (
        cx >= stripRect.x - tolX &&
        cx <= stripRect.x + stripRect.w + tolX &&
        cy >= stripRect.y - tolY &&
        cy <= stripRect.y + stripRect.h + tolY
      );
    });
    return sortDetectionsVisually(classAgnosticNms(inside, 0.45));
  };

  let detections = decodeAtThreshold(confThreshold);
  if (
    allowRetryThreshold !== undefined &&
    expectedCount !== undefined &&
    detections.length < expectedCount
  ) {
    detections = decodeAtThreshold(allowRetryThreshold);
  }
  return detections;
}

/**
 * Guided two-zone recognition from an upright landscape canvas captured in CameraModal:
 * Top box -> melds (吃/碰/杠), Bottom box -> concealed hand + winning tile.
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

  // Keep melds threshold at 0.35 so an empty top felt zone doesn't hallucinate phantom melds
  const meldDetections = await runTiledStripInference(
    session,
    canvas,
    meldsRect,
    0.35
  );
  const { melds: suggestedMelds, ungroupedTiles } =
    parseDetectedMelds(meldDetections);

  const expectedConcealed = Math.max(2, 14 - suggestedMelds.length * 3);
  const rawHandDetections = await runTiledStripInference(
    session,
    canvas,
    handRect,
    0.35,
    0.25,
    expectedConcealed
  );

  const handDetections =
    rawHandDetections.length > expectedConcealed
      ? sortDetectionsVisually(
          rawHandDetections
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, expectedConcealed)
        )
      : rawHandDetections;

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
    guidedBoxes: {
      melds: MELDS_GUIDE_BOX,
      hand: HAND_GUIDE_BOX,
    },
  };
}

/**
 * General photo recognition for album uploads (uses smooth high-quality resizing + horizontal tiling).
 */
export async function detectMahjongTiles(
  imageFile: Blob,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const { canvas, width, height, objectUrl } = await blobToCanvas(imageFile);

  let detections: Detection[];
  if (width > height * 1.2) {
    detections = await runTiledStripInference(
      session,
      canvas,
      { x: 0, y: 0, w: width, h: height },
      0.35,
      0.25,
      14
    );
  } else {
    const run = await runCropInference(session, canvas, {
      x: 0,
      y: 0,
      w: width,
      h: height,
    });
    detections = parseYoloOutput(run.data, run.dims, {
      scale: run.scale,
      padX: run.padX,
      padY: run.padY,
      origWidth: run.origWidth,
      origHeight: run.origHeight,
      confThreshold: 0.35,
      iouThreshold: 0.45,
    });
    if (detections.length < 14) {
      detections = parseYoloOutput(run.data, run.dims, {
        scale: run.scale,
        padX: run.padX,
        padY: run.padY,
        origWidth: run.origWidth,
        origHeight: run.origHeight,
        confThreshold: 0.25,
        iouThreshold: 0.45,
      });
    }
  }

  const handDetections =
    detections.length > 14
      ? sortDetectionsVisually(
          detections
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 14)
        )
      : detections;

  return {
    detections,
    meldDetections: [],
    handDetections,
    imageUrl: objectUrl,
    origWidth: width,
    origHeight: height,
    suggestedMelds: [],
    ungroupedMeldCount: 0,
    suggestedHand: handDetections.map((d) => d.tileId),
    suggestedWinIndex: inferWinningTileIndex(handDetections),
  };
}
