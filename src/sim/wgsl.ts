/**
 * WGSL       
 * - heatCompute:            +       Marangoni    +       
 * - beadCompute:        
 * - emitSpatter:              + atomic    
 * - updateSpatter:               
 * - renderPlate:      /  /      /   /  
 * - renderSpatter:       
 */

export const MAX_PARTICLES = 4096;
//        cell=0.833mm    200 110mm     X/Y        
export const GRID_NX = 240;
export const GRID_NY = 132;
export const MAX_COLS = 240;

/**        physics.ts         mm/s/K  */
const COMMON = /* wgsl */ `
struct SimU {
  dims: vec4<f32>,   // x: NX, y: NY, z: dx(mm), w: dy(mm)
  time: vec4<f32>,   // x: time(s), y: dt(s), z: arcOn(0/1), w: thickness(mm)
  src: vec4<f32>,    // x: srcXmm, y: srcYmm, z: power(W), w: sigmaX(mm)
  shape: vec4<f32>,  // x: sigmaY, y: srcPenRatio, z: beadRate, w: poolW
  ang: vec4<f32>,    // x: workAngle, y: travelAngle, z: emitCount, w: seed
  plate: vec4<f32>,  // x: lenMm, y: widMm, z: targetSpeed, w: spatterMul
  view: vec4<f32>,   // x: sx, y: sy, z: ox, y: oy mm->clip 
  screen: vec4<f32>, // x: canvasW(px), y: canvasH(px), z/w:   
};

const RHO = 7850.0;
const CP = 700.0;
const K_COND = 45.0;
const T_AMB = 300.0;
const T_SOL = 1723.0;
const T_LIQ = 1811.0;
const T_MAX = 3300.0;
const LATENT = 272000.0;
// effective thermal diffusivity (mm2/s), kept within explicit-scheme stability
const ALPHA = 12.0;
// heat concentration (calibrated: 120A on 6mm reaches ~1900K, stays below T_MAX)
const HEAT_GAIN = 1.0;

fn pcg(seed: u32) -> u32 {
  var s = seed * 747796405u + 2891336453u;
  s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (s >> 22u) ^ s;
}
fn rand01(seed: u32) -> f32 { return f32(pcg(seed) & 0x00ffffffu) / 16777215.0; }

/**                            */
fn cpEff(t: f32) -> f32 {
  let band = step(T_SOL, t) * step(t, T_LIQ + 120.0);
  return CP + band * (LATENT / (T_LIQ - T_SOL + 120.0));
}
`;

