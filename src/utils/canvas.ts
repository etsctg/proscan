import type { Raster } from './imageProcessing';

export function createCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function context(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable (out of memory)');
  return ctx;
}

/** Frees canvas memory immediately; iOS Safari has a tight total canvas budget. */
export const release = (c: HTMLCanvasElement) => { c.width = 0; c.height = 0; };

export function toBlob(c: HTMLCanvasElement, quality = 0.92, type = 'image/jpeg'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), type, quality));
}

export function scaled(source: CanvasImageSource, w: number, h: number) {
  const c = createCanvas(w, h);
  const ctx = context(c);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

export function rasterFromCanvas(c: HTMLCanvasElement): Raster {
  const d = context(c).getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: d.width, height: d.height };
}

export function canvasFromRaster(r: Raster) {
  const c = createCanvas(r.width, r.height);
  context(c).putImageData(new ImageData(r.data as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
  return c;
}

export async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
