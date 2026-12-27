import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { getBlob, useScannerStore } from '../store/useScannerStore';
import { useUiStore } from '../store/useUiStore';
import type { DocItem, Point, Quad } from '../types';
import { context, loadImage, release, scaled } from '../utils/canvas';
import { isConvex, rotatePoint, unrotatePoint } from '../utils/geometry';
import { haptic } from '../utils/haptics';

const LOUPE = 132;
const ZOOM = 3;

/** Draggable 4-corner polygon over the (rotated) original, with a magnifier. */
export function CropCanvas({ doc }: { doc: DocItem }) {
  const t = useT();
  const updateDoc = useScannerStore((s) => s.updateDoc);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  // Corner positions in display space, ordered by their index in doc.quad.
  const [points, setPoints] = useState<Point[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const grab = useRef({ dx: 0, dy: 0 });

  const turned = doc.rotation === 90 || doc.rotation === 270;
  const aspect = turned ? doc.height / doc.width : doc.width / doc.height;

  useEffect(() => { setPoints(doc.quad.map((p) => rotatePoint(p, doc.rotation))); }, [doc.id, doc.quad, doc.rotation]);

  // Rotated preview bitmap.
  useEffect(() => {
    let cancelled = false;
    let made: HTMLCanvasElement | null = null;
    void (async () => {
      const img = await loadImage(await getBlob(doc.id));
      const k = Math.min(1, 1600 / Math.max(doc.width, doc.height));
      const src = scaled(img, doc.width * k, doc.height * k);
      const out = document.createElement('canvas');
      out.width = turned ? src.height : src.width;
      out.height = turned ? src.width : src.height;
      const g = context(out);
      g.translate(out.width / 2, out.height / 2);
      g.rotate((doc.rotation * Math.PI) / 180);
      g.drawImage(src, -src.width / 2, -src.height / 2);
      release(src);
      if (cancelled) return release(out);
      made = out;
      setImage(out);
    })();
    return () => { cancelled = true; if (made) release(made); setImage(null); };
  }, [doc.id, doc.rotation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrap.current!;
    const measure = () => {
      const maxW = el.clientWidth - 24, maxH = Math.min(window.innerHeight * 0.52, 640) - 24;
      const w = Math.min(maxW, maxH * aspect);
      setBox({ w, h: w / aspect });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !image || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = box.w * dpr;
    c.height = box.h * dpr;
    context(c).drawImage(image, 0, 0, c.width, c.height);
  }, [image, box]);

  useEffect(() => {
    const c = loupe.current;
    if (!c || !image || active === null) return;
    const g = context(c);
    const p = points[active];
    const size = (LOUPE / ZOOM) * (image.width / box.w); // source pixels covered
    g.fillStyle = '#000';
    g.fillRect(0, 0, LOUPE, LOUPE);
    g.drawImage(image, p.x * image.width - size / 2, p.y * image.height - size / 2, size, size, 0, 0, LOUPE, LOUPE);
    g.strokeStyle = '#3b6cf6';
    g.lineWidth = 2;
    // Show the two adjoining edges and a crosshair.
    for (const n of [(active + 1) % 4, (active + 3) % 4]) {
      g.beginPath();
      g.moveTo(LOUPE / 2, LOUPE / 2);
      g.lineTo(LOUPE / 2 + (points[n].x - p.x) * box.w * ZOOM, LOUPE / 2 + (points[n].y - p.y) * box.h * ZOOM);
      g.stroke();
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(LOUPE / 2 - 12, LOUPE / 2); g.lineTo(LOUPE / 2 + 12, LOUPE / 2);
    g.moveTo(LOUPE / 2, LOUPE / 2 - 12); g.lineTo(LOUPE / 2, LOUPE / 2 + 12);
    g.stroke();
  }, [active, points, image, box]);

  const local = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const clamp = (v: number) => Math.min(1, Math.max(0, v));

  function commit(next: Point[]) {
    const quad = next.map((p) => unrotatePoint(p, doc.rotation)) as Quad;
    if (!isConvex(quad)) {
      useUiStore.getState().toast(t('crop_invalid'), 'error');
      setPoints(doc.quad.map((p) => rotatePoint(p, doc.rotation)));
      return;
    }
    updateDoc(doc.id, { quad });
  }

  return (
    <div ref={wrap} className="relative flex justify-center rounded-2xl bg-slate-900 p-3">
      <div className="relative select-none" style={{ width: box.w, height: box.h }}>
        <canvas ref={canvas} style={{ width: box.w, height: box.h }} />
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={box.w} height={box.h}>
          {points.length === 4 && (
            <polygon points={points.map((p) => `${p.x * box.w},${p.y * box.h}`).join(' ')}
              fill="rgba(59,108,246,0.18)" stroke="#6690ff" strokeWidth={2} />
          )}
        </svg>
        {points.map((p, i) => (
          <button key={i} type="button" aria-label={t('corner', { n: i + 1 })} data-corner={i}
            className="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
            style={{ left: p.x * box.w, top: p.y * box.h }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const at = local(e);
              grab.current = { dx: p.x - at.x, dy: p.y - at.y };
              setActive(i);
            }}
            onPointerMove={(e) => {
              if (active !== i) return;
              const at = local(e);
              setPoints((all) => all.map((q, j) => (j === i ? { x: clamp(at.x + grab.current.dx), y: clamp(at.y + grab.current.dy) } : q)));
            }}
            onPointerUp={() => {
              if (active !== i) return;
              setActive(null);
              // Snap to the image border when released close to it.
              const snap = (v: number) => (v < 0.02 ? 0 : v > 0.98 ? 1 : v);
              const next = points.map((q, j) => (j === i ? { x: snap(q.x), y: snap(q.y) } : q));
              if (next[i].x !== points[i].x || next[i].y !== points[i].y) haptic();
              setPoints(next);
              commit(next);
            }}
            onPointerCancel={() => { setActive(null); setPoints(doc.quad.map((q) => rotatePoint(q, doc.rotation))); }}
            onKeyDown={(e) => {
              const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
              if (!d[e.key]) return;
              e.preventDefault();
              commit(points.map((q, j) => (j === i ? { x: clamp(q.x + d[e.key][0] * 0.005), y: clamp(q.y + d[e.key][1] * 0.005) } : q)));
            }}>
            <span className={`h-5 w-5 rounded-full border-[3px] border-white shadow-lg ${active === i ? 'scale-125 bg-brand-500/40' : 'bg-brand-500'}`} />
          </button>
        ))}
      </div>
      {active !== null && (
        <canvas ref={loupe} width={LOUPE} height={LOUPE} data-testid="loupe"
          className={`pointer-events-none absolute top-2 z-10 rounded-full border-4 border-white shadow-2xl ${points[active].x < 0.5 ? 'right-2' : 'left-2'}`} />
      )}
    </div>
  );
}
