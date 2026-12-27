/**
 * Turns the computed layout into PDF / JPG / print output.
 * Each image is placed in millimetres, so printed sizes are exact and a 600 DPI A4 page
 * never needs one giant canvas (which iOS Safari cannot allocate).
 */
import { jsPDF } from 'jspdf';
import type { OutputSettings } from '../types';
import { context, createCanvas, loadImage, release, scaled, toBlob } from './canvas';
import { BEST_QUALITY, fitToTarget, targetBytes } from './compression';
import type { Placement, Sheet } from './layout';

/** Pages are held as compressed JPEGs and decoded one at a time (50 raw canvases would crash iOS). */
export interface PageImage { blob: Blob; width: number; height: number }
export type Images = Map<string, PageImage>;
export interface Exported { blob: Blob; size: number; dpi: number; met: boolean }

const MM_PER_INCH = 25.4;
/** iOS Safari refuses canvases larger than about 16.7 megapixels. */
const MAX_CANVAS_PIXELS = 16_000_000;
export const mmToPx = (mm: number, dpi: number) => (mm / MM_PER_INCH) * dpi;

const CUT_COLOR = '#8a8a8a';

/** The image rotated and resampled for its footprint. Never upsamples the source. */
function placedCanvas(src: HTMLImageElement, p: Placement, dpi: number, scale: number) {
  const side = p.rotation === 90 || p.rotation === 270;
  const srcW = side ? src.height : src.width;
  const srcH = side ? src.width : src.height;
  const k = Math.min(1, mmToPx(p.w, dpi) / srcW) * scale;
  const out = createCanvas(srcW * k, srcH * k);
  const ctx = context(out);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((p.rotation * Math.PI) / 180);
  const dw = side ? out.height : out.width, dh = side ? out.width : out.height;
  ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  return { canvas: out, dpi: (out.width / p.w) * MM_PER_INCH };
}

export async function buildPdf(sheets: Sheet[], images: Images, output: OutputSettings): Promise<Exported> {
  let dpiUsed = 0;
  const result = await fitToTarget(async (quality, scale) => {
    const first = sheets[0];
    const orient = (s: Sheet) => (s.w > s.h ? 'landscape' : 'portrait');
    const pdf = new jsPDF({ unit: 'mm', format: [first.w, first.h], orientation: orient(first), compress: true });
    let minDpi = Infinity;
    for (const [n, sheet] of sheets.entries()) {
      if (n) pdf.addPage([sheet.w, sheet.h], orient(sheet));
      for (const p of sheet.items) {
        const entry = images.get(p.id);
        if (!entry) continue;
        const src = await loadImage(entry.blob);
        const { canvas, dpi } = placedCanvas(src, p, output.dpi, scale);
        minDpi = Math.min(minDpi, dpi);
        const jpeg = new Uint8Array(await (await toBlob(canvas, quality)).arrayBuffer());
        release(canvas);
        pdf.addImage(jpeg, 'JPEG', p.x, p.y, p.w, p.h, undefined, 'FAST');
        if (p.card) {
          pdf.setDrawColor(CUT_COLOR);
          pdf.setLineWidth(0.2);
          pdf.setLineDashPattern([1.5, 1.5], 0);
          pdf.rect(p.x, p.y, p.w, p.h, 'S');
        }
      }
    }
    const blob = pdf.output('blob');
    dpiUsed = Number.isFinite(minDpi) ? minDpi : output.dpi;
    return { blob, size: blob.size, dpi: dpiUsed };
  }, targetBytes(output.target));
  return { blob: result.output.blob, size: result.output.size, dpi: Math.round(result.output.dpi), met: result.met };
}

export async function renderSheet(sheet: Sheet, images: Images, dpi: number): Promise<HTMLCanvasElement> {
  const pxPerMm = mmToPx(1, dpi);
  const k = Math.min(pxPerMm, Math.sqrt(MAX_CANVAS_PIXELS / (sheet.w * sheet.h)));
  const canvas = createCanvas(sheet.w * k, sheet.h * k);
  const ctx = context(canvas);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  for (const p of sheet.items) {
    const entry = images.get(p.id);
    if (!entry) continue;
    const src = await loadImage(entry.blob);
    ctx.save();
    ctx.translate((p.x + p.w / 2) * k, (p.y + p.h / 2) * k);
    ctx.rotate((p.rotation * Math.PI) / 180);
    const side = p.rotation === 90 || p.rotation === 270;
    const w = (side ? p.h : p.w) * k, h = (side ? p.w : p.h) * k;
    ctx.drawImage(src, -w / 2, -h / 2, w, h);
    ctx.restore();
    if (p.card) {
      ctx.strokeStyle = CUT_COLOR;
      ctx.lineWidth = Math.max(1, 0.2 * k);
      ctx.setLineDash([1.5 * k, 1.5 * k]);
      ctx.strokeRect(p.x * k, p.y * k, p.w * k, p.h * k);
    }
  }
  return canvas;
}

/** Writes the DPI into the JPEG header so the file prints at its true size. */
export async function withDpi(jpeg: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const isJfif = bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a && bytes[7] === 0x46;
  if (!isJfif) return jpeg;
  const d = Math.round(dpi);
  bytes.set([1, d >> 8, d & 255, d >> 8, d & 255], 13);
  return new Blob([bytes], { type: 'image/jpeg' });
}

export async function buildJpg(sheet: Sheet, images: Images, output: OutputSettings): Promise<Exported> {
  const full = await renderSheet(sheet, images, output.dpi);
  const fullDpi = (full.width / sheet.w) * MM_PER_INCH;
  const result = await fitToTarget(async (quality, scale) => {
    const canvas = scale === 1 ? full : scaled(full, full.width * scale, full.height * scale);
    const blob = await withDpi(await toBlob(canvas, quality), fullDpi * scale);
    if (canvas !== full) release(canvas);
    return { blob, size: blob.size };
  }, targetBytes(output.target));
  release(full);
  return { blob: result.output.blob, size: result.output.size, dpi: Math.round(fullDpi * result.scale), met: result.met };
}

/** Prints one image per sheet at exact millimetre dimensions. */
export async function printSheets(sheets: Sheet[], images: Images): Promise<void> {
  if (!sheets.length) return;
  document.getElementById('print-root')?.remove();
  document.getElementById('print-style')?.remove();
  const root = document.createElement('div');
  root.id = 'print-root';
  const style = document.createElement('style');
  style.id = 'print-style';
  const { w, h } = sheets[0];
  style.textContent = `
    #print-root { display: none; }
    @media print {
      @page { size: ${w}mm ${h}mm; margin: 0; }
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body > *:not(#print-root) { display: none !important; }
      #print-root { display: block; }
      #print-root img { display: block; width: ${w}mm; height: ${(h - 0.3).toFixed(2)}mm; object-fit: contain;
        object-position: top left; break-after: page; }
      #print-root img:last-child { break-after: auto; }
    }`;
  const urls: string[] = [];
  for (const sheet of sheets) {
    const canvas = await renderSheet(sheet, images, 300);
    const url = URL.createObjectURL(await toBlob(canvas, BEST_QUALITY));
    release(canvas);
    urls.push(url);
    const img = new Image();
    img.src = url;
    await img.decode();
    root.appendChild(img);
  }
  document.head.appendChild(style);
  document.body.appendChild(root);
  window.addEventListener('afterprint', () => {
    root.remove();
    style.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
  }, { once: true });
  window.print();
}

