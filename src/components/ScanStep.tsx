import { Camera, CreditCard, ScanLine, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useT } from '../i18n';
import { useImport } from '../hooks/useImport';
import { useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import { DocumentTray } from './DocumentTray';
import { Button } from './ui';

export function ScanStep({ openPicker }: { openPicker: () => void }) {
  const t = useT();
  const { docs, clearAll, setStep, storageOk } = useScannerStore();
  const { addSample } = useImport();
  const ui = useUiStore();

  return (
    <div className="space-y-4">
      <p className="flex gap-2.5 rounded-2xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-900">
        <ShieldCheck className="shrink-0" size={20} />{t('privacy')}
      </p>
      {!storageOk && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">{t('storage_blocked')}</p>}

      {!docs.length && (
        <div className="py-6 text-center">
          <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-brand-100 text-brand-600 dark:bg-brand-600/20 dark:text-brand-400">
            <ScanLine size={40} />
          </div>
          <h2 className="text-xl font-bold">{t('empty_title')}</h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">{t('empty_body')}</p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="primary" className="min-h-14 !text-base" onClick={() => ui.set({ camera: true })}><Camera />{t('open_camera')}</Button>
        <Button className="min-h-14 !text-base" onClick={openPicker}><Upload />{t('upload')}</Button>
        <Button variant="ghost" className="sm:col-span-2" onClick={addSample}><CreditCard size={18} />{t('sample')}</Button>
      </div>

      {docs.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{t('documents', { n: docs.length })}</h2>
            <Button variant="ghost" className="!px-2" aria-label={t('delete_all')}
              onClick={() => { if (confirm(t('delete_all_confirm'))) { clearAll(); ui.toast(t('cleared'), 'info'); } }}>
              <Trash2 size={18} />
            </Button>
          </div>
          <DocumentTray onAdd={openPicker} onOpen={() => setStep('enhance')} />
          <p className="text-xs text-slate-500">{t('drag_hint')}</p>
          <Button variant="primary" className="w-full" onClick={() => setStep('enhance')}>{t('next')}: {t('step_enhance')}</Button>
        </section>
      )}
    </div>
  );
}
