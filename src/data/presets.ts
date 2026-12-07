import type { Electrode, Workpiece } from '../types';

/** 预置焊条库（结构钢手工电弧焊常用型号） */
export const BUILTIN_ELECTRODES: Electrode[] = [
  { id: 'e-j422-25', model: 'J422', description: 'E4303 钛钙型药皮，低碳钢结构', diameterMm: 2.5, currentMin: 70, currentMax: 100, builtin: true },
  { id: 'e-j422-32', model: 'J422', description: 'E4303 钛钙型药皮，低碳钢结构', diameterMm: 3.2, currentMin: 100, currentMax: 140, builtin: true },
  { id: 'e-j422-40', model: 'J422', description: 'E4303 钛钙型药皮，低碳钢结构', diameterMm: 4.0, currentMin: 140, currentMax: 190, builtin: true },
  { id: 'e-j507-32', model: 'J507', description: 'E5015 低氢钠型，重要低合金结构', diameterMm: 3.2, currentMin: 90, currentMax: 130, builtin: true },
  { id: 'e-j507-40', model: 'J507', description: 'E5015 低氢钠型，重要低合金结构', diameterMm: 4.0, currentMin: 130, currentMax: 180, builtin: true },
  { id: 'e-j506-32', model: 'J506', description: 'E5016 低氢钾型，交直流两用', diameterMm: 3.2, currentMin: 100, currentMax: 145, builtin: true },
];

/**
 * 八种测试工件（板厚 × 坡口形式 组合，覆盖薄板烧穿到厚板未熔合的典型训练场景）
 */
export const BUILTIN_WORKPIECES: Workpiece[] = [
  { id: 'w-3-i',  name: '3mm 薄板 I 型对接', material: 'Q235', thicknessMm: 3,  lengthMm: 150, widthMm: 80, groove: 'I', grooveAngleDeg: 0,  rootFaceMm: 3, rootGapMm: 1.0, builtin: true },
  { id: 'w-4-i',  name: '4mm 薄板 I 型对接', material: 'Q235', thicknessMm: 4,  lengthMm: 150, widthMm: 80, groove: 'I', grooveAngleDeg: 0,  rootFaceMm: 4, rootGapMm: 1.2, builtin: true },
  { id: 'w-6-i',  name: '6mm 中板 I 型对接', material: 'Q235', thicknessMm: 6,  lengthMm: 180, widthMm: 100, groove: 'I', grooveAngleDeg: 0, rootFaceMm: 6, rootGapMm: 1.5, builtin: true },
  { id: 'w-6-v',  name: '6mm V 形坡口板', material: 'Q235', thicknessMm: 6,  lengthMm: 180, widthMm: 100, groove: 'V', grooveAngleDeg: 60, rootFaceMm: 2, rootGapMm: 2.0, builtin: true },
  { id: 'w-8-v',  name: '8mm V 形坡口板', material: 'Q235', thicknessMm: 8,  lengthMm: 200, widthMm: 100, groove: 'V', grooveAngleDeg: 60, rootFaceMm: 2, rootGapMm: 2.0, builtin: true },
  { id: 'w-10-y', name: '10mm Y 形坡口板', material: 'Q345', thicknessMm: 10, lengthMm: 200, widthMm: 120, groove: 'Y', grooveAngleDeg: 55, rootFaceMm: 3, rootGapMm: 2.5, builtin: true },
  { id: 'w-12-u', name: '12mm U 形坡口板', material: 'Q345', thicknessMm: 12, lengthMm: 220, widthMm: 120, groove: 'U', grooveAngleDeg: 30, rootFaceMm: 3, rootGapMm: 2.5, builtin: true },
  { id: 'w-16-u', name: '16mm 厚板 U 形坡口', material: 'Q345', thicknessMm: 16, lengthMm: 240, widthMm: 140, groove: 'U', grooveAngleDeg: 32, rootFaceMm: 4, rootGapMm: 3.0, builtin: true },
];
