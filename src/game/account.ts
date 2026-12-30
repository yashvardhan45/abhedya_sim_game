// Who is playing: the chip on the main menu, the sign-in dialog, confirmations and short notices.
// Signing in is optional; without an account every battle is saved on this device as a guest.
import { clearGuest, guestRuns, onCareer, summary } from '../core/career';
import {
  cloudState,
  deleteAccount,
  onCloud,
  saveName,
  sendEmailLink,
  signInWithGoogle,
  signOut,
  verifyEmailCode,
  type CloudState,
} from '../core/cloud';
import { emblem } from './chart';
import { esc } from './html';
import { openSheet } from './layers';

const $ = (id: string) => document.getElementById(id);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

// Google's "G" mark, as its sign-in branding asks for on a "Continue with Google" button
const GOOGLE_G =
  '<svg viewBox="0 0 48 48" width="20" height="20"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

let dlg: HTMLDialogElement;
let conf: HTMLDialogElement;
let toastEl: HTMLElement;
let toastTimer = 0;
// sign-in dialog state, kept while it is open
let email = '';
let sent = false;
let busy = false;
let move = true;
let guestBefore = 0;
let lastError: string | null = null;
let prevUser: string | null = null;
// coming back from Google or an email link: say so once signed in
let returning = typeof location !== 'undefined' && /[?&]code=|access_token=/.test(location.href);

function show(d: HTMLDialogElement): void {
  if (typeof d.showModal === 'function') {
    if (!d.open) d.showModal();
  } else d.setAttribute('open', '');
}
function hide(d: HTMLDialogElement): void {
  if (typeof d.close === 'function' && d.open) d.close();
  else d.removeAttribute('open');
}
const isOpen = (d: HTMLDialogElement | undefined) => !!d && (d.open || d.hasAttribute('open'));

export const msgOf = (e: unknown) =>
  e && typeof e === 'object' && 'message' in e && typeof (e as Error).message === 'string' && (e as Error).message
    ? (e as Error).message
    : 'Something went wrong. Please try again.';

// ---------- notices ----------
export function toast(msg: string, kind: 'ok' | 'warn' = 'ok'): void {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.dataset.kind = kind;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), 5500);
}

// ---------- the sign-in dialog ----------
function signInHtml(c: CloudState): string {
  const n = guestRuns(),
    off = !c.configured || !c.ready || !c.online || busy ? 'disabled' : '';
  const note = c.preview
    ? '<p class="acct-note warn"><b>PREVIEW</b> Online accounts are not switched on in this build. Put a Supabase project in <code>.env.local</code> (see the README) and these buttons start working.</p>'
    : !c.configured
      ? '<p class="acct-note">Online accounts arrive in a later update. Your battles are saved on this device.</p>'
      : !c.ready
        ? '<p class="acct-note">Connecting to the sign-in service…</p>'
        : !c.online
          ? '<p class="acct-note warn">You are offline. Sign in when the connection is back; battles keep saving on this device.</p>'
          : '';
  const code = sent
    ? `<div class="acct-sent" role="status"><p>Link sent to <b>${esc(email)}</b>. Open it on this device to sign in. It can take a minute; check spam too.</p>
      <form class="acct-form" data-form="code"><label for="acct-code">IF THE EMAIL SHOWS A CODE, TYPE IT HERE</label>
      <div class="acct-row"><input id="acct-code" class="sel" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="123456" ${off}><button class="btn" type="submit" ${off}>VERIFY</button></div></form></div>`
    : '';
  return `<div class="acct-card cyber-panel">
    <div class="acct-head"><div><div class="acct-kicker">ONLINE CAREER</div><h2 id="acct-h" class="acct-h">SIGN IN</h2></div>
      <button type="button" class="btn acct-x" data-cmd="close" aria-label="Close">✕</button></div>
    <p class="acct-lead">Keep your rank and battle history on any device. No password: use Google, or a link sent to your email.</p>
    ${note}
    <button type="button" class="acct-google" data-cmd="google" ${off}><span class="acct-g" aria-hidden="true">${GOOGLE_G}</span>CONTINUE WITH GOOGLE</button>
    <div class="acct-or" aria-hidden="true"><span>or</span></div>
    <form class="acct-form" data-form="email"><label for="acct-email">EMAIL</label>
      <div class="acct-row"><input id="acct-email" class="sel" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" value="${esc(email)}" ${off}>
      <button class="btn" type="submit" ${off}>${sent ? 'SEND AGAIN' : 'EMAIL ME A LINK'}</button></div></form>
    ${code}
    ${n ? `<label class="acct-move"><input type="checkbox" id="acct-move" ${move ? 'checked' : ''} ${off}><span>Move my ${plural(n, 'guest battle')} on this device into the account</span></label>` : ''}
    <p class="acct-err" role="alert" hidden></p>
    <p class="acct-privacy">The game keeps your email (to sign you in), your display name and your battle results. No ads, no tracking. Delete your account and all of it any time from My Record.</p>
    <button type="button" class="acct-guest" data-cmd="close">KEEP PLAYING AS GUEST</button>
  </div>`;
}

