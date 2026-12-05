// WGSL 着色器源码:熔池热-流仿真、飞溅粒子、场景渲染

//  uniform 布局(7 × vec4):
//  a: arcX, arcZ, arcOn, arcPower
//  b: sigma, dt, time, meltT
//  c: gridW, gridH, plateLen(mm), plateWid(mm)
//  d: marangoni, damp, alpha(扩散), cool
//  e: emitCount, flicker, emitCursor, 未用
//  f: jointZ, tiltRad, grooveHalf, 未用
//  g: scaleX, scaleZ, centerX, centerZ

const UNI = /* wgsl */`
struct Uni {
  a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f,
};
fn toClip(u: Uni, mm: vec2f) -> vec4f {
  return vec4f((mm.x - u.g.z) * u.g.x, (mm.y - u.g.w) * u.g.y, 0.0, 1.0);
}
fn hash(n: f32) -> f32 { return fract(sin(n) * 43758.5453123); }
`;

// ─── 熔池 pass A:半拉格朗日平流 + Marangoni 表面张力流 ───
export const POOL_A = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> tIn: array<f32>;
@group(0) @binding(2) var<storage, read> vIn: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> tOut: array<f32>;
@group(0) @binding(4) var<storage, read_write> vOut: array<vec2f>;

fn gW() -> i32 { return i32(u.c.x); }
fn gH() -> i32 { return i32(u.c.y); }
fn idx(x: i32, y: i32) -> i32 { return clamp(y, 0, gH()-1) * gW() + clamp(x, 0, gW()-1); }
fn cell() -> vec2f { return vec2f(u.c.z / u.c.x, u.c.w / u.c.y); }

fn sampleT(mm: vec2f) -> f32 {
  let g = mm / cell() - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  return mix(mix(tIn[idx(i0,j0)],   tIn[idx(i0+1,j0)],   fx),
             mix(tIn[idx(i0,j0+1)], tIn[idx(i0+1,j0+1)], fx), fy);
}
fn sampleV(mm: vec2f) -> vec2f {
  let g = mm / cell() - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  return mix(mix(vIn[idx(i0,j0)],   vIn[idx(i0+1,j0)],   fx),
             mix(vIn[idx(i0,j0+1)], vIn[idx(i0+1,j0+1)], fx), fy);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let gx = i32(gid.x); let gy = i32(gid.y);
  if gx >= gW() || gy >= gH() { return; }
  let cs = cell();
  let pos = (vec2f(f32(gx), f32(gy)) + 0.5) * cs;
  let i = idx(gx, gy);
  let v0 = vIn[i];
  // 半拉格朗日回溯
  let back = pos - v0 * u.b.y;
  var T = sampleT(back);
  var v = sampleV(back);
  if T > u.b.w {
    // 熔融区:Marangoni 力(表面张力温度系数为负,流体由热中心流向边缘)
    let grad = vec2f(
      (tIn[idx(gx+1, gy)] - tIn[idx(gx-1, gy)]) / (2.0 * cs.x),
      (tIn[idx(gx, gy+1)] - tIn[idx(gx, gy-1)]) / (2.0 * cs.y));
    v += -u.d.x * grad * u.b.y;
    v *= exp(-u.d.y * u.b.y);
    let sp = length(v);
    if sp > 10.0 { v *= 10.0 / sp; }
  } else {
    v = vec2f(0.0, 0.0); // 未熔区为固体
  }
  tOut[i] = T;
  vOut[i] = v;
}
`;

// ─── 熔池 pass B:热扩散 + 电弧高斯热源 + 对流冷却 ───
export const POOL_B = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> tIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> tOut: array<f32>;

fn gW() -> i32 { return i32(u.c.x); }
fn gH() -> i32 { return i32(u.c.y); }
fn idx(x: i32, y: i32) -> i32 { return clamp(y, 0, gH()-1) * gW() + clamp(x, 0, gW()-1); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let gx = i32(gid.x); let gy = i32(gid.y);
  if gx >= gW() || gy >= gH() { return; }
  let cs = vec2f(u.c.z / u.c.x, u.c.w / u.c.y);
  let pos = (vec2f(f32(gx), f32(gy)) + 0.5) * cs;
  let i = idx(gx, gy);
  var T = tIn[i];
  // 各向异性网格上的拉普拉斯
  let lap = (tIn[idx(gx+1,gy)] - 2.0*T + tIn[idx(gx-1,gy)]) / (cs.x*cs.x)
          + (tIn[idx(gx,gy+1)] - 2.0*T + tIn[idx(gx,gy-1)]) / (cs.y*cs.y);
  T += u.d.z * lap * u.b.y;
  // 电弧热源(高斯分布)
  if u.a.z > 0.5 {
    let d = pos - u.a.xy;
    let s2 = u.b.x * u.b.x;
    T += u.a.w * exp(-dot(d, d) / (2.0 * s2)) * u.b.y;
  }
  // 对流+辐射等效冷却(相对环境温度,f.w 为二次辐射项系数)
  T -= (u.d.w * T + u.f.w * T * T) * u.b.y;
  tOut[i] = clamp(T, 0.0, 4200.0);
}
`;

