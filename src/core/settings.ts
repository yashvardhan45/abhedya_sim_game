// Remembers the Salvo Sim setup (asset, pattern, sliders, speed…) between visits.
import { load, save } from './storage';

const KEY = 'sim-settings';
const VERSION = 1;

// The asset goes first: changing it re-applies the shield preset, which the saved sliders then override.
export const SETTING_IDS = [
  'sim-asset',
  'sim-posture',
  'sim-size',
  'sim-acc',
  'sim-doc',
  'sim-pri',
  'sim-aew',
  'sim-speed',
  'sim-bmd',
  'sim-sam',
  'sim-cuas',
] as const;

export type SimSettings = Partial<Record<(typeof SETTING_IDS)[number], string | boolean>> & {
  /** Gunner mode's setup, kept with its battles so they can be played again */
  'gun-time'?: string;
  'gun-weather'?: string;
  'gun-day'?: string;
};

type Control = HTMLInputElement | HTMLSelectElement;

function control(id: string): Control | null {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el : null;
}

export function readSettings(): SimSettings {
  const out: SimSettings = {};
  for (const id of SETTING_IDS) {
    const el = control(id);
    if (!el) continue;
    out[id] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}

/** Applies saved values, skipping any that no longer fit the controls (an option was renamed, a range changed). */
export function applySettings(saved: SimSettings): void {
  for (const id of SETTING_IDS) {
    const el = control(id);
    const v = saved[id];
    if (!el || v === undefined) continue;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (typeof v !== 'boolean' || el.checked === v) continue;
      el.checked = v;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      continue;
    }
    if (typeof v !== 'string' || el.value === v) continue;
    if (el instanceof HTMLSelectElement && ![...el.options].some((o) => o.value === v)) continue;
    if (el instanceof HTMLInputElement && el.type === 'range') {
      const n = Number(v);
      if (!Number.isFinite(n) || n < Number(el.min) || n > Number(el.max)) continue;
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      el.value = v;
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/** Saves the current setup now (e.g. before a pop-out window reads it). */
export const persistSettings = () => save(KEY, VERSION, readSettings());

export function initSettings(): void {
  applySettings(load<SimSettings>(KEY, VERSION, {}));
  const persist = persistSettings;
  // Listeners on document run after each control's own handler, so presets applied by the sim are captured.
  document.addEventListener('change', (e) => {
    if (e.target instanceof Element && (SETTING_IDS as readonly string[]).includes(e.target.id)) persist();
  });
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('#sim-preset')) persist();
  });
}
