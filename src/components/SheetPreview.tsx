import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Minus, Plus, RotateCw, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { Rotation } from '../types';
import type { Placement, Sheet } from '../utils/layout';
import { Button } from './ui';

interface Props { sheets: Sheet[]; urls: Record<string, string>; page: number; onPage: (p: number) => void }

export function SheetPreview({ sheets, urls, page, onPage }: Props) {
  const t = useT();
  const { docs, updateDoc, applyToAll } = useScannerStore();
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1); // 1 = fit
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: string | null; pan: { x: number; y: number } } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const sheet = sheets[page];

  useEffect(() => {
    const el = viewport.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!sheet) return <div ref={viewport} />;
  const fit = Math.max(0.01, Math.min((size.w - 24) / sheet.w, (size.h - 24) / sheet.h));
  const scale = fit * zoom; // CSS px per mm
  const zoomTo = (z: number) => { const n = Math.min(5, Math.max(0.5, z)); setZoom(n); if (n <= 1) setPan({ x: 0, y: 0 }); };

  function down(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
      start.current = null;
      setDrag(null);
      return;
    }
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-item]')?.dataset.item ?? null;
    start.current = { x: e.clientX, y: e.clientY, id, pan };
    setSelected(id);
  }
  function move(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      return zoomTo(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist));
    }
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (s.id) { if (Math.hypot(dx, dy) > 4 || drag) setDrag({ id: s.id, dx: dx / scale, dy: dy / scale }); }
    else setPan({ x: s.pan.x + dx, y: s.pan.y + dy });
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag) {
      const item = sheet.items.find((i) => i.id === drag.id);
      const doc = docs.find((d) => d.id === drag.id);
      if (item && doc) {
        const nx = Math.min(Math.max(item.x + drag.dx, 0), Math.max(0, sheet.w - item.w));
        const ny = Math.min(Math.max(item.y + drag.dy, 0), Math.max(0, sheet.h - item.h));
        updateDoc(doc.id, { offset: { x: doc.offset.x + nx - item.x, y: doc.offset.y + ny - item.y } });
      }
    }
    setDrag(null);
    start.current = null;
  }

  function rotateCard() {
    const doc = docs.find((d) => d.id === selected) ?? docs.find((d) => d.id === sheet.items[0]?.id);
    if (!doc) return;
    setSelected(doc.id);
    updateDoc(doc.id, { layoutRotation: ((doc.layoutRotation + 90) % 360) as Rotation });
  }

  const renderItem = (p: Placement) => {
    const side = p.rotation === 90 || p.rotation === 270;
    const off = drag?.id === p.id ? drag : { dx: 0, dy: 0 };
    return (
      <div key={p.id} data-item={p.id} className="absolute cursor-move"
        style={{ left: (p.x + off.dx) * scale, top: (p.y + off.dy) * scale, width: p.w * scale, height: p.h * scale }}>
        {urls[p.id] ? (
          <img src={urls[p.id]} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{ width: (side ? p.h : p.w) * scale, height: (side ? p.w : p.h) * scale, transform: `translate(-50%,-50%) rotate(${p.rotation}deg)` }} />
        ) : <div className="h-full w-full animate-pulse bg-slate-200" />}
        {p.card && <div className="pointer-events-none absolute inset-0 border border-dashed border-slate-500" />}
        {selected === p.id && <div className="pointer-events-none absolute -inset-1 rounded border-2 border-brand-500" />}
      </div>
    );
  };

  return (
    <div className={full ? 'fixed inset-0 z-40 flex flex-col bg-slate-100 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)] dark:bg-slate-950' : 'space-y-2'}>
      <div ref={viewport} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => e.ctrlKey && zoomTo(zoom - e.deltaY / 200)}
        className={`relative touch-none select-none overflow-hidden rounded-2xl bg-slate-200 dark:bg-slate-900 ${full ? 'min-h-0 flex-1' : 'h-[52dvh] max-h-[680px]'}`}>
        <div data-testid="sheet" className="absolute bg-white shadow-xl"
          style={{ width: sheet.w * scale, height: sheet.h * scale, left: (size.w - sheet.w * scale) / 2 + pan.x, top: (size.h - sheet.h * scale) / 2 + pan.y }}>
          {sheet.items.map(renderItem)}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center">
          <Button variant="ghost" className="!px-2" onClick={() => zoomTo(zoom - 0.25)} aria-label={t('zoom_out')}><Minus size={18} /></Button>
          <Button variant="ghost" className="!px-1 tabular-nums" onClick={() => zoomTo(1)} aria-label={t('fit_screen')}>{Math.round(zoom * 100)}%</Button>
          <Button variant="ghost" className="!px-2" onClick={() => zoomTo(zoom + 0.25)} aria-label={t('zoom_in')}><Plus size={18} /></Button>
          <Button variant="ghost" className="!px-2" onClick={() => { setFull(!full); zoomTo(1); }} aria-label={t('fullscreen')}>
            {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </Button>
        </div>
        <div className="flex items-center">
          <Button variant="ghost" className="!px-2" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label={t('prev_page')}><ChevronLeft /></Button>
          <span className="text-sm font-semibold tabular-nums" data-testid="pager">{page + 1} / {sheets.length}</span>
          <Button variant="ghost" className="!px-2" disabled={page >= sheets.length - 1} onClick={() => onPage(page + 1)} aria-label={t('next_page')}><ChevronRight /></Button>
        </div>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={rotateCard}><RotateCw size={16} />{t('rotate_card')}</Button>
        <Button className="flex-1" onClick={() => {
          applyToAll({ offset: { x: 0, y: 0 }, layoutRotation: 0 });
          useUiStore.getState().toast(t('positions_reset'), 'info');
        }}><Undo2 size={16} />{t('reset_positions')}</Button>
      </div>
      <p className="text-center text-xs text-slate-500">{t('sheet_hint')}</p>
    </div>
  );
}