// ─── 飞溅粒子更新 ───
export const SPATTER = UNI + /* wgsl */`
struct Particle { p0: vec4f, p1: vec4f, p2: vec4f };
// p0: x, z, y(高度), life
// p1: vx, vz, vy, state(0死 1飞 2落地)
// p2: size, seed, heat, pad

@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read_write> parts: array<Particle>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if i >= arrayLength(&parts) { return; }
  let dt = u.e.w; // 粒子用独立 dt(整帧)
  // 发射:本帧前 emitCount 个线程负责激活新粒子(环形覆盖)
  if u.a.z > 0.5 && i < u32(u.e.x) {
    let slot = (u32(u.e.z) + i) % arrayLength(&parts);
    let seed = f32(slot) * 7.13 + u.b.z * 91.7;
    let ang = hash(seed) * 6.28318;
    let spd = 25.0 + 75.0 * hash(seed + 1.0);
    var p: Particle;
    p.p0 = vec4f(u.a.x, u.a.y, 1.0, 2.5);
    p.p1 = vec4f(cos(ang) * spd, sin(ang) * spd, 50.0 + 130.0 * hash(seed + 2.0), 1.0);
    p.p2 = vec4f(0.35 + 0.85 * hash(seed + 3.0), seed, 1.0, 0.0);
    parts[slot] = p;
    return;
  }
  var p = parts[i];
  if p.p1.w < 0.5 { return; }            // 死粒子
  if p.p1.w < 1.5 {                      // 飞行中
    p.p1.y -= 1500.0 * dt;               // 重力(视觉缩放)
    p.p0.x += p.p1.x * dt;
    p.p0.y += p.p1.z * dt;
    p.p0.z += p.p1.y * dt;
    p.p0.w -= dt;
    if p.p0.z <= 0.0 && p.p1.y < 0.0 {   // 落到工件上
      p.p0.z = 0.0;
      p.p1 = vec4f(0.0, 0.0, 0.0, 2.0);
      p.p2.z = 1.2;                      // 落点炽热
    }
    if p.p0.w <= 0.0 { p.p1.w = 0.0; }
  } else {                               // 已落地,余温冷却
    p.p2.z = max(0.0, p.p2.z - dt * 0.5);
  }
  parts[i] = p;
}
`;

// ─── 工件板渲染(含热场色图、坡口线、电弧光晕) ───
export const PLATE = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> temp: array<f32>;
@group(0) @binding(2) var<storage, read> vel: array<vec2f>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) mm: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let mm = quad[vi] * vec2f(u.c.z, u.c.w);
  var o: VOut;
  o.pos = toClip(u, mm);
  o.mm = mm;
  return o;
}

fn sampleT(mm: vec2f) -> f32 {
  let g = mm / vec2f(u.c.z / u.c.x, u.c.w / u.c.y) - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  let W = i32(u.c.x); let H = i32(u.c.y);
  let id = vec2i(i0, j0);
  let t00 = temp[clamp(id.y,0,H-1)*W + clamp(id.x,0,W-1)];
  let t10 = temp[clamp(id.y,0,H-1)*W + clamp(id.x+1,0,W-1)];
  let t01 = temp[clamp(id.y+1,0,H-1)*W + clamp(id.x,0,W-1)];
  let t11 = temp[clamp(id.y+1,0,H-1)*W + clamp(id.x+1,0,W-1)];
  return mix(mix(t00, t10, fx), mix(t01, t11, fx), fy);
}

