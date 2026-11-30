import * as ort from 'onnxruntime-web';
import { TileId } from '../engine/types';
import {
  Detection,
  inferWinningTileIndex,
  parseYoloOutput,
  sortDetectionsVisually,
} from './postprocess';
import { MODEL_INPUT_SIZE, fileToImageCanvas, imageDataToYoloTensor } from './preprocess';

export interface DetectionResult {
  detections: Detection[];
  imageUrl: string;
  origWidth: number;
  origHeight: number;
  suggestedHand: TileId[];
  suggestedWinIndex: number;
}

const MODEL_CACHE_NAME = 'mahjong-yolo-v1';

let sessionPromise: Promise<ort.InferenceSession> | null = null;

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
      // Cache API unavailable (e.g. private mode); fall back to network fetch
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
    // Ignore quota or private-browsing cache errors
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

export async function detectMahjongTiles(
  imageFile: Blob,
  onProgress?: (progress: number) => void
): Promise<DetectionResult> {
  const session = await getOrLoadSession(onProgress);
  const { rgba, width, height, objectUrl } = await fileToImageCanvas(imageFile);
  const prep = imageDataToYoloTensor(rgba, width, height);

  const inputTensor = new ort.Tensor('float32', prep.tensor, [
    1,
    3,
    MODEL_INPUT_SIZE,
    MODEL_INPUT_SIZE,
  ]);
  const outputs = await session.run({ [session.inputNames[0]]: inputTensor });
  const outTensor = outputs[session.outputNames[0]];
  const data = outTensor.data as Float32Array;
  const dims = outTensor.dims;

  let detections = parseYoloOutput(data, dims, {
    scale: prep.scale,
    padX: prep.padX,
    padY: prep.padY,
    origWidth: width,
    origHeight: height,
    confThreshold: 0.35,
    iouThreshold: 0.45,
  });

  // Auto-retry with a slightly lower threshold if fewer than 14 tiles were found
  if (detections.length < 14) {
    detections = parseYoloOutput(data, dims, {
      scale: prep.scale,
      padX: prep.padX,
      padY: prep.padY,
      origWidth: width,
      origHeight: height,
      confThreshold: 0.25,
      iouThreshold: 0.45,
    });
  }

  // Cap auto-filled hand at 14 tiles (keep highest-confidence 14, then re-sort visually)
  const handDetections =
    detections.length > 14
      ? sortDetectionsVisually(
          detections
            .slice()
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 14)
        )
      : detections;

  const suggestedHand = handDetections.map((d) => d.tileId);
  const suggestedWinIndex = inferWinningTileIndex(handDetections);

  return {
    detections,
    imageUrl: objectUrl,
    origWidth: width,
    origHeight: height,
    suggestedHand,
    suggestedWinIndex,
  };
}
