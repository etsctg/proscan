import en from './locales/en.json';
import bn from './locales/bn.json';
import { useScannerStore } from './store/useScannerStore';

export type Key = keyof typeof en;
const tables: Record<'en' | 'bn', Record<Key, string>> = { en, bn };

export function translate(lang: 'en' | 'bn', key: Key, vars: Record<string, string | number> = {}) {
  return (tables[lang][key] ?? en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

export function useT() {
  const lang = useScannerStore((s) => s.lang);
  return (key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars);
}
