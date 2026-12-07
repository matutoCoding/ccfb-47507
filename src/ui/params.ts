import { electrodeStore, workpieceStore } from '../data/db';
import { BURN_RATIO, heatInputPerMm, penetrationMm, penetrationRatio } from '../sim/physics';
import { clear, h, toast } from './dom';
import { appState } from './state';

export async function renderParamsPage(root: HTMLElement, go: (route: string) => void): Promise<void> {
  clear(root);
  const [electrodes, pieces] = await Promise.all([electrodeStore.list(), workpieceStore.list()]);
  const electrode = electrodes.find((e) => e.id === appState.electrodeId) ?? null;
  const piece = pieces.find((w) => w.id === appState.workpieceId) ?? null;

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '焊接参数'),
      h('p', {}, '调节电流、电压与焊接速度；右侧实时预测熔深变化——电流加大熔深单调变深，接近板厚即有烧穿风险。'),
    ),
  );

  // 焊材/工件选择条
  const selCard = h('div', { class: 'card' }, h('h2', {}, '练习对象'));
  const eSel = h('select', {}, ...electrodes.map((e) =>
    h('option', { value: e.id, selected: e.id === appState.electrodeId }, `${e.model} Φ${e.diameterMm}（${e.currentMin}-${e.currentMax}A）`),
  )) as HTMLSelectElement;
  const wSel = h('select', {}, ...pieces.map((w) =>
    h('option', { value: w.id, selected: w.id === appState.workpieceId }, `${w.name}（${w.thicknessMm}mm）`),
  )) as HTMLSelectElement;
  eSel.addEventListener('change', () => {
    const e = electrodes.find((x) => x.id === eSel.value)!;
    appState.applyElectrodeDefaults(e);
    renderParamsPage(root, go);
  });
  wSel.addEventListener('change', () => {
    appState.selectWorkpiece(pieces.find((x) => x.id === wSel.value)!);
    renderParamsPage(root, go);
  });
  selCard.append(
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, '焊条'), eSel),
      h('label', { class: 'field' }, h('span', {}, '工件'), wSel),
    ),
    !electrode || !piece ? h('p', { class: 'muted' }, '请先在焊材页和工件页各选择一项。') : h('span', { class: 'tag good' }, '对象已就绪'),
  );

  // 参数滑块
  const p = appState.params;
  const card = h('div', { class: 'card' }, h('h2', {}, '工艺参数调节'));

  const curVal = h('span', { class: 'val' });
  const volVal = h('span', { class: 'val' });
  const spdVal = h('span', { class: 'val' });
  const taVal = h('span', { class: 'val' });
  const waVal = h('span', { class: 'val' });

  const curRange = h('input', { type: 'range', min: '40', max: '260', step: '1', value: String(p.currentA) }) as HTMLInputElement;
  const volRange = h('input', { type: 'range', min: '14', max: '36', step: '0.5', value: String(p.voltageV) }) as HTMLInputElement;
  const spdRange = h('input', { type: 'range', min: '40', max: '260', step: '2', value: String(p.travelSpeedMmPerMin) }) as HTMLInputElement;
  const taRange = h('input', { type: 'range', min: '-45', max: '45', step: '1', value: String(p.travelAngleDeg) }) as HTMLInputElement;
  const waRange = h('input', { type: 'range', min: '-30', max: '30', step: '1', value: String(p.workAngleDeg) }) as HTMLInputElement;

  // 预测面板
  const predPen = h('div', { class: 'big' });
  const predRatio = h('div', {});
  const predHeat = h('div', {});
  const predBar = h('i', {}) as HTMLElement;
  const warn = h('div', { class: 'muted' });
  const rangeWarn = h('div', {});

  function refresh() {
    p.currentA = Number(curRange.value);
    p.voltageV = Number(volRange.value);
    p.travelSpeedMmPerMin = Number(spdRange.value);
    p.travelAngleDeg = Number(taRange.value);
    p.workAngleDeg = Number(waRange.value);
    curVal.textContent = `${p.currentA} A`;
    volVal.textContent = `${p.voltageV.toFixed(1)} V`;
    spdVal.textContent = `${p.travelSpeedMmPerMin} mm/min`;
    taVal.textContent = `${p.travelAngleDeg}°`;
    waVal.textContent = `${p.workAngleDeg}°`;
    appState.save();

    if (!piece || !electrode) return;
    const v = {
      currentA: p.currentA,
      voltageV: p.voltageV,
      travelSpeedMmPerMin: p.travelSpeedMmPerMin,
    };
    const d = penetrationMm(v, piece.thicknessMm);
    const ratio = penetrationRatio(v, piece.thicknessMm);
    predPen.textContent = `${d.toFixed(2)} mm`;
    predRatio.textContent = `熔深/板厚：${(ratio * 100).toFixed(0)}%（板厚 ${piece.thicknessMm}mm，烧穿阈值 ${(BURN_RATIO * 100).toFixed(0)}%）`;
    predHeat.textContent = `线能量：${heatInputPerMm(v).toFixed(1)} J/mm`;
    predBar.style.width = `${Math.min(100, ratio * 100)}%`;
    predBar.style.background = ratio > BURN_RATIO ? 'var(--bad)' : ratio > 0.7 ? 'var(--warn)' : 'var(--good)';
    if (ratio > BURN_RATIO) {
      warn.textContent = '⚠ 当前参数熔深已超过板厚，仿真中会出现烧穿，请降低电流或提高焊速。';
      warn.style.color = 'var(--bad)';
    } else if (ratio < 0.25) {
      warn.textContent = '⚠ 熔深过浅，焊缝可能未熔合，建议加大电流或降低焊速。';
      warn.style.color = 'var(--warn)';
    } else {
      warn.textContent = '熔深处于合理窗口。';
      warn.style.color = 'var(--good)';
    }
    const out = p.currentA < electrode.currentMin || p.currentA > electrode.currentMax;
    rangeWarn.replaceChildren(
      out
        ? h('span', { class: 'tag bad' }, `电流超出 ${electrode.model} Φ${electrode.diameterMm} 推荐范围 ${electrode.currentMin}-${electrode.currentMax}A，飞溅会明显增多`)
        : h('span', { class: 'tag good' }, `电流在焊条推荐范围 ${electrode.currentMin}-${electrode.currentMax}A 内`),
    );
  }

  for (const r of [curRange, volRange, spdRange, taRange, waRange]) r.addEventListener('input', refresh);

  card.append(
    h('div', { class: 'slider-row' }, h('span', {}, '焊接电流'), curRange, curVal),
    h('div', { class: 'slider-row' }, h('span', {}, '电弧电压'), volRange, volVal),
    h('div', { class: 'slider-row' }, h('span', {}, '焊接速度'), spdRange, spdVal),
    h('div', { class: 'slider-row' }, h('span', {}, '行走角'), taRange, taVal),
    h('div', { class: 'slider-row' }, h('span', {}, '工作角'), waRange, waVal),
    h('div', { class: 'bar' }, predBar),
  );

  const predCard = h('div', { class: 'card' },
    h('h2', {}, '熔深预测（标定模型，与仿真同公式）'),
    h('div', { class: 'report-grid' },
      h('div', { class: 'report-item' }, h('h3', {}, '预测熔深'), predPen),
      h('div', { class: 'report-item' }, h('h3', {}, '熔深比'), predRatio),
      h('div', { class: 'report-item' }, h('h3', {}, '线能量'), predHeat),
    ),
    h('div', { style: 'margin:12px 0' }, rangeWarn),
    warn,
    h('div', { class: 'row', style: 'margin-top:16px' },
      h('button', {
        class: 'btn primary',
        onclick: () => {
          if (!electrode || !piece) {
            toast('请先选择焊条和工件');
            return;
          }
          go('sim');
        },
      }, '进入焊接仿真 →'),
    ),
  );

  root.append(selCard, card, predCard);
  refresh();
}
