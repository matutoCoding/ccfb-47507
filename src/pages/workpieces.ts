// 工件管理页:按板厚、坡口形式建立工件,内置八种测试工件

import { listWorkpieces, addItem, deleteItem } from '../db';
import { Workpiece, GrooveType } from '../models';

const GROOVES: GrooveType[] = ['I形对接', 'V形坡口', 'X形坡口', '角接', '搭接', 'T形接头'];

export function mountWorkpieces(root: HTMLElement): void {
  root.innerHTML = `
    <h2>工件管理</h2>
    <div class="panel">
      <h3>新建工件</h3>
      <div class="form-row">
        <div class="form-item"><label>名称</label><input id="w-name" placeholder="如 练习板 5mm" /></div>
        <div class="form-item"><label>材质</label>
          <select id="w-mat"><option>Q235</option><option>Q345</option><option>20#</option><option>304</option></select></div>
        <div class="form-item"><label>板厚 (mm)</label><input id="w-thk" type="number" min="1" max="40" value="6" style="width:90px"/></div>
        <div class="form-item"><label>坡口形式</label>
          <select id="w-groove">${GROOVES.map(g => `<option>${g}</option>`).join('')}</select></div>
        <div class="form-item"><label>焊缝长 (mm)</label><input id="w-len" type="number" min="100" max="400" value="200" style="width:90px"/></div>
        <div class="form-item"><label>板宽 (mm)</label><input id="w-wid" type="number" min="80" max="300" value="120" style="width:90px"/></div>
        <div class="form-item"><button id="w-add">添加</button></div>
      </div>
    </div>
    <div class="panel">
      <h3>工件列表(含 8 种内置测试工件)</h3>
      <table><thead><tr>
        <th>名称</th><th>材质</th><th>板厚 (mm)</th><th>坡口形式</th><th>焊缝长 (mm)</th><th>板宽 (mm)</th><th>来源</th><th></th>
      </tr></thead><tbody id="w-body"></tbody></table>
    </div>`;

  async function refresh() {
    const list = await listWorkpieces();
    const body = root.querySelector<HTMLElement>('#w-body')!;
    body.innerHTML = list.map(w => `
      <tr>
        <td>${w.name}</td><td>${w.material}</td><td>${w.thickness}</td><td>${w.groove}</td>
        <td>${w.length}</td><td>${w.width}</td>
        <td>${w.preset ? '<span class="tag">内置</span>' : '<span class="tag ok">自建</span>'}</td>
        <td>${w.preset ? '' : `<button class="danger" data-del="${w.id}">删除</button>`}</td>
      </tr>`).join('');
    body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      await deleteItem('workpieces', Number((b as HTMLElement).dataset.del));
      refresh();
    }));
  }

  root.querySelector('#w-add')!.addEventListener('click', async () => {
    const name = root.querySelector<HTMLInputElement>('#w-name')!.value.trim();
    if (!name) { alert('请填写工件名称'); return; }
    const item: Workpiece = {
      name,
      material: root.querySelector<HTMLSelectElement>('#w-mat')!.value,
      thickness: Number(root.querySelector<HTMLInputElement>('#w-thk')!.value),
      groove: root.querySelector<HTMLSelectElement>('#w-groove')!.value as GrooveType,
      length: Number(root.querySelector<HTMLInputElement>('#w-len')!.value),
      width: Number(root.querySelector<HTMLInputElement>('#w-wid')!.value),
    };
    await addItem('workpieces', item);
    refresh();
  });

  refresh();
}
