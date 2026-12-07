/**
 * 无依赖 CDP 冒烟驱动：连接本地 headless Chrome，
 * 打开 smoke.html，收集 console，等待 window.__smokeResult.done，截图保存。
 * 用法：node tools/cdp-smoke.mjs
 */
const BASE = 'http://127.0.0.1:9444';
const TARGET_URL = process.env.SMOKE_URL ?? 'http://127.0.0.1:5199/smoke.html';
const SHOT_PATH = process.env.SMOKE_SHOT ?? new URL('../smoke-cdp.png', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(path, method = 'GET') {
  const res = await fetch(BASE + path, { method });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

async function main() {
  // 显式创建独立标签页，避免复用其他项目的 target（新版 Chrome 要求 PUT）
  const page = await getJson('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', () => res(), { once: true });
    ws.addEventListener('error', (e) => rej(e), { once: true });
  });

  let msgId = 0;
  const pending = new Map();
  const logs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      logs.push(text);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      logs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    }
    if (m.method === 'Log.entryAdded') {
      logs.push(`[${m.params.entry.level}] ${m.params.entry.text}`);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: TARGET_URL });

  const deadline = Date.now() + 30000;
  let result = null;
  while (Date.now() < deadline) {
    await sleep(500);
    const r = await send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__smokeResult || null)',
      returnByValue: true,
    });
    result = JSON.parse(r.result.value);
    if (result?.done || result?.error) break;
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const fs = await import('node:fs');
  fs.writeFileSync(SHOT_PATH, Buffer.from(shot.data, 'base64'));

  console.log('--- browser console ---');
  console.log(logs.join('\n'));
  console.log('--- result ---');
  console.log(JSON.stringify(result, null, 2));
  ws.close();
  // min.html 用 title 标记结果
  if (result?.done) process.exit(0);
  if (logs.some((l) => l.includes('MIN PASS') || l.includes('SMOKE PASS'))) process.exit(0);
  process.exit(2);
}

main().catch((e) => {
  console.error('CDP 驱动失败：', e);
  process.exit(1);
});
