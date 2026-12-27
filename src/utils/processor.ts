import type { DocItem, Quad } from '../types';
import { canvasFromRaster, loadImage, rasterFromCanvas, release, scaled } from './canvas';
import { outputCorners, outputSize } from './geometry';
import type { Raster } from './imageProcessing';
import { runJob, type Job } from './jobs';

// Heavy pixel work runs in a Web Worker so the UI never freezes.
let worker: Worker | null | undefined;
let seq = 0;
const pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.error) p?.reject(new Error(e.data.error));
      else p?.resolve(e.data.result as never);
    };
    worker.onerror = () => {
      pending.forEach((p) => p.reject(new Error('Image worker failed')));
      pending.clear();
      worker?.terminate();
      worker = null; // fall back to the main thread from now on
    };
  } catch {
    worker = null;
  }
  return worker;
}

function run<T>(job: Job): Promise<T> {
  const w = getWorker();
  if (!w) return Promise.resolve(runJob(job) as T);
  return new Promise<T>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: resolve as (v: never) => void, reject });
    w.postMessage({ id, job }, [job.image.data.buffer as ArrayBuffer]);
  });
}

export async function detectQuad(source: CanvasImageSource, width: number, height: number): Promise<Quad | null> {
  const k = Math.min(1, 400 / Math.max(width, height));
  const small = scaled(source, width * k, height * k);
  const image = rasterFromCanvas(small);
  release(small);
  return run<Quad | null>({ op: 'detect', image });
}

/** Flattens and filters one document. `maxSide` caps the output's longest edge in pixels. */
export async function renderDocument(
  doc: DocItem, blob: Blob, maxSide: number, opts: { original?: boolean; forceCard?: boolean } = {},
): Promise<HTMLCanvasElement> {
  const img = await loadImage(blob);
  const out = outputSize(doc.quad, doc.width, doc.height, doc.rotation, maxSide, opts.forceCard ?? doc.kind === 'id');
  // Downscale the source to roughly the resolution the output needs (saves memory and time).
  const full = outputSize(doc.quad, doc.width, doc.height, doc.rotation, Infinity, opts.forceCard ?? doc.kind === 'id');
  const k = Math.min(1, (Math.max(out.w, out.h) / Math.max(full.w, full.h)) * 1.15);
  const src = scaled(img, doc.width * k, doc.height * k);
  const image: Raster = rasterFromCanvas(src);
  release(src);
  const corners = outputCorners(doc.quad, doc.rotation)
    .map((p) => ({ x: p.x * image.width, y: p.y * image.height })) as Quad;
  const settings = {
    filter: opts.original ? ('none' as const) : doc.filter,
    brightness: doc.brightness, contrast: doc.contrast, darkness: doc.darkness,
  };
  const result = await run<Raster>({ op: 'render', image, corners, outW: out.w, outH: out.h, settings });
  return canvasFromRaster(result);
}
