// Shaders take a second or two to compile. These keep a fight from starting before the picture is there.
import type { Scene } from '@babylonjs/core/scene';

const PATIENCE = 20_000; // then it goes on all the same
let turn = 0;
/** Calls back when everything in the scene can be drawn: at once if it can already, else behind a cover. */
export function whenReady(scene: Scene, then: () => void): void {
  const mine = ++turn,
    start = performance.now();
  const look = (): void => {
    if (mine !== turn) return;
    const ok = scene.isReady(false) || performance.now() - start > PATIENCE;
    document.documentElement.classList.toggle('wait', !ok);
    if (ok) then();
    else setTimeout(look, 30);
  };
  look();
}
/** Whoever was waiting has left. */
export function stopWaiting(): void {
  turn++;
  document.documentElement.classList.remove('wait');
}

/** Draws once with everything in it, unseen: graphics drivers finish their part of the work only then. */
export function rehearse(scene: Scene, draw: () => void, then: () => void): void {
  const off = scene.meshes.filter((m) => !m.isEnabled(false));
  for (const m of off) m.setEnabled(true);
  draw();
  for (const m of off) m.setEnabled(false);
  const gl = scene.getEngine().getRenderingCanvas()?.getContext('webgl2'),
    done = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0),
    start = performance.now();
  if (!gl || !done) return then();
  gl.flush();
  const look = (): void => {
    if (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - start < PATIENCE)
      return void setTimeout(look, 30);
    gl.deleteSync(done);
    then();
  };
  look();
}
