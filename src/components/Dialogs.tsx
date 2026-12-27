import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../i18n';
import { useScannerStore, type Lang, type Theme } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import { InstallPrompt } from './InstallPrompt';
import { BottomSheet, Button, Chip } from './ui';

export function PasswordDialog() {
  const t = useT();
  const request = useUiStore((s) => s.password);
  const [value, setValue] = useState('');
  if (!request) return null;
  const finish = (pw: string | null) => { setValue(''); request.resolve(pw); };
  return (
    <BottomSheet title={t('password_title')} onClose={() => finish(null)}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (value) finish(value); }}>
        <p className="flex gap-2 text-sm text-slate-500"><Lock size={18} className="shrink-0" />{t('password_body')}</p>
        <input type="password" autoFocus autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)}
          aria-label={t('password')} placeholder={t('password')}
          className="min-h-12 w-full rounded-xl bg-white px-3 text-base ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-700" />
        {request.wrong && <p role="alert" className="text-sm text-red-500">{t('password_wrong')}</p>}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => finish(null)}>{t('cancel')}</Button>
          <Button type="submit" variant="primary" className="flex-1" disabled={!value}>{t('unlock')}</Button>
        </div>
      </form>
    </BottomSheet>
  );
}

export function SettingsDrawer({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { lang, theme, setLang, setTheme } = useScannerStore();
  return (
    <BottomSheet title={t('settings')} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <h3 className="mb-1.5 text-sm font-bold">{t('language')}</h3>
          <div className="flex gap-2">
            {([['en', 'English'], ['bn', 'বাংলা']] as [Lang, string][]).map(([id, label]) => (
              <Chip key={id} active={lang === id} onClick={() => setLang(id)}>{label}</Chip>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-1.5 text-sm font-bold">{t('theme')}</h3>
          <div className="flex gap-2">
            {(['system', 'light', 'dark'] as Theme[]).map((v) => (
              <Chip key={v} active={theme === v} onClick={() => setTheme(v)}>{t(`theme_${v}`)}</Chip>
            ))}
          </div>
        </div>
        <Button className="w-full" onClick={() => { onClose(); useUiStore.getState().set({ drive: true }); }}>{t('drive_history')}</Button>
        <InstallPrompt full />
        <p className="text-xs text-slate-500">{t('privacy')}</p>
      </div>
    </BottomSheet>
  );
}
