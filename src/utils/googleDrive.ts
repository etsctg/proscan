/**
 * Google Drive integration: Google Identity Services token flow + Drive API v3 with the
 * least-privilege drive.file scope (the app only sees files it created).
 * Without VITE_GOOGLE_CLIENT_ID a clearly labelled demo provider is used instead.
 */
export const FOLDER_NAME = 'ProScan Documents';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveFile { id: string; name: string; size: number; createdTime: string; link?: string }

export interface DriveProvider {
  demo: boolean;
  isConnected(): boolean;
  prepare(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  upload(name: string, blob: Blob, onProgress: (fraction: number) => void): Promise<DriveFile>;
  list(): Promise<DriveFile[]>;
}

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; scope?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
declare global {
  interface Window {
    google?: { accounts: { oauth2: {
      initTokenClient(c: {
        client_id: string; scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string }) => void;
      }): TokenClient;
      revoke(token: string, done: () => void): void;
      hasGrantedAllScopes(r: TokenResponse, scope: string): boolean;
    } } };
  }
}

export class DriveAuthError extends Error {}

let script: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  script ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => { script = null; el.remove(); reject(new Error('Could not load Google sign-in (offline?)')); };
    document.head.appendChild(el);
  });
  return script;
}

export function multipartSafeName(name: string) {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 120) || 'scan';
}

export function createGoogleProvider(clientId: string): DriveProvider {
  // The token is kept in memory only: never written to storage.
  let token: { value: string; expires: number } | null = null;
  let folderId: string | null = null;

  const connected = () => !!token && token.expires > Date.now();
  const bearer = () => {
    if (!connected()) throw new DriveAuthError('Session expired. Connect Google Drive again.');
    return `Bearer ${token!.value}`;
  };

  async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: bearer() } });
    if (res.status === 401) { token = null; throw new DriveAuthError('Session expired. Connect Google Drive again.'); }
    if (!res.ok) throw new Error(`Drive error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json() as Promise<T>;
  }

  async function ensureFolder(): Promise<string> {
    if (folderId) return folderId;
    const q = `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const found = await api<{ files: { id: string }[] }>(`${API}/files?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`);
    folderId = found.files[0]?.id ?? (await api<{ id: string }>(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    })).id;
    return folderId;
  }

  const toFile = (f: { id: string; name: string; size?: string; createdTime: string; webViewLink?: string }): DriveFile =>
    ({ id: f.id, name: f.name, size: Number(f.size ?? 0), createdTime: f.createdTime, link: f.webViewLink });

  return {
    demo: false,
    isConnected: connected,
    prepare: loadGis,
    async connect() {
      // Load the script beforehand (prepare) so the popup opens directly from the tap.
      if (!window.google?.accounts) await loadGis();
      await new Promise<void>((resolve, reject) => {
        const client = window.google!.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: (r) => {
            if (!r.access_token) return reject(new Error(r.error ?? 'Sign-in failed'));
            if (!window.google!.accounts.oauth2.hasGrantedAllScopes(r, SCOPE))
              return reject(new Error('Drive file permission was not granted'));
            token = { value: r.access_token, expires: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 };
            folderId = null;
            resolve();
          },
          error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Sign-in cancelled' : 'Popup was blocked')),
        });
        client.requestAccessToken();
      });
    },
    async disconnect() {
      const value = token?.value;
      token = null;
      folderId = null;
      if (value) await new Promise<void>((done) => window.google?.accounts.oauth2.revoke(value, done));
    },
    async upload(name, blob, onProgress) {
      const parent = await ensureFolder();
      // Resumable upload: one request to open a session, one to send the bytes.
      const init = await fetch(`${UPLOAD}?uploadType=resumable&fields=id,name,size,createdTime,webViewLink`, {
        method: 'POST',
        headers: {
          Authorization: bearer(),
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': blob.type,
          'X-Upload-Content-Length': String(blob.size),
        },
        body: JSON.stringify({ name: multipartSafeName(name), parents: [parent] }),
      });
      if (init.status === 401) { token = null; throw new DriveAuthError('Session expired. Connect Google Drive again.'); }
      const location = init.headers.get('Location');
      if (!init.ok || !location) { folderId = null; throw new Error(`Upload could not start (${init.status})`); }
      return new Promise<DriveFile>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', location);
        xhr.setRequestHeader('Content-Type', blob.type);
        xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve(toFile(JSON.parse(xhr.responseText)))
            : reject(new Error(`Upload failed (${xhr.status})`));
        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.send(blob);
      });
    },
    async list() {
      const parent = await ensureFolder();
      const q = encodeURIComponent(`'${parent}' in parents and trashed=false`);
      const out = await api<{ files: Parameters<typeof toFile>[0][] }>(
        `${API}/files?q=${q}&orderBy=createdTime desc&pageSize=50&fields=files(id,name,size,createdTime,webViewLink)`);
      return out.files.map(toFile);
    },
  };
}

export function createDemoProvider(): DriveProvider {
  const KEY = 'proscan.demoDrive';
  let connected = false;
  const read = (): DriveFile[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
  return {
    demo: true,
    isConnected: () => connected,
    prepare: async () => {},
    async connect() { connected = true; },
    async disconnect() { connected = false; try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
    async upload(name, blob, onProgress) {
      if (!connected) throw new DriveAuthError('Connect Google Drive first.');
      for (let i = 1; i <= 8; i++) { await new Promise((r) => setTimeout(r, 90)); onProgress(i / 8); }
      const file = { id: `demo-${Date.now()}`, name: multipartSafeName(name), size: blob.size, createdTime: new Date().toISOString() };
      try { localStorage.setItem(KEY, JSON.stringify([file, ...read()].slice(0, 30))); } catch { /* private mode */ }
      return file;
    },
    async list() { return connected ? read() : []; },
  };
}
