import { CloudUpload, Download, FileImage, Loader2, Printer, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT, type Key } from '../i18n';
import { drive, useDrive } from '../store/useDriveStore';
import { getBlob, useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { LayoutPreset, PageSizeId, TargetId } from '../types';
import { release, toBlob } from '../utils/canvas';
import { formatBytes } from '../utils/compression';
import { ID_CARD_MM } from '../utils/geometry';
import { computeLayout, PAGE_SIZES, pageDimensions, clampMm } from '../utils/layout';
import { buildJpg, buildPdf, printSheets, type Exported, type Images, type PageImage } from '../utils/pdfEngine';
import { renderDocument } from '../utils/processor';
import { renderKey } from '../hooks/useProcessed';
import { SheetPreview } from './SheetPreview';
import { Button, Chip, Skeleton } from './ui';

const PRESETS: LayoutPreset[] = ['id', 'fit', 'one', 'two', 'four'];
const TARGETS: TargetId[] = ['best', '100', '200', '300', '500', '1024', '2048'];
const targetLabel = (v: string) => (Number(v) >= 1024 ? `${Number(v) / 1024} MB` : `${v} KB`);

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** Full-resolution rendering of every document, plus small preview URLs. */
function useRendered() {
  const docs = useScannerStore((s) => s.docs);
  const dpi = useScannerStore((s) => s.output.dpi);
  const key = dpi + docs.map(renderKey).join('|');
  const cache = useRef(new Map<string, { image: PageImage; url: string }>());
  const [state, setState] = useState<{ key: string; images: Images; urls: Record<string, string> }>({ key: '', images: new Map(), urls: {} });
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    const timer = window.setTimeout(async () => {
      try {
        const images: Images = new Map();
        const urls: Record<string, string> = {};
        const keep = new Set<string>();
        for (const doc of docs) {
          // Cards only need their 85.6 mm size; pages get up to A4 resolution.
          const maxSide = doc.kind === 'id' ? (dpi === 600 ? 2022 : 1011) : dpi === 600 ? 4096 : 3508;
          const k = `${maxSide}:${renderKey(doc)}`;
          let hit = cache.current.get(k);
          if (!hit) {
            const canvas = await renderDocument(doc, await getBlob(doc.id), maxSide);
            const s = Math.min(1, 900 / Math.max(canvas.width, canvas.height));
            const small = document.createElement('canvas');
            small.width = canvas.width * s;
            small.height = canvas.height * s;
            small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height);
            const image = { blob: await toBlob(canvas, 0.95), width: canvas.width, height: canvas.height };
            hit = { image, url: URL.createObjectURL(await toBlob(small, 0.85)) };
            release(canvas);
            release(small);
            cache.current.set(k, hit);
          }
          keep.add(k);
          images.set(doc.id, hit.image);
          urls[doc.id] = hit.url;
          if (cancelled) return;
        }
        setState({ key, images, urls });
        for (const [k, v] of cache.current) if (!keep.has(k)) { URL.revokeObjectURL(v.url); cache.current.delete(k); }
      } catch (e) {
        console.error(e);
        if (!cancelled) setError(true);
      }
    }, 100);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = cache.current;
    return () => { map.forEach((v) => URL.revokeObjectURL(v.url)); map.clear(); };
  }, []);

  return { ...state, ready: state.key === key, error };
}

