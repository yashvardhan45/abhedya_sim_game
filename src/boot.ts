// The first script of the page, and a small one: the trailer. The game itself is a file of its own, fetched meanwhile
// (see vite.config.ts) and started under the title.
import '@fontsource/orbitron/800.css';
import './styles/trailer.css';
import { playTrailer } from './trailer/play';
import { wantsTrailer } from './trailer/when';

const game = () => import('./main');
if (wantsTrailer(location, matchMedia('(prefers-reduced-motion: reduce)').matches)) void playTrailer(game);
else void game();

/** Once more, from the menu: the page is hidden meanwhile as it was while loading, and its map rests. */
addEventListener('trailer:play', () => {
  document.body.classList.add('boot');
  const back = () => document.body.classList.remove('boot');
  void playTrailer(() => Promise.resolve(back())).then(() => {
    back();
    dispatchEvent(new Event('trailer:over'));
  });
});
