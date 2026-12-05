import { mountElectrodes } from './pages/electrodes';
import { mountWorkpieces } from './pages/workpieces';
import { mountParams } from './pages/params';
import { mountWeld } from './pages/weld';
import { mountInspect } from './pages/inspect';
import { mountScores } from './pages/scores';

type Mounter = (el: HTMLElement) => void | (() => void);

const routes: Record<string, Mounter> = {
  electrodes: mountElectrodes,
  workpieces: mountWorkpieces,
  params: mountParams,
  weld: mountWeld,
  inspect: mountInspect,
  scores: mountScores,
};

let cleanup: (() => void) | null = null;

function route() {
  const hash = location.hash.replace(/^#\/?/, '') || 'params';
  const name = routes[hash] ? hash : 'params';
  const app = document.getElementById('app')!;
  if (cleanup) { cleanup(); cleanup = null; }
  app.innerHTML = '';
  const c = routes[name](app);
  if (typeof c === 'function') cleanup = c;
  document.querySelectorAll('#nav a').forEach(a => {
    a.classList.toggle('active', (a as HTMLAnchorElement).dataset.route === name);
  });
}

window.addEventListener('hashchange', route);
route();
