// Per-browser display preferences. Wrapped in try/catch: storage can be unavailable (private mode).
export type ReadingMode = 'light' | 'paper' | 'night';
const KEY = 'mahek-lab.mode';

export function getMode(): ReadingMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'paper' || v === 'night') return v;
  } catch { /* storage unavailable */ }
  return 'light';
}

export function setMode(mode: ReadingMode): void {
  document.documentElement.dataset.theme = mode;
  try { localStorage.setItem(KEY, mode); } catch { /* storage unavailable */ }
}
