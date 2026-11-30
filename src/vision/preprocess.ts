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
 * Resize an image with YOLO letterbox padding (114, 114, 114) into 640x640 NCHW Float32Array [0..1].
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

  // Fill with letterbox gray 114 / 255
  const channelSize = size * size;
  const tensor = new Float32Array(3 * channelSize);
  const fillVal = 114 / 255;
  tensor.fill(fillVal);

  // Bilinear-friendly nearest sampling from origWidth x origHeight into [padX..padX+newW, padY..padY+newH]
  for (let y = 0; y < newH; y++) {
    const srcY = Math.min(origHeight - 1, Math.floor((y + 0.5) / scale));
    const dstRow = (y + padY) * size;
    const srcRow = srcY * origWidth;
    for (let x = 0; x < newW; x++) {
      const srcX = Math.min(origWidth - 1, Math.floor((x + 0.5) / scale));
      const srcIdx = (srcRow + srcX) * 4;
      const dstIdx = dstRow + (x + padX);
      tensor[dstIdx] = rgba[srcIdx] / 255;
      tensor[channelSize + dstIdx] = rgba[srcIdx + 1] / 255;
      tensor[2 * channelSize + dstIdx] = rgba[srcIdx + 2] / 255;
    }
  }

  return { tensor, scale, padX, padY, origWidth, origHeight };
}

export async function fileToImageCanvas(
  file: Blob
): Promise<{
  rgba: Uint8ClampedArray;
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

  // Cap large camera photos to 1600px max dimension before letterbox sampling
  const maxDim = 1600;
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
  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);

  return {
    rgba: imgData.data,
    width,
    height,
    objectUrl,
  };
}
