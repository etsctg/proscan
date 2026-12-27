import { Download, PlusSquare, Share, Check } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../i18n';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { BottomSheet, Button } from './ui';

export function InstallPrompt({ full = false }: { full?: boolean }) {
  const t = useT();
  const { canShow, install } = useInstallPrompt();
  const [guide, setGuide] = useState<'ios' | 'manual' | null>(null);
  if (!canShow) return null;

  return (
    <>
      <Button variant="primary" className={full ? 'w-full' : '!px-3'} aria-label={t('install')}
        onClick={async () => { const r = await install(); if (r !== 'prompted') setGuide(r); }}>
        <Download size={18} />
        <span className={full ? '' : 'hidden min-[420px]:inline'}>{t('install')}</span>
      </Button>
      {guide && (
        <BottomSheet title={t(guide === 'ios' ? 'install_ios_title' : 'install_manual_title')} onClose={() => setGuide(null)}>
          {guide === 'ios' ? (
            <ol className="space-y-3 text-slate-800 dark:text-slate-200">
              {([[Share, 'install_ios_1'], [PlusSquare, 'install_ios_2'], [Check, 'install_ios_3']] as const).map(([Icon, key], i) => (
                <li key={key} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700"><Icon size={22} /></span>
                  <span className="text-sm"><b>{i + 1}. </b>{t(key)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm">{t('install_manual')}</p>}
        </BottomSheet>
      )}
    </>
  );
}
