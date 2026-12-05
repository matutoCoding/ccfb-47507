// WebGPU 引擎:熔池热-流仿真 + 飞溅粒子 + 场景渲染

import { POOL_A, POOL_B, SPATTER, PLATE, BEAD, PARTICLE_FLY, PARTICLE_LAND, ARC, ELECTRODE } from './shaders';

export interface EngineOpts {
  plateLen: number;   // 焊缝方向长度 mm
  plateWid: number;   // 板宽 mm
  grooveHalf: number; // 坡口半宽 mm
}

const MAXP = 2048;          // 飞溅粒子上限
const MAX_SECTIONS = 1200;  // 焊缝截面记录上限
const ACROSS = 5;           // 每截面横向点数
const MELT_T = 1450;        // 熔点(相对环境温度)

export class WeldEngine {
  private device: GPUDevice;
  private ctx: GPUCanvasContext;
  private format: GPUTextureFormat;
  private canvas: HTMLCanvasElement;

  private uniBuf: GPUBuffer;
  private tA!: GPUBuffer; private tB!: GPUBuffer;
  private vA!: GPUBuffer; private vB!: GPUBuffer;
  private partBuf: GPUBuffer;
  private beadBuf: GPUBuffer;

  private pipePoolA: GPUComputePipeline;
  private pipePoolB: GPUComputePipeline;
  private pipeSpatter: GPUComputePipeline;
  private pipePlate: GPURenderPipeline;
  private pipeBead: GPURenderPipeline;
  private pipeFly: GPURenderPipeline;
  private pipeLand: GPURenderPipeline;
  private pipeArc: GPURenderPipeline;
  private pipeRod: GPURenderPipeline;

  private bgPoolA!: GPUBindGroup;
  private bgPoolB!: GPUBindGroup;
  private bgSpatter: GPUBindGroup;
  private bgPlate!: GPUBindGroup;
  private bgBead: GPUBindGroup;
  private bgRod: GPUBindGroup;
  private bgArc: GPUBindGroup;
  private bgFly: GPUBindGroup;
  private bgLand: GPUBindGroup;

  private gw: number; private gh: number;
  private opts: EngineOpts;

  // 仿真状态
  arcX = 20; arcZ = 60; arcOn = false; tilt = 0;
  arcPower = 0; sigma = 2.6;
  simTime = 0;
  spatterEmitted = 0;
  private emitCursor = 0;
  private emitAcc = 0;
  private beadSections: Array<{ x: number; z: number; w: number; h: number; burn: number; t: number }> = [];
  private beadVertCount = 0;
  private beadData = new Float32Array(24 * 8);

