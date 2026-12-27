import { Component, type ReactNode } from 'react';
import { translate } from '../i18n';
import { useScannerStore } from '../store/useScannerStore';
import { Button } from './ui';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    const lang = useScannerStore.getState().lang;
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-xl font-bold">{translate(lang, 'error_title')}</h1>
        <p className="text-slate-500">{translate(lang, 'error_body')}</p>
        <Button variant="primary" onClick={() => location.reload()}>{translate(lang, 'reload')}</Button>
      </div>
    );
  }
}
