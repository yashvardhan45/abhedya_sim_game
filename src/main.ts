// Entry point: loads fonts and styles, wires the ported dashboard modules, then the game layer.
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/share-tech-mono/400.css';
import './styles/main.css';

import { MAP } from './legacy/map';
import { SIM } from './legacy/sim';
import { FLEET } from './legacy/fleet';
import { ARM, switchTab, initReality } from './legacy/app';
import { zoomInit } from './legacy/zoom';
import { initSettings } from './core/settings';
import { initRecords } from './core/records';

// The ported markup calls these from inline onclick="" attributes, so they must stay global.
declare global {
  interface Window {
    MAP: typeof MAP;
    SIM: typeof SIM;
    ARM: typeof ARM;
    FLEET: typeof FLEET;
    switchTab: typeof switchTab;
  }
}
Object.assign(window, { MAP, SIM, ARM, FLEET, switchTab });

function boot(): void {
  MAP.init();
  SIM.init();
  ARM.init();
  FLEET.init();
  initReality();
  zoomInit();
  initSettings();
  initRecords();
  switchTab('map');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
