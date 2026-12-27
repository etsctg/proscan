import { Camera, CameraOff, Check, Flashlight, FlashlightOff, Images, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT, type Key } from '../i18n';
import { useImport } from '../hooks/useImport';
import { useUiStore } from '../store/useUiStore';
import type { Quad } from '../types';
import { createCanvas, context, release, toBlob } from '../utils/canvas';
import { haptic } from '../utils/haptics';
import { isAndroid, isIOS, requestCamera, type CameraError } from '../utils/permissions';
import { Button } from './ui';

type Frame = 'a4' | 'id';
const RATIO: Record<Frame, number> = { a4: 210 / 297, id: 85.6 / 54 };

export function CameraModal({ onClose, onGallery }: { onClose: () => void; onGallery: () => void }) {
  const t = useT();
  const { addCapture } = useImport();
  const video = useRef<HTMLVideoElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [frame, setFrame] = useState<Frame>('id');
  const [error, setError] = useState<CameraError | null>(null);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null); // null = unsupported
  const [shots, setShots] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  // Open the camera; release it when hidden and reopen when the app returns.
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);
    setTorch(null);
    void requestCamera().then(async (res) => {
      if (cancelled) { if ('stream' in res) res.stream.getTracks().forEach((x) => x.stop()); return; }
      if ('error' in res) return setError(res.error);
      stream.current = res.stream;
      const el = video.current!;
      el.srcObject = res.stream;
      await el.play().catch(() => {});
      const track = res.stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      if (caps?.torch) setTorch(false);
    });
    const onVisibility = () => (document.hidden ? stop() : setAttempt((n) => n + 1));
    document.addEventListener('visibilitychange', onVisibility);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisibility); stop(); };
  }, [attempt, stop]);

  const shotUrls = useRef<string[]>([]);
  shotUrls.current = shots;
  useEffect(() => () => shotUrls.current.forEach(URL.revokeObjectURL), []);

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch { setTorch(null); }
  }

  /** Maps the on-screen guide rectangle into video pixel space (the video uses object-fit: cover). */
  function guideQuad(el: HTMLVideoElement): Quad {
    const v = el.getBoundingClientRect(), g = guide.current!.getBoundingClientRect();
    const s = Math.max(v.width / el.videoWidth, v.height / el.videoHeight);
    const ox = (v.width - el.videoWidth * s) / 2, oy = (v.height - el.videoHeight * s) / 2;
    const nx = (x: number) => Math.min(1, Math.max(0, (x - v.left - ox) / s / el.videoWidth));
    const ny = (y: number) => Math.min(1, Math.max(0, (y - v.top - oy) / s / el.videoHeight));
    return [{ x: nx(g.left), y: ny(g.top) }, { x: nx(g.right), y: ny(g.top) },
      { x: nx(g.right), y: ny(g.bottom) }, { x: nx(g.left), y: ny(g.bottom) }];
  }

  async function shoot() {
    const el = video.current;
    if (!el?.videoWidth) return;
    haptic();
    setFlash(true);
    window.setTimeout(() => setFlash(false), 120);
    const quad = guideQuad(el);
    const canvas = createCanvas(el.videoWidth, el.videoHeight);
    context(canvas).drawImage(el, 0, 0);
    const kind = frame === 'id' ? 'id' : 'page';
    const blob = await toBlob(canvas, 0.95);
    release(canvas);
    setShots((s) => [...s, URL.createObjectURL(blob)]);
    // Process one at a time, in capture order.
    queue.current = queue.current
      .then(() => addCapture(blob, quad, kind))
      .catch(() => useUiStore.getState().toast(t('render_failed'), 'error'));
  }

  async function done() {
    setSaving(true);
    stop();
    await queue.current;
    if (shots.length) useUiStore.getState().toast(t('added', { n: shots.length }));
    onClose();
  }

  const label = frame === 'id'
    ? (shots.length === 0 ? t('snap_front') : shots.length === 1 ? t('snap_back') : t('snap_page', { n: shots.length + 1 }))
    : t('snap_page', { n: shots.length + 1 });
  const deniedHelp: Key = isIOS() ? 'cam_denied_ios' : isAndroid() ? 'cam_denied_android' : 'cam_denied_other';

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={t('open_camera')}>
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
        <Button variant="ghost" className="!text-white" onClick={done} aria-label={t('close')}><X /></Button>
        <div className="flex rounded-xl bg-white/10 p-1">
          {(['a4', 'id'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={frame === f} onClick={() => setFrame(f)}
              className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${frame === f ? 'bg-white text-black' : ''}`}>
              {t(f === 'a4' ? 'frame_doc' : 'frame_id')}
            </button>
          ))}
        </div>
        <Button variant="ghost" className="!text-white" disabled={torch === null} onClick={toggleTorch} aria-label={t('torch')} aria-pressed={!!torch}>
          {torch ? <Flashlight className="text-amber-300" /> : <FlashlightOff />}
        </Button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} playsInline muted autoPlay onLoadedMetadata={() => setReady(true)}
          className="h-full w-full object-cover" />
        {ready && !error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden p-5">
            <div ref={guide} style={{ aspectRatio: RATIO[frame] }}
              className={`relative rounded-xl shadow-[0_0_0_2000px_rgba(0,0,0,0.5)] ${frame === 'id' ? 'w-full max-w-md' : 'h-full max-w-full'}`}>
              {['left-0 top-0 border-l-4 border-t-4 rounded-tl-xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-xl',
                'right-0 bottom-0 border-r-4 border-b-4 rounded-br-xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-xl']
                .map((c) => <span key={c} className={`absolute h-8 w-8 border-brand-400 ${c}`} />)}
              <span className="absolute inset-x-0 top-2 text-center text-xs font-medium drop-shadow">{label} · {t('align_hint')}</span>
            </div>
          </div>
        )}
        {!ready && !error && <p className="absolute inset-0 flex items-center justify-center text-sm">{t('starting_camera')}</p>}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-slate-950 p-8 text-center">
            <CameraOff size={44} className="text-slate-400" />
            <h2 className="text-lg font-bold">{t(error === 'denied' ? 'cam_denied' : `cam_${error}` as Key)}</h2>
            {error === 'denied' && <p className="max-w-sm text-sm leading-relaxed text-slate-300">{t(deniedHelp)}</p>}
            <Button variant="primary" onClick={() => { stop(); onClose(); onGallery(); }}><Images size={18} />{t('gallery')}</Button>
            <Button className="!bg-white/10 !text-white !ring-white/20" onClick={() => setAttempt((n) => n + 1)}><RefreshCw size={18} />{t('retry')}</Button>
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white/80" />}
      </div>

      <div className="grid grid-cols-3 items-center px-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-4">
        <div className="flex items-center gap-2">
          {shots.length > 0 && <img src={shots[shots.length - 1]} alt="" className="h-14 w-14 rounded-lg object-cover ring-2 ring-white" />}
          <span className="text-xs" role="status">{shots.length > 0 && t('captured', { n: shots.length })}</span>
        </div>
        <button type="button" onClick={shoot} disabled={!ready || !!error || saving} aria-label={t('shutter')}
          className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-4 border-white disabled:opacity-30 active:scale-95">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black"><Camera /></span>
        </button>
        <Button variant="primary" className="justify-self-end" disabled={!shots.length || saving} onClick={done}>
          <Check size={18} />{t('done')}
        </Button>
      </div>
    </div>
  );
}
