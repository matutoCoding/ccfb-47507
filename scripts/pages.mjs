// 遍历所有页面,检查渲染与控制台错误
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
  headless: 'new',
  args: ['--enable-unsafe-webgpu', '--window-size=1400,900'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message.slice(0, 200)));

await page.goto(`http://localhost:${PORT}/#/params`, { waitUntil: 'networkidle0' });
for (const r of ['electrodes', 'workpieces', 'params', 'scores', 'inspect']) {
  await page.evaluate(h => { location.hash = '#/' + h; }, r);
  await new Promise(s => setTimeout(s, 800));
  const rows = await page.evaluate(() => document.querySelectorAll('#app table tbody tr').length);
  const text = (await page.evaluate(() => document.querySelector('#app').textContent)).slice(0, 60).replace(/\s+/g, ' ');
  console.log(`#/${r}: rows=${rows} | ${text}`);
}
await page.screenshot({ path: 'smoke-pages.png' });
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console/page errors');
await browser.close();
server.kill();
process.exit(0);