export const HEAT_SHADER = /* wgsl */ `
${COMMON}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var tIn: texture_2d<f32>;
@group(0) @binding(2) var tOut: texture_storage_2d<r32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let nx = i32(u.dims.x); let ny = i32(u.dims.y);
  let ix = i32(gid.x); let iy = i32(gid.y);
  if (ix >= nx || iy >= ny) { return; }
  let dx = u.dims.z; let dy = u.dims.w;
  let dt = u.time.y;

  let tc = textureLoad(tIn, vec2<i32>(ix, iy), 0).x;
  // isothermal boundary: outside treated as ambient (large-plate heat sink)
  var xl = textureLoad(tIn, vec2<i32>(max(ix - 1, 0), iy), 0).x;
  var xr = textureLoad(tIn, vec2<i32>(min(ix + 1, nx - 1), iy), 0).x;
  var yt = textureLoad(tIn, vec2<i32>(ix, max(iy - 1, 0)), 0).x;
  var yb = textureLoad(tIn, vec2<i32>(ix, min(iy + 1, ny - 1)), 0).x;
  if (ix == 0) { xl = T_AMB; }
  if (ix == nx - 1) { xr = T_AMB; }
  if (iy == 0) { yt = T_AMB; }
  if (iy == ny - 1) { yb = T_AMB; }

  //          
  let lap = (xl + xr - 2.0 * tc) / (dx * dx) + (yt + yb - 2.0 * tc) / (dy * dy);
  var t = tc + ALPHA * dt * lap;

  //            +    T^4               K/s
  let dTcool = max(0.0, t - T_AMB);
  let massPerArea = RHO * u.time.w * 1.0e-9; // kg/mm2
  let qConv = 0.000015 * dTcool;              //    W/(mm2) 15 W/(m2K)   
  let tAbs = t; let ambAbs = T_AMB;
  //    sigma=5.67e-14 W/(mm2K4)           0.9
  let qRad = 0.9 * 5.67e-14 * (tAbs * tAbs * tAbs * tAbs - ambAbs * ambAbs * ambAbs * ambAbs);
  let coolRate = (qConv + qRad) / (massPerArea * cpEff(t));
  t -= coolRate * dt;

  //        q               
  if (u.time.z > 0.5) {
    let mmX = (f32(ix) + 0.5) * dx;
    let mmY = (f32(iy) + 0.5) * dy;
    let d2 = ((mmX - u.src.x) * (mmX - u.src.x)) / (u.src.w * u.src.w)
           + ((mmY - u.src.y) * (mmY - u.src.y)) / (u.shape.x * u.shape.x);
    let q = u.src.z / (6.28318 * u.src.w * u.shape.x) * exp(-d2 * 0.5); // W/mm2
    //          (kg/mm2)=  (kg/m )*h(mm)*1e-9 dT = q*dt /(  /   *   )
    let dT = (HEAT_GAIN * q * dt) / (RHO * u.time.w * 1.0e-9 * cpEff(t));
    //                     
    t += min(dT, 60.0);
  }

  textureStore(tOut, vec2<i32>(ix, iy), vec4<f32>(clamp(t, T_AMB, T_MAX), 0.0, 0.0, 1.0));
}
`;

export const BEAD_SHADER = /* wgsl */ `
${COMMON}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var beadIn: texture_2d<f32>;
@group(0) @binding(2) var tempIn: texture_2d<f32>;
@group(0) @binding(3) var beadOut: texture_storage_2d<r32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let nx = i32(u.dims.x); let ny = i32(u.dims.y);
  let ix = i32(gid.x); let iy = i32(gid.y);
  if (ix >= nx || iy >= ny) { return; }
  let dx = u.dims.z; let dy = u.dims.w;
  var h = textureLoad(beadIn, vec2<i32>(ix, iy), 0).x;
  let t = textureLoad(tempIn, vec2<i32>(ix, iy), 0).x;
  if (u.time.z > 0.5 && t > T_SOL) {
    let mmX = (f32(ix) + 0.5) * dx;
    let mmY = (f32(iy) + 0.5) * dy;
    let r2 = ((mmX - u.src.x) * (mmX - u.src.x)) / (u.shape.w * u.shape.w)
           + ((mmY - u.src.y) * (mmY - u.src.y)) / (u.shape.w * u.shape.w);
    //               
    let bias = tan(radians(u.ang.x)) * 0.35 * u.shape.w;
    let r2b = ((mmX - u.src.x) * (mmX - u.src.x)) / (u.shape.w * u.shape.w)
            + ((mmY - u.src.y - bias) * (mmY - u.src.y - bias)) / (u.shape.w * u.shape.w);
    h += u.shape.z * u.time.y * exp(-r2b * 1.4) * step(r2, 6.0);
  }
  textureStore(beadOut, vec2<i32>(ix, iy), vec4<f32>(min(h, 6.0), 0.0, 0.0, 1.0));
}
`;