export function ExportStep() {
  const t = useT();
  const { docs, output, setOutput, setStep } = useScannerStore();
  const toast = useUiStore.getState().toast;
  const driveState = useDrive();
  const { images, urls, ready, error } = useRendered();
  const [page, setPage] = useState(0);
  // Load Google's sign-in script only once exporting, so the Save tap can open the popup directly.
  useEffect(() => { void drive.prepare(); }, []);
  const [format, setFormat] = useState<'pdf' | 'jpg'>('pdf');
  const [result, setResult] = useState<{ key: string; pdf?: Exported; jpg?: Exported; failed?: boolean }>({ key: '' });

  const dims = pageDimensions(output);
  const sheets = useMemo(() => computeLayout(
    docs.map((d) => {
      const img = images.get(d.id);
      return { id: d.id, aspect: img ? img.width / img.height : d.kind === 'id' ? ID_CARD_MM.w / ID_CARD_MM.h : 210 / 297,
        rotation: d.layoutRotation, offset: d.offset };
    }),
    dims, output.preset,
  ), [docs, images, dims.w, dims.h, output.preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageIndex = Math.min(page, Math.max(0, sheets.length - 1));
  const scaledCards = sheets.some((s) => s.items.some((i) => i.card && Math.max(i.w, i.h) < ID_CARD_MM.w - 0.01));

  // Build both files ahead of time: the real size is shown before saving, and
  // navigator.share must be called directly from the tap.
  const exportKey = JSON.stringify([sheets, output.dpi, output.target, pageIndex, ready && docs.map(renderKey)]);
  useEffect(() => {
    if (!ready || !sheets.length) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const pdf = await buildPdf(sheets, images, output);
        if (cancelled) return;
        const jpg = await buildJpg(sheets[pageIndex], images, output);
        if (!cancelled) setResult({ key: exportKey, pdf, jpg });
      } catch (e) {
        console.error(e);
        if (!cancelled) { setResult({ key: exportKey, failed: true }); toast(t('export_failed'), 'error'); }
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [exportKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = result.key === exportKey && !result.failed;
  const current = fresh ? result[format] : undefined;
  const base = output.filename.replace(/[\\/:*?"<>|]/g, '-').trim() || 'ProScan';
  const fileName = (ext: 'pdf' | 'jpg') => `${base}${ext === 'jpg' && sheets.length > 1 ? `-p${pageIndex + 1}` : ''}.${ext}`;

  function save(ext: 'pdf' | 'jpg') {
    const file = result[ext];
    if (!fresh || !file) return;
    download(file.blob, fileName(ext));
    toast(t('downloaded'));
  }

  async function share() {
    if (!current) return;
    const file = new File([current.blob], fileName(format), { type: current.blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: base });
        toast(t('shared'));
      } catch (e) {
        if ((e as Error).name !== 'AbortError') { download(current.blob, file.name); toast(t('share_unsupported'), 'info'); }
      }
    } else {
      download(current.blob, file.name);
      toast(t('share_unsupported'), 'info');
    }
  }

  if (!docs.length) return null;
  const select = 'min-h-11 w-full rounded-xl bg-white px-3 text-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700';

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[1fr_380px] lg:gap-6 lg:space-y-0">
      <div className="min-w-0 space-y-2">
        {!ready && !images.size && !error
          ? <Skeleton className="h-[52dvh] w-full" />
          : <SheetPreview sheets={sheets} urls={urls} page={pageIndex} onPage={setPage} />}
        {error && <p role="alert" className="text-sm text-red-500">{t('export_failed')}</p>}
        {scaledCards && <p className="text-sm text-amber-600">{t('card_scaled')}</p>}
      </div>

      <div className="space-y-4">
        <section>
          <h3 className="mb-1.5 text-sm font-bold">{t('layout')}</h3>
          <div className="flex gap-2 overflow-x-auto p-0.5">
            {PRESETS.map((p) => (
              <Chip key={p} active={output.preset === p} onClick={() => { setOutput({ preset: p }); setPage(0); }}>{t(`p_${p}` as Key)}</Chip>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-bold">{t('page_size')}
            <select className={`${select} mt-1.5 font-normal`} value={output.pageSize}
              onChange={(e) => { setOutput({ pageSize: e.target.value as PageSizeId }); setPage(0); }}>
              {Object.entries(PAGE_SIZES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
              <option value="custom">{t('custom')}</option>
            </select>
          </label>
          <label className="text-sm font-bold">{t('file_size')}
            <select className={`${select} mt-1.5 font-normal`} value={output.target} onChange={(e) => setOutput({ target: e.target.value as TargetId })}>
              {TARGETS.map((v) => <option key={v} value={v}>{v === 'best' ? t('best') : t('under', { s: targetLabel(v) })}</option>)}
            </select>
          </label>
          {output.pageSize === 'custom' && (['w', 'h'] as const).map((k) => (
            <label key={k} className="text-sm font-medium">{t(k === 'w' ? 'width_mm' : 'height_mm')}
              <input type="number" inputMode="decimal" min={50} max={1000} className={`${select} mt-1`} defaultValue={output.custom[k]}
                onBlur={(e) => {
                  const v = clampMm(parseFloat(e.target.value));
                  e.target.value = String(v);
                  setOutput({ custom: { ...useScannerStore.getState().output.custom, [k]: v } });
                }} />
            </label>
          ))}
        </div>

        <section className="grid grid-cols-2 gap-2" aria-label={t('resolution')}>
          {([300, 600] as const).map((d) => (
            <Chip key={d} active={output.dpi === d} onClick={() => setOutput({ dpi: d })}>
              {d} DPI · {t(d === 300 ? 'standard' : 'sharp')}
            </Chip>
          ))}
        </section>

        <label className="block text-sm font-bold">{t('filename')}
          <input className={`${select} mt-1.5 font-normal`} value={output.filename} maxLength={80}
            onChange={(e) => setOutput({ filename: e.target.value })} />
        </label>

        <section className="rounded-2xl bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex gap-1" role="group" aria-label={t('format')}>
              {(['pdf', 'jpg'] as const).map((f) => <Chip key={f} active={format === f} onClick={() => setFormat(f)}>{f.toUpperCase()}</Chip>)}
            </div>
            <div className="text-right" role="status">
              <div className="text-xs text-slate-500">{t('actual_size')}</div>
              {current
                ? <div data-testid="filesize" data-bytes={current.size} className="text-lg font-bold tabular-nums">{formatBytes(current.size)}</div>
                : <div className="flex items-center gap-1 text-sm"><Loader2 size={14} className="animate-spin" />{t('calculating')}</div>}
              {current && <div className="text-xs text-slate-500">{t('effective_dpi', { dpi: current.dpi })}</div>}
            </div>
          </div>
          {current && !current.met && <p className="mb-2 text-sm text-red-500">{t('target_missed')}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" disabled={!fresh} onClick={() => save('pdf')}><Download size={18} />{t('download_pdf')}</Button>
            <Button disabled={!fresh} onClick={() => save('jpg')}><FileImage size={18} />{t('download_jpg')}</Button>
            <Button disabled={!ready} onClick={() => printSheets(sheets, images).catch(() => toast(t('export_failed'), 'error'))}>
              <Printer size={18} />{t('print')}
            </Button>
            <Button disabled={!current} onClick={share}><Share2 size={18} />{t('share')}</Button>
            <Button className="col-span-2" disabled={!current || driveState.uploading !== null} onClick={async () => {
              if (current) await drive.save(fileName(format), current.blob);
            }}>
              <CloudUpload size={18} />{t(driveState.connected ? 'save_drive' : 'connect')}
              {driveState.demo && <span className="rounded bg-amber-200 px-1.5 text-xs text-amber-900">{t('demo_tag')}</span>}
            </Button>
          </div>
          {driveState.uploading !== null && <progress className="mt-2 w-full accent-brand-600" max={1} value={driveState.uploading} />}
          <p className="mt-2 text-xs text-slate-500">{t('print_hint')}</p>
        </section>

        <Button className="w-full" onClick={() => setStep('enhance')}>{t('back')}</Button>
      </div>
    </div>
  );
}
