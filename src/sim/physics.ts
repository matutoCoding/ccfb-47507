/**
 * 焊接热物理核心（纯 TS，无 GPU/ DOM 依赖，可单元测试）
 *
 * 设计原则：
 * 1. 所有规律单调、可标定：电流↑ -> 热输入↑ -> 熔深↑，且存在明确烧穿阈值；
 * 2. GPU 端 WGSL 用同一套公式（逐镜像移植），这里只做 CPU 标定/测试与缺陷判定；
 * 3. 量纲：电流 A、电压 V、速度 mm/min、长度 mm、时间 s。
 */
import type { DefectReport, DefectSpot, WeldParams } from '../types';

/** 钢材热物理常数（Q235 低碳钢，工程近似值） */
export const STEEL = {
  /** 密度 kg/m3 */
  rho: 7850,
  /** 固相线 K */
  solidus: 1723,
  /** 液相线 K */
  liquidus: 1811,
  /** 室温 K */
  ambient: 300,
  /** 熔化潜热 J/kg */
  latentHeat: 272_000,
  /** 固态平均比热 J/(kg·K) */
  cp: 700,
  /** 导热系数 W/(m·K) */
  k: 45,
  /** 电弧效率（手工电弧焊 ~0.75） */
  arcEfficiency: 0.75,
} as const;

export interface HeatInputVars {
  currentA: number;
  voltageV: number;
  travelSpeedMmPerMin: number;
}

/** 净电弧功率 W */
export function arcPower(v: HeatInputVars): number {
  return STEEL.arcEfficiency * v.currentA * v.voltageV;
}

/** 单位长度热输入 J/mm（焊接工程常用式 E = ηUI/v） */
export function heatInputPerMm(v: HeatInputVars): number {
  const speedMmPerSec = Math.max(1, v.travelSpeedMmPerMin) / 60;
  return arcPower(v) / (speedMmPerSec * 1000);
}

/**
 * 熔深平衡模型（半椭球热源 + 薄板导热修正）。
 *
 * 依据 Adams / 准稳态移动热源近似：
 *   熔深 d 与 (ηUI / v) 的关系在厚板上近似 d ∝ (E / (ρ c ΔT))^0.5，
 *   薄板（2D 导热）转为 d 与热输入近线性；用厚度做双区插值过渡。
 *
 * 返回熔深 mm。kThin/kThick 为标定系数，使典型工艺窗口落在合理区间：
 * 100A/22V/100mm·min⁻¹ 在 6mm 板上熔深约 1.6~2mm。
 */
export function penetrationMm(v: HeatInputVars, thicknessMm: number): number {
  const E = heatInputPerMm(v); // J/mm
  const dT = STEEL.liquidus - STEEL.ambient;
  // 体积热容 J/(m3·K)
  const volHeat = STEEL.rho * STEEL.cp;
  // 特征熔深（m 级推导后换算 mm）：q'/(ρcΔT) 的量纲是 m2，开方得长度
  const thickScale = Math.sqrt((E * 1000) / (volHeat * dT)) * 1000; // mm，厚板区
  const thinScale = (E * 1000) / (2 * Math.PI * STEEL.k * dT) * 1000 * 2.2; // mm，薄板区
  // 板越薄越接近 2D 线性区，用相对板厚做平滑混合
  const w = 1 / (1 + Math.exp(-(thicknessMm - 5) / 1.8));
  const kThick = 0.62;
  const kThin = 0.55;
  const d = w * kThick * thickScale + (1 - w) * kThin * thinScale;
  return Math.max(0, d);
}

/** 熔深/板厚比，>=1 即理论烧穿 */
export function penetrationRatio(v: HeatInputVars, thicknessMm: number): number {
  return penetrationMm(v, thicknessMm) / Math.max(0.1, thicknessMm);
}

/** 熔池宽度 mm（电流主导，随热输入缓增；焊枪工作角偏离会拉宽并偏置） */
export function poolWidthMm(v: HeatInputVars, workAngleDeg = 0): number {
  const base = 1.6 + 0.011 * v.currentA; // 100A≈2.7, 200A≈3.8
  const angleEffect = 1 + 0.004 * Math.abs(workAngleDeg);
  return base * angleEffect;
}

