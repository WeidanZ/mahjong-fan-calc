import { PixelRect } from './guideBoxes';

export const MODEL_INPUT_SIZE = 640;

export interface PreprocessedImage {
  tensor: Float32Array;
  scale: number;
  padX: number;
  padY: number;
  origWidth: number;
  origHeight: number;
}

/**
 * Resize an RGBA buffer with bilinear sampling and YOLO letterbox padding (114, 114, 114)
 * into a 640x640 NCHW Float32Array normalized to [0..1].
 */
export function imageDataToYoloTensor(
  rgba: Uint8ClampedArray,
  origWidth: number,
  origHeight: number
): PreprocessedImage {
  const size = MODEL_INPUT_SIZE;
  const scale = Math.min(size / origWidth, size / origHeight);
  const newW = Math.round(origWidth * scale);
  const newH = Math.round(origHeight * scale);
  const padX = Math.floor((size - newW) / 2);
  const padY = Math.floor((size - newH) / 2);

  const channelSize = size * size;
  const tensor = new Float32Array(3 * channelSize);
  const fillVal = 114 / 255;
  tensor.fill(fillVal);

  for (let y = 0; y < newH; y++) {
    const fy = Math.max(0, Math.min(origHeight - 1, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(origHeight - 1, y0 + 1);
    const wy = fy - y0;
    const wy0 = 1 - wy;
    const dstRow = (y + padY) * size;

    for (let x = 0; x < newW; x++) {
      const fx = Math.max(0, Math.min(origWidth - 1, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(origWidth - 1, x0 + 1);
      const wx = fx - x0;
      const wx0 = 1 - wx;

      const i00 = (y0 * origWidth + x0) * 4;
      const i10 = (y0 * origWidth + x1) * 4;
      const i01 = (y1 * origWidth + x0) * 4;
      const i11 = (y1 * origWidth + x1) * 4;

      const w00 = wx0 * wy0;
      const w10 = wx * wy0;
      const w01 = wx0 * wy;
      const w11 = wx * wy;

      const r = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
      const g =
        rgba[i00 + 1] * w00 +
        rgba[i10 + 1] * w10 +
        rgba[i01 + 1] * w01 +
        rgba[i11 + 1] * w11;
      const b =
        rgba[i00 + 2] * w00 +
        rgba[i10 + 2] * w10 +
        rgba[i01 + 2] * w01 +
        rgba[i11 + 2] * w11;

      const dstIdx = dstRow + (x + padX);
      tensor[dstIdx] = r / 255;
      tensor[channelSize + dstIdx] = g / 255;
      tensor[2 * channelSize + dstIdx] = b / 255;
    }
  }

  return { tensor, scale, padX, padY, origWidth, origHeight };
}

/**
 * Smoothly crop and letterbox a sub-region of an HTMLCanvasElement into 640x640 NCHW Float32Array
 * using hardware-accelerated Canvas2D high-quality downsampling.
 */
export function canvasRegionToYoloTensor(
  sourceCanvas: HTMLCanvasElement,
  crop: PixelRect
): PreprocessedImage {
  const size = MODEL_INPUT_SIZE;
  const scale = Math.min(size / crop.w, size / crop.h);
  const newW = Math.max(1, Math.round(crop.w * scale));
  const newH = Math.max(1, Math.round(crop.h * scale));
  const padX = Math.floor((size - newW) / 2);
  const padY = Math.floor((size - newH) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持 Canvas 2D');
  }

  ctx.fillStyle = '#727272';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sourceCanvas,
    crop.x,
    crop.y,
    crop.w,
    crop.h,
    padX,
    padY,
    newW,
    newH
  );

  const rgba = ctx.getImageData(0, 0, size, size).data;
  const channelSize = size * size;
  const tensor = new Float32Array(3 * channelSize);

  for (let i = 0; i < channelSize; i++) {
    const p = i * 4;
    tensor[i] = rgba[p] / 255;
    tensor[channelSize + i] = rgba[p + 1] / 255;
    tensor[2 * channelSize + i] = rgba[p + 2] / 255;
  }

  return {
    tensor,
    scale,
    padX,
    padY,
    origWidth: crop.w,
    origHeight: crop.h,
  };
}

export async function blobToCanvas(
  file: Blob
): Promise<{
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  objectUrl: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('无法读取该图片，请重新拍摄或选择'));
    el.src = objectUrl;
  });

  const maxDim = 1920;
  const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * ratio));
  const height = Math.max(1, Math.round(img.naturalHeight * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持 Canvas 2D');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  return { canvas, width, height, objectUrl };
}

export function createRotated180Canvas(
  source: HTMLCanvasElement
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持 Canvas 2D');
  }
  ctx.translate(source.width, source.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(source, 0, 0);
  return canvas;
}