const PARTICLE_HEADER = /* wgsl */ `
${COMMON}
struct Particle {
  p: vec4<f32>,   // x(mm), y(mm), z(mm  ), life(s)
  v: vec4<f32>,   // vx, vy, vz (mm/s), size(px)
  h: vec4<f32>,   // seed, state, pad0, pad1
};
struct Meta {
  cursor: atomic<i32>,
  totalHits: atomic<i32>,
  pad2: atomic<i32>,
  pad3: atomic<i32>,
};
`;
export const EMIT_SHADER = /* wgsl */ `
${PARTICLE_HEADER}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> metaStore: Meta;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let id = i32(gid.x);
  if (f32(id) >= u.ang.z) { return; }
  let slot = atomicAdd(&metaStore.cursor, 1) % ${MAX_PARTICLES};
  let seed = pcg(u32(u.ang.w) + gid.x * 2654435761u);
  //                                      
  let az = rand01(seed) * 6.28318;
  let tilt = 0.15 + rand01(pcg(seed ^ 0x9e3779b9u)) * 0.75;
  let speed = (250.0 + rand01(pcg(seed ^ 0x85ebca6bu)) * 900.0) * (0.7 + u.plate.w * 0.25);
  let horiz = speed * sin(tilt);
  var prt: Particle;
  prt.p = vec4<f32>(u.src.x + (rand01(seed) - 0.5) * 0.6, u.src.y + (rand01(pcg(seed ^ 7u)) - 0.5) * 0.6, 1.2, 0.5 + rand01(pcg(seed ^ 13u)) * 0.9);
  prt.v = vec4<f32>(cos(az) * horiz, sin(az) * horiz, speed * cos(tilt) * 0.9 + 250.0, 1.5 + rand01(pcg(seed ^ 29u)) * 2.6);
  prt.h = vec4<f32>(f32(seed), 1.0, 0.0, 0.0);
  particles[slot] = prt;
}
`;

export const UPDATE_SPATTER_SHADER = /* wgsl */ `
${PARTICLE_HEADER}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> metaStore: Meta;
@group(0) @binding(3) var<storage, read_write> scars: array<atomic<i32>>;

const G = 9810.0; // mm/s 

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = i32(gid.x);
  if (i >= ${MAX_PARTICLES}) { return; }
  var prt = particles[i];
  if (prt.p.w <= 0.0) { return; }
  let dt = u.time.y;
  prt.v.z -= G * dt;
  //     
  let drag = 1.0 - 0.55 * dt;
  prt.v.x *= drag; prt.v.y *= drag; prt.v.z *= (1.0 - 0.35 * dt);
  prt.p.x += prt.v.x * dt;
  prt.p.y += prt.v.y * dt;
  prt.p.z += prt.v.z * dt;
  prt.p.w -= dt;

  let landed = prt.p.z <= 0.0 && prt.v.z < 0.0;
  let outOfPlate = prt.p.x < 0.0 || prt.p.x > u.plate.x || prt.p.y < 0.0 || prt.p.y > u.plate.y;
  if (landed || prt.p.w <= 0.0 || outOfPlate) {
    if (landed && !outOfPlate) {
      let cx = i32(prt.p.x / u.dims.z);
      let cy = i32(prt.p.y / u.dims.w);
      let cell = clamp(cy, 0, i32(u.dims.y) - 1) * i32(u.dims.x) + clamp(cx, 0, i32(u.dims.x) - 1);
      atomicAdd(&scars[cell], 1);
      atomicAdd(&metaStore.totalHits, 1);
    }
    prt.p.w = 0.0;
  }
  particles[i] = prt;
}
`;