function renderSignIn(focus?: string): void {
  dlg.innerHTML = signInHtml(cloudState());
  const f = focus ? dlg.querySelector<HTMLElement>(`#${focus}`) : null;
  (f && !f.hasAttribute('disabled')
    ? f
    : dlg.querySelector<HTMLElement>('[data-cmd="google"]:not([disabled]), [data-cmd="close"]')
  )?.focus();
}

function fail(msg: string): void {
  const el = dlg.querySelector<HTMLElement>('.acct-err');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
}

async function act(fn: () => Promise<void>, focus?: string): Promise<void> {
  if (busy) return;
  busy = true;
  renderSignIn();
  try {
    await fn();
    busy = false;
    if (isOpen(dlg)) renderSignIn(focus);
  } catch (e) {
    busy = false;
    renderSignIn(focus);
    fail(msgOf(e));
  }
}

export function openSignIn(): void {
  sent = false;
  busy = false;
  move = true;
  guestBefore = guestRuns();
  renderSignIn();
  show(dlg);
}

function wireSignIn(): void {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) return hide(dlg); // a click on the backdrop
    const b = (e.target as Element).closest<HTMLElement>('[data-cmd]');
    if (!b || b.hasAttribute('disabled')) return;
    if (b.dataset.cmd === 'close') hide(dlg);
    else if (b.dataset.cmd === 'google') void act(() => signInWithGoogle(move));
  });
  dlg.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'acct-email') email = t.value;
  });
  dlg.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'acct-move') move = t.checked;
  });
  dlg.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = (e.target as HTMLElement).closest<HTMLFormElement>('form')?.dataset.form;
    if (form === 'email') {
      const v = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return fail('Enter a full email address, like name@example.com.');
      void act(async () => {
        await sendEmailLink(v, move);
        sent = true;
      }, 'acct-code');
    } else if (form === 'code') {
      const v = (dlg.querySelector<HTMLInputElement>('#acct-code')?.value ?? '').replace(/\s+/g, '');
      if (!/^\d{6,10}$/.test(v)) return fail('Type the number from the email (6 digits).');
      void act(async () => {
        returning = true;
        await verifyEmailCode(email.trim(), v, move);
        hide(dlg);
      });
    }
  });
}

// ---------- confirmations ----------
/** A yes/no question. `body` is trusted markup; with `typeWord` the player must type it to confirm. */
export function confirmAction(o: {
  title: string;
  body: string;
  ok: string;
  danger?: boolean;
  typeWord?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    conf.innerHTML = `<form class="acct-card cyber-panel" data-form="confirm">
      <h2 id="acct-confirm-h" class="acct-h">${esc(o.title)}</h2>
      <p class="acct-lead">${o.body}</p>
      ${o.typeWord ? `<label class="acct-typed" for="acct-type">Type <b>${esc(o.typeWord)}</b> to confirm</label><input id="acct-type" class="sel" autocomplete="off" spellcheck="false">` : ''}
      <div class="acct-actions"><button type="button" class="btn" data-cmd="cancel">CANCEL</button>
      <button type="submit" class="btn${o.danger ? ' acct-danger' : ''}" ${o.typeWord ? 'disabled' : ''}>${esc(o.ok)}</button></div></form>`;
    const ok = conf.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const typed = conf.querySelector<HTMLInputElement>('#acct-type');
    let settled = false;
    const done = (v: boolean) => {
      if (settled) return;
      settled = true;
      conf.removeEventListener('cancel', onCancel);
      hide(conf);
      resolve(v);
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      done(false);
    };
    conf.addEventListener('cancel', onCancel);
    typed?.addEventListener('input', () => (ok.disabled = typed.value.trim().toUpperCase() !== o.typeWord));
    conf.querySelector('[data-cmd="cancel"]')!.addEventListener('click', () => done(false));
    conf.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!ok.disabled) done(true);
    });
    show(conf);
    (typed ?? conf.querySelector<HTMLElement>('[data-cmd="cancel"]'))?.focus();
  });
}

// ---------- account actions (the buttons in My Record) ----------
export async function askSignOut(): Promise<void> {
  const p = summary().pending;
  if (
    p &&
    !(await confirmAction({
      title: 'SIGN OUT?',
      body: `${plural(p, 'battle')} ${p === 1 ? 'has' : 'have'} not uploaded yet. ${p === 1 ? 'It stays' : 'They stay'} on this device and upload the next time you sign in here.`,
      ok: 'SIGN OUT',
    }))
  )
    return;
  try {
    await signOut();
    toast('Signed out. New battles are saved on this device as a guest.');
  } catch (e) {
    toast(msgOf(e), 'warn');
  }
}

