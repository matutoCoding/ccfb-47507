import { electrodeStore, sessionStore, uid, workpieceStore } from '../data/db';
import type { SessionRecord } from '../types';
import { WeldingEngine, type EngineTelemetry } from '../sim/WeldingEngine';
import { clear, h, toast } from './dom';
import { appState } from './state';

export async function renderSimPage(root: HTMLElement, go: (route: string) => void): Promise<void> {
  clear(root);
  const [electrodes, pieces] = await Promise.all([electrodeStore.list(), workpieceStore.list()]);
  const electrode = electrodes.find((e) => e.id === appState.electrodeId) ?? electrodes[0];
  const piece = pieces.find((w) => w.id === appState.workpieceId) ?? pieces[0];

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '焊接仿真练习'),
      h('p', {}, `学员：${appState.studentName} ｜ ${electrode.model} Φ${electrode.diameterMm} ｜ ${piece.name}`),
    ),
  );

  if (!(await WeldingEngine.isSupported())) {
    root.append(h('div', { class: 'card empty' },
      h('h2', {}, '当前浏览器不支持 WebGPU'),
      h('p', {}, '请使用 113 版以上的 Chrome 或 Edge，并在 chrome://flags 中启用 WebGPU 后刷新。'),
    ));
    return;
  }

  const canvas = h('canvas', { id: 'simCanvas' }) as HTMLCanvasElement;
  const wrap = h('div', { class: 'canvas-wrap' }, canvas);

  // HUD chips
  const fpsChip = h('div', { class: 'chip' }, 'FPS ', h('b', { class: 'fps-ok' }, '--'));
  const penChip = h('div', { class: 'chip' }, '熔深比 ', h('b', {}, '0%'));
  const spdChip = h('div', { class: 'chip' }, '速度 ', h('b', {}, '0'));
  const hitChip = h('div', { class: 'chip' }, '飞溅落痕 ', h('b', {}, '0'));
  const qualityChip = h('div', { class: 'chip' }, '画质 ', h('b', {}, '高'));
  wrap.append(h('div', { class: 'hud' }, fpsChip, penChip, spdChip, hitChip, qualityChip));

  // 侧栏
  const arcBtn = h('button', { class: 'arc-btn arc-off' }, '按住或点击起弧') as HTMLButtonElement;
  const resetBtn = h('button', { class: 'btn' }, '重置试板');
  const finishBtn = h('button', { class: 'btn primary' }, '结束并检查焊缝');
  const sideMetrics = h('div', { class: 'card' }, h('h2', {}, '实时数据'));
  const mPen = h('b', {}, '0%');
  const mPool = h('b', {}, '-- mm');
  const mSpeed = h('b', {}, '0 mm/min');
  const mHits = h('b', {}, '0 颗');
  const mTarget = h('b', {}, `${appState.params.travelSpeedMmPerMin} mm/min`);
  sideMetrics.append(
    metric('瞬时熔深比', mPen),
    metric('熔池宽度', mPool),
    metric('实际移动速度', mSpeed),
    metric('目标引导速度', mTarget),
    metric('飞溅落板颗粒', mHits),
  );

  const paramCard = h('div', { class: 'card' },
    h('h2', {}, '当前参数'),
    metric('电流', h('b', {}, `${appState.params.currentA} A`)),
    metric('电压', h('b', {}, `${appState.params.voltageV} V`)),
    metric('焊速设定', h('b', {}, `${appState.params.travelSpeedMmPerMin} mm/min`)),
    metric('行走角', h('b', {}, `${appState.params.travelAngleDeg}°`)),
    metric('工作角', h('b', {}, `${appState.params.workAngleDeg}°`)),
  );

  const helpCard = h('div', { class: 'card' },
    h('h2', {}, '操作说明'),
    h('div', { class: 'help' },
      h('div', {}, '① 鼠标移动控制焊枪位置，'),
      h('div', {}, '② 按住左键拖动 = 起弧焊接，松开收弧；也可点按钮锁定起弧。'),
      h('div', {}, '③ 滚轮调工作角，Shift+滚轮调行走角；'),
      h('div', {}, '④ 键盘 ', kbd('Q'), '/', kbd('E'), ' 调工作角，', kbd('W'), '/', kbd('S'), ' 调行走角。'),
      h('div', {}, '⑤ 沿蓝色引导线匀速走枪，观察熔池、电弧光与飞溅。'),
      h('div', {}, '⑥ 烧穿处板材发黑穿孔，飞溅颗粒落板留疤。'),
    ),
  );

  const side = h('div', { class: 'side-panel' },
    arcBtn,
    h('div', { class: 'row' }, resetBtn, finishBtn),
    sideMetrics,
    paramCard,
    helpCard,
  );
  root.append(h('div', { class: 'sim-layout' }, wrap, side));

  const engine = new WeldingEngine(canvas, piece, electrode, { ...appState.params });
  let engineReady = false;
  try {
    await engine.init();
    engine.resize();
    engineReady = true;
  } catch (err) {
    wrap.replaceChildren(h('div', { class: 'empty' }, `WebGPU 初始化失败：${(err as Error).message}`));
    return;
  }

  const ro = new ResizeObserver(() => engine.resize());
  ro.observe(canvas);

  engine.onQualityChange = (q) => {
    qualityChip.querySelector('b')!.textContent = q === 'high' ? '高' : q === 'medium' ? '中（自动）' : '低（自动）';
    toast(`帧率低于 45，已自动切换到${q === 'medium' ? '中' : '低'}画质保帧率`);
  };

  engine.onTelemetry = (t: EngineTelemetry) => {
    const fpsEl = fpsChip.querySelector('b')!;
    fpsEl.textContent = String(Math.round(t.fps));
    fpsEl.className = t.fps >= 45 ? 'fps-ok' : 'fps-bad';
    penChip.querySelector('b')!.textContent = `${Math.round(t.penRatio * 100)}%`;
    spdChip.querySelector('b')!.textContent = `${Math.round(t.speed)}`;
    hitChip.querySelector('b')!.textContent = String(t.spatterHits);
    mPen.textContent = `${Math.round(t.penRatio * 100)}%`;
    mPen.style.color = t.penRatio > 0.92 ? 'var(--bad)' : t.penRatio < 0.25 ? 'var(--warn)' : 'var(--good)';
    mPool.textContent = `${t.poolW.toFixed(1)} mm`;
    mSpeed.textContent = `${Math.round(t.speed)} mm/min`;
    mHits.textContent = `${t.spatterHits} 颗`;
  };

  // 起弧按钮：点击切换锁定；按住画布左键也会起弧
  let arcLocked = false;
  const syncArc = () => {
    const on = arcLocked || canvas.matches(':active');
    engine.setArc(on);
    arcBtn.textContent = on ? '● 电弧燃烧中（点击收弧）' : '点击锁定起弧';
    arcBtn.className = `arc-btn ${on ? 'arc-on' : 'arc-off'}`;
  };
  arcBtn.addEventListener('click', () => {
    arcLocked = !arcLocked;
    syncArc();
  });
  canvas.addEventListener('pointerdown', () => {
    engine.setArc(true);
    syncArc();
  });
  canvas.addEventListener('pointerup', () => {
    engine.setArc(arcLocked);
    syncArc();
  });

  resetBtn.addEventListener('click', () => {
    engine.resetSimulation();
    arcLocked = false;
    syncArc();
    toast('试板已重置，参数保持不变');
  });

  let finishing = false;
  finishBtn.addEventListener('click', async () => {
    if (finishing) return;
    finishing = true;
    finishBtn.disabled = true;
    try {
      const result = await engine.finish();
      const record: SessionRecord = {
        id: uid('s'),
        studentName: appState.studentName,
        startedAt: Date.now() - result.durationSec * 1000,
        durationSec: result.durationSec,
        electrodeId: electrode.id,
        electrodeLabel: `${electrode.model} Φ${electrode.diameterMm}`,
        workpieceId: piece.id,
        workpieceLabel: piece.name,
        params: engine.getParams(),
        score: result.score,
        grade: result.grade,
        report: result.report,
        avgFps: result.avgFps,
        thumbnail: result.thumbnail,
      };
      await sessionStore.save(record);
      appState.lastSessionId = record.id;
      toast(`练习已保存：${result.score} 分（${result.grade}）`);
      ro.disconnect();
      engine.destroy();
      go('inspect');
    } catch (err) {
      finishing = false;
      finishBtn.disabled = false;
      toast(`保存失败：${(err as Error).message}`);
    }
  });

  engine.start();
  syncArc();
  void engineReady;
}

function metric(label: string, valueEl: HTMLElement) {
  return h('div', { class: 'metric' }, h('span', {}, label), valueEl);
}
function kbd(k: string) {
  return h('kbd', {}, k);
}
