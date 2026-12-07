/**
 * WebGPU 焊接仿真引擎
 * 计算：热传导/Marangoni 流动/熔敷/飞溅粒子（GPU compute）
 * 渲染：顶视板材+熔池+电弧+焊枪（fragment），飞溅加点粒子
 * 评分数据：CPU 逐列采样（熔深走 physics.ts 标定公式，保证电流-熔深单调规律）
 */
import type { Electrode, QualityLevel, WeldParams, Workpiece, DefectReport } from '../types';
import {
  BURN_RATIO,
  evaluate,
  sampleState,
  scoreReport,
  type ColumnSample,
} from './physics';
import {
  BEAD_SHADER,
  EMIT_SHADER,
  GRID_NX,
  GRID_NY,
  HEAT_SHADER,
  MAX_COLS,
  MAX_PARTICLES,
  RENDER_PLATE_SHADER,
  RENDER_SPATTER_SHADER,
  UPDATE_SPATTER_SHADER,
} from './wgsl';

const UNIFORM_FLOATS = 32;
const CELLS = GRID_NX * GRID_NY;

export interface EngineTelemetry {
  fps: number;
  penRatio: number;
  poolW: number;
  tempK: number;
  speed: number;
  spatterHits: number;
  arcOn: boolean;
}

export interface EngineResult {
  report: DefectReport;
  score: number;
  grade: ReturnType<typeof scoreReport>['grade'];
  thumbnail: string;
  avgFps: number;
  durationSec: number;
}

const INIT_SHADER = /* wgsl */ `
@group(0) @binding(0) var tOut: texture_storage_2d<r32float, write>;
@group(0) @binding(1) var<uniform> val: vec4<f32>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  textureStore(tOut, vec2<i32>(i32(gid.x), i32(gid.y)), val);
}
`;

export class WeldingEngine {
  private canvas: HTMLCanvasElement;
  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;

  private heatTexA!: GPUTexture;
  private heatTexB!: GPUTexture;
  private beadTexA!: GPUTexture;
  private beadTexB!: GPUTexture;
  private particleBuf!: GPUBuffer;
  private metaBuf!: GPUBuffer;
  private scarBuf!: GPUBuffer;
  private uniformBuf!: GPUBuffer;
  private penCurveBuf!: GPUBuffer;
  private clearAmbientBuf!: GPUBuffer;
  private clearZeroBuf!: GPUBuffer;

  private heatPipelines: GPUComputePipeline[] = [];
  private beadPipelines: GPUComputePipeline[] = [];
  private emitPipe!: GPUComputePipeline;
  private updatePipe!: GPUComputePipeline;
  private initPipe!: GPUComputePipeline;
  private renderPipe!: GPURenderPipeline;
  private spatterPipe!: GPURenderPipeline;

  private workpiece: Workpiece;
  private electrode: Electrode;
  private params: WeldParams;
  private quality: QualityLevel = 'high';

  private dx = 1;
  private dy = 1;
  private running = false;
  private arcOn = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private seedCounter = 1;

  // 焊枪位置 mm
  private gunX = 8;
  private gunY = 40;
  private prevGunX = 8;
  private prevGunY = 40;
  private actualSpeed = 0;

  private cols: ColumnSample[] = [];
  private lastColIdx = -1;
  private penCurve = new Float32Array(MAX_COLS);
  private fpsWindow: number[] = [];
  private frameCount = 0;
  private wallStart = 0;
  private autoCooldown = 0;
  /** 纹理 ping-pong 奇偶位：0 表示最新结果在 B，1 表示在 A */
  private parity = 0;

  onTelemetry: ((t: EngineTelemetry) => void) | null = null;
  onFinish: ((r: EngineResult) => void) | null = null;
  onQualityChange: ((q: QualityLevel) => void) | null = null;
  /** 累积的 GPU 校验错误（调试/冒烟用） */
  gpuErrors: string[] = [];
  private liveHits = 0;
  private readbackTimer = 0;
  private readbackInFlight = false;

  constructor(canvas: HTMLCanvasElement, workpiece: Workpiece, electrode: Electrode, params: WeldParams) {
    this.canvas = canvas;
    this.workpiece = workpiece;
    this.electrode = electrode;
    this.params = { ...params };
    // 固定方形单元（mm）：网格覆盖 200×110mm，与实际工件尺寸解耦，保证各向同性扩散
    this.dx = 200 / GRID_NX;
    this.dy = 110 / GRID_NY;
    this.resetCols();
  }