export async function askDelete(): Promise<void> {
  const s = summary();
  const yes = await confirmAction({
    title: 'DELETE YOUR ACCOUNT?',
    body: `This deletes your account, your profile and all ${plural(s.battles, 'battle')}, online and on this device. It cannot be undone.`,
    ok: 'DELETE FOREVER',
    danger: true,
    typeWord: 'DELETE',
  });
  if (!yes) return;
  try {
    await deleteAccount();
    toast('Your account and all its data are deleted.');
  } catch (e) {
    toast(`The account was not deleted: ${msgOf(e)}`, 'warn');
  }
}

export async function askClear(): Promise<void> {
  const s = summary();
  const yes = await confirmAction({
    title: 'CLEAR THIS DEVICE?',
    body: `This deletes ${plural(s.battles, 'guest battle')}, your best grades and ${s.xp.toLocaleString('en-IN')} XP from this device. It cannot be undone.`,
    ok: 'CLEAR HISTORY',
    danger: true,
  });
  if (!yes) return;
  clearGuest();
  toast('Battle history cleared on this device.');
}

export async function rename(name: string): Promise<void> {
  const n = await saveName(name);
  toast(`You are now ${n}.`);
}

// ---------- the chip on the main menu ----------
function sync(): void {
  const s = summary(),
    c = cloudState();
  const chip = $('acct-chip');
  if (!chip) return;
  // the rank is the title; without a name of the player's own there is nothing else to say who this is
  const way =
    s.rank.next === null
      ? 'Top rank'
      : `${s.xp.toLocaleString('en-IN')} / ${s.rank.next.toLocaleString('en-IN')} XP to ${s.rank.nextName}`;
  $('acct-name')!.textContent = s.named ? `${s.name} · ${s.rank.name}` : s.rank.name;
  $('acct-sub')!.textContent = `${way} · RANKS ▸`;
  chip.querySelector<HTMLElement>('.acct-bar i')!.style.width = `${Math.round(s.rank.progress * 100)}%`;
  chip.querySelector('.acct-emb')!.innerHTML = emblem(s.rank.i, 26);
  chip.title = `${s.named ? `${s.name}: ` : ''}rank ${s.rank.name}, ${way}, ${plural(s.battles, 'battle')}${s.guest ? ', playing as a guest' : ''}. See all ranks and your record.`;
  chip.setAttribute('aria-label', chip.title); // stays meaningful when a small screen hides the text
  const dot = chip.querySelector<HTMLElement>('.acct-dot')!;
  dot.dataset.state = s.guest ? '' : c.error ? 'err' : s.pending || c.syncing ? 'wait' : 'ok';
  const signin = $('acct-signin');
  if (signin) signin.hidden = !s.guest || !(c.configured || c.preview);
  chip.classList.toggle('with-signin', !!signin && !signin.hidden); // small phones shrink the chip to fit both
}

function onCloudChange(c: CloudState): void {
  const uid = c.user?.id ?? null;
  if (uid && uid !== prevUser && returning) {
    returning = false;
    const moved =
      guestBefore && !guestRuns() ? ` Your ${plural(guestBefore, 'guest battle')} moved into the account.` : '';
    toast(`Signed in${c.user?.email ? ` as ${c.user.email}` : ''}.${moved}`);
  }
  if (c.error && c.error !== lastError) toast(c.error, 'warn');
  lastError = c.error;
  prevUser = uid;
  sync();
  if (isOpen(dlg) && !busy) {
    if (uid) hide(dlg);
    else renderSignIn();
  }
}

export function initAccount(): void {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string, cls: string) => {
    const el = document.createElement(tag);
    el.id = id;
    el.className = cls;
    document.body.append(el);
    return el;
  };
  dlg = make('dialog', 'acct-dialog', 'acct-dlg');
  dlg.setAttribute('aria-labelledby', 'acct-h');
  conf = make('dialog', 'acct-confirm', 'acct-dlg');
  conf.setAttribute('aria-labelledby', 'acct-confirm-h');
  toastEl = make('div', 'acct-toast', 'acct-toast');
  toastEl.setAttribute('role', 'status');
  toastEl.hidden = true;
  guestBefore = guestRuns();
  wireSignIn();
  $('acct-chip')?.addEventListener('click', () => openSheet('career'));
  $('acct-signin')?.addEventListener('click', openSignIn);
  onCareer(sync);
  onCloud(onCloudChange);
  sync();
}
