import { sessionStore } from '../data/db';
import type { Grade } from '../types';
import { clear, fmtTime, h, toast } from './dom';
import { appState } from './state';

const GRADE_CLASS: Record<Grade, string> = {
  优: 'good',
  良: 'good',
  中: 'warn',
  及格: 'warn',
  不及格: 'bad',
};

export async function renderGradesPage(root: HTMLElement, go: (route: string) => void): Promise<void> {
  clear(root);
  const sessions = await sessionStore.list();

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '成绩与练习记录'),
      h('p', {}, '全部记录保存在浏览器 IndexedDB（库 arc-welding-sim），可按学员筛选、删除或清空。'),
    ),
  );

  const names = Array.from(new Set(sessions.map((s) => s.studentName)));
  const nameFilter = h('select', {},
    h('option', { value: '' }, '全部学员'),
    ...names.map((n) => h('option', { value: n }, n)),
  ) as HTMLSelectElement;

  const avg = sessions.length ? Math.round(sessions.reduce((a, s) => a + s.score, 0) / sessions.length) : 0;
  const pass = sessions.filter((s) => s.score >= 60).length;
  const statsCard = h('div', { class: 'card' },
    h('div', { class: 'report-grid' },
      stat('练习次数', String(sessions.length)),
      stat('平均分', String(avg)),
      stat('及格次数', `${pass} / ${sessions.length}`),
      stat('烧穿事故总数', String(sessions.reduce((a, s) => a + s.report.burnThrough.count, 0))),
    ),
  );

  const tableCard = h('div', { class: 'card' });
  const toolbar = h('div', { class: 'row', style: 'margin-bottom:14px' },
    h('span', { class: 'muted' }, '筛选学员：'), nameFilter,
    h('button', {
      class: 'btn small danger',
      onclick: async () => {
        if (!confirm('确定清空全部练习记录？此操作不可恢复。')) return;
        await sessionStore.clear();
        toast('记录已清空');
        renderGradesPage(root, go);
      },
    }, '清空全部'),
  );

  function drawTable(filter: string) {
    const rows = sessions.filter((s) => !filter || s.studentName === filter);
    const body = h('tbody', {}, ...rows.map((s) =>
      h('tr', {},
        h('td', {}, fmtTime(s.startedAt)),
        h('td', {}, s.studentName),
        h('td', { class: 'muted' }, s.workpieceLabel),
        h('td', { class: 'muted' }, s.electrodeLabel),
        h('td', {}, `${s.params.currentA}A/${s.params.voltageV}V`),
        h('td', {}, defectSummary(s)),
        h('td', {}, h('b', { style: s.score >= 60 ? 'color:var(--good)' : 'color:var(--bad)' }, String(s.score))),
        h('td', {}, h('span', { class: `tag ${GRADE_CLASS[s.grade]}` }, s.grade)),
        h('td', { class: 'muted' }, `${s.avgFps} FPS`),
        h('td', {}, h('div', { class: 'row' },
          h('button', {
            class: 'btn small',
            onclick: () => {
              appState.lastSessionId = s.id;
              go('inspect');
            },
          }, '详情'),
          h('button', {
            class: 'btn small danger',
            onclick: async () => {
              await sessionStore.remove(s.id);
              toast('记录已删除');
              renderGradesPage(root, go);
            },
          }, '删除'),
        )),
      ),
    ));
    tableCard.querySelector('table')?.remove();
    if (rows.length === 0) {
      tableCard.append(h('div', { class: 'empty' }, '暂无记录'));
      return;
    }
    tableCard.append(
      h('table', {},
        h('thead', {}, h('tr', {},
          h('th', {}, '时间'), h('th', {}, '学员'), h('th', {}, '工件'), h('th', {}, '焊条'),
          h('th', {}, '参数'), h('th', {}, '缺陷'), h('th', {}, '分数'), h('th', {}, '等级'),
          h('th', {}, '帧率'), h('th', {}, '操作'),
        )),
        body,
      ),
    );
  }
  nameFilter.addEventListener('change', () => drawTable(nameFilter.value));
  tableCard.append(toolbar);
  drawTable('');
  root.append(statsCard, tableCard);
}

function stat(label: string, value: string) {
  return h('div', { class: 'report-item' }, h('h3', {}, label), h('div', { class: 'big' }, value));
}

function defectSummary(s: { report: { burnThrough: { count: number }; undercut: { spots: unknown[] }; lackOfFusion: { fraction: number }; spatter: { count: number } } }): HTMLElement {
  const tags: HTMLElement[] = [];
  if (s.report.burnThrough.count > 0) tags.push(h('span', { class: 'tag bad' }, `烧穿${s.report.burnThrough.count}`));
  if (s.report.undercut.spots.length > 0) tags.push(h('span', { class: 'tag warn' }, `咬边${s.report.undercut.spots.length}`));
  if (s.report.lackOfFusion.fraction > 0.05) tags.push(h('span', { class: 'tag bad' }, `未熔合${(s.report.lackOfFusion.fraction * 100).toFixed(0)}%`));
  if (s.report.spatter.count > 60) tags.push(h('span', { class: 'tag warn' }, '飞溅多'));
  if (tags.length === 0) tags.push(h('span', { class: 'tag good' }, '无明显缺陷'));
  return h('div', { class: 'row', style: 'gap:6px' }, ...tags);
}
