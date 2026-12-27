/**
 * Pure pixel maths (no DOM), shared by the Web Worker, the main-thread fallback and the tests.
 */
import type { EnhanceSettings, FilterMode, Point, Quad } from '../types';
import { homography, isConvex, orderQuad, quadArea } from './geometry';

export interface Raster { data: Uint8ClampedArray; width: number; height: number }

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

// ---------------------------------------------------------------- perspective warp
/** `corners` are pixel coordinates in `src` (TL, TR, BR, BL of the output). */
export function warpPerspective(src: Raster, corners: Quad, outW: number, outH: number): Raster {
  const rect: Quad = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }];
  const H = homography(rect, corners); // inverse mapping: output -> source
  const { data: s, width: sw, height: sh } = src;
  const out = new Uint8ClampedArray(outW * outH * 4);
  let o = 0;
  for (let y = 0; y < outH; y++) {
    const py = y + 0.5;
    for (let x = 0; x < outW; x++) {
      const px = x + 0.5;
      const d = H[6] * px + H[7] * py + 1;
      let u = (H[0] * px + H[1] * py + H[2]) / d - 0.5;
      let v = (H[3] * px + H[4] * py + H[5]) / d - 0.5;
      u = u < 0 ? 0 : u > sw - 1 ? sw - 1 : u;
      v = v < 0 ? 0 : v > sh - 1 ? sh - 1 : v;
      const x0 = u | 0, y0 = v | 0;
      const x1 = x0 + 1 < sw ? x0 + 1 : x0, y1 = y0 + 1 < sh ? y0 + 1 : y0;
      const fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      for (let c = 0; c < 3; c++) out[o + c] = s[i00 + c] * w00 + s[i10 + c] * w10 + s[i01 + c] * w01 + s[i11 + c] * w11;
      out[o + 3] = 255;
      o += 4;
    }
  }
  return { data: out, width: outW, height: outH };
}

// ---------------------------------------------------------------- illumination normalisation
function morph(src: Float32Array, w: number, h: number, r: number, pick: (a: number, b: number) => number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = src[y * w + x];
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pick(v, src[y * w + k]);
      tmp[y * w + x] = v;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = tmp[y * w + x];
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = pick(v, tmp[k * w + x]);
      out[y * w + x] = v;
    }
  return out;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))];
      tmp[y * w + x] = s / (2 * r + 1);
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
      out[y * w + x] = s / (2 * r + 1);
    }
  return out;
}

/**
 * Estimates the paper colour across the page (per channel, so colour casts are included)
 * on a coarse grid: bright percentile per cell, morphological closing to skip over ink
 * and photos, then a blur.
 */
function estimateBackground({ data, width, height }: Raster) {
  const cell = Math.max(1, Math.ceil(Math.max(width, height) / 64));
  const gw = Math.ceil(width / cell), gh = Math.ceil(height / cell);
  const grids = [0, 1, 2].map(() => new Float32Array(gw * gh));
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      hist.forEach((a) => a.fill(0));
      let n = 0;
      for (let y = gy * cell; y < Math.min(height, (gy + 1) * cell); y++)
        for (let x = gx * cell; x < Math.min(width, (gx + 1) * cell); x++) {
          const i = (y * width + x) * 4;
          hist[0][data[i]]++; hist[1][data[i + 1]]++; hist[2][data[i + 2]]++;
          n++;
        }
      for (let c = 0; c < 3; c++) {
        let acc = 0, v = 255;
        while (v > 0 && (acc += hist[c][v]) < n * 0.15) v--;
        grids[c][gy * gw + gx] = v;
      }
    }
  const radius = Math.max(1, Math.round(Math.max(gw, gh) / 12));
  return {
    cell, gw, gh,
    grids: grids.map((g) => boxBlur(morph(morph(g, gw, gh, radius, Math.max), gw, gh, radius, Math.min), gw, gh, 2)),
  };
}

export function normalizeIllumination(img: Raster): Raster {
  const { cell, gw, gh, grids } = estimateBackground(img);
  const { data, width, height } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const g = grids[c];
        const bg =
          (g[y0 * gw + x0] * (1 - tx) + g[y0 * gw + x1] * tx) * (1 - ty) +
          (g[y1 * gw + x0] * (1 - tx) + g[y1 * gw + x1] * tx) * ty;
        out[i + c] = data[i + c] * Math.min(3, 250 / Math.max(1, bg));
      }
      out[i + 3] = 255;
    }
  }
  return { data: out, width, height };
}

// ---------------------------------------------------------------- filters
function levels(img: Raster, lowPct: number, highPct: number): Raster {
  const hist = new Uint32Array(256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) hist[luma(d[i], d[i + 1], d[i + 2]) | 0]++;
  const total = img.width * img.height;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) <= total * lowPct) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) <= total * highPct) hi--;
  // Keep the stretch conservative so flat images are not blown out.
  lo = Math.min(lo, 60);
  hi = Math.max(hi, 190);
  const k = 255 / (hi - lo);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - lo) * k;
  return img;
}

function toGray(img: Raster): Raster {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = luma(d[i], d[i + 1], d[i + 2]);
  return img;
}

