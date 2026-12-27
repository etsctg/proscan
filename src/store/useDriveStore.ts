import { create } from 'zustand';
import { translate, type Key } from '../i18n';
import { createDemoProvider, createGoogleProvider, DriveAuthError, type DriveFile } from '../utils/googleDrive';
import { useScannerStore } from './useScannerStore';
import { useUiStore } from './useUiStore';

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const provider = clientId ? createGoogleProvider(clientId) : createDemoProvider();

interface DriveState {
  demo: boolean;
  connected: boolean;
  files: DriveFile[];
  loading: boolean;
  uploading: number | null;
  uploadName: string;
}

export const useDrive = create<DriveState>(() => ({
  demo: provider.demo, connected: false, files: [], loading: false, uploading: null, uploadName: '',
}));

const t = (key: Key, vars?: Record<string, string>) => translate(useScannerStore.getState().lang, key, vars);
const toast = (key: Key, kind: 'success' | 'error' | 'info' = 'success', vars?: Record<string, string>) =>
  useUiStore.getState().toast(t(key, vars), kind);
const offline = () => {
  if (provider.demo || navigator.onLine) return false;
  toast('offline', 'error');
  return true;
};
const failed = (key: Key, e: unknown) => {
  if (e instanceof DriveAuthError) useDrive.setState({ connected: false });
  toast(key, 'error', { reason: (e as Error).message });
};

export const drive = {
  prepare: () => provider.prepare().catch(() => {}),

  async connect() {
    if (offline()) return false;
    try {
      await provider.connect();
      useDrive.setState({ connected: true });
      toast('connected');
      void drive.refresh();
      return true;
    } catch (e) {
      failed('connect_failed', e);
      return false;
    }
  },

  async disconnect() {
    await provider.disconnect();
    useDrive.setState({ connected: false, files: [] });
    toast('disconnected', 'info');
  },

  async refresh() {
    if (!provider.isConnected()) return useDrive.setState({ connected: false });
    useDrive.setState({ loading: true });
    try {
      useDrive.setState({ files: await provider.list() });
    } catch (e) {
      failed('connect_failed', e);
    } finally {
      useDrive.setState({ loading: false });
    }
  },

  /** First tap connects (needs its own user gesture for the popup); then uploads. */
  async save(name: string, blob: Blob) {
    if (!provider.isConnected()) {
      useDrive.setState({ connected: false });
      await drive.connect();
      return;
    }
    if (offline()) return;
    useDrive.setState({ uploading: 0, uploadName: name });
    try {
      const file = await provider.upload(name, blob, (uploading) => useDrive.setState({ uploading }));
      useDrive.setState((s) => ({ files: [file, ...s.files] }));
      toast(provider.demo ? 'uploaded_demo' : 'uploaded', provider.demo ? 'info' : 'success');
    } catch (e) {
      failed('upload_failed', e);
    } finally {
      useDrive.setState({ uploading: null });
    }
  },
};
