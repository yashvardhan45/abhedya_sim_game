// The first script of the page, and a small one: the trailer. The game itself is a file of its own, fetched meanwhile
// (see vite.config.ts) and started under the title.
import '@fontsource/orbitron/800.css';
import './styles/trailer.css';
import { playTrailer } from './trailer/play';
import { wantsTrailer } from './trailer/when';

const game = () => import('./main');
if (wantsTrailer(location, matchMedia('(prefers-reduced-motion: reduce)').matches)) void playTrailer(game);
else void game();
