import type { Point, Quad, Rotation } from '../types';

export const FULL_QUAD: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
export const ID_CARD_MM = { w: 85.6, h: 54 } as const;

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function quadArea(q: Point[]): number {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function isConvex(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

/** Clockwise order starting at the top-left corner. */
export function orderQuad(pts: Point[]): Quad {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  sorted.forEach((p, i) => { if (p.x + p.y < sorted[start].x + sorted[start].y) start = i; });
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]) as Quad;
}

/** Maps a normalised source point to where it appears after rotating the image clockwise. */
export function rotatePoint(p: Point, r: Rotation): Point {
  if (r === 90) return { x: 1 - p.y, y: p.x };
  if (r === 180) return { x: 1 - p.x, y: 1 - p.y };
  if (r === 270) return { x: p.y, y: 1 - p.x };
  return { ...p };
}

export const unrotatePoint = (p: Point, r: Rotation) => rotatePoint(p, ((360 - r) % 360) as Rotation);

/** Re-orders source corners so the warped output comes out already rotated. */
export function outputCorners(q: Quad, r: Rotation): Quad {
  const shift = r / 90;
  return [0, 1, 2, 3].map((i) => q[(i - shift + 4) % 4]) as Quad;
}

/** Size in pixels of the flattened document. */
export function outputSize(
  q: Quad, width: number, height: number, rotation: Rotation, maxSide: number, forceCard: boolean,
): { w: number; h: number } {
  const c = outputCorners(q, rotation).map((p) => ({ x: p.x * width, y: p.y * height })) as Quad;
  let w = (dist(c[0], c[1]) + dist(c[3], c[2])) / 2;
  let h = (dist(c[0], c[3]) + dist(c[1], c[2])) / 2;
  if (forceCard) {
    const ratio = w >= h ? ID_CARD_MM.w / ID_CARD_MM.h : ID_CARD_MM.h / ID_CARD_MM.w;
    const long = Math.max(w, h);
    [w, h] = ratio >= 1 ? [long, long / ratio] : [long * ratio, long];
  }
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** 3x3 homography (row-major, h33 = 1) mapping the four `from` points onto the `to` points. */
export function homography(from: Quad, to: Quad): number[] {
  const m: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    m.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gauss-Jordan elimination with partial pivoting.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-10) throw new Error('Degenerate quadrilateral');
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c < 9; c++) m[r][c] -= f * m[col][c];
    }
  }
  return [...m.map((row, i) => row[8] / row[i]), 1];
}

export function applyH(h: number[], p: Point): Point {
  const d = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / d, y: (h[3] * p.x + h[4] * p.y + h[5]) / d };
}
