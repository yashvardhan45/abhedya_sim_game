// Entry point: fonts and styles, the armory, the record and accounts, then the game itself.
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/share-tech-mono/400.css';
import './styles/main.css';
import './styles/career.css';
import './styles/theatre.css';

import { FLEET } from './legacy/fleet';
import { ARM } from './legacy/armory';
import { zoomInit } from './legacy/zoom';
import { initCloud } from './core/cloud';
import { initAccount } from './game/account';
import { initCareerPage } from './game/career-page';
import { initLayers } from './game/layers';
import './theatre/main';

// The armory's markup calls these from inline onclick="" attributes, so they must stay global.
declare global {
  interface Window {
    ARM: typeof ARM;
    FLEET: typeof FLEET;
  }
}
Object.assign(window, { ARM, FLEET });

initLayers();
ARM.init();
FLEET.init();
zoomInit();
initAccount();
initCareerPage();
document.body.classList.remove('boot'); // the loading screen of index.html
void initCloud(); // optional accounts: loads the sign-in library only when this build has a project
