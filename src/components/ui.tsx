import { X, CheckCircle2, AlertCircle, Info, Loader2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useT } from '../i18n';
import { useUiStore } from '../store/useUiStore';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-sm shadow-brand-600/30 active:bg-brand-700',
  secondary: 'bg-white text-slate-800 ring-1 ring-slate-200 active:bg-slate-100 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700',
  ghost: 'text-slate-600 active:bg-slate-200/60 dark:text-slate-300 dark:active:bg-slate-800',
  danger: 'text-red-600 ring-1 ring-red-200 active:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:active:bg-red-950',
};

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button type="button" {...props}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-40 ${VARIANTS[variant]} ${className}`} />
  );
}

export function Chip({ active, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button type="button" aria-pressed={active} {...props}
      className={`min-h-11 shrink-0 rounded-xl px-3.5 text-sm font-medium ring-1 transition disabled:opacity-40 ${active
        ? 'bg-brand-600 text-white ring-brand-600'
        : 'bg-white text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'}`}>
      {children}
    </button>
  );
}

export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Portal: the header's backdrop-filter would otherwise trap this fixed overlay inside it.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-slate-50 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <Button variant="ghost" className="!px-2" onClick={onClose} aria-label={t('close')}><X size={20} /></Button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800 ${className}`} />
);

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4rem)] z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => {
        const Icon = icons[t.kind];
        return (
          <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'}
            className="flex max-w-md items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg dark:bg-white dark:text-slate-900">
            <Icon size={18} className={t.kind === 'error' ? 'text-red-400' : t.kind === 'success' ? 'text-emerald-400' : 'text-sky-400'} />
            {t.text}
          </div>
        );
      })}
    </div>
  );
}

export function BusyOverlay() {
  const busy = useUiStore((s) => s.busy);
  if (!busy) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div role="status" className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 font-medium dark:bg-slate-800">
        <Loader2 className="animate-spin text-brand-500" /> {busy}
      </div>
    </div>
  );
}
