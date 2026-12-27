import { RotateCcw } from 'lucide-react';
import { useT, type Key } from '../i18n';
import { useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { DocItem, FilterMode } from '../types';
import { Button, Chip } from './ui';

const FILTERS: FilterMode[] = ['auto', 'color', 'bw', 'photostat'];

function Slider({ label, value, min, max, onChange, disabled }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <label className={`block ${disabled ? 'opacity-40' : ''}`}>
      <span className="flex justify-between text-sm font-medium"><span>{label}</span><span className="tabular-nums text-slate-500">{value}</span></span>
      <input type="range" min={min} max={max} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full accent-brand-600" />
    </label>
  );
}

export function FilterControls({ doc }: { doc: DocItem }) {
  const t = useT();
  const { updateDoc, applyToAll, docs } = useScannerStore();
  const set = (patch: Partial<DocItem>) => updateDoc(doc.id, patch);
  const toast = useUiStore.getState().toast;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        {FILTERS.map((f) => (
          <Chip key={f} active={doc.filter === f} onClick={() => set({ filter: f })}>{t(`f_${f}` as Key)}</Chip>
        ))}
      </div>
      <Slider label={t('brightness')} min={-50} max={50} value={doc.brightness} onChange={(brightness) => set({ brightness })} />
      <Slider label={t('contrast')} min={-50} max={50} value={doc.contrast} onChange={(contrast) => set({ contrast })} />
      <Slider label={t('darkness')} min={0} max={100} value={doc.darkness} disabled={doc.filter !== 'photostat'}
        onChange={(darkness) => set({ darkness })} />
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => { set({ filter: 'auto', brightness: 0, contrast: 0, darkness: 50 }); toast(t('reset_filters'), 'info'); }}>
          <RotateCcw size={16} />{t('reset')}
        </Button>
        {docs.length > 1 && (
          <Button className="flex-1" onClick={() => {
            const { filter, brightness, contrast, darkness } = doc;
            applyToAll({ filter, brightness, contrast, darkness });
            toast(t('applied_all'));
          }}>{t('apply_all')}</Button>
        )}
      </div>
    </div>
  );
}