/** Adaptive (local mean) threshold with an absolute floor so solid areas stay filled. */
export function photostat(img: Raster, darkness: number): Raster {
  const g = toGray(normalizeIllumination(img));
  const { width: w, height: h, data } = g;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[(y * w + x) * 4];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(7, Math.round(Math.max(w, h) / 48));
  const c = 0.15 - ((darkness - 50) / 50) * 0.13; // higher darkness -> more ink
  const floor = 70 + darkness;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum =
        integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] -
        integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const t = Math.max(floor, (sum / ((x1 - x0) * (y1 - y0))) * (1 - c));
      const i = (y * w + x) * 4;
      const v = clamp(128 + (data[i] - t) * 16); // narrow ramp = anti-aliased edges
      out[i] = out[i + 1] = out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

export function adjust(img: Raster, brightness: number, contrast: number): Raster {
  if (!brightness && !contrast) return img;
  const k = Math.pow((100 + contrast) / 100, 2);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = (v - 128) * k + 128 + brightness * 1.2;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  return img;
}

/** 'none' is used for the "before" side of the comparison. May modify `img` in place. */
export function applyFilter(img: Raster, s: Omit<EnhanceSettings, 'filter'> & { filter: FilterMode | 'none' }): Raster {
  let out = img;
  if (s.filter === 'auto') out = levels(normalizeIllumination(img), 0.01, 0.2);
  else if (s.filter === 'color') out = levels(img, 0.005, 0.005);
  else if (s.filter === 'bw') out = levels(toGray(normalizeIllumination(img)), 0.01, 0.15);
  else if (s.filter === 'photostat') out = photostat(img, s.darkness);
  return s.filter === 'none' ? out : adjust(out, s.brightness, s.contrast);
}

// ---------------------------------------------------------------- automatic edge detection
function otsu(values: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (const v of values) hist[v]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = values.length - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

function largestComponent(mask: Uint8Array, w: number): number[] {
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  let best: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const comp: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % w;
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of next) if (n >= 0 && n < mask.length && mask[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
    }
    if (comp.length > best.length) best = comp;
  }
  return best;
}

function convexHull(pts: Point[]): Point[] {
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Largest-area quadrilateral whose corners lie on the hull (greedy coordinate ascent). */
function bestQuad(hull: Point[]): Point[] {
  const n = hull.length;
  const idx = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4)];
  const area = () => quadArea(idx.map((i) => hull[i]));
  let current = area(), improved = true;
  for (let pass = 0; improved && pass < 12; pass++) {
    improved = false;
    for (let c = 0; c < 4; c++) {
      let bestI = idx[c];
      for (let i = 0; i < n; i++) {
        if (idx.includes(i)) continue;
        const prev = idx[c];
        idx[c] = i;
        const a = area();
        if (a > current + 0.5) { current = a; bestI = i; improved = true; }
        idx[c] = prev;
      }
      idx[c] = bestI;
    }
  }
  return idx.map((i) => hull[i]);
}

/**
 * Finds the document outline. Expects a small image (~400px). The document is assumed to
 * differ in colour from the surface around it. Returns null when not confident.
 */
export function detectDocument(img: Raster): Quad | null {
  const { data, width: w, height: h } = img;
  const n = w * h;
  if (w < 32 || h < 32) return null;
  // Background colour = median of the border pixels.
  const border: number[][] = [[], [], []];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x > 2 && x < w - 3 && y > 2 && y < h - 3) continue;
      for (let c = 0; c < 3; c++) border[c].push(data[(y * w + x) * 4 + c]);
    }
  const bg = border.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);

  const diff = new Uint8Array(n);
  const light = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    diff[i] = Math.min(255, Math.hypot(r - bg[0], g - bg[1], b - bg[2]));
    light[i] = luma(r, g, b);
  }

  let best: { quad: Quad; score: number } | null = null;
  // Lower cuts keep darker parts of the document (e.g. a coloured header band) attached.
  const tDiff = Math.max(24, otsu(diff));
  const candidates: [Uint8Array, number][] = [
    [diff, tDiff], [diff, Math.max(24, tDiff * 0.55)], [diff, Math.max(22, tDiff * 0.35)], [light, otsu(light)],
  ];
  for (const [channel, t] of candidates) {
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = channel[i] > t ? 1 : 0;
    const closed = morph(morph(raw, w, h, 2, Math.max), w, h, 2, Math.min);
    const comp = largestComponent(Uint8Array.from(closed), w);
    if (comp.length < n * 0.08) continue;
    // Outline points: leftmost and rightmost pixel of every row of the component.
    const lo = new Int32Array(h).fill(w), hi = new Int32Array(h).fill(-1);
    for (const i of comp) {
      const x = i % w, y = (i / w) | 0;
      if (x < lo[y]) lo[y] = x;
      if (x > hi[y]) hi[y] = x;
    }
    const pts: Point[] = [];
    for (let y = 0; y < h; y++)
      if (hi[y] >= 0) pts.push({ x: lo[y], y }, { x: hi[y] + 1, y }, { x: lo[y], y: y + 1 }, { x: hi[y] + 1, y: y + 1 });
    const hull = convexHull(pts);
    if (hull.length < 4) continue;
    const quad = orderQuad(bestQuad(hull));
    const area = quadArea(quad);
    const frac = area / n;
    const solidity = comp.length / area; // holes from text are filled by the closing step
    if (!isConvex(quad) || frac < 0.1 || frac > 0.97 || solidity < 0.7 || solidity > 1.25) continue;
    // Prefer the larger outline, but only while it still looks like a clean quadrilateral.
    const score = frac * (1 - 3 * Math.abs(1 - solidity));
    if (!best || score > best.score) best = { quad, score };
  }
  return best && (best.quad.map((p) => ({ x: p.x / w, y: p.y / h })) as Quad);
}

