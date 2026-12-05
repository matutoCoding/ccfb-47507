// 调试:检查画布尺寸、引擎状态,并读回一个像素确认渲染输出
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const PORT = 5199;
const server = spawn('npx.cmd', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'pipe', shell: true,
});
await new Promise(r => setTimeout(r, 2500));

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--enable-unsafe-webgpu', '--window-size=1400,900'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
page.on('console', m => console.log(`[${m.type()}]`, m.text().slice(0, 500)));
page.on('pageerror', e => console.log('[pageerror]', e.message));

await page.evaluateOnNewDocument(() => {
  localStorage.setItem('weldsim.params', JSON.stringify({ electrodeId: 2, workpieceId: 3, current: 120, voltage: 24, speed: 3 }));
});
await page.goto(`http://localhost:${PORT}/#/weld`, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 2500));

const info = await page.evaluate(async () => {
  const c = document.querySelector('#glcanvas');
  const e = window.__engine;
  const r = {
    canvasClient: [c.clientWidth, c.clientHeight],
    canvasBuffer: [c.width, c.height],
    arc: [e.arcX, e.arcZ, e.arcOn],
    gw: e.gw, gh: e.gh,
    opts: e.opts,
  };
  // 读回当前帧中心像素
  try {
    const dev = e.device;
    const tex = e.ctx.getCurrentTexture();
    const rb = dev.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex, origin: [Math.floor(c.width / 2), Math.floor(c.height / 2), 0] }, { buffer: rb, bytesPerRow: 256 }, [1, 1, 1]);
    dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    r.centerPixel = Array.from(new Uint8Array(rb.getMappedRange().slice(0, 4)));
    rb.unmap(); rb.destroy();
  } catch (err) { r.readbackErr = String(err); }
  return r;
});
console.log(JSON.stringify(info, null, 1));

await browser.close();
server.kill();
process.exit(0);