  static async isSupported(): Promise<boolean> {
    return typeof navigator !== 'undefined' && !!navigator.gpu && (await navigator.gpu.requestAdapter()) != null;
  }

  private resetCols() {
    this.cols = Array.from({ length: MAX_COLS }, (_, i) => ({
      x: i / (MAX_COLS - 1),
      penRatio: 0,
      covered: false,
      lateralMm: 0,
      speed: 0,
      workAngle: 0,
      travelAngle: 0,
      spatterHits: 0,
      paramBad: 0,
    }));
    this.penCurve.fill(0);
  }

  async init(): Promise<void> {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('未找到 WebGPU 适配器，请使用最新版 Chrome/Edge');
    this.device = await adapter.requestDevice();
    this.device.lost.then((info) => {
      if (info.reason !== 'destroyed') console.error('GPU device lost:', info.message);
    });
    this.device.addEventListener('uncapturederror', (ev) => {
      console.error('[WebGPU]', ev.error.constructor.name, ev.error.message);
      this.gpuErrors.push(ev.error.message);
    });
    this.context = this.canvas.getContext('webgpu')!;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    const d = this.device;
    const texDesc = (label: string): GPUTextureDescriptor => ({
      label,
      size: [GRID_NX, GRID_NY],
      format: 'r32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    this.heatTexA = d.createTexture(texDesc('heatA'));
    this.heatTexB = d.createTexture(texDesc('heatB'));
    this.beadTexA = d.createTexture(texDesc('beadA'));
    this.beadTexB = d.createTexture(texDesc('beadB'));

    this.uniformBuf = d.createBuffer({ size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.penCurveBuf = d.createBuffer({ size: MAX_COLS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    // 初始化纹理用的常量 uniform（室温 / 零），常驻复用
    this.clearAmbientBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.clearZeroBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.clearAmbientBuf, 0, new Float32Array([300, 0, 0, 1]));
    d.queue.writeBuffer(this.clearZeroBuf, 0, new Float32Array([0, 0, 0, 0]));
    this.particleBuf = d.createBuffer({ size: MAX_PARTICLES * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.metaBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.scarBuf = d.createBuffer({ size: CELLS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });

    const heatModule = d.createShaderModule({ code: HEAT_SHADER });
    const beadModule = d.createShaderModule({ code: BEAD_SHADER });
    const emitModule = d.createShaderModule({ code: EMIT_SHADER });
    const updateModule = d.createShaderModule({ code: UPDATE_SPATTER_SHADER });
    const renderModule = d.createShaderModule({ code: RENDER_PLATE_SHADER });
    const spatterModule = d.createShaderModule({ code: RENDER_SPATTER_SHADER });
    const initModule = d.createShaderModule({ code: INIT_SHADER });

    // 让 WGSL 编译错误在初始化阶段明确抛出（错误默认是异步事件，容易被静默吞掉）
    const modules = [heatModule, beadModule, emitModule, updateModule, renderModule, spatterModule, initModule];
    for (const m of modules) {
      const info = await m.getCompilationInfo();
      const err = info.messages.find((msg) => msg.type === 'error');
      if (err) throw new Error(`WGSL 编译失败：${err.message}（${err.lineNum}:${err.linePos}）`);
    }

    // 两个 heat 管线对应两组纹理绑定（ping-pong）
    const heatLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'r32float' } },
      ],
    });
    const heatPipeLayout = d.createPipelineLayout({ bindGroupLayouts: [heatLayout] });
    this.heatPipelines = [0, 1].map(() => d.createComputePipeline({ layout: heatPipeLayout, compute: { module: heatModule, entryPoint: 'main' } }));

    const beadLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'r32float' } },
      ],
    });
    const beadPipeLayout = d.createPipelineLayout({ bindGroupLayouts: [beadLayout] });
    this.beadPipelines = [0, 1].map(() => d.createComputePipeline({ layout: beadPipeLayout, compute: { module: beadModule, entryPoint: 'main' } }));

    const emitLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.emitPipe = d.createComputePipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [emitLayout] }),
      compute: { module: emitModule, entryPoint: 'main' },
    });

    const updateLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.updatePipe = d.createComputePipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [updateLayout] }),
      compute: { module: updateModule, entryPoint: 'main' },
    });

    const initLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'r32float' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ],
    });
    this.initPipe = d.createComputePipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [initLayout] }),
      compute: { module: initModule, entryPoint: 'main' },
    });

    const renderLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.renderPipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [renderLayout] }),
      vertex: { module: renderModule, entryPoint: 'vs' },
      fragment: { module: renderModule, entryPoint: 'fs', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });

    const spatterLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.spatterPipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [spatterLayout] }),
      vertex: { module: spatterModule, entryPoint: 'vs' },
      fragment: {
        module: spatterModule,
        entryPoint: 'fs',
        targets: [{ format: this.format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } } }],
      },
      primitive: { topology: 'triangle-list' },
    });

    this.resetSimulation();
    this.bindInput();
  }

  /** 清场：温度回到室温、无焊道无疤痕、粒子清零 */
  resetSimulation() {
    const d = this.device;
    for (const [tex, buf] of [
      [this.heatTexA, this.clearAmbientBuf],
      [this.heatTexB, this.clearAmbientBuf],
      [this.beadTexA, this.clearZeroBuf],
      [this.beadTexB, this.clearZeroBuf],
    ] as [GPUTexture, GPUBuffer][]) {
      const enc = d.createCommandEncoder();
      const pass = enc.beginComputePass();
      const bg = d.createBindGroup({
        layout: this.initPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex.createView() },
          { binding: 1, resource: { buffer: buf } },
        ],
      });
      pass.setPipeline(this.initPipe);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(GRID_NX / 8), Math.ceil(GRID_NY / 8));
      pass.end();
      d.queue.submit([enc.finish()]);
    }
    d.queue.writeBuffer(this.scarBuf, 0, new Uint32Array(CELLS));
    d.queue.writeBuffer(this.metaBuf, 0, new Uint32Array(4));
    d.queue.writeBuffer(this.particleBuf, 0, new Float32Array(MAX_PARTICLES * 12));
    d.queue.writeBuffer(this.penCurveBuf, 0, this.penCurve);
    this.elapsed = 0;
    this.gunX = 8;
    this.gunY = this.workpiece.widthMm / 2;
    this.prevGunX = this.gunX;
    this.prevGunY = this.gunY;
    this.arcOn = false;
    this.lastColIdx = -1;
    this.autoCooldown = 0;
    this.frameCount = 0;
    this.wallStart = 0;
    this.resetCols();
  }

  setParams(p: WeldParams) {
    this.params = { ...p };
  }
  getParams(): WeldParams {
    return { ...this.params };
  }
  setQuality(q: QualityLevel) {
    this.quality = q;
  }
  getQuality(): QualityLevel {
    return this.quality;
  }

  /** 按 CSS 尺寸 × DPR（上限 1.75）重建画布，避免高 DPI 屏拖累帧率 */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(320, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(240, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /**
   * 视图映射（板中心对齐屏幕中心，Y 翻转）：
   * 正向 clipX = sx*(mmX-L/2)，clipY = sy*(W/2-mmY)；ox/oy 保留字段置 0。
   */
  private viewTransform() {
    const margin = 36;
    // 视图必须基于绘图缓冲尺寸（WebGPU clip 空间对应 canvas.width/height）
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const s = Math.min(
      (cw - margin * 2) / this.workpiece.lengthMm,
      (ch - margin * 2) / this.workpiece.widthMm,
    );
    return { sx: s / (cw / 2), sy: s / (ch / 2), ox: 0, oy: 0 };
  }

  private screenToMm(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const margin = 36;
    const cw = rect.width;
    const ch = rect.height;
    const s = Math.min((cw - margin * 2) / this.workpiece.lengthMm, (ch - margin * 2) / this.workpiece.widthMm);
    // 与 viewTransform 互逆：板中心对齐画布中心，Y 翻转
    const mmX = (px - cw / 2) / s + this.workpiece.lengthMm / 2;
    const mmY = (ch / 2 - py) / s + this.workpiece.widthMm / 2;
    return {
      x: Math.min(this.workpiece.lengthMm, Math.max(0, mmX)),
      y: Math.min(this.workpiece.widthMm, Math.max(0, mmY)),
    };
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      c.setPointerCapture(e.pointerId);
      const m = this.screenToMm(e.clientX, e.clientY);
      this.gunX = m.x;
      this.gunY = m.y;
      this.prevGunX = this.gunX;
      this.prevGunY = this.gunY;
    });
    c.addEventListener('pointermove', (e) => {
      const m = this.screenToMm(e.clientX, e.clientY);
      this.gunX = m.x;
      this.gunY = m.y;
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = Math.sign(e.deltaY) * 2;
        if (e.shiftKey) {
          this.params.travelAngleDeg = clamp(this.params.travelAngleDeg + delta, -45, 45);
        } else {
          this.params.workAngleDeg = clamp(this.params.workAngleDeg + delta, -30, 30);
        }
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const step = e.shiftKey ? 5 : 2;
      if (e.key === 'q') this.params.workAngleDeg = clamp(this.params.workAngleDeg - step, -30, 30);
      if (e.key === 'e') this.params.workAngleDeg = clamp(this.params.workAngleDeg + step, -30, 30);
      if (e.key === 'w') this.params.travelAngleDeg = clamp(this.params.travelAngleDeg - step, -45, 45);
      if (e.key === 's') this.params.travelAngleDeg = clamp(this.params.travelAngleDeg + step, -45, 45);
    });
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTs = 0;
    const loop = (ts: number) => {
      if (!this.running) return;
      if (!this.lastTs) this.lastTs = ts;
      const dt = Math.min(0.033, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.frame(dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setArc(on: boolean) {
    this.arcOn = on;
  }
  isArcOn() {
    return this.arcOn;
  }
  /** 调试/程序化控制焊枪位置（mm，自动夹在板材范围内） */
  setGunPosition(xMm: number, yMm: number) {
    this.gunX = Math.min(this.workpiece.lengthMm, Math.max(0, xMm));
    this.gunY = Math.min(this.workpiece.widthMm, Math.max(0, yMm));
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  async finish(): Promise<EngineResult> {
    this.stop();
    this.arcOn = false;
    const scarReadback = await this.readScars();
    const totalHits = scarReadback.hits;
    const report = evaluate(
      this.cols,
      totalHits,
      this.workpiece.lengthMm * this.workpiece.widthMm,
      scarReadback.cells * this.dx * this.dy,
    );
    const { score, grade } = scoreReport(report);
    const avgFps = this.averageFps();
    const thumbnail = this.canvasToDataUrl();
    const result: EngineResult = {
      report,
      score,
      grade,
      thumbnail,
      avgFps: Math.round(avgFps),
      durationSec: Math.round(this.elapsed),
    };
    this.onFinish?.(result);
    return result;
  }

  private canvasToDataUrl(): string {
    try {
      return this.canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  private async readScars(): Promise<{ cells: number; hits: number }> {
    const buf = this.device.createBuffer({
      size: CELLS * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const meta = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.scarBuf, 0, buf, 0, CELLS * 4);
    enc.copyBufferToBuffer(this.metaBuf, 0, meta, 0, 16);
    this.device.queue.submit([enc.finish()]);
    await this.device.queue.onSubmittedWorkDone();
    await Promise.all([buf.mapAsync(GPUMapMode.READ), meta.mapAsync(GPUMapMode.READ)]);
    const scars = new Int32Array(buf.getMappedRange());
    const metas = new Int32Array(meta.getMappedRange());
    let cells = 0;
    for (let i = 0; i < scars.length; i++) if (scars[i] > 0) cells++;
    const hits = metas[1];
    buf.unmap();
    meta.unmap();
    buf.destroy();
    meta.destroy();
    return { cells, hits };
  }

  private async readMetaHits(): Promise<number> {
    const meta = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.metaBuf, 0, meta, 0, 16);
    this.device.queue.submit([enc.finish()]);
    await this.device.queue.onSubmittedWorkDone();
    await meta.mapAsync(GPUMapMode.READ);
    const hits = new Int32Array(meta.getMappedRange())[1];
    meta.unmap();
    meta.destroy();
    return hits;
  }

  private frame(rawDt: number) {
    // 实际移动速度（mm/min），由鼠标位移测量
    const moveMm = Math.hypot(this.gunX - this.prevGunX, this.gunY - this.prevGunY);
    this.actualSpeed = (moveMm / Math.max(rawDt, 1e-4)) * 60;
    this.prevGunX = this.gunX;
    this.prevGunY = this.gunY;

    const state = sampleState(
      { ...this.params, travelSpeedMmPerMin: this.actualSpeed || this.params.travelSpeedMmPerMin },
      this.workpiece.thicknessMm,
      this.electrode.currentMax,
    );

    // 逐列采样评分数据
    if (this.arcOn && state.molten) this.sampleColumn(state.penRatio);

    // 飞溅发射数（GPU 粒子）
    const subSteps = this.quality === 'high' ? 2 : 1;
    const dt = rawDt / subSteps;
    let emitCount = 0;
    if (this.arcOn && state.molten) {
      const rate = 26 * state.spatter; // 颗/秒基准
      emitCount = Math.min(40, Math.round(rate * rawDt + Math.random() * 0.6));
    }

    for (let s = 0; s < subSteps; s++) {
      this.elapsed += dt;
      this.gpuStep(dt, emitCount / subSteps, state);
    }
    this.render();
    this.updateFps();
    this.readbackTimer += rawDt;
    if (this.readbackTimer > 1 && !this.readbackInFlight) {
      this.readbackTimer = 0;
      this.readbackInFlight = true;
      this.readMetaHits()
        .then((hits) => {
          this.liveHits = hits;
        })
        .catch(() => undefined)
        .finally(() => {
          this.readbackInFlight = false;
        });
    }

    this.onTelemetry?.({
      fps: this.currentFps(),
      penRatio: state.penRatio,
      poolW: state.poolW,
      tempK: 0,
      speed: this.actualSpeed,
      spatterHits: this.liveHits,
      arcOn: this.arcOn,
    });

    // 自适应降档：连续低于 45 帧
    if (this.autoCooldown > 0) this.autoCooldown -= rawDt;
  }

  private currentFps() {
    if (this.fpsWindow.length < 2) return 60;
    const span = this.fpsWindow[this.fpsWindow.length - 1] - this.fpsWindow[0];
    return span > 0 ? ((this.fpsWindow.length - 1) * 1000) / span : 60;
  }

  private updateFps() {
    const now = performance.now();
    if (this.wallStart === 0) this.wallStart = now;
    this.frameCount++;
    this.fpsWindow.push(now);
    while (this.fpsWindow.length > 2 && now - this.fpsWindow[0] > 1500) this.fpsWindow.shift();
    if (this.autoCooldown <= 0 && this.fpsWindow.length >= 30) {
      const fps = this.currentFps();
      if (fps < 45 && this.quality === 'high') {
        this.quality = 'medium';
        this.autoCooldown = 3;
        this.onQualityChange?.(this.quality);
      } else if (fps < 45 && this.quality === 'medium') {
        this.quality = 'low';
        this.autoCooldown = 3;
        this.onQualityChange?.(this.quality);
      }
    }
    void 0;
  }

  /** 全程平均 FPS：总帧数 / 真实墙钟秒数（对 headless 突发 RAF 稳健） */
  private averageFps(): number {
    if (this.frameCount < 2 || this.wallStart === 0) return 0;
    const secs = (performance.now() - this.wallStart) / 1000;
    return secs > 0 ? this.frameCount / secs : 0;
  }

  private sampleColumn(penRatio: number) {
    const idx = Math.min(MAX_COLS - 1, Math.max(0, Math.floor((this.gunX / this.workpiece.lengthMm) * MAX_COLS)));
    const p = this.params;
    const paramBad =
      p.currentA < this.electrode.currentMin ||
      p.currentA > this.electrode.currentMax ||
      p.voltageV < 16 ||
      p.voltageV > 32 ||
      p.travelSpeedMmPerMin < 30 ||
      p.travelSpeedMmPerMin > 260
        ? 1
        : 0;
    for (let i = Math.max(0, this.lastColIdx + 1); i <= idx; i++) {
      const c = this.cols[i];
      c.covered = true;
      c.penRatio = penRatio;
      c.lateralMm = this.gunY - this.workpiece.widthMm / 2;
      c.speed = this.actualSpeed || p.travelSpeedMmPerMin;
      c.workAngle = Math.abs(p.workAngleDeg);
      c.travelAngle = Math.abs(p.travelAngleDeg);
      c.paramBad = paramBad;
      this.penCurve[i] = penRatio;
    }
    if (idx >= this.lastColIdx) {
      // 当前列持续更新（取较大熔深）
      const c = this.cols[idx];
      c.covered = true;
      c.penRatio = Math.max(c.penRatio, penRatio);
      c.lateralMm = this.gunY - this.workpiece.widthMm / 2;
      c.speed = this.actualSpeed || p.travelSpeedMmPerMin;
      c.workAngle = Math.abs(p.workAngleDeg);
      c.travelAngle = Math.abs(p.travelAngleDeg);
      c.paramBad = paramBad;
      this.penCurve[idx] = c.penRatio;
    }
    this.lastColIdx = Math.max(this.lastColIdx, idx);
    this.device.queue.writeBuffer(this.penCurveBuf, 0, this.penCurve);
  }

  private writeUniform(dt: number, state: ReturnType<typeof sampleState>, emitCount: number) {
    const view = this.viewTransform();
    const u = new Float32Array(UNIFORM_FLOATS);
    u.set([GRID_NX, GRID_NY, this.dx, this.dy], 0);
    u.set([this.elapsed, dt, this.arcOn ? 1 : 0, this.workpiece.thicknessMm], 4);
    // 热斑（电弧柱）比熔池小，但须覆盖多个网格单元以保证数值稳定
    const sigmaX = clamp(state.poolL * 0.3, 1.6, 2.6);
    const sigmaY = clamp(state.poolW * 0.55, 1.4, 2.2);
    u.set([this.gunX, this.gunY, state.power, sigmaX], 8);
    u.set([sigmaY, state.penRatio, 2.4, state.poolW], 12);
    this.seedCounter = (this.seedCounter + 1) >>> 0;
    u.set([this.params.workAngleDeg, this.params.travelAngleDeg, emitCount, this.seedCounter * 1103 + 7], 16);
    u.set([
      this.workpiece.lengthMm,
      this.workpiece.widthMm,
      this.params.travelSpeedMmPerMin,
      clamp(state.spatter, 0.2, 4),
    ], 20);
    u.set([view.sx, view.sy, view.ox, view.oy], 24);
    u.set([this.canvas.width, this.canvas.height, 0, 0], 28);
    this.device.queue.writeBuffer(this.uniformBuf, 0, u);
  }

  private gpuStep(dt: number, emitCount: number, state: ReturnType<typeof sampleState>) {
    this.writeUniform(dt, state, Math.floor(emitCount));
    const d = this.device;
    const enc = d.createCommandEncoder();

    // 真 ping-pong：本帧从 cur 读出、写入 nxt，随后交换；每帧只做一次更新
    const heatCur = this.parity ? this.heatTexB : this.heatTexA;
    const heatNxt = this.parity ? this.heatTexA : this.heatTexB;
    const beadCur = this.parity ? this.beadTexB : this.beadTexA;
    const beadNxt = this.parity ? this.beadTexA : this.beadTexB;

    const heatBG = d.createBindGroup({
      layout: this.heatPipelines[0].getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: heatCur.createView() },
        { binding: 2, resource: heatNxt.createView() },
      ],
    });
    const beadBG = d.createBindGroup({
      layout: this.beadPipelines[0].getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: beadCur.createView() },
        { binding: 2, resource: heatNxt.createView() },
        { binding: 3, resource: beadNxt.createView() },
      ],
    });

    const cp = enc.beginComputePass();
    cp.setPipeline(this.heatPipelines[0]);
    cp.setBindGroup(0, heatBG);
    cp.dispatchWorkgroups(Math.ceil(GRID_NX / 8), Math.ceil(GRID_NY / 8));

    cp.setPipeline(this.beadPipelines[0]);
    cp.setBindGroup(0, beadBG);
    cp.dispatchWorkgroups(Math.ceil(GRID_NX / 8), Math.ceil(GRID_NY / 8));

    if (emitCount >= 1) {
      const emitBG = d.createBindGroup({
        layout: this.emitPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuf } },
          { binding: 1, resource: { buffer: this.particleBuf } },
          { binding: 2, resource: { buffer: this.metaBuf } },
        ],
      });
      cp.setPipeline(this.emitPipe);
      cp.setBindGroup(0, emitBG);
      cp.dispatchWorkgroups(Math.ceil(Math.floor(emitCount) / 64) + 1);
    }

    const updateBG = d.createBindGroup({
      layout: this.updatePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: { buffer: this.particleBuf } },
        { binding: 2, resource: { buffer: this.metaBuf } },
        { binding: 3, resource: { buffer: this.scarBuf } },
      ],
    });
    cp.setPipeline(this.updatePipe);
    cp.setBindGroup(0, updateBG);
    cp.dispatchWorkgroups(Math.ceil(MAX_PARTICLES / 64));
    cp.end();
    d.queue.submit([enc.finish()]);
    this.parity ^= 1;
  }

  /** 当前最新（本帧写入的）热纹理：parity=1 表示最近写入 B，=0 表示写入 A */
  private latestHeat() {
    return this.parity ? this.heatTexB : this.heatTexA;
  }
  /** 当前最新焊道纹理 */
  private latestBead() {
    return this.parity ? this.beadTexB : this.beadTexA;
  }

  private render() {
    const d = this.device;
    const encoder = d.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: 0.04, g: 0.045, b: 0.055, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    const renderBG = d.createBindGroup({
      layout: this.renderPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: this.latestHeat().createView() },
        { binding: 2, resource: this.latestBead().createView() },
        { binding: 3, resource: { buffer: this.scarBuf } },
        { binding: 4, resource: { buffer: this.penCurveBuf } },
      ],
    });
    pass.setPipeline(this.renderPipe);
    pass.setBindGroup(0, renderBG);
    pass.draw(3);

    const spatterBG = d.createBindGroup({
      layout: this.spatterPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: { buffer: this.particleBuf } },
      ],
    });
    pass.setPipeline(this.spatterPipe);
    pass.setBindGroup(0, spatterBG);
    pass.draw(MAX_PARTICLES * 6);
    pass.end();
    d.queue.submit([encoder.finish()]);
  }

  /** 调试：回读 uniform（float32 视图） */
  async debugUniform(): Promise<number[]> {
    const d = this.device;
    const buf = d.createBuffer({ size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = d.createCommandEncoder();
    enc.copyBufferToBuffer(this.uniformBuf, 0, buf, 0, UNIFORM_FLOATS * 4);
    d.queue.submit([enc.finish()]);
    await d.queue.onSubmittedWorkDone();
    await buf.mapAsync(GPUMapMode.READ);
    const arr = Array.from(new Float32Array(buf.getMappedRange().slice(0)));
    buf.unmap();
    buf.destroy();
    return arr;
  }

  /** 调试：回读温度场，返回统计与粗采样网格（定位渲染/热场异常） */
  async debugHeat(): Promise<{ min: number; max: number; avg: number; src: { x: number; y: number }; grid: number[][] }> {
    const d = this.device;
    const bytesPerRow = Math.ceil((GRID_NX * 4) / 256) * 256;
    const bytes = bytesPerRow * GRID_NY;
    const buf = d.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = d.createCommandEncoder();
    enc.copyTextureToBuffer(
      { texture: this.latestHeat() },
      { buffer: buf, bytesPerRow, rowsPerImage: GRID_NY },
      [GRID_NX, GRID_NY],
    );
    d.queue.submit([enc.finish()]);
    await d.queue.onSubmittedWorkDone();
    await buf.mapAsync(GPUMapMode.READ);
    const raw = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    // 去掉每行填充，得到紧凑的 NX*NY 数据
    const data = new Float32Array(CELLS);
    for (let y = 0; y < GRID_NY; y++) {
      data.set(raw.subarray((y * bytesPerRow) / 4, (y * bytesPerRow) / 4 + GRID_NX), y * GRID_NX);
    }
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const v of data) {
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    // 16×8 粗网格（每格取最大值），便于打印温度分布
    const grid: number[][] = [];
    for (let gy = 0; gy < 8; gy++) {
      const row: number[] = [];
      for (let gx = 0; gx < 16; gx++) {
        let m = 0;
        for (let yy = 0; yy < GRID_NY / 8; yy++) {
          for (let xx = 0; xx < GRID_NX / 16; xx++) {
            const ix = gx * 16 + xx;
            const iy = gy * 16 + yy;
            m = Math.max(m, data[iy * GRID_NX + ix]);
          }
        }
        row.push(Math.round(m));
      }
      grid.push(row);
    }
    return { min, max, avg: sum / data.length, src: { x: this.gunX, y: this.gunY }, grid };
  }

  destroy() {
    this.stop();
    for (const t of [this.heatTexA, this.heatTexB, this.beadTexA, this.beadTexB]) t?.destroy();
    for (const b of [this.particleBuf, this.metaBuf, this.scarBuf, this.uniformBuf, this.penCurveBuf, this.clearAmbientBuf, this.clearZeroBuf]) b?.destroy();
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export { BURN_RATIO };
