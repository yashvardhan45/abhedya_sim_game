// Turns the sim's live events into game feel: kill feed lines, stage banners, screen flashes,
// shake and sound. Purely cosmetic: it only listens, never changes the battle.
import { COL, STAGES } from '../legacy/data';
import { play, ambient, type Sfx } from './audio';

export type FxEvent = Record<string, unknown> & {
  t?: number | string;
  w?: string;
  row?: string;
  kind?: string;
  id?: string;
  label?: string;
  alt?: number;
  decoy?: boolean;
  big?: boolean;
  cl?: boolean;
  at?: string;
  i?: number;
  mode?: string;
  tier?: number;
  name?: string;
  site?: string;
  eff?: boolean;
  kill?: boolean;
  what?: string;
  state?: string;
  blind?: boolean;
  paused?: boolean;
  surge?: number;
  x?: number;
  tx?: number;
  k?: string;
};

const TC: Record<string, string> = { 1: COL.cr, 2: COL.cy, 3: COL.ye, 4: COL.gr, 5: COL.pu, C: COL.cy };
const FEED_MAX = 6;
const FEED_LIFE = 4600;

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const tierTag = (t: unknown) => (t === 'C' ? 'CAP' : `T${t}`);
const km = (a?: number) => (a == null ? '' : a < 1 ? ` · ${Math.round(a * 1000)} m` : ` · ${Math.round(a)} km`);

export interface Feedback {
  handle(k: string, d: FxEvent): void;
  banner(title: string, sub: string, color: string): void;
  clear(): void;
}

