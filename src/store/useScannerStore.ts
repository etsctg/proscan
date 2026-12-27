import { create } from 'zustand';
import { openDB } from 'idb';
import type { DocItem, DocKind, OutputSettings, Quad } from '../types';

export type Step = 'scan' | 'enhance' | 'export';
export type Lang = 'en' | 'bn';
export type Theme = 'system' | 'light' | 'dark';

export interface NewDoc { blob: Blob; width: number; height: number; quad: Quad; kind: DocKind; name: string }

interface State {
  ready: boolean;
  storageOk: boolean;
  docs: DocItem[];
  selectedId: string | null;
  step: Step;
  output: OutputSettings;
  lang: Lang;
  theme: Theme;
  hydrate(): Promise<void>;
  addDoc(d: NewDoc): Promise<string>;
  updateDoc(id: string, patch: Partial<DocItem>): void;
  applyToAll(patch: Partial<DocItem>): void;
  removeDoc(id: string): void;
  clearAll(): void;
  moveDoc(id: string, toIndex: number): void;
  select(id: string): void;
  setStep(s: Step): void;
  setOutput(patch: Partial<OutputSettings>): void;
  setLang(l: Lang): void;
  setTheme(t: Theme): void;
}

const blobs = new Map<string, Blob>(); // in-memory copy, also the fallback when IndexedDB is blocked
const db = () => openDB('proscan', 1, {
  upgrade(d) { d.createObjectStore('blobs'); d.createObjectStore('state'); },
});

export async function getBlob(id: string): Promise<Blob> {
  const cached = blobs.get(id);
  if (cached) return cached;
  const stored = await (await db()).get('blobs', id);
  if (!stored) throw new Error('Image data is missing');
  // Stored as ArrayBuffer: Safari has had bugs persisting Blob objects.
  const blob = new Blob([stored as ArrayBuffer], { type: 'image/jpeg' });
  blobs.set(id, blob);
  return blob;
}

const readPref = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch { return fallback; }
};
const writePref = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* private mode */ } };

export const DEFAULT_OUTPUT: OutputSettings = {
  pageSize: 'a4', custom: { w: 210, h: 297 }, preset: 'fit', dpi: 300, target: 'best', filename: 'ProScan',
};

export const useScannerStore = create<State>((set, get) => ({
  ready: false,
  storageOk: true,
  docs: [],
  selectedId: null,
  step: 'scan',
  output: DEFAULT_OUTPUT,
  lang: readPref('proscan.lang', ['en', 'bn'] as const, navigator.language?.startsWith('bn') ? 'bn' : 'en'),
  theme: readPref('proscan.theme', ['system', 'light', 'dark'] as const, 'system'),

  async hydrate() {
    try {
      const saved = await (await db()).get('state', 'main') as Pick<State, 'docs' | 'output'> | undefined;
      if (saved) {
        set({ docs: saved.docs, output: { ...DEFAULT_OUTPUT, ...saved.output }, selectedId: saved.docs[0]?.id ?? null });
      }
      void navigator.storage?.persist?.();
    } catch {
      set({ storageOk: false });
    }
    set({ ready: true });
  },

  async addDoc({ blob, ...d }) {
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    blobs.set(id, blob);
    try {
      await (await db()).put('blobs', await blob.arrayBuffer(), id);
    } catch {
      set({ storageOk: false });
    }
    const doc: DocItem = {
      ...d, id, rotation: 0, layoutRotation: 0, offset: { x: 0, y: 0 },
      filter: 'auto', brightness: 0, contrast: 0, darkness: 50,
    };
    const first = get().docs.length === 0;
    set((s) => ({
      docs: [...s.docs, doc],
      selectedId: s.selectedId ?? id,
      // Two-sided ID scans default to the real-size card layout.
      output: first && doc.kind === 'id' ? { ...s.output, preset: 'id' } : first ? { ...s.output, preset: 'one' } : s.output,
    }));
    return id;
  },

  updateDoc: (id, patch) => set((s) => ({ docs: s.docs.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
  applyToAll: (patch) => set((s) => ({ docs: s.docs.map((d) => ({ ...d, ...patch })) })),

  removeDoc(id) {
    blobs.delete(id);
    void db().then((d) => d.delete('blobs', id)).catch(() => {});
    set((s) => {
      const docs = s.docs.filter((d) => d.id !== id);
      return {
        docs,
        selectedId: s.selectedId === id ? docs[0]?.id ?? null : s.selectedId,
        step: docs.length ? s.step : 'scan',
      };
    });
  },

  clearAll() {
    blobs.clear();
    void db().then((d) => d.clear('blobs')).catch(() => {});
    set({ docs: [], selectedId: null, step: 'scan' });
  },

  moveDoc(id, toIndex) {
    set((s) => {
      const from = s.docs.findIndex((d) => d.id === id);
      const to = Math.max(0, Math.min(s.docs.length - 1, toIndex));
      if (from < 0 || from === to) return s;
      const docs = [...s.docs];
      docs.splice(to, 0, ...docs.splice(from, 1));
      return { docs };
    });
  },

  select: (selectedId) => set({ selectedId }),
  setStep: (step) => set({ step }),
  setOutput: (patch) => set((s) => ({ output: { ...s.output, ...patch } })),
  setLang: (lang) => { writePref('proscan.lang', lang); set({ lang }); },
  setTheme: (theme) => { writePref('proscan.theme', theme); set({ theme }); },
}));

// Persist document metadata and output settings (debounced, plus on page hide).
let timer: number | undefined;
const persist = () => {
  window.clearTimeout(timer);
  timer = undefined;
  const { docs, output, ready } = useScannerStore.getState();
  if (ready) void db().then((d) => d.put('state', { docs, output }, 'main')).catch(() => {});
};
useScannerStore.subscribe((s, prev) => {
  if (s.docs === prev.docs && s.output === prev.output) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(persist, 250);
});
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => timer !== undefined && persist());
