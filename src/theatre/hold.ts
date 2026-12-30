// Press and hold: a tap on a button does something once, and holding it does the same again and again.

/** ms before a press counts as a hold, and from one to the next while it lasts */
export const HOLD = 350,
  EVERY = 120;
const CLICK = 400; // the click that ends a press comes within this time

/** `act` does it once and says whether it could: a hold ends when it could not. Returns what a key that stands for the
 *  button has to call: held down it keeps the same pace, however fast the keyboard repeats. */
export function pressAndHold(button: HTMLElement, act: () => boolean): (e: KeyboardEvent) => void {
  let timer: number | undefined, // runs while the button is pressed
    release: number | undefined,
    finger = -1,
    byTouch = false,
    held = false;
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    button.classList.remove('held');
  };
  const again = () => {
    held = true;
    if (!act()) return stop();
    button.classList.add('held');
    timer = window.setTimeout(again, EVERY);
  };
  button.addEventListener('pointerdown', (e) => {
    byTouch = e.pointerType !== 'mouse';
    if (e.button !== 0 || timer !== undefined) return; // another button of the mouse, or a second finger
    clearTimeout(release);
    held = false;
    finger = e.pointerId;
    // a finger is tied to what it touched, here often the text in the button, and would never leave the button
    (e.target as Element).releasePointerCapture(finger);
    timer = window.setTimeout(again, HOLD);
  });
  button.addEventListener('pointerleave', (e) => {
    if (e.pointerId === finger) stop();
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    stop();
    finger = -1;
    release = window.setTimeout(() => (held = false), CLICK);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end); // the finger scrolls the cards
  addEventListener('blur', stop);
  button.addEventListener('contextmenu', (e) => {
    if (byTouch)
      e.preventDefault(); // a long press is ours
    else stop();
  });
  button.addEventListener('click', () => {
    if (!held) act(); // a hold has done its work before the click that ends it
  });

  let going = false,
    next = 0;
  const key = (e: KeyboardEvent) => {
    if (e.repeat && (!going || e.timeStamp < next)) return;
    next = e.timeStamp + EVERY;
    going = act();
  };
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // it would click for every repeat
    key(e);
  });
  return key;
}
