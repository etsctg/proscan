import { useT } from '../i18n';
import { useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import { importImage, normaliseImage, guessKind } from '../utils/importFiles';
import { FULL_QUAD } from '../utils/geometry';
import { makeSample } from '../utils/sample';
import { detectQuad } from '../utils/processor';
import { loadImage } from '../utils/canvas';

export function useImport() {
  const t = useT();
  const addDoc = useScannerStore((s) => s.addDoc);
  const nextName = () => t('snap_page', { n: useScannerStore.getState().docs.length + 1 });

  async function importFiles(files: File[]) {
    const ui = useUiStore.getState();
    ui.set({ busy: t('importing') });
    let added = 0;
    for (const file of files) {
      try {
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        if (isPdf) {
          const { importPdf } = await import('../utils/pdfImport');
          const result = await importPdf(
            file,
            (wrong) => new Promise((resolve) => {
              useUiStore.getState().set({ busy: null, password: { wrong, resolve: (pw) => {
                useUiStore.getState().set({ password: null, busy: t('importing') });
                resolve(pw);
              } } });
            }),
            async (blob, width, height, page) => {
              const kind = guessKind(FULL_QUAD, width, height);
              await addDoc({ blob, width, height, quad: FULL_QUAD, kind, name: `${file.name.replace(/\.pdf$/i, '')} · ${page}` });
              added++;
            },
          );
          if (result && result.total > result.pages) ui.toast(t('pdf_truncated', { n: result.pages, total: result.total }), 'info');
        } else if (file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
          await addDoc({ ...(await importImage(file)), name: nextName() });
          added++;
        } else {
          ui.toast(t('unsupported_file', { name: file.name }), 'error');
        }
      } catch (e) {
        console.error(e);
        ui.toast(t('import_failed', { name: file.name }), 'error');
      }
    }
    useUiStore.getState().set({ busy: null });
    if (added) ui.toast(t('added', { n: added }));
  }

  /** Camera shots: use edge detection, else the on-screen framing guide. */
  async function addCapture(blob: Blob, guide: typeof FULL_QUAD, kind: 'id' | 'page') {
    const img = await normaliseImage(blob);
    const element = await loadImage(img.blob);
    const quad = (await detectQuad(element, img.width, img.height).catch(() => null)) ?? guide;
    return addDoc({ ...img, quad, kind, name: nextName() });
  }

  async function addSample() {
    const ui = useUiStore.getState();
    ui.set({ busy: t('processing') });
    try {
      for (const side of ['front', 'back'] as const) {
        const s = await makeSample(side);
        const element = await loadImage(s.blob);
        const quad = (await detectQuad(element, s.width, s.height).catch(() => null)) ?? s.quad;
        await addDoc({ blob: s.blob, width: s.width, height: s.height, quad, kind: 'id', name: t(side === 'front' ? 'snap_front' : 'snap_back') });
      }
      ui.toast(t('added', { n: 2 }));
    } catch (e) {
      console.error(e);
      ui.toast(t('render_failed'), 'error');
    } finally {
      ui.set({ busy: null });
    }
  }

  return { importFiles, addCapture, addSample };
}
