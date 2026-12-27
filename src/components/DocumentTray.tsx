import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { useProcessed } from '../hooks/useProcessed';
import { useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { DocItem } from '../types';
import { haptic } from '../utils/haptics';
import { Skeleton } from './ui';

function Thumb({ doc }: { doc: DocItem }) {
  const { url } = useProcessed(doc, 260);
  return url
    ? <img src={url} alt={doc.name} draggable={false} className="h-full w-full object-contain" />
    : <Skeleton className="h-full w-full" />;
}

export function DocumentTray({ onAdd, onOpen }: { onAdd?: () => void; onOpen?: (id: string) => void }) {
  const t = useT();
  const { docs, selectedId, select, moveDoc, removeDoc } = useScannerStore();
  const list = useRef<HTMLUListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; timer: number; active: boolean } | null>(null);

  const end = () => {
    if (drag.current) window.clearTimeout(drag.current.timer);
    drag.current = null;
    setDragging(null);
  };

  return (
    <div>
      <ul ref={list} className="flex gap-3 overflow-x-auto pb-2" onContextMenu={(e) => e.preventDefault()}>
        {docs.map((doc, i) => (
          <li key={doc.id} data-id={doc.id} className="w-28 shrink-0">
            <button type="button" aria-label={doc.name} aria-pressed={selectedId === doc.id}
              // Long-press to drag, so a normal swipe still scrolls the strip.
              onPointerDown={(e) => {
                const target = e.currentTarget, pointer = e.pointerId;
                drag.current = { id: doc.id, x: e.clientX, y: e.clientY, active: false, timer: window.setTimeout(() => {
                  if (!drag.current) return;
                  drag.current.active = true;
                  target.setPointerCapture(pointer);
                  setDragging(doc.id);
                  haptic();
                }, e.pointerType === 'mouse' ? 120 : 300) };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                if (!d.active) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) end(); return; }
                const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('li[data-id]')?.dataset.id;
                if (over && over !== d.id) moveDoc(d.id, docs.findIndex((x) => x.id === over));
              }}
              onPointerUp={() => { const tapped = drag.current && !drag.current.active; end(); if (tapped) { select(doc.id); onOpen?.(doc.id); } }}
              onPointerCancel={end}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(doc.id); onOpen?.(doc.id); } }}
              style={{ touchAction: dragging ? 'none' : 'pan-x pan-y' }}
              className={`relative block h-32 w-full select-none overflow-hidden rounded-xl bg-white p-1.5 ring-2 transition dark:bg-slate-800 ${
                selectedId === doc.id ? 'ring-brand-500' : 'ring-slate-200 dark:ring-slate-700'} ${dragging === doc.id ? 'scale-105 opacity-70' : ''}`}>
              <Thumb doc={doc} />
              <span className="absolute left-1.5 top-1.5 rounded-md bg-slate-900/75 px-1.5 text-xs font-bold text-white">{i + 1}</span>
            </button>
            <div className="mt-1 flex justify-between">
              <button type="button" className="flex h-11 w-9 items-center justify-center disabled:opacity-25" disabled={i === 0}
                onClick={() => moveDoc(doc.id, i - 1)} aria-label={t('move_left')}><ChevronLeft size={18} /></button>
              <button type="button" className="flex h-11 w-9 items-center justify-center text-red-500"
                onClick={() => { removeDoc(doc.id); useUiStore.getState().toast(t('deleted'), 'info'); }} aria-label={t('delete')}><Trash2 size={17} /></button>
              <button type="button" className="flex h-11 w-9 items-center justify-center disabled:opacity-25" disabled={i === docs.length - 1}
                onClick={() => moveDoc(doc.id, i + 1)} aria-label={t('move_right')}><ChevronRight size={18} /></button>
            </div>
          </li>
        ))}
        {onAdd && (
          <li className="w-28 shrink-0">
            <button type="button" onClick={onAdd}
              className="flex h-32 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-sm font-semibold text-slate-500 dark:border-slate-700">
              <Plus />{t('add_more')}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
