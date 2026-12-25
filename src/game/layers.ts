// Screens that lie over the main menu: a game, the gun, the armory, the record.
// Each one is a step in the browser's history, so Back closes the top one instead of leaving the page.
export type Sheet = 'armory' | 'career';

const layers: (() => void)[] = [];
let silent = 0; // steps back that the game takes itself

/** `onBack` runs when the player goes back; the layer is gone by then. */
export function openLayer(onBack: () => void): void {
  layers.push(onBack);
  history.pushState({ layer: layers.length }, '');
}
/** Something else took the place of the top layer. */
export function swapLayer(onBack: () => void): void {
  if (layers.length) layers[layers.length - 1] = onBack;
  else openLayer(onBack);
}
/** The game has closed its top layer itself. */
export function closeLayer(): void {
  if (!layers.pop()) return;
  silent++;
  history.back();
}

const sheet = (s: Sheet) => document.getElementById(`tab-${s}`)!;
let open: Sheet | null = null;
let from: HTMLElement | null = null;

function hide(): void {
  if (!open) return;
  sheet(open).hidden = true;
  document.getElementById('t-root')!.inert = false;
  open = null;
  from?.focus({ preventScroll: true });
}
export const sheetOpen = (): Sheet | null => open;
export function openSheet(s: Sheet): void {
  if (open) return;
  from = document.activeElement as HTMLElement | null;
  open = s;
  const el = sheet(s);
  el.hidden = false;
  el.scrollTop = 0;
  document.getElementById('t-root')!.inert = true;
  openLayer(hide);
  dispatchEvent(new CustomEvent('sheet:open', { detail: s }));
  el.querySelector<HTMLElement>('[data-close]')?.focus();
}
export function closeSheet(): void {
  if (!open) return;
  hide();
  closeLayer();
}

export function initLayers(): void {
  addEventListener('popstate', () => {
    if (silent) silent--;
    else layers.pop()?.();
  });
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-close]')) closeSheet();
  });
  // before the enlarged drawing's own Escape, which would otherwise be closed already when this looks
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !open || document.querySelector('dialog[open], #zoom-ov:not(.hidden)')) return;
      const t = e.target as HTMLElement;
      if (t.closest?.('.car-rename')) return; // cancels the new name
      e.stopPropagation();
      closeSheet();
    },
    true,
  );
}
