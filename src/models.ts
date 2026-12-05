// 数据模型与种子数据

export interface Electrode {
  id?: number;
  model: string;      // 牌号,如 J422
  gbModel: string;    // 国标型号,如 E4303
  diameter: number;   // mm
  minCurrent: number; // A
  maxCurrent: number; // A
  note?: string;
}

export type GrooveType = 'I形对接' | 'V形坡口' | 'X形坡口' | '角接' | '搭接' | 'T形接头';

export interface Workpiece {
  id?: number;
  name: string;
  material: string;    // 材质
  thickness: number;   // 板厚 mm
  groove: GrooveType;
  length: number;      // 焊缝长度 mm
  width: number;       // 板宽 mm
  preset?: boolean;    // 是否为内置测试工件
}

export interface WeldParams {
  electrodeId: number;
  workpieceId: number;
  current: number;   // A
  voltage: number;   // V
  speed: number;     // 目标焊接速度 mm/s
}

export type DefectType = 'burn' | 'undercut' | 'coldlap';
export const DEFECT_NAMES: Record<DefectType, string> = {
  burn: '烧穿',
  undercut: '咬边',
  coldlap: '未熔合',
};

export interface WeldSegment {
  x: number;        // 沿焊缝位置 mm
  offset: number;   // 偏离焊缝中心 mm
  speed: number;    // 瞬时速度 mm/s
  depth: number;    // 熔深 mm
  width: number;    // 熔宽 mm
  height: number;   // 余高 mm
  undercut: number; // 咬边深度 mm
  defects: DefectType[];
}

export interface WeldRecord {
  id?: number;
  date: number;           // 时间戳
  student: string;        // 学生姓名
  electrodeModel: string;
  diameter: number;
  workpieceName: string;
  thickness: number;
  groove: string;
  current: number;
  voltage: number;
  speed: number;
  score: number;
  grade: string;
  burnCount: number;
  undercutLen: number;  // 咬边累计长度 mm
  coldlapLen: number;   // 未熔合累计长度 mm
  spatterCount: number;
  weldLength: number;
  duration: number;     // 焊接用时 s
  segments: WeldSegment[]; // 完整焊缝数据,供检查页回放
}

// 推荐电流: I ≈ (30~55) × d
export function currentRangeFor(diameter: number): [number, number] {
  return [Math.round(30 * diameter / 5) * 5, Math.round(55 * diameter / 5) * 5];
}

export const SEED_ELECTRODES: Omit<Electrode, 'id'>[] = [
  { model: 'J422', gbModel: 'E4303', diameter: 2.5, ...rangeObj(2.5), note: '酸性焊条,通用低碳钢' },
  { model: 'J422', gbModel: 'E4303', diameter: 3.2, ...rangeObj(3.2), note: '酸性焊条,通用低碳钢' },
  { model: 'J422', gbModel: 'E4303', diameter: 4.0, ...rangeObj(4.0), note: '酸性焊条,通用低碳钢' },
  { model: 'J507', gbModel: 'E5015', diameter: 3.2, ...rangeObj(3.2), note: '碱性低氢型,重要结构' },
  { model: 'J507', gbModel: 'E5015', diameter: 4.0, ...rangeObj(4.0), note: '碱性低氢型,重要结构' },
  { model: 'J507', gbModel: 'E5015', diameter: 5.0, ...rangeObj(5.0), note: '碱性低氢型,厚板' },
];
function rangeObj(d: number) {
  const [minCurrent, maxCurrent] = currentRangeFor(d);
  return { minCurrent, maxCurrent };
}

// 八种内置测试工件
export const SEED_WORKPIECES: Omit<Workpiece, 'id'>[] = [
  { name: '薄板平焊 3mm',  material: 'Q235', thickness: 3,  groove: 'I形对接', length: 200, width: 120, preset: true },
  { name: '薄板平焊 4mm',  material: 'Q235', thickness: 4,  groove: 'I形对接', length: 200, width: 120, preset: true },
  { name: '中板平焊 6mm',  material: 'Q235', thickness: 6,  groove: 'I形对接', length: 200, width: 120, preset: true },
  { name: 'V坡口 8mm',    material: 'Q235', thickness: 8,  groove: 'V形坡口',  length: 200, width: 140, preset: true },
  { name: 'V坡口 12mm',   material: 'Q345', thickness: 12, groove: 'V形坡口',  length: 200, width: 140, preset: true },
  { name: 'X坡口 16mm',   material: 'Q345', thickness: 16, groove: 'X形坡口',  length: 200, width: 160, preset: true },
  { name: '角接 6mm',     material: 'Q235', thickness: 6,  groove: '角接',     length: 200, width: 120, preset: true },
  { name: '搭接 4mm',     material: 'Q235', thickness: 4,  groove: '搭接',     length: 200, width: 120, preset: true },
];
