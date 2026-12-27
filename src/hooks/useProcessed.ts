import { useEffect, useState } from 'react';
import { getBlob } from '../store/useScannerStore';
import type { DocItem } from '../types';
import { release, toBlob } from '../utils/canvas';
import { renderDocument } from '../utils/processor';

const cache = new Map<string, string>(); // settings key -> object URL (small LRU)

export const renderKey = (d: DocItem) =>
  JSON.stringify([d.id, d.quad, d.rotation, d.kind, d.filter, d.brightness, d.contrast, d.darkness]);

/** Object URL of the processed document, recomputed (debounced) when its settings change. */
export function useProcessed(doc: DocItem | undefined, maxSide: number, original = false) {
  const key = doc ? `${maxSide}:${original}:${renderKey(doc)}` : '';
  const [state, setState] = useState<{ url?: string; loading: boolean; error: boolean }>({ loading: true, error: false });

  useEffect(() => {
    if (!doc) return;
    const hit = cache.get(key);
    if (hit) { setState({ url: hit, loading: false, error: false }); return; }
    let cancelled = false;
    setState((s) => ({ url: s.url, loading: true, error: false }));
    const timer = window.setTimeout(async () => {
      try {
        const canvas = await renderDocument(doc, await getBlob(doc.id), maxSide, { original });
        const url = URL.createObjectURL(await toBlob(canvas, 0.9));
        release(canvas);
        cache.set(key, url);
        if (cache.size > 80) {
          const [oldKey, oldUrl] = cache.entries().next().value!;
          cache.delete(oldKey);
          URL.revokeObjectURL(oldUrl);
        }
        if (!cancelled) setState({ url, loading: false, error: false });
      } catch (e) {
        console.error(e);
        if (!cancelled) setState({ loading: false, error: true });
      }
    }, 120);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
