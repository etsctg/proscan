export type CameraError = 'denied' | 'notfound' | 'busy' | 'insecure' | 'unsupported' | 'unknown';

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = () => /android/i.test(navigator.userAgent);
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function classifyCameraError(e: unknown): CameraError {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'notfound';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'unknown';
}

export async function requestCamera(): Promise<{ stream: MediaStream } | { error: CameraError }> {
  if (!window.isSecureContext) return { error: 'insecure' };
  if (!navigator.mediaDevices?.getUserMedia) return { error: 'unsupported' };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
    return { stream };
  } catch (e) {
    return { error: classifyCameraError(e) };
  }
}
