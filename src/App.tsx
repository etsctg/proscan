import { Cloud, ScanLine, Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useT } from './i18n';
import { useImport } from './hooks/useImport';
import { useScannerStore, type Step } from './store/useScannerStore';
import { useUiStore } from './store/useUiStore';
import { CameraModal } from './components/CameraModal';
import { PasswordDialog, SettingsDrawer } from './components/Dialogs';
import { DriveSyncModal } from './components/DriveSyncModal';
import { EnhanceStep } from './components/EnhanceStep';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportStep } from './components/ExportStep';
import { InstallPrompt } from './components/InstallPrompt';
import { ScanStep } from './components/ScanStep';
import { BusyOverlay, Button, Skeleton, Toasts } from './components/ui';

const STEPS: Step[] = ['scan', 'enhance', 'export'];
const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,application/pdf';

function useTheme() {
  const theme = useScannerStore((s) => s.theme);
  const lang = useScannerStore((s) => s.lang);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#020617' : '#f1f5f9');
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
}

export default function App() {
  const t = useT();
  useTheme();
  const { ready, step, setStep, docs, lang, setLang, hydrate } = useScannerStore();
  const ui = useUiStore();
  const picker = useRef<HTMLInputElement>(null);
  const { importFiles } = useImport();
  const openPicker = () => picker.current?.click();
  const sw = useRegisterSW({
    onOfflineReady: () => useUiStore.getState().toast(t('offline_ready'), 'info'),
  });

  useEffect(() => { void hydrate(); }, [hydrate]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]); // braces: newer Chrome returns a Promise here

  return (
    <div className="min-h-dvh bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white"><ScanLine size={20} /></span>
          <div className="ml-1 min-w-0 flex-1">
            <h1 className="truncate text-base font-extrabold leading-tight">ProScan Suite</h1>
            <p className="truncate text-[11px] text-slate-500">{t('tagline')}</p>
          </div>
          <InstallPrompt />
          <Button variant="ghost" className="!px-2" onClick={() => setLang(lang === 'en' ? 'bn' : 'en')} aria-label={t('language')}>
            {lang === 'en' ? 'বাং' : 'EN'}
          </Button>
          <Button variant="ghost" className="!px-2" onClick={() => ui.set({ drive: true })} aria-label={t('drive')}><Cloud size={20} /></Button>
          <Button variant="ghost" className="!px-2" onClick={() => ui.set({ settings: true })} aria-label={t('settings')}><Settings size={20} /></Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
        {sw.needRefresh[0] && (
          <div className="mb-3 flex items-center justify-between rounded-xl bg-brand-100 p-3 text-sm text-brand-700">
            {t('update_ready')}<Button variant="primary" onClick={() => sw.updateServiceWorker(true)}>{t('update')}</Button>
          </div>
        )}
        <ErrorBoundary key={step}>
          {!ready ? <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>
            : step === 'scan' || !docs.length ? <div className="mx-auto max-w-2xl"><ScanStep openPicker={openPicker} /></div>
            : step === 'enhance' ? <EnhanceStep />
            : <ExportStep />}
        </ErrorBoundary>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <ol className="mx-auto grid max-w-2xl grid-cols-3">
          {STEPS.map((s, i) => {
            const active = (docs.length ? step : 'scan') === s;
            return (
              <li key={s}>
                <button type="button" disabled={s !== 'scan' && !docs.length} onClick={() => setStep(s)} aria-current={active ? 'step' : undefined}
                  className={`flex min-h-16 w-full flex-col items-center justify-center gap-0.5 text-xs font-semibold disabled:opacity-30 ${active ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500'}`}>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full ${active ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}>{i + 1}</span>
                  {t(`step_${s}`)}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <input ref={picker} type="file" accept={ACCEPT} multiple hidden data-testid="picker"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void importFiles(files); }} />
      {ui.camera && <CameraModal onClose={() => ui.set({ camera: false })} onGallery={openPicker} />}
      {ui.settings && <SettingsDrawer onClose={() => ui.set({ settings: false })} />}
      {ui.drive && <DriveSyncModal onClose={() => ui.set({ drive: false })} />}
      <PasswordDialog />
      <BusyOverlay />
      <Toasts />
    </div>
  );
}
