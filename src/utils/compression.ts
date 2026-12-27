import type { TargetId } from '../types';

export const targetBytes = (t: TargetId): number | null => (t === 'best' ? null : Number(t) * 1024);

export function formatBytes(n: number): string {
  return n < 1024 * 1024 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(2)} MB`;
}

export interface Encoded { size: number }
export interface FitResult<T extends Encoded> { output: T; quality: number; scale: number; met: boolean }

export const BEST_QUALITY = 0.95;
const MIN_QUALITY = 0.35;

/**
 * Binary-searches JPEG quality for the largest file within the target. If even the lowest
 * acceptable quality is too large, the resolution is reduced and the search repeats.
 */
export async function fitToTarget<T extends Encoded>(
  encode: (quality: number, scale: number) => Promise<T>,
  maxBytes: number | null,
  minScale = 0.08,
): Promise<FitResult<T>> {
  if (maxBytes == null) return { output: await encode(BEST_QUALITY, 1), quality: BEST_QUALITY, scale: 1, met: true };
  let scale = 1;
  for (;;) {
    const top = await encode(BEST_QUALITY, scale);
    if (top.size <= maxBytes) return { output: top, quality: BEST_QUALITY, scale, met: true };
    let low = await encode(MIN_QUALITY, scale);
    if (low.size <= maxBytes) {
      let lo = MIN_QUALITY, hi = BEST_QUALITY;
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2;
        const out = await encode(mid, scale);
        if (out.size <= maxBytes) { lo = mid; low = out; } else hi = mid;
      }
      return { output: low, quality: lo, scale, met: true };
    }
    if (scale <= minScale) return { output: low, quality: MIN_QUALITY, scale, met: false };
    // File size is roughly proportional to pixel count.
    scale = Math.max(minScale, scale * Math.min(0.85, Math.sqrt(maxBytes / low.size) * 0.95));
  }
}
