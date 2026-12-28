// Keeps pictures from piling up in front of a slow graphics chip. Without it every frame is queued, however long the
// chip needs, and the whole page waits behind that queue: taps, buttons and the map as well as the 3D view.
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';

const SLOW = 50, // milliseconds from order to finished picture: from here on, one at a time
  QUICK = 24, // and from here two may be under way again
  PATIENCE = 4000; // a lost graphics context never answers

/** `mark` puts a mark behind the picture just ordered, and gives back a way to ask whether the chip has reached it. */
export function createGate(mark: () => (() => boolean) | null, now: () => number = () => performance.now()) {
  const ordered: { at: number; done: () => boolean }[] = [];
  let slow = false,
    rest = 0;
  return {
    /** Whether the next picture may be drawn now. */
    open(): boolean {
      const t = now();
      while (ordered.length && (ordered[0].done() || t - ordered[0].at > PATIENCE)) {
        const took = t - ordered.shift()!.at;
        if (took > SLOW) slow = true;
        else if (took < QUICK) slow = false;
        // the rest of the page needs the chip too
        rest = slow ? t + Math.min(100, took * 0.35) : 0;
      }
      return t >= rest && ordered.length < (slow ? 1 : 2);
    },
    /** Call right after a picture was ordered. */
    sent(): void {
      const done = mark();
      if (done) ordered.push({ at: now(), done });
    },
  };
}

/** The gate for a 3D view. Without WebGL 2 there is nothing to ask, and it is always open. */
export function gateFor(engine: AbstractEngine) {
  const gl = engine.getRenderingCanvas()?.getContext('webgl2');
  return createGate(() => {
    const sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!gl || !sync) return null;
    gl.flush();
    return () => {
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(sync);
      return true;
    };
  });
}
