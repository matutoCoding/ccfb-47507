import { sessionStore } from '../data/db';
import type { SessionRecord } from '../types';
import { clear, h } from './dom';
import { appState } from './state';

export async function renderInspectPage(root: HTMLElement, go: (route: string) => void): Promise<void> {
  clear(root);
  const sessions = await sessionStore.list();
  const rec = sessions.find((s) => s.id === appState.lastSessionId) ?? sessions[0] ?? null;

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '焊缝检查'),
      h('p', {}, '基于逐列熔深、焊枪轨迹与飞溅落点自动判定烧穿、咬边与未熔合。'),
    ),
  );

  if (!rec) {
    root.append(h('div', { class: 'card empty' },
      h('h2', {}, '还没有练习记录'),
      h('p', {}, '完成一次焊接仿真后这里会给出完整缺陷报告。'),
      h('button', { class: 'btn primary', onclick: () => go('sim') }, '去焊接仿真'),
    ));
    return;
  }

  const r = rec.report;
  const scoreColor = rec.score >= 80 ? 'var(--good)' : rec.score >= 60 ? 'var(--warn)' : 'var(--bad)';
  const ring = h('div', {
    class: 'score-ring',
    style: `background: conic-gradient(${scoreColor} ${rec.score * 3.6}deg, var(--panel-2) 0deg)`,
  }, h('div', { class: 'inner' },
    h('div', {},
      h('b', { style: `color:${scoreColor}` }, String(rec.score)),
      h('div', { class: 'muted' }, rec.grade),
    ),
  ));

  const summary = h('div', { class: 'card' },
    h('h2', {}, `检查报告 — ${rec.workpieceLabel}`),
    h('div', { class: 'report-grid' },
      ring,
      h('div', {},
        metricBlock('烧穿', r.burnThrough.count === 0 ? '未发现' : `${r.burnThrough.count} 处`, r.burnThrough.count === 0 ? 'good' : 'bad',
          `最大熔深比 ${(r.burnThrough.maxPenetrationRatio * 100).toFixed(0)}%（阈值 92%）`),
        metricBlock('咬边', r.undercut.spots.length === 0 ? '未发现' : `${r.undercut.spots.length} 处`, r.undercut.spots.length === 0 ? 'good' : 'warn',
          `严重度 ${(r.undercut.severity * 100).toFixed(0)}%，多由工作角过大或焊速过快造成`),
      ),
      h('div', {},
        metricBlock('未熔合', r.lackOfFusion.fraction < 0.05 ? '未发现' : `${(r.lackOfFusion.fraction * 100).toFixed(0)}% 焊道`, r.lackOfFusion.fraction < 0.05 ? 'good' : 'bad',
          `浅熔焊道列占比，阈值熔深比 25%`),
        metricBlock('飞溅', `${r.spatter.count} 颗落板`, r.spatter.affectedAreaRatio < 0.02 ? 'good' : 'warn',
          `疤痕覆盖面积 ${(r.spatter.affectedAreaRatio * 100).toFixed(2)}%`),
      ),
      h('div', {},
        metricBlock('焊缝覆盖率', `${(r.coverage * 100).toFixed(0)}%`, r.coverage > 0.9 ? 'good' : 'warn', '电弧实际经过的焊缝比例'),
        metricBlock('直线度', `${r.straightnessMm} mm`, r.straightnessMm < 2 ? 'good' : 'warn', '横向偏移标准差，越小越直'),
        metricBlock('速度稳定性', `CV ${(r.speedCv * 100).toFixed(0)}%`, r.speedCv < 0.35 ? 'good' : 'warn', '走枪速度变异系数'),
      ),
    ),
  );

  // 熔深曲线（SVG）
  const curveCard = h('div', { class: 'card' }, h('h2', {}, '沿焊缝熔深比曲线'));
  curveCard.append(buildPenetrationChart(rec));

  // 缩略图与元信息
  const metaCard = h('div', { class: 'card' },
    h('h2', {}, '焊缝影像与工艺信息'),
    h('div', { class: 'report-grid' },
      h('div', {}, rec.thumbnail
        ? h('img', { class: 'thumb', src: rec.thumbnail, alt: '焊缝缩略图' })
        : h('div', { class: 'empty' }, '无影像')),
      h('div', {},
        kv('学员', rec.studentName),
        kv('焊条', rec.electrodeLabel),
        kv('工件', rec.workpieceLabel),
        kv('电流 / 电压', `${rec.params.currentA} A / ${rec.params.voltageV} V`),
        kv('设定焊速', `${rec.params.travelSpeedMmPerMin} mm/min`),
        kv('焊枪角度', `行走 ${rec.params.travelAngleDeg}° / 工作 ${rec.params.workAngleDeg}°`),
        kv('练习时长', `${rec.durationSec} s`),
        kv('平均帧率', `${rec.avgFps} FPS`),
      ),
    ),
    h('div', { class: 'row', style: 'margin-top:16px' },
      h('button', { class: 'btn primary', onclick: () => go('sim') }, '再练一次'),
      h('button', { class: 'btn', onclick: () => go('grades') }, '查看成绩记录'),
    ),
  );

  root.append(summary, curveCard, metaCard);
}

