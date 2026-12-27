import { describe, expect, it } from 'vitest';
import type { Quad } from '../src/types';
import { fitToTarget } from '../src/utils/compression';
import { applyH, homography, outputCorners, outputSize } from '../src/utils/geometry';
import { applyFilter, detectDocument, type Raster } from '../src/utils/imageProcessing';
import { computeLayout, PAGE_SIZES, type LayoutInput } from '../src/utils/layout';

const raster = (w: number, h: number, paint: (x: number, y: number) => number[]): Raster => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...paint(x, y), 255], (y * w + x) * 4);
  return { data, width: w, height: h };
};
const px = (r: Raster, x: number, y: number) => [...r.data.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 3)];
const cards = (n: number): LayoutInput[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${i}`, aspect: 85.6 / 54, rotation: 0, offset: { x: 0, y: 0 } }));
const settings = { brightness: 0, contrast: 0, darkness: 50 };

describe('geometry', () => {
  it('homography maps all four corners', () => {
    const from: Quad = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }];
    const to: Quad = [{ x: 12, y: 7 }, { x: 190, y: 20 }, { x: 170, y: 130 }, { x: 3, y: 110 }];
    const h = homography(from, to);
    from.forEach((p, i) => {
      expect(applyH(h, p).x).toBeCloseTo(to[i].x, 6);
      expect(applyH(h, p).y).toBeCloseTo(to[i].y, 6);
    });
  });
  it('rotating right puts the bottom-left corner first and swaps the sides', () => {
    const q: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    expect(outputCorners(q, 90)[0]).toEqual({ x: 0, y: 1 });
    expect(outputSize(q, 400, 200, 90, 4000, false)).toEqual({ w: 200, h: 400 });
  });
});

describe('layout', () => {
  it('places front above back at exactly 85.6 x 54 mm', () => {
    const [sheet] = computeLayout(cards(2), PAGE_SIZES.a4, 'id');
    const [front, back] = sheet.items;
    expect([front.w, front.h, back.w, back.h]).toEqual([85.6, 54, 85.6, 54]);
    expect(front.x).toBeCloseTo(back.x);
    expect(back.y - front.y).toBeCloseTo(60);
  });
  it('fits 8 cards on A4 and overflows to a second sheet', () => {
    const sheets = computeLayout(cards(10), PAGE_SIZES.a4, 'id');
    expect(sheets.map((s) => s.items.length)).toEqual([8, 2]);
    for (const p of sheets[0].items) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(210);
      expect(p.y + p.h).toBeLessThanOrEqual(297);
    }
  });
  it('keeps real size on 4x6 and A5 paper', () => {
    for (const size of [PAGE_SIZES['4x6'], PAGE_SIZES.a5]) {
      const [s] = computeLayout(cards(2), size, 'id');
      expect(s.items.map((i) => i.w)).toEqual([85.6, 85.6]);
      expect(s.items[1].y).toBeGreaterThan(s.items[0].y + 54);
    }
  });
  it('paginates the n-per-page presets and clamps dragged items', () => {
    expect(computeLayout(cards(5), PAGE_SIZES.a4, 'one')).toHaveLength(5);
    expect(computeLayout(cards(5), PAGE_SIZES.a4, 'two')).toHaveLength(3);
    expect(computeLayout(cards(5), PAGE_SIZES.a4, 'four')).toHaveLength(2);
    expect(computeLayout(cards(5), PAGE_SIZES.a4, 'fit')).toHaveLength(1);
    const [s] = computeLayout([{ ...cards(1)[0], offset: { x: 999, y: -999 } }], PAGE_SIZES.a4, 'id');
    expect(s.items[0].x + s.items[0].w).toBeCloseTo(210);
    expect(s.items[0].y).toBe(0);
  });
});

describe('compression', () => {
  const encode = async (q: number, scale: number) => ({ size: Math.round(900_000 * q * q * scale * scale) });
  it('gets under the target by quality alone when possible', async () => {
    const r = await fitToTarget(encode, 500 * 1024);
    expect(r.scale).toBe(1);
    expect(r.output.size).toBeLessThanOrEqual(500 * 1024);
    expect(r.output.size).toBeGreaterThan(480 * 1024);
  });
  it('reduces resolution when quality is not enough, and reports impossible targets', async () => {
    const r = await fitToTarget(encode, 50 * 1024);
    expect(r.met).toBe(true);
    expect(r.scale).toBeLessThan(1);
    expect(r.output.size).toBeLessThanOrEqual(50 * 1024);
    expect((await fitToTarget(async () => ({ size: 1e9 }), 1024)).met).toBe(false);
  });
});

describe('filters', () => {
  // Warm light with a left-to-right shadow over paper carrying dark text lines.
  const page = () => raster(300, 200, (x, y) => {
    const light = 1 - (x / 300) * 0.5;
    const ink = y % 40 < 5 && x > 30 && x < 270;
    return (ink ? [40, 35, 30] : [240, 220, 170]).map((v) => v * light);
  });
  it('auto clean removes the shadow and the yellow cast', () => {
    const out = applyFilter(page(), { ...settings, filter: 'auto' });
    for (const x of [10, 150, 290]) {
      const p = px(out, x, 20);
      expect(Math.min(...p)).toBeGreaterThan(235);
      expect(Math.max(...p) - Math.min(...p)).toBeLessThan(8);
    }
    expect(px(out, 150, 2)[0]).toBeLessThan(80);
  });
  it('photostat is black and white, and darkness adds ink', () => {
    const count = (darkness: number) => {
      const faint = raster(200, 200, (x, y) => (y % 20 < 4 && x > 20 ? [185, 185, 185] : [235, 235, 235]));
      const out = applyFilter(faint, { ...settings, darkness, filter: 'photostat' });
      return out.data.filter((v, i) => i % 4 === 0 && v < 128).length;
    };
    expect(count(100)).toBeGreaterThan(count(0));
    const out = applyFilter(page(), { ...settings, filter: 'photostat' });
    expect(px(out, 290, 20)[0]).toBe(255);
    expect(px(out, 150, 2)[0]).toBe(0);
  });
});

describe('edge detection', () => {
  it('finds a tilted card on a dark desk', () => {
    const corners = [[80, 70], [330, 95], [310, 250], [60, 225]];
    const inside = (x: number, y: number) => corners.every(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % 4];
      return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
    });
    const quad = detectDocument(raster(400, 300, (x, y) => (inside(x, y) ? [230, 228, 220] : [70, 55, 45])));
    expect(quad).not.toBeNull();
    quad!.forEach((p, i) => {
      expect(Math.abs(p.x * 400 - corners[i][0])).toBeLessThan(5);
      expect(Math.abs(p.y * 300 - corners[i][1])).toBeLessThan(5);
    });
  });
  it('keeps a dark header band that is close in colour to the desk', () => {
    // Card 80..320 x 60..220: top 40px dark green, rest cream, under uneven warm light.
    const quad = detectDocument(raster(400, 300, (x, y) => {
      const light = 1 - (x / 400) * 0.35;
      const card = x >= 80 && x < 320 && y >= 60 && y < 220;
      return (!card ? [74, 58, 44] : y < 100 ? [29, 92, 70] : [244, 238, 215]).map((v) => v * light);
    }));
    expect(quad).not.toBeNull();
    expect(Math.abs(quad![0].y * 300 - 60)).toBeLessThan(6);
    expect(Math.abs(quad![2].y * 300 - 220)).toBeLessThan(6);
  });
  it('returns null for a blank image', () => {
    expect(detectDocument(raster(200, 200, () => [200, 200, 200]))).toBeNull();
  });
});