export const RENDER_PLATE_SHADER = /* wgsl */ `
${COMMON}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var tempTex: texture_2d<f32>;
@group(0) @binding(2) var beadTex: texture_2d<f32>;
@group(0) @binding(3) var<storage, read> scars: array<i32>;
@group(0) @binding(4) var<storage, read> penCurve: array<f32, ${MAX_COLS}>;

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) clip: vec2<f32>,
};

@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var out: VOut;
  let p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0), vec2<f32>(3.0, 1.0), vec2<f32>(-1.0, 1.0));
  out.pos = vec4<f32>(p[vi], 0.0, 1.0);
  out.clip = p[vi];
  return out;
}

fn heatColor(t: f32) -> vec3<f32> {
  let steel = vec3<f32>(0.085, 0.10, 0.12);
  if (t < T_SOL) {
    let glow = smoothstep(800.0, T_SOL, t);
    return mix(steel, vec3<f32>(0.42, 0.11, 0.05), glow * 0.75);
  }
  let k = clamp((t - T_SOL) / (T_MAX - T_SOL), 0.0, 1.0);
  let red = vec3<f32>(0.85, 0.18, 0.05);
  let orange = vec3<f32>(1.0, 0.55, 0.12);
  let yellow = vec3<f32>(1.0, 0.92, 0.62);
  let white = vec3<f32>(1.0, 1.0, 0.96);
  var c = mix(red, orange, smoothstep(0.0, 0.45, k));
  c = mix(c, yellow, smoothstep(0.35, 0.75, k));
  c = mix(c, white, smoothstep(0.7, 1.0, k));
  return c;
}

fn sdRotBox(p: vec2<f32>, half: vec2<f32>, ang: f32) -> f32 {
  let ca = cos(-ang); let sa = sin(-ang);
  let q = vec2<f32>(ca * p.x - sa * p.y, sa * p.x + ca * p.y);
  let d = abs(q) - half;
  return length(max(d, vec2<f32>(0.0))) + min(max(d.x, d.y), 0.0);
}

@fragment fn fs(in: VOut) -> @location(0) vec4<f32> {
  // clip -> mm       Y         viewTransform   
  let mm = vec2<f32>(
    in.clip.x / u.view.x + u.plate.x * 0.5,
    u.plate.y * 0.5 - in.clip.y / u.view.y);
  let len = u.plate.x; let wid = u.plate.y;
  let nx = i32(u.dims.x); let ny = i32(u.dims.y);

  //      
  var col = vec3<f32>(0.055, 0.06, 0.07);
  let grid2 = vec2<f32>(fract(mm.x / 10.0), fract(mm.y / 10.0));
  let gridLine = smoothstep(0.965, 1.0, max(grid2.x, grid2.y));
  col += vec3<f32>(0.03) * gridLine;

  let inside = mm.x >= 0.0 && mm.x <= len && mm.y >= 0.0 && mm.y <= wid;
  if (!inside) {
    //            
    if (u.time.z > 0.5) {
      let d = length(mm - u.src.xy);
      let glow = exp(-d * 0.16) * 0.35;
      col += vec3<f32>(1.0, 0.62, 0.25) * glow;
    }
    return vec4<f32>(col, 1.0);
  }

  let fx = clamp(mm.x / u.dims.z, 0.0, f32(nx) - 1.001);
  let fy = clamp(mm.y / u.dims.w, 0.0, f32(ny) - 1.001);
  let ix = i32(fx); let iy = i32(fy);
  let t = textureLoad(tempTex, vec2<i32>(ix, iy), 0).x;
  let bead = textureLoad(beadTex, vec2<i32>(ix, iy), 0).x;
  let cell = iy * nx + ix;
  let scar = f32(scars[cell]);

  var base = heatColor(t);

  //        +     
  if (bead > 0.01) {
    let ripple = 0.5 + 0.5 * sin(mm.x * 7.5 - u.time.x * 0.6);
    let hShade = clamp(0.55 + bead * 0.16 + ripple * 0.12, 0.0, 1.0);
    let beadCol = mix(vec3<f32>(0.32, 0.34, 0.38), vec3<f32>(0.72, 0.66, 0.55), hShade);
    let hot = smoothstep(T_SOL, T_LIQ + 250.0, t);
    base = mix(base, beadCol, clamp(0.65 + bead * 0.12, 0.0, 0.92));
    base = mix(base, heatColor(t), hot * 0.85);
  }

  // Marangoni                               
  if (t > T_SOL) {
    let radial = length(mm - u.src.xy);
    //          +                
    let wave = 0.5 + 0.5 * sin(radial * 5.2 - u.time.x * 9.0);
    let swirl = 0.5 + 0.5 * sin((mm.x - u.src.x) * 3.0 + (mm.y - u.src.y) * 3.0 - u.time.x * 5.0);
    let poolK = smoothstep(T_SOL, T_LIQ + 120.0, t);
    base += vec3<f32>(1.0, 0.78, 0.48) * (wave * 0.65 + swirl * 0.35) * poolK * 0.26;
  }

  //              
  let eps = 26.0;
  let edge = 1.0 - smoothstep(0.0, eps, abs(t - T_LIQ));
  base += vec3<f32>(1.0, 0.85, 0.5) * edge * 0.5;

  //              
  let colPen = penCurve[clamp(ix, 0, ${MAX_COLS - 1})];
  if (colPen > 0.92 && bead > 0.01) {
    let hole = smoothstep(0.92, 1.05, colPen);
    let wob = 0.5 + 0.5 * sin(mm.y * 9.0 + mm.x * 3.0);
    base = mix(base, vec3<f32>(0.08, 0.02, 0.01) + vec3<f32>(1.0, 0.25, 0.05) * wob * 0.5, hole * 0.9);
  }

  //     
  if (scar > 0.0) {
    let s = clamp(scar * 0.5, 0.0, 1.0);
    base = mix(base, vec3<f32>(0.05, 0.04, 0.035), 0.35 + s * 0.4);
  }

  //        
  let seam = 1.0 - smoothstep(0.0, 0.35, abs(mm.y - wid * 0.5));
  base += vec3<f32>(0.25, 0.45, 0.6) * seam * 0.12;

  //           +     
  if (u.time.z > 0.5) {
    let d = length(mm - u.src.xy);
    let flick = 0.82 + 0.12 * sin(u.time.x * 47.0) + 0.06 * sin(u.time.x * 91.0);
    let halo = exp(-d * 0.55) * 0.85 * flick;
    let core = exp(-d * 3.2) * 2.2 * flick;
    base += vec3<f32>(1.0, 0.62, 0.28) * halo + vec3<f32>(1.0, 0.95, 0.8) * core;
  }

  //              /     
  let ang = radians(u.ang.y);
  let dGun = sdRotBox(mm - u.src.xy, vec2<f32>(5.2, 2.4), ang);
  let gun = 1.0 - smoothstep(0.0, 0.6, dGun);
  base = mix(base, vec3<f32>(0.12, 0.32, 0.55), gun * 0.85);
  //     
  let tip = u.src.xy + vec2<f32>(cos(ang), sin(ang)) * 7.5;
  let dTip = length(mm - tip);
  base = mix(base, vec3<f32>(0.7, 0.75, 0.8), (1.0 - smoothstep(0.0, 0.9, dTip)) * 0.8);

  return vec4<f32>(base, 1.0);
}
`;

