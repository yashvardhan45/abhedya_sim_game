// Small versioned wrapper around localStorage.
// Every value is stored as { v, data }; a version mismatch or broken JSON falls back to the default,
// so changing a save format never crashes the game. Private browsing (no storage) also falls back.

const PREFIX = 'scg:';

interface Envelope<T> {
  v: number;
  data: T;
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function load<T>(key: string, version: number, fallback: T): T {
  const s = store();
  if (!s) return fallback;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return fallback;
    const env = JSON.parse(raw) as Envelope<T>;
    return env && env.v === version ? env.data : fallback;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, version: number, data: T): boolean {
  const s = store();
  if (!s) return false;
  try {
    s.setItem(PREFIX + key, JSON.stringify({ v: version, data } satisfies Envelope<T>));
    return true;
  } catch {
    return false; // quota exceeded or storage disabled
  }
}

export function remove(key: string): void {
  store()?.removeItem(PREFIX + key);
}
