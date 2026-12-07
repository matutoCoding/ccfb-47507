import { ensureSeed } from './data/db';
import { renderElectrodesPage } from './ui/electrodes';
import { renderGradesPage } from './ui/grades';
import { renderInspectPage } from './ui/inspect';
import { renderParamsPage } from './ui/params';
import { renderSimPage } from './ui/sim';
import { h } from './ui/dom';
import { appState } from './ui/state';
import { renderWorkpiecesPage } from './ui/workpieces';
import './ui/styles.css';

type Route = 'electrodes' | 'workpieces' | 'params' | 'sim' | 'inspect' | 'grades';

const NAV: { route: Route; label: string; step: string }[] = [
  { route: 'electrodes', label: '焊材管理', step: '1' },
  { route: 'workpieces', label: '工件管理', step: '2' },
  { route: 'params', label: '焊接参数', step: '3' },
  { route: 'sim', label: '焊接仿真', step: '4' },
  { route: 'inspect', label: '焊缝检查', step: '5' },
  { route: 'grades', label: '成绩记录', step: '6' },
];

const app = document.querySelector<HTMLDivElement>('#app')!;
const main = h('main', {});
const navButtons = new Map<Route, HTMLButtonElement>();

function sidebar() {
  const nameInput = h('input', { value: appState.studentName, placeholder: '输入学员姓名' }) as HTMLInputElement;
  nameInput.addEventListener('change', () => {
    appState.studentName = nameInput.value.trim() || '学生';
    appState.save();
  });
  return h('aside', { class: 'sidebar' },
    h('div', { class: 'logo' }, '电弧焊仿真练习', h('small', {}, 'WebGPU 熔池与飞溅')),
    h('label', { class: 'field', style: 'margin:0 8px 14px' }, h('span', {}, '学员姓名'), nameInput),
    ...NAV.map((n) => {
      const btn = h('button', { class: 'nav-item', onclick: () => go(n.route) },
        h('span', { class: 'nav-step' }, n.step), h('span', {}, n.label),
      ) as HTMLButtonElement;
      navButtons.set(n.route, btn);
      return btn;
    }),
    h('div', { class: 'sidebar-foot' }, '数据存储于本机 IndexedDB，无需联网。'),
  );
}

async function renderRoute(route: string) {
  const r = route as Route;
  navButtons.forEach((b, k) => b.classList.toggle('active', k === r));
  main.replaceChildren(h('div', { class: 'empty' }, '加载中…'));
  try {
    switch (r) {
      case 'electrodes': await renderElectrodesPage(main); break;
      case 'workpieces': await renderWorkpiecesPage(main); break;
      case 'params': await renderParamsPage(main, go); break;
      case 'sim': await renderSimPage(main, go); break;
      case 'inspect': await renderInspectPage(main, go); break;
      case 'grades': await renderGradesPage(main, go); break;
      default: await renderParamsPage(main, go);
    }
  } catch (err) {
    main.replaceChildren(h('div', { class: 'card empty' },
      h('h2', {}, '页面出错'), h('p', {}, (err as Error).message),
    ));
    console.error(err);
  }
}

async function go(route: string) {
  const r = route as Route;
  if (location.hash !== `#${r}`) location.hash = r;
  await renderRoute(r);
}

async function bootstrap() {
  appState.load();
  await ensureSeed();
  app.append(sidebar(), main);
  // 浏览器前进/后退与直接改 hash 时同步渲染
  window.addEventListener('hashchange', () => {
    const r = location.hash.replace('#', '') as Route;
    void renderRoute(NAV.some((n) => n.route === r) ? r : 'params');
  });
  const initial = (location.hash.replace('#', '') as Route) || 'params';
  await renderRoute(NAV.some((n) => n.route === initial) ? initial : 'params');
}

void bootstrap();
