/** 全局共享数据模型 */

/** 焊条（焊材） */
export interface Electrode {
  id: string;
  /** 型号，如 J422 / E4303 */
  model: string;
  /** 牌号说明 */
  description: string;
  /** 直径 mm */
  diameterMm: number;
  /** 推荐电流下限 A */
  currentMin: number;
  /** 推荐电流上限 A */
  currentMax: number;
  builtin?: boolean;
}

export type GrooveType = 'I' | 'V' | 'Y' | 'U';

/** 工件（试板） */
export interface Workpiece {
  id: string;
  name: string;
  /** 材质，如 Q235 */
  material: string;
  /** 板厚 mm */
  thicknessMm: number;
  /** 板长 mm（焊接方向） */
  lengthMm: number;
  /** 板宽 mm */
  widthMm: number;
  /** 坡口形式 */
  groove: GrooveType;
  /** 坡口角度（度），I 型为 0 */
  grooveAngleDeg: number;
  /** 钝边 mm */
  rootFaceMm: number;
  /** 根部间隙 mm */
  rootGapMm: number;
  builtin?: boolean;
}

/** 焊接工艺参数 */
export interface WeldParams {
  /** 焊接电流 A */
  currentA: number;
  /** 电弧电压 V */
  voltageV: number;
  /** 焊接速度 mm/min */
  travelSpeedMmPerMin: number;
  /** 焊枪（焊条）行走角，度，正=前倾，负=后倾 */
  travelAngleDeg: number;
  /** 焊枪工作角，度 */
  workAngleDeg: number;
}

/** 缺陷位置（归一化 0..1，沿焊缝方向/横向） */
export interface DefectSpot {
  /** 沿焊缝方向位置 0..1 */
  x: number;
  /** 严重程度 0..1 */
  severity: number;
}

export interface DefectReport {
  burnThrough: { count: number; spots: DefectSpot[]; maxPenetrationRatio: number };
  undercut: { severity: number; spots: DefectSpot[] };
  lackOfFusion: { fraction: number; spots: DefectSpot[] };
  spatter: { count: number; affectedAreaRatio: number };
  /** 焊缝覆盖率 0..1 */
  coverage: number;
  /** 直线度偏差 mm（横向偏移标准差） */
  straightnessMm: number;
  /** 速度变异系数 0..1 */
  speedCv: number;
  /** 沿焊缝的熔深比曲线（逐列采样） */
  penetrationCurve: number[];
  /** 参数越界比例 0..1 */
  paramViolation: number;
}

export type Grade = '优' | '良' | '中' | '及格' | '不及格';

/** 一次练习成绩记录（IndexedDB 持久化） */
export interface SessionRecord {
  id: string;
  studentName: string;
  startedAt: number;
  durationSec: number;
  electrodeId: string;
  electrodeLabel: string;
  workpieceId: string;
  workpieceLabel: string;
  params: WeldParams;
  score: number;
  grade: Grade;
  report: DefectReport;
  avgFps: number;
  /** 焊缝缩略图 dataURL */
  thumbnail?: string;
}

/** 仿真画质档位 */
export type QualityLevel = 'high' | 'medium' | 'low';