export function createFeedback(
  stage: HTMLElement,
  feed: HTMLElement,
  bannerEl: HTMLElement,
  flashEl: HTMLElement,
): Feedback {
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // drone kills arrive in floods: merge them into one line that counts up
  let swarm: { el: HTMLElement; down: number; jam: number; decoy: number; until: number } | null = null;

  function line(html: string, color: string, cls = ''): HTMLElement {
    const el = document.createElement('div');
    el.className = `bt-feed-item ${cls}`;
    el.style.setProperty('--c', color);
    el.innerHTML = html;
    feed.prepend(el);
    while (feed.children.length > FEED_MAX) feed.lastElementChild!.remove();
    // a line can be kept alive (the swarm counter): it then reschedules its own removal
    const drop = () => {
      const left = Number(el.dataset.until ?? 0) - performance.now();
      if (left > 0) setTimeout(drop, left);
      else el.remove();
    };
    setTimeout(drop, FEED_LIFE + 600);
    return el;
  }

  function swarmLine(kind: 'down' | 'jam' | 'decoy'): void {
    const now = performance.now();
    if (!swarm || now > swarm.until || !swarm.el.isConnected) {
      swarm = { el: line('', COL.pu), down: 0, jam: 0, decoy: 0, until: 0 };
    }
    swarm[kind]++;
    swarm.until = now + 1100;
    const parts = [
      swarm.down && `✔ ${swarm.down} drone${swarm.down > 1 ? 's' : ''} down`,
      swarm.jam && `⚡ ${swarm.jam} jammed`,
      swarm.decoy && `<i>◌ ${swarm.decoy} round${swarm.decoy > 1 ? 's' : ''} on decoys</i>`,
    ].filter(Boolean);
    swarm.el.innerHTML = parts.join(' · ');
    // keep the counting line alive while the swarm keeps dying: restart only its fade-out
    swarm.el.dataset.until = String(now + FEED_LIFE + 600);
    swarm.el.style.animation = 'none';
    void swarm.el.offsetWidth;
    swarm.el.style.animation = 'btFeedOut .5s ease-in 4.1s forwards';
  }

  // Never strobe: at most one new flash every 0.4 s (a stronger one may take over a running one),
  // and a running shake restarts only for a harder hit. A single hit looks exactly as before.
  const RANK = { big: 1, tgt: 2, warn: 3, leak: 4 } as const;
  let flashAt = -1e9,
    flashKind: keyof typeof RANK = 'big',
    shakeAt = -1e9,
    shakePx = 0;

  function flash(kind: keyof typeof RANK): void {
    const now = performance.now();
    if (now - flashAt < 400) {
      if (RANK[kind] > RANK[flashKind]) {
        flashKind = kind;
        flashEl.className = `bt-flash ${kind}`;
      }
      return;
    }
    flashAt = now;
    flashKind = kind;
    flashEl.className = 'bt-flash';
    void flashEl.offsetWidth;
    flashEl.className = `bt-flash ${kind}`;
  }

  function shake(px: number): void {
    if (reduce()) return;
    const now = performance.now();
    if (now - shakeAt < 300 && px <= shakePx) return;
    shakeAt = now;
    shakePx = px;
    stage.style.setProperty('--s', `${px}px`);
    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');
  }

  function banner(title: string, sub: string, color: string): void {
    bannerEl.style.setProperty('--c', color);
    bannerEl.innerHTML = `${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    bannerEl.classList.remove('show');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
  }

  function handle(k: string, d: FxEvent): void {
    const tc = TC[String(d.t)] ?? '#e2e8f0';
    switch (k) {
      case 'start':
        play('alarm');
        ambient(true);
        if (d.mode === 'drill') banner(`TIER ${d.tier} DRILL`, 'only this tier fires', TC[String(d.tier)] ?? COL.cy);
        else banner('INCOMING SALVO', 'defend · back-plot · strike · recon', COL.cr);
        break;
      case 'stage': {
        const i = d.i ?? 0,
          s = STAGES[i];
        if (s && i > 0) {
          play('stage', { k: String(i) });
          banner(`STAGE ${i + 1} · ${s.k}`, s.d, s.c);
        }
        break;
      }
      case 'launch': {
        const sfx: Sfx =
          d.t === 'C'
            ? 'aam'
            : d.t === 1
              ? 'launchBig'
              : d.kind === 'gun'
                ? 'gun'
                : d.kind === 'beam'
                  ? 'beam'
                  : d.kind === 'idrone'
                    ? 'idrone'
                    : 'launch';
        play(sfx, { x: d.x, tx: d.tx });
        break;
      }
      case 'kill': {
        const at = { x: d.x, alt: d.alt };
        if (d.decoy) {
          play('killDecoy', at);
          swarmLine('decoy');
          break;
        }
        if (d.row === 'dr') {
          play('killDrone', at);
          swarmLine('down');
          break;
        }
        const big = d.row === 'bm' || d.row === 'ac';
        play(big ? 'killBig' : 'kill', at);
        if (big) flash('big');
        line(
          `<b style="color:${tc}">${tierTag(d.t)}</b> ✔ ${esc(d.label)} ${esc(d.id)}${d.row === 'bm' ? km(d.alt) : ''} <i>${esc(d.w)}</i>`,
          tc,
          big ? 'big' : '',
        );
        break;
      }
      case 'miss':
        play('miss', { x: d.x, alt: d.alt });
        if (d.row === 'bm' || d.row === 'ac')
          line(`<b style="color:${tc}">${tierTag(d.t)}</b> ✘ missed ${esc(d.label)} ${esc(d.id)}`, '#FDA4AF', 'dim');
        break;
      case 'ew':
        play('ew', { x: d.x, k: d.surge ? 'surge' : undefined });
        if (d.kind === 'dr' || d.kind === 'jdr' || d.kind === 'fpv' || d.kind === 'decoy') swarmLine('jam');
        break;
      case 'leak':
        play(d.big ? 'leakBig' : 'leak', { x: d.x, k: d.cl ? 'cl' : undefined, vol: d.row === 'dr' ? 0.75 : 1 });
        flash('leak');
        shake(d.big ? 9 : d.row === 'dr' ? 3 : 5);
        line(`✖ LEAKER ${esc(d.label)} ${esc(d.id)} → ${esc(d.at)}${d.cl ? ' · cluster' : ''}`, COL.cr, 'bad big');
        break;
      case 'open':
        play('thud', { x: d.x });
        break;
      case 'armLost':
        line(`◉ ${esc(d.id)} lost its radar target: going dark paid off`, COL.gr);
        break;
      case 'empty':
        play('empty');
        flash('warn');
        line(`⚠ ${esc(d.w)} — MAGAZINE EMPTY`, COL.or, 'big');
        break;
      case 'battery':
        play('damage');
        shake(4);
        line(
          d.t === 'pinaka'
            ? '⚠ Pinaka battery hit'
            : `⚠ TIER ${d.t} SITE HIT — ${d.blind ? 'nearly blind' : 'kill odds halved'}`,
          COL.or,
          'bad',
        );
        break;
      case 'damage':
        play('damage');
        if (d.what === 'runway') {
          flash('leak');
          banner('RUNWAY CLOSED', 'no fighter can take off', COL.cr);
        }
        line(
          d.what === 'jet'
            ? '✖ Jet destroyed on the ground'
            : d.what === 'crater'
              ? '✖ Runway cratered'
              : d.what === 'runway'
                ? '✖ RUNWAY CLOSED'
                : '✖ Critical city site hit',
          COL.cr,
          'bad',
        );
        break;
      case 'act':
        play('act', { k: d.k });
        line(`▶ ${esc(d.name)}`, COL.cy, 'big');
        break;
      case 'strike':
        play('strike', { x: d.x });
        break;
      case 'blueLost':
        play('kill', { x: d.x, alt: 6, vol: 0.6 });
        break;
      case 'impact':
        if (d.kill) {
          play('target', { x: d.x });
          flash('tgt');
          line(`✔ TARGET ${d.state === 'sealed' ? 'SEALED' : 'DESTROYED'} — ${esc(d.site)}`, COL.gr, 'big');
        } else play('impact', { x: d.x, vol: d.eff ? 1 : 0.7 });
        break;
      case 'pause':
        play('pause', { k: d.paused ? undefined : 'resume' });
        ambient(!d.paused);
        break;
      case 'end':
        ambient(false);
        break;
    }
  }

  function clear(): void {
    feed.replaceChildren();
    swarm = null;
    bannerEl.classList.remove('show');
    flashEl.className = 'bt-flash';
    stage.classList.remove('shake');
    ambient(false);
  }

  return { handle, banner, clear };
}
