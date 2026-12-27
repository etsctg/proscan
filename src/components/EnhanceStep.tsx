import { Crop, Eye, Loader2, RotateCcw, RotateCw, SlidersHorizontal, Undo2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../i18n';
import { useProcessed } from '../hooks/useProcessed';
import { getBlob, useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { DocItem, Rotation } from '../types';
import { loadImage } from '../utils/canvas';
import { FULL_QUAD } from '../utils/geometry';
import { haptic } from '../utils/haptics';
import { detectQuad } from '../utils/processor';
import { CropCanvas } from './CropCanvas';
import { DocumentTray } from './DocumentTray';
import { FilterControls } from './FilterControls';
import { Button, Chip, Skeleton } from './ui';

function Preview({ doc }: { doc: DocItem }) {
  const t = useT();
  const [showBefore, setShowBefore] = useState(false);
  const after = useProcessed(doc, 1100);
  const before = useProcessed(doc, 1100, true);
  return (
    <div className="space-y-2">
      <div className="relative flex h-[46dvh] max-h-[640px] items-center justify-center overflow-hidden rounded-2xl bg-slate-200 p-3 dark:bg-slate-900">
        {!after.url && after.loading && <Skeleton className="h-full w-full" />}
        {after.error && <p className="text-sm text-red-500">{t('render_failed')}</p>}
        {after.url && <img data-testid="preview" src={after.url} alt={doc.name} className="max-h-full max-w-full rounded shadow-lg" />}
        {before.url && (
          // Stacked on top and cross-faded for a smooth before/after.
          <div className={`absolute inset-0 flex items-center justify-center bg-slate-200 p-3 transition-opacity duration-200 dark:bg-slate-900 ${showBefore ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
            <img src={before.url} alt="" className="max-h-full max-w-full rounded shadow-lg" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-md bg-slate-900/75 px-2 py-0.5 text-xs font-bold text-white">{t(showBefore ? 'before' : 'after')}</span>
        {after.loading && after.url && <Loader2 className="absolute right-3 top-3 animate-spin text-brand-500" />}
      </div>
      <Button variant="ghost" className="w-full" aria-pressed={showBefore} onClick={() => setShowBefore(!showBefore)}>
        <Eye size={18} />{t(showBefore ? 'compare_off' : 'compare')}
      </Button>
    </div>
  );
}

export function EnhanceStep() {
  const t = useT();
  const { docs, selectedId, updateDoc, setStep } = useScannerStore();
  const [tab, setTab] = useState<'crop' | 'filters'>('crop');
  const doc = docs.find((d) => d.id === selectedId) ?? docs[0];
  const toast = useUiStore.getState().toast;
  if (!doc) return null;

  async function autoCrop() {
    const img = await loadImage(await getBlob(doc.id));
    const quad = await detectQuad(img, doc.width, doc.height).catch(() => null);
    if (!quad) return toast(t('crop_not_found'), 'info');
    haptic();
    updateDoc(doc.id, { quad });
    toast(t('crop_found'));
  }
  const rotate = (by: number) => {
    updateDoc(doc.id, { rotation: ((doc.rotation + by) % 360) as Rotation });
    toast(t('rotated'), 'info');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Chip active={tab === 'crop'} onClick={() => setTab('crop')}><Crop size={16} className="mr-1.5 inline" />{t('crop')}</Chip>
        <Chip active={tab === 'filters'} onClick={() => setTab('filters')}><SlidersHorizontal size={16} className="mr-1.5 inline" />{t('filters')}</Chip>
      </div>

      <div className="space-y-3 lg:grid lg:grid-cols-[1fr_360px] lg:gap-6 lg:space-y-0">
        <div className="min-w-0">{tab === 'crop' ? <CropCanvas key={doc.id} doc={doc} /> : <Preview doc={doc} />}</div>
        <div className="space-y-3">
          {tab === 'crop' ? (
            <>
              <p className="text-center text-xs text-slate-500">{t('crop_hint')}</p>
              <div className="grid grid-cols-4 gap-2">
                <Button variant="primary" className="!px-1" onClick={autoCrop}><Wand2 size={16} />{t('auto_crop')}</Button>
                <Button onClick={() => rotate(270)} aria-label={t('rotate_left')}><RotateCcw size={18} />90°</Button>
                <Button onClick={() => rotate(90)} aria-label={t('rotate_right')}><RotateCw size={18} />90°</Button>
                <Button className="!px-1" onClick={() => { updateDoc(doc.id, { quad: FULL_QUAD, rotation: 0 }); toast(t('crop_reset'), 'info'); }}>
                  <Undo2 size={16} />{t('reset')}
                </Button>
              </div>
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                {t('doc_type')}
                <select value={doc.kind} onChange={(e) => updateDoc(doc.id, { kind: e.target.value as DocItem['kind'] })}
                  className="min-h-11 rounded-xl bg-white px-3 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                  <option value="id">{t('type_id')}</option>
                  <option value="page">{t('type_page')}</option>
                </select>
              </label>
            </>
          ) : <FilterControls doc={doc} />}
        </div>
      </div>

      {docs.length > 1 && <DocumentTray />}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => setStep('scan')}>{t('back')}</Button>
        {tab === 'crop'
          ? <Button variant="primary" className="flex-1" onClick={() => setTab('filters')}>{t('next')}: {t('filters')}</Button>
          : <Button variant="primary" className="flex-1" onClick={() => setStep('export')}>{t('next')}: {t('step_export')}</Button>}
      </div>
    </div>
  );
}
