/**
 * 物理标定单元测试：node --test
 * 重点保证：电流加大熔深单调变深、烧穿阈值可触发、缺陷判定与评分联动。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BURN_RATIO,
  LACK_RATIO,
  arcPower,
  evaluate,
  heatInputPerMm,
  penetrationMm,
  penetrationRatio,
  poolWidthMm,
  sampleState,
  scoreReport,
  spatterIntensity,
  type ColumnSample,
} from '../src/sim/physics.ts';
import type { WeldParams } from '../src/types.ts';

const baseParams = (over: Partial<WeldParams> = {}): WeldParams => ({
  currentA: 120,
  voltageV: 24,
  travelSpeedMmPerMin: 120,
  travelAngleDeg: 10,
  workAngleDeg: 0,
  ...over,
});

test('电弧功率与线能量随电流电压单调上升', () => {
  const a = arcPower({ currentA: 100, voltageV: 22, travelSpeedMmPerMin: 100 });
  const b = arcPower({ currentA: 160, voltageV: 26, travelSpeedMmPerMin: 100 });
  assert.ok(b > a);
  const e1 = heatInputPerMm({ currentA: 100, voltageV: 22, travelSpeedMmPerMin: 120 });
  const e2 = heatInputPerMm({ currentA: 100, voltageV: 22, travelSpeedMmPerMin: 60 });
  assert.ok(e2 > e1, '焊速减半，单位长度热输入应翻倍上升');
});

test('核心规律：电流加大，熔深单调变深（多板厚）', () => {
  for (const thickness of [3, 6, 10, 16]) {
    const currents = [60, 80, 100, 120, 150, 180, 220, 260];
    const depths = currents.map((c) =>
      penetrationMm({ currentA: c, voltageV: 24, travelSpeedMmPerMin: 120 }, thickness),
    );
    for (let i = 1; i < depths.length; i++) {
      assert.ok(depths[i] > depths[i - 1], `板厚${thickness}: 电流${currents[i]}A 熔深应大于 ${currents[i - 1]}A`);
    }
    // 全程为正且有限
    assert.ok(depths.every((d) => d > 0 && Number.isFinite(d)));
  }
});

test('熔深随焊速提高而变浅、随电压提高而变深', () => {
  const slow = penetrationMm({ currentA: 140, voltageV: 24, travelSpeedMmPerMin: 60 }, 8);
  const fast = penetrationMm({ currentA: 140, voltageV: 24, travelSpeedMmPerMin: 220 }, 8);
  assert.ok(slow > fast);
  const lowV = penetrationMm({ currentA: 140, voltageV: 18, travelSpeedMmPerMin: 120 }, 8);
  const highV = penetrationMm({ currentA: 140, voltageV: 30, travelSpeedMmPerMin: 120 }, 8);
  assert.ok(highV > lowV);
});

test('薄板大电流触发烧穿阈值，厚板同参数不烧穿', () => {
  const v = { currentA: 220, voltageV: 28, travelSpeedMmPerMin: 80 };
  const thin = penetrationRatio(v, 3);
  const thick = penetrationRatio(v, 16);
  assert.ok(thin > BURN_RATIO, `3mm 板大电流熔深比 ${thin} 应超过烧穿阈值`);
  assert.ok(thick < BURN_RATIO, `16mm 厚板同参数不应烧穿，实际 ${thick}`);
});

test('小电流厚板落入未熔合区间', () => {
  const r = penetrationRatio({ currentA: 60, voltageV: 18, travelSpeedMmPerMin: 200 }, 12);
  assert.ok(r < LACK_RATIO, `小电流快焊熔深比 ${r} 应低于未熔合阈值`);
});

test('典型工艺窗口的熔深落在工程合理区间', () => {
  // 120A/24V/120mm·min⁻¹，6mm Q235，手工电弧焊常见熔深 1~3mm
  const d = penetrationMm({ currentA: 120, voltageV: 24, travelSpeedMmPerMin: 120 }, 6);
  assert.ok(d > 0.8 && d < 3.5, `典型工艺熔深 ${d}mm 应在 0.8~3.5mm`);
});

test('熔池宽度随电流增大、随工作角偏离拉宽', () => {
  const w1 = poolWidthMm({ currentA: 90, voltageV: 22, travelSpeedMmPerMin: 100 });
  const w2 = poolWidthMm({ currentA: 200, voltageV: 26, travelSpeedMmPerMin: 100 });
  assert.ok(w2 > w1);
  const wAngle = poolWidthMm({ currentA: 120, voltageV: 24, travelSpeedMmPerMin: 120 }, 20);
  const wFlat = poolWidthMm({ currentA: 120, voltageV: 24, travelSpeedMmPerMin: 120 }, 0);
  assert.ok(wAngle > wFlat);
});

test('超电流与电弧过长都提升飞溅强度', () => {
  const normal = spatterIntensity(120, 24, 140);
  const overload = spatterIntensity(190, 24, 140);
  const longArc = spatterIntensity(120, 34, 140);
  assert.ok(overload > normal);
  assert.ok(longArc > normal);
});

test('sampleState 输出自洽：未达起弧条件不熔化', () => {
  const cold = sampleState(baseParams({ currentA: 20, voltageV: 8 }), 6, 140);
  assert.equal(cold.molten, false);
  const hot = sampleState(baseParams(), 6, 140);
  assert.equal(hot.molten, true);
  assert.ok(hot.penRatio > 0);
});

function makeCols(overrides: Partial<ColumnSample>[]): ColumnSample[] {
  return Array.from({ length: 50 }, (_, i) => ({
    x: i / 49,
    penRatio: 0.5,
    covered: true,
    lateralMm: 0,
    speed: 120,
    workAngle: 0,
    travelAngle: 5,
    spatterHits: 0,
    paramBad: 0,
    ...overrides[i],
  }));
}

test('evaluate 检出烧穿区段并在评分中重罚', () => {
  const overrides: Partial<ColumnSample>[] = [
    { penRatio: 1.05 }, { penRatio: 1.1 }, { penRatio: 1.08 },
    ...Array(47).fill({}),
  ];
  const cols = makeCols(overrides);
  const report = evaluate(cols, 30, 18000, 200);
  assert.ok(report.burnThrough.count >= 1);
  assert.ok(report.burnThrough.maxPenetrationRatio > 1);
  const { score, grade } = scoreReport(report);
  assert.ok(score < 70, `烧穿应重罚，实际 ${score}`);
  assert.notEqual(grade, '优');
});

test('evaluate 检出未熔合比例与咬边', () => {
  const overrides: Partial<ColumnSample>[] = [
    ...Array.from({ length: 20 }, () => ({ penRatio: 0.1 })),
    ...Array.from({ length: 10 }, () => ({ workAngle: 20 })),
    ...Array(20).fill({}),
  ];
  const cols = makeCols(overrides);
  const report = evaluate(cols, 0, 18000, 0);
  assert.ok(report.lackOfFusion.fraction > 0.3);
  assert.ok(report.lackOfFusion.spots.length >= 1);
  assert.ok(report.undercut.spots.length >= 1);
});

test('覆盖不全与走枪不稳拉低评分', () => {
  const cols = makeCols(Array.from({ length: 25 }, () => ({ covered: false, penRatio: 0 })));
  const report = evaluate(cols, 0, 18000, 0);
  assert.ok(report.coverage < 0.6);
  const { score } = scoreReport(report);
  assert.ok(score < 80);
});

test('全程规范操作得到高分', () => {
  const cols = makeCols(Array.from({ length: 50 }, () => ({
    penRatio: 0.55,
    covered: true,
    lateralMm: (Math.random() - 0.5) * 0.6,
    speed: 120 + (Math.random() - 0.5) * 10,
  })));
  const report = evaluate(cols, 5, 18000, 30);
  const { score, grade } = scoreReport(report);
  assert.ok(score >= 85, `规范操作应高分，实际 ${score}`);
  assert.ok(['优', '良'].includes(grade));
  assert.equal(report.burnThrough.count, 0);
  assert.equal(report.undercut.spots.length, 0);
});