export const RENDER_SPATTER_SHADER = /* wgsl */ `
${PARTICLE_HEADER}
@group(0) @binding(0) var<uniform> u: SimU;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) hot: f32,
  @location(1) uv: vec2<f32>,
};

const CORNERS = array<vec2<f32>, 6>(
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0),
  vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0));

@vertex fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var out: VOut;
  let pi = vi / 6u;
  let corner = CORNERS[vi % 6u];
  let prt = particles[pi];
  // mm -> clip       Y    
  let clip = vec2<f32>(
    (prt.p.x - u.plate.x * 0.5) * u.view.x,
    (u.plate.y * 0.5 - prt.p.y) * u.view.y);
  // clip ->              clip       point_size      
  let centerPx = vec2<f32>((clip.x * 0.5 + 0.5) * u.screen.x, (1.0 - (clip.y * 0.5 + 0.5)) * u.screen.y);
  var radius = 0.0;
  if (prt.p.w > 0.0) { radius = prt.v.w * 0.5; }
  let pPx = centerPx + corner * radius;
  out.pos = vec4<f32>(pPx.x / u.screen.x * 2.0 - 1.0, 1.0 - pPx.y / u.screen.y * 2.0, 0.0, 1.0);
  out.hot = clamp(prt.p.w / 1.2, 0.0, 1.0);
  out.uv = corner;
  return out;
}

@fragment fn fs(in: VOut) -> @location(0) vec4<f32> {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) { discard; }
  let c = mix(vec3<f32>(1.0, 0.25, 0.05), vec3<f32>(1.0, 0.95, 0.7), in.hot);
  let alpha = clamp(1.0 - r2, 0.0, 1.0) * 0.95;
  return vec4<f32>(c * alpha, alpha);
}
`;
