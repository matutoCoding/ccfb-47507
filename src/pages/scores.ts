// 成绩页:练习记录列表与统计

import { listRecords, deleteItem } from '../db';
import { state } from '../state';

export function mountScores(root: HTMLElement): void {
  root.innerHTML = `<h2>练习成绩</h2><div id="s-wrap"></div>`;

  listRecords().then(records => {
    const wrap = root.querySelector<HTMLElement>('#s-wrap')!;
    records.sort((a, b) => b.date - a.date);
    if (records.length === 0) {
      wrap.innerHTML = `<div class="panel empty">还没有练习记录,去 <a href="#/params">参数页</a> 开始一次焊接练习吧。</div>`;
      return;
    }
    const avg = Math.round(records.reduce((s, r) => s + r.score, 0) / records.length);
    const best = Math.max(...records.map(r => r.score));
    wrap.innerHTML = `
      <div class="panel hud">
        <div class="stat"><div class="v">${records.length}</div><div class="k">练习次数</div></div>
        <div class="stat"><div class="v">${avg}</div><div class="k">平均分</div></div>
        <div class="stat"><div class="v ok">${best}</div><div class="k">最高分</div></div>
        <div class="stat"><div class="v">${records.filter(r => r.score >= 60).length}</div><div class="k">合格次数</div></div>
      </div>
      <div class="panel"><table><thead><tr>
        <th>时间</th><th>学生</th><th>工件</th><th>焊条</th><th>电流/电压</th>
        <th>烧穿</th><th>咬边(mm)</th><th>未熔合(mm)</th><th>飞溅</th><th>成绩</th><th></th>
      </tr></thead><tbody>
      ${records.map(r => `
        <tr data-id="${r.id}" style="cursor:pointer" title="点击查看焊缝检查">
          <td>${new Date(r.date).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
          <td>${r.student}</td>
          <td>${r.workpieceName}</td>
          <td>${r.electrodeModel} φ${r.diameter}</td>
          <td>${r.current}A / ${r.voltage}V</td>
          <td>${r.burnCount ? `<span class="tag bad">${r.burnCount}</span>` : '0'}</td>
          <td>${r.undercutLen.toFixed(0)}</td>
          <td>${r.coldlapLen.toFixed(0)}</td>
          <td>${r.spatterCount}</td>
          <td><b class="${r.score >= 80 ? 'v ok' : r.score >= 60 ? 'v warn' : 'v bad'}">${r.score}</b> <span class="muted">${r.grade}</span></td>
          <td><button class="danger" data-del="${r.id}">删除</button></td>
        </tr>`).join('')}
      </tbody></table>
      <div class="hint">点击某行可查看该次焊接的焊缝检查详情。</div></div>`;

    wrap.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async ev => {
      ev.stopPropagation();
      await deleteItem('records', Number((b as HTMLElement).dataset.del));
      mountScores(root);
    }));
    wrap.querySelectorAll('tr[data-id]').forEach(tr => tr.addEventListener('click', () => {
      const id = Number((tr as HTMLElement).dataset.id);
      const rec = records.find(r => r.id === id);
      if (rec) { state.lastRecord = rec; location.hash = '#/inspect'; }
    }));
  });
}