function metricBlock(title: string, value: string, level: 'good' | 'warn' | 'bad', sub: string) {
  return h('div', { class: 'report-item', style: 'margin-bottom:14px' },
    h('h3', {}, title),
    h('div', { class: 'big', style: `color:var(--${level === 'good' ? 'good' : level === 'warn' ? 'warn' : 'bad'})` }, value),
    h('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, sub),
  );
}

function kv(k: string, v: string) {
  return h('div', { class: 'metric' }, h('span', {}, k), h('b', {}, v));
}

/** 熔深曲线 + 烧穿/咬边/未熔合区段标注 */
function buildPenetrationChart(rec: SessionRecord): SVGSVGElement {
  const W = 760;
  const H = 180;
  const pad = 34;
  const curve = rec.report.penetrationCurve;
  const n = curve.length;
  const x = (i: number) => pad + (i / (n - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - Math.min(1.15, v) * (H - pad * 2);

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'curve');
  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  };

  // 阈值线
  add('line', { x1: String(pad), y1: String(y(0.92)), x2: String(W - pad), y2: String(y(0.92)), stroke: '#ef4444', 'stroke-dasharray': '6 4' });
  add('line', { x1: String(pad), y1: String(y(0.25)), x2: String(W - pad), y2: String(y(0.25)), stroke: '#eab308', 'stroke-dasharray': '6 4' });
  add('text', { x: String(W - pad - 4), y: String(y(0.92) - 4), fill: '#ef4444', 'text-anchor': 'end', 'font-size': '11' }).textContent = '烧穿 92%';
  add('text', { x: String(W - pad - 4), y: String(y(0.25) - 4), fill: '#eab308', 'text-anchor': 'end', 'font-size': '11' }).textContent = '未熔合 25%';

  // 未覆盖区段灰底
  let gapStart = -1;
  curve.forEach((v, i) => {
    if (v === 0 && gapStart < 0) gapStart = i;
    if (v > 0 && gapStart >= 0) {
      add('rect', { x: String(x(gapStart)), y: String(pad), width: String(x(i) - x(gapStart)), height: String(H - pad * 2), fill: 'rgba(132,148,166,0.15)' });
      gapStart = -1;
    }
  });

  // 缺陷区段标注
  for (const s of rec.report.burnThrough.spots) {
    add('circle', { cx: String(x(Math.round(s.x * (n - 1)))), cy: String(y(1.05)), r: '5', fill: '#ef4444' });
  }
  for (const s of rec.report.undercut.spots) {
    add('circle', { cx: String(x(Math.round(s.x * (n - 1)))), cy: String(pad + 8), r: '4', fill: '#eab308' });
  }

  // 曲线
  const path = curve.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  add('path', { d: path, fill: 'none', stroke: '#3b82f6', 'stroke-width': '2' });
  // 坐标轴
  add('line', { x1: String(pad), y1: String(H - pad), x2: String(W - pad), y2: String(H - pad), stroke: '#8494a6' });
  add('line', { x1: String(pad), y1: String(pad), x2: String(pad), y2: String(H - pad), stroke: '#8494a6' });
  add('text', { x: String(pad), y: String(H - 8), fill: '#8494a6', 'font-size': '11' }).textContent = '起弧端';
  add('text', { x: String(W - pad), y: String(H - 8), fill: '#8494a6', 'text-anchor': 'end', 'font-size': '11' }).textContent = '收弧端';
  add('text', { x: '10', y: String(pad + 4), fill: '#8494a6', 'font-size': '11' }).textContent = '熔深比';
  return svg;
}