fn heatColor(T: f32) -> vec3f {
  var c = mix(vec3f(0.08, 0.0, 0.0), vec3f(0.75, 0.08, 0.02), clamp(T / 600.0, 0.0, 1.0));
  c = mix(c, vec3f(1.0, 0.45, 0.05), clamp((T - 600.0) / 900.0, 0.0, 1.0));
  c = mix(c, vec3f(1.0, 0.95, 0.8), clamp((T - 1500.0) / 1300.0, 0.0, 1.0));
  return c;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  // 钢板底色(带轻微轧制纹理)
  let grain = hash(floor(v.mm.x * 3.0) * 0.37 + floor(v.mm.y * 3.0) * 1.91);
  var col = vec3f(0.30, 0.33, 0.38) * (0.92 + 0.08 * grain);
  // 坡口/接缝线
  let dJoint = abs(v.mm.y - u.f.x);
  let gw = max(u.f.z, 0.8);
  col *= 1.0 - 0.5 * (1.0 - smoothstep(gw * 0.6, gw, dJoint));
  // 板边暗线
  let edge = min(min(v.mm.x, u.c.z - v.mm.x), min(v.mm.y, u.c.w - v.mm.y));
  col *= 0.6 + 0.4 * smoothstep(0.0, 2.0, edge);
  // 热场
  let T = sampleT(v.mm);
  let mask = smoothstep(260.0, 700.0, T);
  col = mix(col, heatColor(T), mask);
  // 熔池流动:熔融区内沿流速的明暗条纹,直观看到流动
  if T > u.b.w {
    let g = v.mm / vec2f(u.c.z / u.c.x, u.c.w / u.c.y);
    let vi = clamp(i32(g.y), 0, i32(u.c.y) - 1) * i32(u.c.x) + clamp(i32(g.x), 0, i32(u.c.x) - 1);
    let vv = vel[vi];
    let spd = length(vv);
    let streak = 0.5 + 0.5 * sin(dot(v.mm, normalize(vv + vec2f(1e-3, 0.0))) * 6.0 - u.b.z * 8.0);
    col += vec3f(0.9, 0.5, 0.2) * streak * min(spd * 0.06, 0.35);
  }
  // 电弧光晕照明
  if u.a.z > 0.5 {
    let d = length(v.mm - u.a.xy);
    col += vec3f(0.55, 0.6, 0.75) * exp(-d * 0.28) * u.e.y;
  }
  return vec4f(col, 1.0);
}
`;

// ─── 焊缝条带渲染 ───
export const BEAD = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;

struct VIn {
  @location(0) a: vec4f, // x, z, y(余高), birthTime
  @location(1) b: vec4f, // across(-1..1), burn, width, pad
};
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) info: vec4f, // across, heatLeft, burn, x
};

@vertex
fn vs(inp: VIn) -> VOut {
  var o: VOut;
  o.pos = toClip(u, inp.a.xy);
  let heatLeft = clamp(1.0 - (u.b.z - inp.a.w) / 10.0, 0.0, 1.0);
  o.info = vec4f(inp.b.x, heatLeft, inp.b.y, inp.a.x);
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let across = v.info.x;
  // 圆弧隆起的光照
  let shade = 1.0 - across * across * 0.38;
  // 横向波纹
  let ripple = 0.94 + 0.06 * sin(v.info.w * 4.2);
  var col = vec3f(0.42, 0.43, 0.47) * shade * ripple;
  // 余热发光
  let h = v.info.y;
  col = mix(col, vec3f(1.0, 0.42, 0.08), h * h * 0.9);
  // 烧穿处发黑
  col = mix(col, vec3f(0.05, 0.03, 0.03), v.info.z);
  return vec4f(col, 1.0);
}
`;

