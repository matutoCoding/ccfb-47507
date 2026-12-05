// 焊接物理经验模型 —— 核心规律:电流增大 → 熔深显著增大
// 熔深 D ∝ I^1.0 · v^-0.55 · U^0.2 (电流一次方主导,与焊接手册经验一致)

export interface BeadGeo {
  depth: number;    // 熔深 mm
  width: number;    // 熔宽 mm
  height: number;   // 余高 mm
  undercut: number; // 咬边深度 mm
  heatInput: number;// 线能量 J/mm
  spatterRate: number; // 飞溅率(粒子/秒)
}

export interface WeldInput {
  current: number;    // A
  voltage: number;    // V
  speed: number;      // mm/s 瞬时速度
  thickness: number;  // 板厚 mm
  diameter: number;   // 焊条直径 mm
  offset: number;     // 偏离焊缝中心 mm
  tilt: number;       // 焊枪倾角偏差(相对90°)度
}

const ARC_EFF = 0.75; // 电弧热效率(焊条电弧焊 0.7~0.8)

export function beadGeometry(inp: WeldInput): BeadGeo {
  const I = Math.max(inp.current, 1);
  const U = Math.max(inp.voltage, 10);
  const v = Math.max(inp.speed, 0.3);

  // 线能量 J/mm
  const heatInput = (ARC_EFF * U * I) / v;

  // 熔深:电流主导。标定:120A / 24V / 3mm/s → 约 4.1mm
  let depth = 0.034 * I * Math.pow(3 / v, 0.55) * Math.pow(U / 24, 0.2);
  // 倾角偏差会损失有效熔深
  depth *= 1 - Math.min(Math.abs(inp.tilt) / 90, 0.35);

  // 熔宽:电压主导(电弧长度决定斑点尺寸)
  const width = (0.42 * U + 2.5) * Math.pow(I / 120, 0.35) * Math.pow(3 / v, 0.3);

  // 余高:熔敷金属量 / (速度 × 熔宽)
  const height = clamp(1.35 * (I / 120) * (3 / v) * (12 / width), 0.2, 4.0);

  // 咬边:电流超过该直径焊条的最佳值 + 速度偏快 + 倾角不当
  const iOpt = 35 * inp.diameter;
  let undercut = 0;
  if (I > iOpt * 1.15) {
    undercut += ((I - iOpt * 1.15) / iOpt) * 1.6 * Math.pow(v / 3, 0.5);
  }
  undercut += Math.max(0, Math.abs(inp.tilt) - 15) * 0.03;
  undercut = clamp(undercut, 0, 2.5);

  // 飞溅率:电流偏离最佳值、电压过高都会加剧飞溅
  let spatter = 6;
  const di = I - iOpt;
  if (di > 0) spatter += di * di * 0.012;
  else spatter += -di * 0.05;
  if (U > 28) spatter += (U - 28) * 3;
  spatter += Math.abs(inp.tilt) * 0.25;

  return { depth, width, height, undercut, heatInput, spatterRate: spatter };
}

// 缺陷判定
export function judgeDefects(inp: WeldInput, geo: BeadGeo): Array<'burn' | 'undercut' | 'coldlap'> {
  const out: Array<'burn' | 'undercut' | 'coldlap'> = [];
  // 烧穿:熔深达到或超过板厚
  if (geo.depth >= inp.thickness * 0.98) out.push('burn');
  // 未熔合:熔深不足板厚 30%,或电弧偏离焊缝中心超过半个熔宽
  if (geo.depth < Math.max(0.8, inp.thickness * 0.3) || Math.abs(inp.offset) > geo.width * 0.45) out.push('coldlap');
  // 咬边:咬边深度超过 0.5mm(GB 对一般焊缝的限值)
  if (geo.undercut > 0.5) out.push('undercut');
  return out;
}

export function clamp(x: number, a: number, b: number): number {
  return Math.min(Math.max(x, a), b);
}

// 评分:百分制,按缺陷长度和飞溅扣分
export function computeScore(input: {
  weldLength: number;
  burnLen: number;
  undercutLen: number;
  coldlapLen: number;
  spatterCount: number;
  meanOffset: number; // 平均跑偏 mm
}): { score: number; grade: string } {
  let s = 100;
  const L = Math.max(input.weldLength, 1);
  s -= 40 * (input.burnLen / L);          // 烧穿最重
  s -= 20 * (input.undercutLen / L);
  s -= 25 * (input.coldlapLen / L);
  s -= Math.min(input.spatterCount / 60, 10); // 飞溅最多扣 10 分
  s -= Math.min(input.meanOffset * 1.5, 10);  // 跑偏最多扣 10 分
  s = Math.round(clamp(s, 0, 100));
  const grade = s >= 90 ? '优秀' : s >= 80 ? '良好' : s >= 60 ? '合格' : '不合格';
  return { score: s, grade };
}
