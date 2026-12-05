// 参数页:选择焊条与工件,设定电流/电压/目标速度,给出工艺提示

import { listElectrodes, listWorkpieces } from '../db';
import { saveParams, loadParams, setStudent, state } from '../state';
import { beadGeometry } from '../physics';

export function mountParams(root: HTMLElement): void {
  root.innerHTML = `<h2>焊接参数</h2><div class="panel" id="p-panel">加载中…</div>`;

  Promise.all([listElectrodes(), listWorkpieces()]).then(([electrodes, workpieces]) => {
    const prev = loadParams();
    const panel = root.querySelector<HTMLElement>('#p-panel')!;
    panel.innerHTML = `
      <div class="form-row">
        <div class="form-item"><label>学生姓名</label>
          <input id="p-student" value="${state.student}" style="width:120px"/></div>
        <div class="form-item"><label>焊条</label>
          <select id="p-electrode">${electrodes.map(e =>
            `<option value="${e.id}" ${prev?.electrodeId === e.id ? 'selected' : ''}>${e.model} φ${e.diameter}(${e.minCurrent}~${e.maxCurrent}A)</option>`).join('')}</select></div>
        <div class="form-item"><label>工件</label>
          <select id="p-workpiece">${workpieces.map(w =>
            `<option value="${w.id}" ${prev?.workpieceId === w.id ? 'selected' : ''}>${w.name} · ${w.thickness}mm ${w.groove}</option>`).join('')}</select></div>
      </div>
      <div class="form-row" style="margin-top:16px">
        <div class="form-item"><label>焊接电流 (A): <b id="p-i-v"></b></label>
          <input id="p-i" type="range" min="40" max="260" step="5" style="width:220px"/></div>
        <div class="form-item"><label>电弧电压 (V): <b id="p-u-v"></b></label>
          <input id="p-u" type="range" min="18" max="36" step="1" style="width:220px"/></div>
        <div class="form-item"><label>目标焊接速度 (mm/s): <b id="p-s-v"></b></label>
          <input id="p-s" type="range" min="1" max="8" step="0.5" style="width:220px"/></div>
      </div>
      <div id="p-advice" style="margin-top:14px"></div>
      <div style="margin-top:18px"><button id="p-start">开始焊接 →</button></div>
      <div class="hint">提示:实际焊接速度由鼠标移动速度决定,这里设定的是参考目标。电流越大熔深越大,薄板电流过大会烧穿。</div>`;

    const iEl = panel.querySelector<HTMLInputElement>('#p-i')!;
    const uEl = panel.querySelector<HTMLInputElement>('#p-u')!;
    const sEl = panel.querySelector<HTMLInputElement>('#p-s')!;
    const eSel = panel.querySelector<HTMLSelectElement>('#p-electrode')!;
    const wSel = panel.querySelector<HTMLSelectElement>('#p-workpiece')!;

    iEl.value = String(prev?.current ?? 120);
    uEl.value = String(prev?.voltage ?? 24);
    sEl.value = String(prev?.speed ?? 3);

    function update() {
      const I = Number(iEl.value), U = Number(uEl.value), v = Number(sEl.value);
      panel.querySelector('#p-i-v')!.textContent = `${I}`;
      panel.querySelector('#p-u-v')!.textContent = `${U}`;
      panel.querySelector('#p-s-v')!.textContent = `${v}`;
      const e = electrodes.find(x => x.id === Number(eSel.value));
      const w = workpieces.find(x => x.id === Number(wSel.value));
      const adv = panel.querySelector<HTMLElement>('#p-advice')!;
      if (!e || !w) { adv.innerHTML = ''; return; }
      const geo = beadGeometry({ current: I, voltage: U, speed: v, thickness: w.thickness, diameter: e.diameter, offset: 0, tilt: 0 });
      const tags: string[] = [];
      tags.push(`预计熔深 <b>${geo.depth.toFixed(1)}mm</b> / 板厚 ${w.thickness}mm`);
      tags.push(`熔宽约 ${geo.width.toFixed(1)}mm`);
      if (I < e.minCurrent) tags.push(`<span class="tag bad">电流偏低,易未熔合/粘条</span>`);
      if (I > e.maxCurrent) tags.push(`<span class="tag warn">电流超出 φ${e.diameter} 焊条推荐范围(${e.minCurrent}~${e.maxCurrent}A),飞溅大、易咬边</span>`);
      if (geo.depth >= w.thickness * 0.98) tags.push(`<span class="tag bad">⚠ 该参数下将烧穿 ${w.thickness}mm 工件!</span>`);
      else if (geo.depth < Math.max(0.8, w.thickness * 0.3)) tags.push(`<span class="tag warn">熔深不足,易未熔合</span>`);
      else tags.push(`<span class="tag ok">参数合理</span>`);
      adv.innerHTML = tags.map(t => `<span class="tag" style="margin-right:8px">${t}</span>`).join('');
    }
    [iEl, uEl, sEl, eSel, wSel].forEach(el => el.addEventListener('input', update));
    update();

    panel.querySelector('#p-start')!.addEventListener('click', () => {
      setStudent(panel.querySelector<HTMLInputElement>('#p-student')!.value.trim());
      saveParams({
        electrodeId: Number(eSel.value),
        workpieceId: Number(wSel.value),
        current: Number(iEl.value),
        voltage: Number(uEl.value),
        speed: Number(sEl.value),
      });
      location.hash = '#/weld';
    });
  });
}
