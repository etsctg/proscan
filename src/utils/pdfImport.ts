import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { context, createCanvas, release, toBlob } from './canvas';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_PDF_PAGES = 50;

/** Resolves a password, or null when the user cancels. */
export type PasswordPrompt = (wrongPassword: boolean) => Promise<string | null>;

export async function importPdf(
  file: Blob,
  askPassword: PasswordPrompt,
  onPage: (blob: Blob, width: number, height: number, page: number) => Promise<void>,
): Promise<{ pages: number; total: number } | null> {
  const base = `${import.meta.env.BASE_URL}pdfjs/`;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    isEvalSupported: false,
  });
  let cancelled = false;
  task.onPassword = (submit: (pw: string) => void, reason: number) => {
    void askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then((pw) => {
      if (pw == null) { cancelled = true; void task.destroy(); } else submit(pw);
    });
  };
  try {
    const pdf = await task.promise;
    const pages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const size = page.getViewport({ scale: 1 });
      // Long edge of 3508 px = A4 at 300 DPI.
      const viewport = page.getViewport({ scale: 3508 / Math.max(size.width, size.height) });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: context(canvas), viewport, background: '#ffffff' }).promise;
      await onPage(await toBlob(canvas, 0.94), canvas.width, canvas.height, n);
      release(canvas);
      page.cleanup();
    }
    return { pages, total: pdf.numPages };
  } catch (e) {
    if (cancelled) return null;
    throw e;
  } finally {
    await task.destroy().catch(() => {});
  }
}
