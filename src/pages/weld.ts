// 焊接仿真页:鼠标控制焊枪,实时熔池/电弧/飞溅,自动缺陷判定与评分

import { WeldEngine } from '../sim/engine';
import { listElectrodes, listWorkpieces, addItem } from '../db';
import { loadParams, state } from '../state';
import { beadGeometry, judgeDefects, computeScore, clamp } from '../physics';
import { Electrode, Workpiece, WeldSegment, DefectType, DEFECT_NAMES, WeldRecord } from '../models';

const GROOVE_HALF: Record<string, number> = {
  'I形对接': 1.2, 'V形坡口': 4.5, 'X形坡口': 4.5, '角接': 2.5, '搭接': 2.5, 'T形接头': 2.5,
};

export function mountWeld(root: HTMLElement): (() => void) | void {
  const params = loadParams();
  if (!params) {
    root.innerHTML = `<div class="panel empty">请先在 <a href="#/params">参数页</a> 选择焊材、工件并设置参数。</div>`;
    return;
  }

  root.innerHTML = `
    <h2>焊接仿真</h2>
    <div id="weld-layout">
      <div id="weld-left">
        <canvas id="glcanvas"></canvas>
        <div id="weld-toolbar">
          <button id="w-finish" class="ghost">结束并评分</button>
          <button id="w-reset" class="ghost">重焊</button>
          <span class="muted">时间倍率:</span>
          <button class="ghost w-ts" data-ts="1">1×</button>
          <button class="ghost w-ts" data-ts="2">2×</button>
          <button class="ghost w-ts" data-ts="3">3×</button>
          <span class="hint">按住鼠标左键引弧并移动焊接 · 滚轮调整焊枪倾角</span>
        </div>
        <div class="hud">
          <div class="stat"><div class="v" id="h-fps">--</div><div class="k">帧率 FPS</div></div>
          <div class="stat"><div class="v" id="h-i">--</div><div class="k">电流 A</div></div>
          <div class="stat"><div class="v" id="h-u">--</div><div class="k">电压 V</div></div>
          <div class="stat"><div class="v" id="h-v">--</div><div class="k">焊速 mm/s</div></div>
          <div class="stat"><div class="v" id="h-d">--</div><div class="k">熔深 mm</div></div>
          <div class="stat"><div class="v" id="h-tilt">0°</div><div class="k">倾角偏差</div></div>
          <div class="stat"><div class="v" id="h-sp">0</div><div class="k">飞溅颗粒</div></div>
          <div class="stat"><div class="v" id="h-prog">0%</div><div class="k">焊缝进度</div></div>
        </div>
      </div>
      <div id="weld-right">
        <h3>横截面(实时)</h3>
        <canvas id="xsection"></canvas>
        <div id="w-info" class="panel" style="margin-top:10px"></div>
        <div id="w-defects"></div>
      </div>
    </div>`;

  let disposed = false;
  let cleanupFns: Array<() => void> = [];

  Promise.all([listElectrodes(), listWorkpieces()]).then(async ([electrodes, workpieces]) => {
    if (disposed) return;
    const electrode = electrodes.find(e => e.id === params.electrodeId) as Electrode | undefined;
    const workpiece = workpieces.find(w => w.id === params.workpieceId) as Workpiece | undefined;
    if (!electrode || !workpiece) {
      root.innerHTML = `<div class="panel empty">所选焊材或工件已被删除,请返回 <a href="#/params">参数页</a> 重新选择。</div>`;
      return;
    }

    const canvas = root.querySelector<HTMLCanvasElement>('#glcanvas')!;
    let engine: WeldEngine;
    try {
      engine = await WeldEngine.create(canvas, {
        plateLen: workpiece.length,
        plateWid: workpiece.width,
        grooveHalf: GROOVE_HALF[workpiece.groove] ?? 2,
      });
    } catch (err) {
      root.innerHTML = `<div class="panel empty">WebGPU 初始化失败:${(err as Error).message}</div>`;
      return;
    }
    if (disposed) { engine.dispose(); return; }
    (window as unknown as { __engine: WeldEngine }).__engine = engine; // 调试钩子

    engine.setHeat(params.current, params.voltage);
    engine.arcX = 12;
    engine.arcZ = workpiece.width / 2;

    root.querySelector<HTMLElement>('#w-info')!.innerHTML = `
      <div><b>${state.student}</b> · ${electrode.model} φ${electrode.diameter} · ${workpiece.name}</div>
      <div class="muted">${workpiece.thickness}mm ${workpiece.groove} · 目标焊速 ${params.speed}mm/s · 推荐电流 ${electrode.minCurrent}~${electrode.maxCurrent}A</div>`;

    // ─── 输入控制 ───
    let mouseDown = false;
    const onMove = (ev: MouseEvent) => {
      const p = engine.screenToMm(ev.clientX, ev.clientY);
      engine.arcX = clamp(p.x, 2, workpiece.length - 2);
      engine.arcZ = clamp(p.z, 4, workpiece.width - 4);
    };
    const onDown = (ev: MouseEvent) => { if (ev.button === 0) { mouseDown = true; onMove(ev); } };
    const onUp = () => { mouseDown = false; };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      engine.tilt = clamp(engine.tilt + Math.sign(ev.deltaY) * 2, -30, 30);
    };
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    cleanupFns.push(() => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('wheel', onWheel);
    });

    // ─── 焊接过程记录 ───
    const jointZ = workpiece.width / 2;
    const segments: WeldSegment[] = [];
    let lastSegX = 12;
    // 滑动窗口测速:对鼠标事件抖动更稳健
    const trail: Array<{ t: number; x: number; z: number }> = [];
    let speedEMA = 0;
    let timeScale = 1;
    let weldTime = 0;
    let finished = false;
    const defectTally: Record<DefectType, number> = { burn: 0, undercut: 0, coldlap: 0 };

    root.querySelectorAll('.w-ts').forEach(b => b.addEventListener('click', () => {
      timeScale = Number((b as HTMLElement).dataset.ts);
      root.querySelectorAll('.w-ts').forEach(x => x.classList.toggle('active', x === b));
    }));

    const xcanvas = root.querySelector<HTMLCanvasElement>('#xsection')!;
    const xctx = xcanvas.getContext('2d')!;

    const drawXSection = (depth: number, width: number, height: number, burn: boolean) => {const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = xcanvas.clientWidth * dpr, H = xcanvas.clientHeight * dpr;
      if (xcanvas.width !== W) { xcanvas.width = W; xcanvas.height = H; }
      xctx.clearRect(0, 0, W, H);
      const t = workpiece.thickness;
      const scale = (H * 0.52) / t;         // 板厚占画布 52%
      const yTop = H * 0.30;                 // 上表面位置
      const cx = W / 2;
      // 板
      xctx.fillStyle = '#3a4150';
      xctx.fillRect(W * 0.06, yTop, W * 0.88, t * scale);
      // 坡口示意
      xctx.fillStyle = '#14171c';
      const gw = (GROOVE_HALF[workpiece.groove] ?? 2) * scale * 0.6;
      xctx.beginPath();
      xctx.moveTo(cx - gw, yTop); xctx.lineTo(cx + gw, yTop);
      xctx.lineTo(cx + gw * 0.3, yTop + t * scale * 0.5); xctx.lineTo(cx - gw * 0.3, yTop + t * scale * 0.5);
      xctx.closePath(); xctx.fill();
      // 熔池(熔深,向板内)
      if (engine.arcOn && depth > 0.1) {
        const pw = (width / 2) * scale * 0.6;
        const pd = Math.min(depth, t * 1.05) * scale;
        const grad = xctx.createRadialGradient(cx, yTop, 1, cx, yTop, Math.max(pw, pd));
        grad.addColorStop(0, '#fff3d0'); grad.addColorStop(0.4, '#ff8c1a'); grad.addColorStop(1, '#a12000');
        xctx.fillStyle = grad;
        xctx.beginPath();
        xctx.moveTo(cx - pw, yTop);
        xctx.bezierCurveTo(cx - pw, yTop + pd * 1.5, cx + pw, yTop + pd * 1.5, cx + pw, yTop);
        xctx.closePath(); xctx.fill();
        // 余高(向上)
        xctx.fillStyle = '#c8ccd4';
        xctx.beginPath();
        xctx.moveTo(cx - pw * 0.9, yTop);
        xctx.bezierCurveTo(cx - pw * 0.9, yTop - height * scale * 1.5, cx + pw * 0.9, yTop - height * scale * 1.5, cx + pw * 0.9, yTop);
        xctx.closePath(); xctx.fill();
      }
      // 烧穿指示
      if (burn) {
        xctx.fillStyle = '#ff4d4d';
        xctx.font = `bold ${13 * dpr}px sans-serif`;
        xctx.textAlign = 'center';
        xctx.fillText('烧 穿!', cx, yTop + t * scale + 16 * dpr);
      }
      // 焊条
      const tilt = engine.tilt * Math.PI / 180;
      xctx.strokeStyle = '#8a8578'; xctx.lineWidth = 4 * dpr;
      xctx.beginPath();
      xctx.moveTo(cx, yTop - 2);
      xctx.lineTo(cx + Math.sin(tilt) * 60 * dpr, yTop - Math.cos(tilt) * 60 * dpr);
      xctx.stroke();
      // 标注
      xctx.fillStyle = '#8b96a6'; xctx.font = `${11 * dpr}px sans-serif`; xctx.textAlign = 'left';
      xctx.fillText(`板厚 ${t}mm`, W * 0.06, yTop + t * scale + 14 * dpr);
      xctx.textAlign = 'right';
      xctx.fillText(`熔深 ${depth.toFixed(1)}mm`, W * 0.94, yTop + t * scale + 14 * dpr);
    };

    // ─── 结束评分 ───
    const finish = async () => {
      if (finished) return;
      finished = true;
      engine.arcOn = false;
      const L = Math.max(segments.length * 2, 1);
      const burnLen = defectTally.burn * 2;
      const undercutLen = defectTally.undercut * 2;
      const coldlapLen = defectTally.coldlap * 2;
      const meanOffset = segments.length
        ? segments.reduce((s, g) => s + Math.abs(g.offset), 0) / segments.length : 0;
      const { score, grade } = computeScore({
        weldLength: L, burnLen, undercutLen, coldlapLen,
        spatterCount: engine.spatterEmitted, meanOffset,
      });
      const burnSections = segments.filter(s => s.defects.includes('burn')).length;
      const rec: WeldRecord = {
        date: Date.now(),
        student: state.student,
        electrodeModel: electrode!.model, diameter: electrode!.diameter,
        workpieceName: workpiece!.name, thickness: workpiece!.thickness, groove: workpiece!.groove,
        current: params.current, voltage: params.voltage, speed: params.speed,
        score, grade,
        burnCount: burnSections,
        undercutLen, coldlapLen,
        spatterCount: engine.spatterEmitted,
        weldLength: L, duration: Math.round(weldTime),
        segments,
      };
      await addItem('records', rec);
      state.lastRecord = rec;
      location.hash = '#/inspect';
    };

    root.querySelector('#w-finish')!.addEventListener('click', finish);
    root.querySelector('#w-reset')!.addEventListener('click', () => {
      engine.reset();
      segments.length = 0;
      lastSegX = 12; engine.arcX = 12; engine.arcZ = jointZ;
      defectTally.burn = defectTally.undercut = defectTally.coldlap = 0;
      weldTime = 0;
      root.querySelector('#w-defects')!.innerHTML = '';
    });

    // ─── 主循环 ───
    let lastT = performance.now();
    let fpsEMA = 60;
    let hudTick = 0;
    let raf = 0;
    const hFps = root.querySelector<HTMLElement>('#h-fps')!;
    const hI = root.querySelector<HTMLElement>('#h-i')!;
    const hU = root.querySelector<HTMLElement>('#h-u')!;
    const hV = root.querySelector<HTMLElement>('#h-v')!;
    const hD = root.querySelector<HTMLElement>('#h-d')!;
    const hTilt = root.querySelector<HTMLElement>('#h-tilt')!;
    const hSp = root.querySelector<HTMLElement>('#h-sp')!;
    const hProg = root.querySelector<HTMLElement>('#h-prog')!;
    const defectBox = root.querySelector<HTMLElement>('#w-defects')!;

    let curGeo = beadGeometry({ current: params.current, voltage: params.voltage, speed: params.speed, thickness: workpiece.thickness, diameter: electrode.diameter, offset: 0, tilt: 0 });

    const loop = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastT) / 1000, 0.1);
      lastT = now;
      fpsEMA = fpsEMA * 0.95 + (1 / Math.max(dt, 1e-4)) * 0.05;

      engine.arcOn = mouseDown && !finished;
      const simDt = dt * timeScale;
      if (engine.arcOn) weldTime += simDt;

      // 瞬时焊速:0.3s 滑动窗口内位移 / 时间
      trail.push({ t: now, x: engine.arcX, z: engine.arcZ });
      while (trail.length > 2 && now - trail[0].t > 300) trail.shift();
      let instSpeed = 0;
      if (engine.arcOn && trail.length >= 2) {
        const a = trail[0], b = trail[trail.length - 1];
        const span = (b.t - a.t) / 1000;
        if (span > 0.05) instSpeed = Math.hypot(b.x - a.x, b.z - a.z) / span;
      }
      if (engine.arcOn) {
        speedEMA = speedEMA * 0.7 + instSpeed * 0.3;
      } else {
        speedEMA *= 0.9;
      }

      const offset = engine.arcZ - jointZ;
      if (engine.arcOn) {
        curGeo = beadGeometry({
          current: params.current, voltage: params.voltage,
          speed: clamp(speedEMA, 0.3, 30),
          thickness: workpiece.thickness, diameter: electrode.diameter,
          offset, tilt: engine.tilt,
        });
      }

      // 每前进 2mm 记一个截面
      if (engine.arcOn && engine.arcX - lastSegX >= 2 && segments.length < 1100) {
        lastSegX = engine.arcX;
        const defects = judgeDefects(
          { current: params.current, voltage: params.voltage, speed: clamp(speedEMA, 0.3, 30), thickness: workpiece.thickness, diameter: electrode.diameter, offset, tilt: engine.tilt },
          curGeo);
        for (const d of defects) defectTally[d]++;
        segments.push({
          x: engine.arcX, offset, speed: speedEMA,
          depth: curGeo.depth, width: curGeo.width, height: curGeo.height,
          undercut: curGeo.undercut, defects,
        });
        engine.addBeadSection(engine.arcX, engine.arcZ, curGeo.width, curGeo.height, defects.includes('burn'));
        if (defects.length) {
          const tag = document.createElement('div');
          tag.className = `defect-item ${defects[0]}`;
          tag.textContent = `x=${engine.arcX.toFixed(0)}mm:${defects.map(d => DEFECT_NAMES[d]).join('、')}`;
          defectBox.prepend(tag);
          while (defectBox.children.length > 6) defectBox.lastChild!.remove();
        }
      }

      engine.frame(dt, timeScale, curGeo.spatterRate);

      // HUD
      if (++hudTick % 10 === 0) {
        hFps.textContent = fpsEMA.toFixed(0);
        hFps.className = fpsEMA >= 45 ? 'v ok' : 'v bad';
        hI.textContent = String(params.current);
        hU.textContent = String(params.voltage);
        hV.textContent = speedEMA.toFixed(1);
        hV.className = Math.abs(speedEMA - params.speed) < 1.5 ? 'v ok' : 'v warn';
        hD.textContent = engine.arcOn ? curGeo.depth.toFixed(1) : '—';
        hD.className = engine.arcOn && curGeo.depth >= workpiece.thickness * 0.98 ? 'v bad' : 'v';
        hTilt.textContent = `${engine.tilt.toFixed(0)}°`;
        hSp.textContent = String(engine.spatterEmitted);
        hProg.textContent = `${Math.round(clamp((engine.arcX - 12) / (workpiece.length - 24), 0, 1) * 100)}%`;
      }
      const burnNow = engine.arcOn && curGeo.depth >= workpiece.thickness * 0.98;
      drawXSection(engine.arcOn ? curGeo.depth : 0, curGeo.width, curGeo.height, burnNow);

      // 焊到末端自动结束
      if (!finished && engine.arcX >= workpiece.length - 6 && segments.length > 10) {
        finish();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    cleanupFns.push(() => { cancelAnimationFrame(raf); engine.dispose(); });
  });

  return () => {
    disposed = true;
    cleanupFns.forEach(f => f());
  };
}