/** 熔池长度 mm（速度越快池越拉长） */
export function poolLengthMm(v: HeatInputVars): number {
  return poolWidthMm(v) * (1.4 + v.travelSpeedMmPerMin / 400);
}

/**
 * 飞溅强度（单位时间颗粒数倍率）。
 * 短路/大电流/电弧过长都会显著增加飞溅：电压偏离与电流超推荐上限是主因。
 */
export function spatterIntensity(
  currentA: number,
  voltageV: number,
  electrodeMaxCurrent: number,
): number {
  const overload = Math.max(0, currentA - electrodeMaxCurrent) / Math.max(1, electrodeMaxCurrent);
  // 24V 为手工焊常见电弧电压中心，偏离即飞溅上升
  const arcMiss = Math.max(0, Math.abs(voltageV - 24) - 4) / 8;
  return 0.35 + 2.8 * overload + 1.6 * arcMiss;
}

/** 单步采样：给定瞬时参数与几何，返回归一化热状态，供 GPU 仿真与缺陷判定共用 */
export interface InstantState {
  penetration: number;
  penRatio: number;
  poolW: number;
  poolL: number;
  power: number;
  spatter: number;
  /** 是否熔化（功率足够建立熔池） */
  molten: boolean;
}

export function sampleState(
  p: WeldParams,
  thicknessMm: number,
  electrodeMaxCurrent: number,
): InstantState {
  const v = {
    currentA: p.currentA,
    voltageV: p.voltageV,
    travelSpeedMmPerMin: p.travelSpeedMmPerMin,
  };
  const penetration = penetrationMm(v, thicknessMm);
  const poolW = poolWidthMm(v, p.workAngleDeg);
  return {
    penetration,
    penRatio: penetration / Math.max(0.1, thicknessMm),
    poolW,
    poolL: poolLengthMm(v),
    power: arcPower(v),
    spatter: spatterIntensity(p.currentA, p.voltageV, electrodeMaxCurrent),
    molten: p.currentA >= 40 && p.voltageV >= 12,
  };
}

/* ---------------- 缺陷判定与评分 ---------------- */

export interface ColumnSample {
  /** 沿焊缝归一化位置 0..1 */
  x: number;
  /** 该列熔深比 */
  penRatio: number;
  /** 该列是否被焊道覆盖（电弧经过且起弧） */
  covered: boolean;
  /** 横向偏移 mm（相对焊缝中心） */
  lateralMm: number;
  /** 瞬时速度 mm/min */
  speed: number;
  /** 工作角绝对值 度 */
  workAngle: number;
  /** 行走角绝对值 度 */
  travelAngle: number;
  /** 该列飞溅落点数 */
  spatterHits: number;
  /** 该列参数越界 0/1 */
  paramBad: number;
}

/** 烧穿判定阈值：熔深比持续/瞬时超过该值 */
export const BURN_RATIO = 0.92;
/** 咬边角度阈值：工作角超过该值开始在对侧产生咬边 */
export const UNDERCUT_ANGLE = 12;
/** 未熔合熔深比下限 */
export const LACK_RATIO = 0.25;

function spotsFromMask(
  cols: ColumnSample[],
  pred: (c: ColumnSample) => boolean,
  severity: (c: ColumnSample) => number,
  minSeverity: number,
): DefectSpot[] {
  const out: DefectSpot[] = [];
  let runStart = -1;
  let runMax = 0;
  const flush = (end: number) => {
    if (runStart >= 0 && runMax >= minSeverity) {
      out.push({ x: (cols[runStart].x + cols[end].x) / 2, severity: Math.min(1, runMax) });
    }
    runStart = -1;
    runMax = 0;
  };
  cols.forEach((c, i) => {
    if (pred(c)) {
      if (runStart < 0) runStart = i;
      runMax = Math.max(runMax, severity(c));
    } else {
      flush(i - 1);
    }
  });
  flush(cols.length - 1);
  return out;
}

/**
 * 根据逐列采样生成缺陷报告。
 * 烧穿：熔深比 > 0.92；咬边：工作角持续偏大或速度过快导致熔池边缘失填；
 * 未熔合：已覆盖但熔深比 < 0.25；另统计覆盖率、直线度、速度稳定性与飞溅。
 */