  private constructor(device: GPUDevice, canvas: HTMLCanvasElement, opts: EngineOpts) {
    this.device = device;
    this.canvas = canvas;
    this.opts = opts;
    this.ctx = canvas.getContext('webgpu')!;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device, format: this.format, alphaMode: 'opaque' });

    this.gw = Math.ceil(opts.plateLen / 0.5);
    this.gh = Math.ceil(opts.plateWid / 0.5);
    const cells = this.gw * this.gh;

    this.uniBuf = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tA = device.createBuffer({ size: cells * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.tB = device.createBuffer({ size: cells * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.vA = device.createBuffer({ size: cells * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.vB = device.createBuffer({ size: cells * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.partBuf = device.createBuffer({ size: MAXP * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.beadBuf = device.createBuffer({ size: MAX_SECTIONS * 24 * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });

    const mod = (code: string) => device.createShaderModule({ code });
    const mPoolA = mod(POOL_A), mPoolB = mod(POOL_B), mSpat = mod(SPATTER);
    const mPlate = mod(PLATE), mBead = mod(BEAD);
    const mFly = mod(PARTICLE_FLY), mLand = mod(PARTICLE_LAND);
    const mArc = mod(ARC), mRod = mod(ELECTRODE);

    this.pipePoolA = device.createComputePipeline({ layout: 'auto', compute: { module: mPoolA, entryPoint: 'main' } });
    this.pipePoolB = device.createComputePipeline({ layout: 'auto', compute: { module: mPoolB, entryPoint: 'main' } });
    this.pipeSpatter = device.createComputePipeline({ layout: 'auto', compute: { module: mSpat, entryPoint: 'main' } });

    const noBlend: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'zero' }, alpha: { srcFactor: 'one', dstFactor: 'zero' } };
    const alphaBlend: GPUBlendState = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const addBlend: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    const target = (blend: GPUBlendState): GPUColorTargetState => ({ format: this.format, blend });

    this.pipePlate = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mPlate, entryPoint: 'vs' },
      fragment: { module: mPlate, entryPoint: 'fs', targets: [target(noBlend)] },
      primitive: { topology: 'triangle-list' },
    });
    this.pipeBead = device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: mBead, entryPoint: 'vs',
        buffers: [{
          arrayStride: 32,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
          ],
        }],
      },
      fragment: { module: mBead, entryPoint: 'fs', targets: [target(noBlend)] },
      primitive: { topology: 'triangle-list' },
    });
    this.pipeFly = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mFly, entryPoint: 'vs' },
      fragment: { module: mFly, entryPoint: 'fs', targets: [target(addBlend)] },
      primitive: { topology: 'triangle-list' },
    });
    this.pipeLand = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mLand, entryPoint: 'vs' },
      fragment: { module: mLand, entryPoint: 'fs', targets: [target(alphaBlend)] },
      primitive: { topology: 'triangle-list' },
    });
    this.pipeArc = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mArc, entryPoint: 'vs' },
      fragment: { module: mArc, entryPoint: 'fs', targets: [target(addBlend)] },
      primitive: { topology: 'triangle-list' },
    });
    this.pipeRod = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mRod, entryPoint: 'vs' },
      fragment: { module: mRod, entryPoint: 'fs', targets: [target(noBlend)] },
      primitive: { topology: 'triangle-list' },
    });

    // 绑定组
    this.bgPoolA = device.createBindGroup({
      layout: this.pipePoolA.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniBuf } },
        { binding: 1, resource: { buffer: this.tA } },
        { binding: 2, resource: { buffer: this.vA } },
        { binding: 3, resource: { buffer: this.tB } },
        { binding: 4, resource: { buffer: this.vB } },
      ],
    });
    this.bgPoolB = device.createBindGroup({
      layout: this.pipePoolB.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniBuf } },
        { binding: 1, resource: { buffer: this.tB } },
        { binding: 2, resource: { buffer: this.tA } },
      ],
    });
    this.bgSpatter = device.createBindGroup({
      layout: this.pipeSpatter.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniBuf } },
        { binding: 1, resource: { buffer: this.partBuf } },
      ],
    });
    this.bgPlate = device.createBindGroup({
      layout: this.pipePlate.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniBuf } },
        { binding: 1, resource: { buffer: this.tA } },
        { binding: 2, resource: { buffer: this.vA } },
      ],
    });
    // 渲染绑定组:'auto' 布局下每条管线有独立布局,必须各自创建
    const uniOnly = (pipe: GPURenderPipeline) => device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniBuf } }],
    });
    const uniPlusPart = (pipe: GPURenderPipeline) => device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniBuf } },
        { binding: 1, resource: { buffer: this.partBuf } },
      ],
    });
    this.bgBead = uniOnly(this.pipeBead);
    this.bgRod = uniOnly(this.pipeRod);
    this.bgArc = uniOnly(this.pipeArc);
    this.bgFly = uniPlusPart(this.pipeFly);
    this.bgLand = uniPlusPart(this.pipeLand);

    this.reset();
  }

  static async create(canvas: HTMLCanvasElement, opts: EngineOpts): Promise<WeldEngine> {
    if (!navigator.gpu) throw new Error('此浏览器不支持 WebGPU,请使用 Chrome / Edge 113+ 并启用硬件加速。');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('未找到可用的 GPU 适配器。');
    const device = await adapter.requestDevice();
    device.addEventListener('uncapturederror', ev => {
      console.error('WebGPU uncaptured error:', (ev as GPUUncapturedErrorEvent).error.message);
    });
    return new WeldEngine(device, canvas, opts);
  }

  reset() {
    const cells = this.gw * this.gh;
    this.device.queue.writeBuffer(this.tA, 0, new Float32Array(cells));
    this.device.queue.writeBuffer(this.tB, 0, new Float32Array(cells));
    this.device.queue.writeBuffer(this.vA, 0, new Float32Array(cells * 2));
    this.device.queue.writeBuffer(this.vB, 0, new Float32Array(cells * 2));
    this.device.queue.writeBuffer(this.partBuf, 0, new Float32Array(MAXP * 12));
    this.beadSections = [];
    this.beadVertCount = 0;
    this.simTime = 0;
    this.spatterEmitted = 0;
    this.emitCursor = 0;
    this.emitAcc = 0;
  }

  // 由页面设置电弧热源强度(由电流/电压推导)
  setHeat(current: number, voltage: number) {
    const watts = 0.75 * current * voltage;
    this.arcPower = watts * 4.0;                  // 标定:120A/24V 时熔池直径约 12mm
    this.sigma = 1.8 + Math.max(0, voltage - 18) * 0.15;
  }

  setEmit(ratePerSec: number, dtFrame: number) {
    if (this.arcOn) {
      this.emitAcc += ratePerSec * dtFrame;
    }
  }

  addBeadSection(x: number, z: number, w: number, h: number, burn: boolean) {
    const sec = { x, z, w, h, burn: burn ? 1 : 0, t: this.simTime };
    this.beadSections.push(sec);
    const n = this.beadSections.length;
    if (n < 2 || n > MAX_SECTIONS) return;
    const a = this.beadSections[n - 2], b = this.beadSections[n - 1];
    // 两个截面之间生成 (ACROSS-1)*2 个三角形 = 24 顶点
    const d = this.beadData;
    let p = 0;
    const put = (s: typeof a, k: number) => {
      const t = (k / (ACROSS - 1)) * 2 - 1;
      d[p++] = s.x; d[p++] = s.z + t * s.w / 2; d[p++] = s.h * (1 - t * t); d[p++] = s.t;
      d[p++] = t; d[p++] = s.burn; d[p++] = s.w; d[p++] = 0;
    };
    for (let k = 0; k < ACROSS - 1; k++) {
      put(a, k); put(b, k); put(a, k + 1);
      put(a, k + 1); put(b, k); put(b, k + 1);
    }
    const byteOffset = (this.beadVertCount) * 32;
    this.device.queue.writeBuffer(this.beadBuf, byteOffset, d, 0, 24 * 8);
    this.beadVertCount += 24;
  }

  // 每帧调用:substeps 个物理子步 + 一次渲染
  frame(dtFrame: number, timeScale: number, spatterRate: number) {
    const subDt = 1 / 60;
    const substeps = Math.max(1, Math.round(timeScale));
    this.simTime += subDt * substeps;

    // 飞溅发射计数
    this.setEmit(spatterRate, subDt * substeps);
    const emitN = Math.floor(this.emitAcc);
    this.emitAcc -= emitN;
    this.spatterEmitted += emitN;

    const u = new Float32Array(28);
    u[0] = this.arcX; u[1] = this.arcZ; u[2] = this.arcOn ? 1 : 0; u[3] = this.arcPower;
    u[4] = this.sigma; u[5] = subDt; u[6] = this.simTime; u[7] = MELT_T;
    u[8] = this.gw; u[9] = this.gh; u[10] = this.opts.plateLen; u[11] = this.opts.plateWid;
    u[12] = 0.005; u[13] = 4.0; u[14] = 3.5; u[15] = 1.2;   // Marangoni/阻尼/扩散/冷却
    u[16] = emitN; u[17] = 0.8 + 0.15 * Math.sin(this.simTime * 43) + 0.08 * Math.sin(this.simTime * 97); u[18] = this.emitCursor; u[19] = subDt * substeps;
    u[20] = this.opts.plateWid / 2; u[21] = this.tilt * Math.PI / 180; u[22] = this.opts.grooveHalf; u[23] = 0.0007; // 辐射冷却系数
    // 视图变换:留 6% 边距,保持方形像素
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = this.canvas.clientWidth * dpr, ch = this.canvas.clientHeight * dpr;
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw; this.canvas.height = ch;
    }
    const margin = 0.06;
    const aspect = cw / ch;
    const sx = Math.min((2 - 2 * margin) / this.opts.plateLen, (2 - 2 * margin) / (this.opts.plateWid * aspect));
    const sz = sx * aspect;
    u[24] = sx; u[25] = sz;
    u[26] = this.opts.plateLen / 2; u[27] = this.opts.plateWid / 2;
    this.device.queue.writeBuffer(this.uniBuf, 0, u);

    const enc = this.device.createCommandEncoder();
    // 熔池物理子步
    for (let s = 0; s < substeps; s++) {
      const p1 = enc.beginComputePass();
      p1.setPipeline(this.pipePoolA); p1.setBindGroup(0, this.bgPoolA);
      p1.dispatchWorkgroups(Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
      p1.end();
      const p2 = enc.beginComputePass();
      p2.setPipeline(this.pipePoolB); p2.setBindGroup(0, this.bgPoolB);
      p2.dispatchWorkgroups(Math.ceil(this.gw / 8), Math.ceil(this.gh / 8));
      p2.end();
    }
    // 飞溅粒子
    const p3 = enc.beginComputePass();
    p3.setPipeline(this.pipeSpatter); p3.setBindGroup(0, this.bgSpatter);
    p3.dispatchWorkgroups(Math.ceil(MAXP / 64));
    p3.end();
    this.emitCursor = (this.emitCursor + emitN) % MAXP;

    // 渲染
    const view = this.ctx.getCurrentTexture().createView();
    const rp = enc.beginRenderPass({
      colorAttachments: [{
        view, loadOp: 'clear', storeOp: 'store',
        clearValue: { r: 0.04, g: 0.045, b: 0.06, a: 1 },
      }],
    });
    rp.setPipeline(this.pipePlate); rp.setBindGroup(0, this.bgPlate); rp.draw(6);
    if (this.beadVertCount > 0) {
      rp.setPipeline(this.pipeBead); rp.setBindGroup(0, this.bgBead);
      rp.setVertexBuffer(0, this.beadBuf, 0, this.beadVertCount * 32);
      rp.draw(this.beadVertCount);
    }
    rp.setPipeline(this.pipeRod); rp.setBindGroup(0, this.bgRod); rp.draw(6);
    rp.setPipeline(this.pipeLand); rp.setBindGroup(0, this.bgLand); rp.draw(6, MAXP);
    rp.setPipeline(this.pipeFly); rp.setBindGroup(0, this.bgFly); rp.draw(6, MAXP);
    rp.setPipeline(this.pipeArc); rp.setBindGroup(0, this.bgArc); rp.draw(6);
    rp.end();

    this.device.queue.submit([enc.finish()]);
  }

  // 屏幕坐标 → 板面 mm 坐标
  screenToMm(clientX: number, clientY: number): { x: number; z: number } {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const margin = 0.06;
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
    const sx = Math.min((2 - 2 * margin) / this.opts.plateLen, (2 - 2 * margin) / (this.opts.plateWid * aspect));
    const sz = sx * aspect;
    return {
      x: nx / sx + this.opts.plateLen / 2,
      z: ny / sz + this.opts.plateWid / 2,
    };
  }

  dispose() {
    this.ctx.unconfigure();
    this.device.destroy();
  }
}
