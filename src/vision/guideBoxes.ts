export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Single source of truth for the two horizontal guide boxes inside the landscape viewfinder.
 * Coordinates are normalized [0..1] relative to the video preview area.
 */
export const MELDS_GUIDE_BOX: NormalizedBox = {
  x: 0.04,
  y: 0.09,
  w: 0.92,
  h: 0.36,
};

export const HAND_GUIDE_BOX: NormalizedBox = {
  x: 0.04,
  y: 0.53,
  w: 0.92,
  h: 0.38,
};

export function boxToPixelRect(
  box: NormalizedBox,
  width: number,
  height: number
): PixelRect {
  return {
    x: Math.round(box.x * width),
    y: Math.round(box.y * height),
    w: Math.max(1, Math.round(box.w * width)),
    h: Math.max(1, Math.round(box.h * height)),
  };
}

export function invertRect180(
  rect: PixelRect,
  width: number,
  height: number
): PixelRect {
  return {
    x: Math.max(0, width - (rect.x + rect.w)),
    y: Math.max(0, height - (rect.y + rect.h)),
    w: rect.w,
    h: rect.h,
  };
}

/**
 * Compute the exact source crop { sx, sy, sw, sh } that CSS `object-fit: cover`
 * displays when rendering a (srcW x srcH) video inside a (dstW x dstH) viewport.
 */
export function computeObjectCoverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): { sx: number; sy: number; sw: number; sh: number } {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcW), sh: Math.max(1, srcH) };
  }

  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

  if (srcAspect > dstAspect) {
    // Source is wider than viewport: crop horizontally
    const sh = srcH;
    const sw = srcH * dstAspect;
    return {
      sx: (srcW - sw) / 2,
      sy: 0,
      sw,
      sh,
    };
  }

  // Source is taller than viewport: crop vertically
  const sw = srcW;
  const sh = srcW / dstAspect;
  return {
    sx: 0,
    sy: (srcH - sh) / 2,
    sw,
    sh,
  };
}
