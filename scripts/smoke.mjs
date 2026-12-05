// 运行时冒烟测试:启动 vite preview,用 Chrome(WebGPU)打开焊接页,
// 模拟鼠标焊接,收集控制台错误并读取帧率。
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const PORT = 5199;
const server = spawn('npx.cmd', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'pipe',
  shell: true,
});
await new Promise(r => setTimeout(r, 2500));

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: process.env.HEADFUL ? false : 'new',
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan,WebGPU',
    '--use-angle=default',
    '--window-size=1400,900',
  ],
});

const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[console.${m.type()}] ${m.text()}`); });
page.on('pageerror', e => errors.push(`[pageerror] ${e.message}`));

// 预设参数(可用环境变量覆盖,种子:id 1=J422 2.5,工件 1=3mm薄板 / 3=6mm中板)
const P = {
  electrodeId: Number(process.env.T_ELEC || 2),
  workpieceId: Number(process.env.T_WP || 3),
  current: Number(process.env.T_I || 120),
  voltage: Number(process.env.T_U || 24),
  speed: Number(process.env.T_V || 3),
};
await page.evaluateOnNewDocument(p => {
  localStorage.setItem('weldsim.params', JSON.stringify(p));
  localStorage.setItem('weldsim.student', '冒烟测试');
}, P);

await page.goto(`http://localhost:${PORT}/#/weld`, { waitUntil: 'networkidle0', timeout: 20000 });
await new Promise(r => setTimeout(r, 3000));

const webgpuOk = await page.evaluate(() => !!document.querySelector('#glcanvas'));
console.log('weld page mounted:', webgpuOk);

if (webgpuOk) {
  // 模拟焊接:按住左键从 x 小到大匀速移动
  const box = await (await page.$('#glcanvas')).boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.1, y);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) {
    await page.mouse.move(box.x + box.width * (0.1 + 0.45 * i / 60), y, { steps: 3 });
    await new Promise(r => setTimeout(r, 150));
    if (i === 45) await page.screenshot({ path: 'smoke-arc.png' }); // 焊接中途截图
  }
  await page.mouse.up();
  await new Promise(r => setTimeout(r, 800));

  const hud = await page.evaluate(() => ({
    fps: document.querySelector('#h-fps')?.textContent,
    depth: document.querySelector('#h-d')?.textContent,
    spatter: document.querySelector('#h-sp')?.textContent,
    prog: document.querySelector('#h-prog')?.textContent,
  }));
  console.log('HUD:', JSON.stringify(hud));
  await page.screenshot({ path: 'smoke-weld.png' });

  // 结束并评分 → 检查页
  await page.evaluate(() => document.querySelector('#w-finish')?.click());
  await new Promise(r => setTimeout(r, 1500));
  console.log('after finish hash:', await page.evaluate(() => location.hash));
  const score = await page.evaluate(() => document.querySelector('.score-big')?.textContent);
  const tally = await page.evaluate(() => Array.from(document.querySelectorAll('.hud .stat')).map(s => s.textContent.trim()).join(' | '));
  console.log('score:', score, '|', tally);
  await page.screenshot({ path: 'smoke-inspect.png' });
}

console.log(errors.length ? `ERRORS (${errors.length}):\n` + errors.slice(0, 20).join('\n') : 'no console/page errors');
await browser.close();
server.kill();
process.exit(0);
