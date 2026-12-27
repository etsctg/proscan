import { CheckCircle2, Cloud, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useT } from '../i18n';
import { drive, useDrive } from '../store/useDriveStore';
import { useScannerStore } from '../store/useScannerStore';
import { formatBytes } from '../utils/compression';
import { BottomSheet, Button, Skeleton } from './ui';

export function DriveSyncModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useScannerStore((s) => s.lang);
  const s = useDrive();
  useEffect(() => { void drive.prepare(); if (s.connected) void drive.refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <BottomSheet title={t('drive_history')} onClose={onClose}>
      <div className="space-y-3">
        {s.demo && <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">{t('demo_mode')}</p>}
        {!s.connected ? (
          <Button variant="primary" className="w-full" onClick={() => drive.connect()}><Cloud size={18} />{t('connect')}</Button>
        ) : (
          <>
            {s.uploading !== null && (
              <div className="text-sm">
                {t('uploading', { name: s.uploadName })}
                <progress className="w-full accent-brand-600" max={1} value={s.uploading} />
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="ghost" onClick={() => drive.refresh()}>
                {s.loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}{t('refresh')}
              </Button>
            </div>
            {s.loading && !s.files.length && <Skeleton className="h-16 w-full" />}
            {!s.loading && !s.files.length && <p className="py-4 text-center text-sm text-slate-500">{t('no_files')}</p>}
            <ul className="space-y-2">
              {s.files.map((f) => (
                <li key={f.id} className="flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                  <CheckCircle2 size={20} className={s.demo ? 'text-amber-500' : 'text-emerald-500'} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{f.name}</div>
                    <div className="text-xs text-slate-500">
                      {t(s.demo ? 'demo_tag' : 'synced')} · {formatBytes(f.size)} · {new Date(f.createdTime).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB')}
                    </div>
                  </div>
                  {f.link && (
                    <a href={f.link} target="_blank" rel="noreferrer" aria-label={t('open_drive')} className="flex h-11 w-11 items-center justify-center text-brand-600">
                      <ExternalLink size={18} />
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <Button variant="danger" className="w-full" onClick={() => drive.disconnect()}>{t('disconnect')}</Button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
