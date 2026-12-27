import type { LayoutPreset, OutputSettings, PageSizeId, Rotation } from '../types';
import { ID_CARD_MM } from './geometry';

export const PAGE_SIZES: Record<Exclude<PageSizeId, 'custom'>, { w: number; h: number; label: string }> = {
  a4: { w: 210, h: 297, label: 'A4' },
  a5: { w: 148, h: 210, label: 'A5' },
  letter: { w: 215.9, h: 279.4, label: 'Letter' },
  legal: { w: 215.9, h: 355.6, label: 'Legal' },
  '4x6': { w: 101.6, h: 152.4, label: '4×6 in' },
  '5x7': { w: 127, h: 177.8, label: '5×7 in' },
};

export const clampMm = (v: number) => Math.min(1000, Math.max(50, Number.isFinite(v) ? v : 210));

export function pageDimensions(o: Pick<OutputSettings, 'pageSize' | 'custom'>) {
  return o.pageSize === 'custom' ? { w: clampMm(o.custom.w), h: clampMm(o.custom.h) } : PAGE_SIZES[o.pageSize];
}

export interface LayoutInput {
  id: string;
  /** width / height of the flattened image. */
  aspect: number;
  rotation: Rotation;
  offset: { x: number; y: number };
}

/** x/y/w/h describe the footprint on the page in mm (after rotation). */
export interface Placement { id: string; x: number; y: number; w: number; h: number; rotation: Rotation; card: boolean }
export interface Sheet { w: number; h: number; items: Placement[] }

const turned = (r: Rotation) => r === 90 || r === 270;

function contain(aspect: number, boxW: number, boxH: number) {
  return aspect > boxW / boxH ? { w: boxW, h: boxW / aspect } : { w: boxH * aspect, h: boxH };
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Applies the user's drag offset while keeping the item on the page. */
function place(p: Placement, offset: { x: number; y: number }, page: { w: number; h: number }): Placement {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(0, max));
  return { ...p, x: clamp(p.x + offset.x, page.w - p.w), y: clamp(p.y + offset.y, page.h - p.h) };
}

/** ISO/IEC 7810 ID-1 cards at exact size, front above back, at most 8 per page. */
function idLayout(items: LayoutInput[], page: { w: number; h: number }): Sheet[] {
  const margin = 5, gap = 6;
  const sized = items.map((it) => {
    // Natural card orientation follows the image; the layout rotation turns it on the page.
    const landscape = it.aspect >= 1;
    let w: number = landscape ? ID_CARD_MM.w : ID_CARD_MM.h;
    let h: number = landscape ? ID_CARD_MM.h : ID_CARD_MM.w;
    if (turned(it.rotation)) [w, h] = [h, w];
    return { it, w, h };
  });
  let cellW = Math.max(...sized.map((s) => s.w));
  let cellH = Math.max(...sized.map((s) => s.h));
  // Only shrink when a single card cannot physically fit the page.
  const scale = Math.min(1, (page.w - 2) / cellW, (page.h - 2) / cellH);
  cellW *= scale;
  cellH *= scale;

  const cols = Math.max(1, Math.min(2, Math.floor((page.w - 2 * margin + gap) / (cellW + gap))));
  const rows = Math.max(1, Math.floor((page.h - 2 * margin + gap) / (cellH + gap)));
  const pairsDown = Math.floor(rows / 2);
  const perPage = pairsDown ? Math.min(8, cols * pairsDown * 2) : Math.min(8, cols * rows);

  return chunk(sized, perPage).map((group) => {
    const cells = group.map((s, i) => {
      if (!pairsDown) return { s, col: i % cols, row: Math.floor(i / cols) };
      const pair = Math.floor(i / 2);
      return { s, col: pair % cols, row: Math.floor(pair / cols) * 2 + (i % 2) };
    });
    const usedCols = Math.max(...cells.map((c) => c.col)) + 1;
    const usedRows = Math.max(...cells.map((c) => c.row)) + 1;
    const left = (page.w - (usedCols * cellW + (usedCols - 1) * gap)) / 2;
    const top = (page.h - (usedRows * cellH + (usedRows - 1) * gap)) / 2;
    return {
      w: page.w, h: page.h,
      items: cells.map(({ s, col, row }) => {
        const w = s.w * scale, h = s.h * scale;
        return place(
          { id: s.it.id, w, h, rotation: s.it.rotation, card: true,
            x: left + col * (cellW + gap) + (cellW - w) / 2, y: top + row * (cellH + gap) + (cellH - h) / 2 },
          s.it.offset, page,
        );
      }),
    };
  });
}

function gridSheet(group: LayoutInput[], cols: number, rows: number, page: { w: number; h: number }): Sheet {
  const margin = Math.min(8, page.w / 20), gap = Math.min(5, page.w / 30);
  const cw = (page.w - 2 * margin - (cols - 1) * gap) / cols;
  const ch = (page.h - 2 * margin - (rows - 1) * gap) / rows;
  return {
    w: page.w, h: page.h,
    items: group.map((it, i) => {
      const aspect = turned(it.rotation) ? 1 / it.aspect : it.aspect;
      const { w, h } = contain(aspect, cw, ch);
      return place(
        { id: it.id, w, h, rotation: it.rotation, card: false,
          x: margin + (i % cols) * (cw + gap) + (cw - w) / 2,
          y: margin + Math.floor(i / cols) * (ch + gap) + (ch - h) / 2 },
        it.offset, page,
      );
    }),
  };
}

export function computeLayout(items: LayoutInput[], page: { w: number; h: number }, preset: LayoutPreset): Sheet[] {
  if (!items.length) return [];
  const portrait = page.h >= page.w;
  if (preset === 'id') return idLayout(items, page);
  if (preset === 'one') return items.map((it) => gridSheet([it], 1, 1, page));
  if (preset === 'two') return chunk(items, 2).map((g) => gridSheet(g, portrait ? 1 : 2, portrait ? 2 : 1, page));
  if (preset === 'four') return chunk(items, 4).map((g) => gridSheet(g, 2, 2, page));
  // Fit all: choose the grid that gives the largest total printed area.
  let best: { sheet: Sheet; area: number } | null = null;
  for (let cols = 1; cols <= items.length; cols++) {
    const sheet = gridSheet(items, cols, Math.ceil(items.length / cols), page);
    const area = sheet.items.reduce((s, p) => s + p.w * p.h, 0);
    if (!best || area > best.area) best = { sheet, area };
  }
  return [best!.sheet];
}