// ─── 飞溅粒子渲染(飞行:加色发光;落地:黑色溅痕) ───
export const PARTICLE = UNI + /* wgsl */`
struct Particle { p0: vec4f, p1: vec4f, p2: vec4f };
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> parts: array<Particle>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) heat: f32,
  @location(2) state: f32,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  var o: VOut;
  let p = parts[ii];
  if p.p1.w < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); // 死粒子裁剪掉
    o.uv = vec2f(0.0); o.heat = 0.0; o.state = 0.0;
    return o;
  }
  let landed = p.p1.w > 1.5;
  var size = p.p2.x;
  if landed { size *= 1.4; } else { size *= 1.0 + p.p0.z * 0.02; }
  let c = quad[vi];
  let base = toClip(u, p.p0.xy);
  o.pos = vec4f(base.xy + c * size * u.g.xy, 0.0, 1.0);
  o.uv = c;
  o.heat = p.p2.z;
  o.state = p.p1.w;
  return o;
}
`;

const PARTICLE_FLY_FS_ONLY = /* wgsl */`
@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r2 = dot(v.uv, v.uv);
  if r2 > 1.0 { discard; }
  let a = (1.0 - r2) * (1.0 - r2);
  let col = mix(vec3f(1.0, 0.25, 0.02), vec3f(1.0, 0.9, 0.55), v.heat * 0.8);
  return vec4f(col * a * 1.6, a);
}
`;

const PARTICLE_LAND_FS_ONLY = /* wgsl */`
@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r2 = dot(v.uv, v.uv);
  if r2 > 1.0 { discard; }
  let a = (1.0 - r2) * 0.85;
  // 溅痕:暗色氧化皮,中心带余热
  var col = vec3f(0.10, 0.09, 0.09);
  col = mix(col, vec3f(1.0, 0.35, 0.05), clamp(v.heat - 0.25, 0.0, 1.0));
  return vec4f(col, a);
}
`;

// 完整粒子模块(顶点+片段在同一模块,结构体定义可见)
export const PARTICLE_FLY = PARTICLE + PARTICLE_FLY_FS_ONLY;
export const PARTICLE_LAND = PARTICLE + PARTICLE_LAND_FS_ONLY;

// ─── 电弧光(加色 billboard) ───
export const ARC = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  var o: VOut;
  if u.a.z < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); o.uv = vec2f(0.0);
    return o;
  }
  let c = quad[vi];
  let base = toClip(u, u.a.xy);
  o.pos = vec4f(base.xy + c * 16.0 * u.g.xy, 0.0, 1.0);
  o.uv = c;
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r = length(v.uv);
  let fade = smoothstep(1.0, 0.6, r); // 边缘淡出,避免方形边界
  let core = exp(-r * r * 9.0) * 2.2;
  let halo = exp(-r * 2.4) * 0.55;
  var col = (vec3f(0.75, 0.82, 1.0) * core + vec3f(1.0, 0.55, 0.15) * halo) * fade;
  col *= u.e.y;
  return vec4f(col, max(core, halo) * 0.8 * fade);
}
`;

// ─── 焊条(倾角指示) ───
export const ELECTRODE = UNI + /* wgsl */`
@group(0) @binding(0) var<uniform> u: Uni;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) t: f32, // 0=端部 1=根部
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  var o: VOut;
  if u.a.z < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); o.t = 0.0;
    return o;
  }
  let q = quad[vi];
  // 焊条从电弧点沿倾角向上(z 正方向即屏幕上方)伸出
  let tilt = u.f.y;
  let dir = vec2f(sin(tilt), cos(tilt));    // 长度方向
  let nrm = vec2f(-cos(tilt), sin(tilt));   // 法线
  let len = 42.0; let wdt = 1.6;
  let mm = u.a.xy + dir * (q.y * len) + nrm * ((q.x - 0.5) * 2.0 * wdt);
  o.pos = toClip(u, mm);
  o.t = q.y;
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  // 药皮灰白,端部红热
  var col = vec3f(0.55, 0.52, 0.48);
  col = mix(vec3f(1.0, 0.35, 0.05), col, smoothstep(0.0, 0.12, v.t));
  return vec4f(col, 1.0);
}
`;
