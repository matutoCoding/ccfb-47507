// 焊材管理页:录入焊条型号、直径,自动给出推荐电流范围

import { listElectrodes, addItem, deleteItem } from '../db';
import { Electrode, currentRangeFor } from '../models';

export function mountElectrodes(root: HTMLElement): void {
  root.innerHTML = `
    <h2>焊材管理</h2>
    <div class="panel">
      <h3>录入焊条</h3>
      <div class="form-row">
        <div class="form-item"><label>牌号</label>
          <select id="e-model"><option>J422</option><option>J427</option><option>J506</option><option>J507</option></select></div>
        <div class="form-item"><label>国标型号</label>
          <select id="e-gb"><option>E4303</option><option>E4315</option><option>E5016</option><option>E5015</option></select></div>
        <div class="form-item"><label>直径 (mm)</label>
          <select id="e-dia"><option>2.0</option><option selected>2.5</option><option selected>3.2</option><option>4.0</option><option>5.0</option></select></div>
        <div class="form-item"><label>备注</label><input id="e-note" placeholder="可选" /></div>
        <div class="form-item"><button id="e-add">添加</button></div>
      </div>
      <div class="hint" id="e-range-hint"></div>
    </div>
    <div class="panel">
      <h3>焊条列表</h3>
      <table><thead><tr>
        <th>牌号</th><th>国标型号</th><th>直径 (mm)</th><th>推荐电流 (A)</th><th>备注</th><th></th>
      </tr></thead><tbody id="e-body"></tbody></table>
    </div>`;

  const diaSel = root.querySelector<HTMLSelectElement>('#e-dia')!;
  const hint = root.querySelector<HTMLElement>('#e-range-hint')!;
  const showRange = () => {
    const [lo, hi] = currentRangeFor(parseFloat(diaSel.value));
    hint.textContent = `直径 ${diaSel.value}mm 焊条推荐焊接电流约 ${lo} ~ ${hi} A(I ≈ 30~55 × d)`;
  };
  diaSel.addEventListener('change', showRange);
  showRange();

  async function refresh() {
    const list = await listElectrodes();
    const body = root.querySelector<HTMLElement>('#e-body')!;
    body.innerHTML = list.map(e => `
      <tr>
        <td>${e.model}</td><td>${e.gbModel}</td><td>${e.diameter}</td>
        <td>${e.minCurrent} ~ ${e.maxCurrent}</td>
        <td class="muted">${e.note ?? ''}</td>
        <td><button class="danger" data-del="${e.id}">删除</button></td>
      </tr>`).join('');
    body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      await deleteItem('electrodes', Number((b as HTMLElement).dataset.del));
      refresh();
    }));
  }

  root.querySelector('#e-add')!.addEventListener('click', async () => {
    const d = parseFloat(diaSel.value);
    const [minCurrent, maxCurrent] = currentRangeFor(d);
    const item: Electrode = {
      model: root.querySelector<HTMLSelectElement>('#e-model')!.value,
      gbModel: root.querySelector<HTMLSelectElement>('#e-gb')!.value,
      diameter: d,
      minCurrent, maxCurrent,
      note: root.querySelector<HTMLInputElement>('#e-note')!.value.trim(),
    };
    await addItem('electrodes', item);
    refresh();
  });

  refresh();
}
