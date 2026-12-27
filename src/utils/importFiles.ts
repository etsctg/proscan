import type { DocKind, Quad } from '../types';
import { loadImage, release, scaled, toBlob } from './canvas';
import { ID_CARD_MM, FULL_QUAD, outputSize } from './geometry';
import { detectQuad } from './processor';

const MAX_SOURCE_SIDE = 4096;

export interface Imported { blob: Blob; width: number; height: number; quad: Quad; kind: DocKind }

/** ID cards are recognised by their aspect ratio. */
export function guessKind(quad: Quad, width: number, height: number): DocKind {
  const { w, h } = outputSize(quad, width, height, 0, Infinity, false);
  const ratio = Math.max(w, h) / Math.min(w, h);
  return Math.abs(ratio - ID_CARD_MM.w / ID_CARD_MM.h) < 0.12 ? 'id' : 'page';
}

/** Applies EXIF orientation, caps the size and re-encodes as JPEG. */
export async function normaliseImage(file: Blob) {
  const img = await loadImage(file);
  const k = Math.min(1, MAX_SOURCE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = scaled(img, img.naturalWidth * k, img.naturalHeight * k);
  const out = { blob: await toBlob(canvas, 0.94), width: canvas.width, height: canvas.height };
  release(canvas);
  return out;
}

export async function importImage(file: Blob, fallback: Quad = FULL_QUAD, forceKind?: DocKind): Promise<Imported> {
  const img = await normaliseImage(file);
  const element = await loadImage(img.blob);
  const quad = (await detectQuad(element, img.width, img.height).catch(() => null)) ?? fallback;
  return { ...img, quad, kind: forceKind ?? guessKind(quad, img.width, img.height) };
}
