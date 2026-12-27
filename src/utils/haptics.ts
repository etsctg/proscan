/** Android vibrates; iOS Safari has no Vibration API, so this is a no-op there. */
export const haptic = (ms = 15) => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };
