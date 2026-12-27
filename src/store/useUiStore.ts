import { create } from 'zustand';

export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string }

interface Ui {
  toasts: Toast[];
  busy: string | null;
  camera: boolean;
  settings: boolean;
  drive: boolean;
  password: { wrong: boolean; resolve: (pw: string | null) => void } | null;
  toast(text: string, kind?: Toast['kind']): void;
  set(patch: Partial<Omit<Ui, 'set' | 'toast'>>): void;
}

let nextId = 0;
export const useUiStore = create<Ui>((set) => ({
  toasts: [], busy: null, camera: false, settings: false, drive: false, password: null,
  toast(text, kind = 'success') {
    const id = ++nextId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, kind, text }] }));
    window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 5000 : 2500);
  },
  set: (patch) => set(patch),
}));
