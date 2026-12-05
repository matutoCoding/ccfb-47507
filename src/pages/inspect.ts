// 焊缝检查页:焊缝全貌、缺陷定位、横截面分析、评分细目

import { state } from '../state';
import { listRecords } from '../db';
import { WeldRecord, DEFECT_NAMES, DefectType } from '../models';

const DEFECT_COLOR: Record<DefectType, string> = {
  burn: '#ff4d4d', undercut: '#ffb020', coldlap: '#2ea6ff',
};

export function mountInspect(root: HTMLElement): void {
  root.innerHTML = `<h2>焊缝检查</h2><div id="i-wrap" class="panel empty">加载中…</div>`;

  (async () => {
    let rec = state.lastRecord;
    if (!rec) {
      const all = await listRecords();
      if (all.length) rec = all.sort((a, b) => b.date - a.date)[0];
    }
    const wrap = root.querySelector<HTMLElement>('#i-wrap')!;
    if (!rec) {
      wrap.innerHTML = `还没有焊接记录,请先到 <a href="#/weld">焊接仿真</a> 完成一次练习。`;
      return;
    }
    renderInspect(wrap, rec);
  })();
}

function renderInspect(wrap: HTMLElement, rec: WeldRecord) {
  wrap.className = '';
  wrap.innerHTML = `
    <div class="panel">
      <div style="display:flex;align-items:baseline;gap:18px;flex-wrap:wrap">
        <span class="score-big ${rec.score >= 80 ? 'v ok' : rec.score >= 60 ? 'v warn' : 'v bad'}">${rec.score}</span>
        <span class="grade">${rec.grade}</span>
        <span class="muted">${rec.student} · ${new Date(rec.date).toLocaleString('zh-CN')} · ${rec.workpieceName}(${rec.thickness}mm ${rec.groove}) · ${rec.electrodeModel} φ${rec.diameter} · ${rec.current}A/${rec.voltage}V</span>
      </div>
      <div class="hud" style="margin-top:12px">
        <div class="stat"><div class="v bad">${rec.burnCount}</div><div class="k">烧穿段数</div></div>
        <div class="stat"><div class="v warn">${rec.undercutLen.toFixed(0)}</div><div class="k">咬边长度 mm</div></div>
        <div class="stat"><div class="v">${rec.coldlapLen.toFixed(0)}</div><div class="k">未熔合长度 mm</div></div>
        <div class="stat"><div class="v">${rec.spatterCount}</div><div class="k">飞溅颗粒</div></div>
        <div class="stat"><div class="v">${rec.weldLength.toFixed(0)}</div><div class="k">焊缝长 mm</div></div>
        <div class="stat"><div class="v">${rec.duration}s</div><div class="k">焊接用时</div></div>
      </div>
    </div>
    <div id="inspect-layout">
      <div style="flex:1;min-width:320px">
        <div class="panel">
          <h3>焊缝全貌(俯视,点击缺陷点查看横截面)</h3>
          <canvas id="inspect-canvas"></canvas>
          <div class="hint">
            <span class="tag" style="border-color:#ff4d4d;color:#ff4d4d">● 烧穿</span>
            <span class="tag" style="border-color:#ffb020;color:#ffb020">● 咬边</span>
            <span class="tag" style="border-color:#2ea6ff;color:#2ea6ff">● 未熔合</span>
          </div>
        </div>
      </div>
      <div style="width:320px">
        <div class="panel"><h3>横截面分析 <span class="muted" id="i-xpos"></span></h3>
          <canvas id="i-xsection" style="width:100%;height:180px;background:#0a0c10;border-radius:8px"></canvas>
          <div id="i-xinfo" style="margin-top:8px"></div>
        </div>
        <div class="panel"><h3>缺陷记录</h3><div id="i-defects"></div></div>
      </div>
    </div>
    <div style="margin-top:4px"><button onclick="location.hash='#/weld'">再焊一次</button>
    <button class="ghost" onclick="location.hash='#/scores'">查看全部成绩</button></div>`;

  // ─── 焊缝全貌 ───
  const cv = wrap.querySelector<HTMLCanvasElement>('#inspect-canvas')!;
  const segs = rec.segments;
  const plateLen = segs.length ? Math.max(...segs.map(s => s.x)) + 20 : 220;
  let selected = -1;

  function drawOverview() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.clientWidth * dpr, H = cv.clientHeight * dpr;
    if (cv.width !== W) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, W, H);
    const pad = 24 * dpr;
    const sx = (W - 2 * pad) / plateLen;
    const midY = H / 2;
    const zScale = 3 * dpr; // 横向偏移放大显示
    // 板
    c.fillStyle = '#2a3140';
    c.fillRect(pad, H * 0.15, plateLen * sx, H * 0.7);
    // 焊缝中心线
    c.strokeStyle = '#4a5468'; c.setLineDash([6 * dpr, 6 * dpr]);
    c.beginPath(); c.moveTo(pad, midY); c.lineTo(pad + plateLen * sx, midY); c.stroke();
    c.setLineDash([]);
    // 焊道
    if (segs.length > 1) {
      c.strokeStyle = '#7c8494'; c.lineWidth = 8 * dpr; c.lineJoin = 'round';
      c.beginPath();
      segs.forEach((s, i) => {
        const x = pad + s.x * sx, y = midY + s.offset * zScale;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      });
      c.stroke();
    }
    // 缺陷点
    segs.forEach((s, i) => {
      if (!s.defects.length) return;
      const x = pad + s.x * sx, y = midY + s.offset * zScale;
      c.fillStyle = DEFECT_COLOR[s.defects[0]];
      c.beginPath(); c.arc(x, y, (i === selected ? 7 : 4.5) * dpr, 0, Math.PI * 2); c.fill();
      if (i === selected) {
        c.strokeStyle = '#fff'; c.lineWidth = 1.5 * dpr;
        c.beginPath(); c.arc(x, y, 9 * dpr, 0, Math.PI * 2); c.stroke();
      }
    });
    // 刻度
    c.fillStyle = '#8b96a6'; c.font = `${10 * dpr}px sans-serif`; c.textAlign = 'center';
    for (let x = 0; x <= plateLen; x += 50) {
      c.fillText(`${x}`, pad + x * sx, H * 0.15 - 6 * dpr);
    }
  }

  function drawXSection(idx: number) {
    const xc = wrap.querySelector<HTMLCanvasElement>('#i-xsection')!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = xc.clientWidth * dpr, H = xc.clientHeight * dpr;
    if (xc.width !== W) { xc.width = W; xc.height = H; }
    const c = xc.getContext('2d')!;
    c.clearRect(0, 0, W, H);
    const s = segs[idx];
    if (!s) return;
    const t = rec.thickness;
    const scale = (H * 0.52) / t;
    const yTop = H * 0.28;
    const cx = W / 2;
    c.fillStyle = '#3a4150';
    c.fillRect(W * 0.06, yTop, W * 0.88, t * scale);
    // 熔合区(向板内)
    const pw = (s.width / 2) * scale * 0.6;
    const pd = Math.min(s.depth, t * 1.02) * scale;
    c.fillStyle = s.defects.includes('burn') ? '#5a1010' : '#b85a18';
    c.beginPath();
    c.moveTo(cx - pw, yTop);
    c.bezierCurveTo(cx - pw, yTop + pd * 1.5, cx + pw, yTop + pd * 1.5, cx + pw, yTop);
    c.closePath(); c.fill();
    // 余高(向上)
    c.fillStyle = '#c8ccd4';
    c.beginPath();
    c.moveTo(cx - pw * 0.9, yTop);
    c.bezierCurveTo(cx - pw * 0.9, yTop - s.height * scale * 1.5, cx + pw * 0.9, yTop - s.height * scale * 1.5, cx + pw * 0.9, yTop);
    c.closePath(); c.fill();
    // 咬边缺口
    if (s.undercut > 0.5) {
      c.fillStyle = '#0a0c10';
      const ud = s.undercut * scale;
      c.beginPath(); c.arc(cx - pw, yTop, ud, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(cx + pw, yTop, ud, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = '#8b96a6'; c.font = `${11 * dpr}px sans-serif`; c.textAlign = 'left';
    c.fillText(`板厚 ${t}mm`, W * 0.06, yTop + t * scale + 14 * dpr);
    c.textAlign = 'right';
    c.fillText(`熔深 ${s.depth.toFixed(1)}mm`, W * 0.94, yTop + t * scale + 14 * dpr);
    const info = wrap.querySelector<HTMLElement>('#i-xinfo')!;
    info.innerHTML = `
      <div>熔宽 ${s.width.toFixed(1)}mm · 余高 ${s.height.toFixed(1)}mm · 焊速 ${s.speed.toFixed(1)}mm/s</div>
      <div>跑偏 ${Math.abs(s.offset).toFixed(1)}mm · 咬边 ${s.undercut.toFixed(2)}mm</div>
      <div style="margin-top:4px">${s.defects.length
        ? s.defects.map(d => `<span class="tag" style="border-color:${DEFECT_COLOR[d]};color:${DEFECT_COLOR[d]}">${DEFECT_NAMES[d]}</span>`).join(' ')
        : '<span class="tag ok">成形良好</span>'}</div>`;
    wrap.querySelector<HTMLElement>('#i-xpos')!.textContent = `@ x=${s.x.toFixed(0)}mm`;
  }

  // 缺陷列表
  const defectSegs = segs.map((s, i) => ({ s, i })).filter(x => x.s.defects.length);
  const box = wrap.querySelector<HTMLElement>('#i-defects')!;
  box.innerHTML = defectSegs.length
    ? defectSegs.slice(0, 30).map(({ s, i }) => `
      <div class="defect-item ${s.defects[0]}" data-i="${i}" style="cursor:pointer">
        x=${s.x.toFixed(0)}mm · ${s.defects.map(d => DEFECT_NAMES[d]).join('、')}
        <span class="muted">(熔深${s.depth.toFixed(1)}mm,焊速${s.speed.toFixed(1)}mm/s)</span>
      </div>`).join('')
    : '<div class="empty">无缺陷,焊缝成形良好!</div>';

  function select(i: number) {
    selected = i;
    drawOverview();
    drawXSection(i);
  }
  box.querySelectorAll('[data-i]').forEach(el => el.addEventListener('click', () => select(Number((el as HTMLElement).dataset.i))));
  cv.addEventListener('click', ev => {
    // 找最近的缺陷段
    const rect = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pad = 24 * dpr;
    const sx = (rect.width * dpr - 2 * pad) / plateLen;
    const clickX = ((ev.clientX - rect.left) * dpr - pad) / sx;
    let best = -1, bestD = 12;
    segs.forEach((s, i) => {
      if (!s.defects.length) return;
      const d = Math.abs(s.x - clickX);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) select(best);
  });

  // 默认选中第一个缺陷,否则中间段
  select(defectSegs.length ? defectSegs[0].i : Math.floor(segs.length / 2));
  window.addEventListener('resize', drawOverview);
}