export function evaluate(cols: ColumnSample[], totalSpatterHits: number, plateAreaMm2: number, spatterAreaMm2: number): DefectReport {
  const covered = cols.filter((c) => c.covered);
  const coverage = cols.length ? covered.length / cols.length : 0;

  const burnSpots = spotsFromMask(
    cols,
    (c) => c.covered && c.penRatio > BURN_RATIO,
    (c) => Math.max(0, (c.penRatio - BURN_RATIO) / 0.25),
    0.05,
  );
  const maxPen = cols.reduce((m, c) => Math.max(m, c.penRatio), 0);

  // 咬边：角度偏 + 高速，连续区段
  const underSpots = spotsFromMask(
    cols,
    (c) => c.covered && (c.workAngle > UNDERCUT_ANGLE || (c.speed > 220 && c.workAngle > 6)),
    (c) => Math.min(1, Math.max(0, c.workAngle - 6) / 18 + (c.speed > 220 ? 0.3 : 0)),
    0.1,
  );
  const underSeverity = underSpots.reduce((a, s) => a + s.severity, 0) / Math.max(1, cols.length);

  const lackSpots = spotsFromMask(
    cols,
    (c) => c.covered && c.penRatio < LACK_RATIO,
    (c) => Math.min(1, (LACK_RATIO - c.penRatio) / LACK_RATIO + 0.3),
    0.1,
  );
  const lackFraction = covered.length
    ? covered.filter((c) => c.penRatio < LACK_RATIO).length / covered.length
    : 0;

  const lateral = covered.map((c) => c.lateralMm);
  const meanLat = lateral.reduce((a, b) => a + b, 0) / (lateral.length || 1);
  const straightnessMm = Math.sqrt(
    lateral.reduce((a, b) => a + (b - meanLat) ** 2, 0) / (lateral.length || 1),
  );

  const speeds = covered.map((c) => c.speed);
  const meanSpeed = speeds.reduce((a, b) => a + b, 0) / (speeds.length || 1);
  const speedCv = meanSpeed > 0
    ? Math.sqrt(speeds.reduce((a, b) => a + (b - meanSpeed) ** 2, 0) / (speeds.length || 1)) / meanSpeed
    : 0;

  const paramViolation = cols.reduce((a, c) => a + c.paramBad, 0) / Math.max(1, cols.length);

  return {
    burnThrough: {
      count: burnSpots.length,
      spots: burnSpots,
      maxPenetrationRatio: Number(maxPen.toFixed(3)),
    },
    undercut: { severity: Number(underSeverity.toFixed(3)), spots: underSpots },
    lackOfFusion: { fraction: Number(lackFraction.toFixed(3)), spots: lackSpots },
    spatter: {
      count: totalSpatterHits,
      affectedAreaRatio: Number(Math.min(1, spatterAreaMm2 / Math.max(1, plateAreaMm2)).toFixed(4)),
    },
    coverage: Number(coverage.toFixed(3)),
    straightnessMm: Number(straightnessMm.toFixed(2)),
    speedCv: Number(speedCv.toFixed(3)),
    penetrationCurve: cols.map((c) => Number(c.penRatio.toFixed(3))),
    paramViolation: Number(paramViolation.toFixed(3)),
  };
}

/** 综合评分（百分制）与等级 */
export function scoreReport(r: DefectReport): { score: number; grade: import('../types').Grade } {
  let score = 100;
  // 烧穿最严重：每处扣分，且熔深超阈值越多越重
  score -= r.burnThrough.spots.reduce((a, s) => a + 18 + 22 * s.severity, 0);
  // 未熔合按比例扣
  score -= 38 * r.lackOfFusion.fraction;
  // 咬边
  score -= 45 * r.undercut.severity;
  // 飞溅面积
  score -= 220 * r.spatter.affectedAreaRatio;
  // 覆盖不全（漏焊是严重缺陷）
  score += (r.coverage - 1) * 60;
  // 直线度：标准差每 1mm 扣 6 分
  score -= 6 * r.straightnessMm;
  // 速度不稳
  score -= 12 * r.speedCv;
  // 参数越界
  score -= 14 * r.paramViolation;
  score = Math.round(Math.max(0, Math.min(100, score)));

  const grade = score >= 90 ? '优' : score >= 80 ? '良' : score >= 70 ? '中' : score >= 60 ? '及格' : '不及格';
  return { score, grade };
}
