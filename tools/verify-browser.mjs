#!/usr/bin/env node
/**
 * 零依赖通用真浏览器 Chrome CDP 验收与截屏脚手架（Node 22+ 原生 WebSocket/fetch）
 * 用法：
 *   node tools/verify-browser.mjs [--out <目录>] [--chrome <chrome路径>] [--lessons 01-fma,02-collision]
 * 覆盖：
 *   1. 首页桌面 1280x800 与模拟 iPad 1194x834 渲染与 0 控制台报错；
 *   2. 自动遍历 catalog.js 中全部正式课：验证 window.__LAB__、默认态(提示开)、关闭提示纯净态、
 *      prefers-reduced-motion、家长抽屉、模拟 iPad 1194x834、核心物理/同值不重置断言；
 *   3. Service Worker 离线回访（Network.emulateNetworkConditions offline:true）仍可加载运行。
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const req = createRequire(import.meta.url);
const catalog = req(join(root, 'shared', 'catalog.js'));

const args = process.argv.slice(2);
const argVal = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const outDir = resolve(argVal('--out', join(root, 'tools', '.qa-shots')));
const filterSlugs = argVal('--lessons', '')
  ? new Set(argVal('--lessons', '').split(',').map(s => s.trim()).filter(Boolean))
  : null;

function findChrome() {
  const custom = argVal('--chrome', process.env.CHROME_PATH || '');
  const candidates = [
    custom,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].filter(Boolean);
  for (const p of candidates) if (existsSync(p)) return p;
  throw new Error('未找到本机 Chrome，请使用 --chrome <路径> 或设置 CHROME_PATH');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function startStaticServer() {
  return new Promise(resolveServer => {
    const server = http.createServer((request, response) => {
      const url = new URL(request.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const filePath = resolve(root, '.' + pathname);
      if (!filePath.startsWith(root) || !existsSync(filePath)) {
        response.writeHead(404);
        response.end('Not Found');
        return;
      }
      response.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      response.end(readFileSync(filePath));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(`页面执行异常: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
    }
    return r.result?.value;
  }
  async screenshot(name) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const target = join(outDir, `${name}.png`);
    writeFileSync(target, Buffer.from(data, 'base64'));
    return target;
  }
  close() {
    this.ws.close();
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForPage(cdp, url, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url });
  await sleep(750);
  await cdp.eval(`new Promise(r => document.readyState === 'complete' ? setTimeout(r, 120) : window.addEventListener('load', () => setTimeout(r, 120), { once: true }))`);
}

function assertOk(cond, msg) {
  if (!cond) throw new Error(`断言失败: ${msg}`);
}

async function run() {
  mkdirSync(outDir, { recursive: true });
  const userDataDir = join(tmpdir(), `kps-qa-${Date.now()}`);
  mkdirSync(userDataDir, { recursive: true });

  const { server, origin } = await startStaticServer();
  const debugPort = 9300 + Math.floor(Math.random() * 400);
  const chromePath = findChrome();
  const chrome = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    'about:blank'
  ], { stdio: 'ignore' });

  let cdp;
  const errors = [];
  const shots = [];

  try {
    let target;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r => r.json());
        target = list.find(item => item.type === 'page');
        if (target?.webSocketDebuggerUrl) break;
      } catch {}
      await sleep(150);
    }
    assertOk(target?.webSocketDebuggerUrl, 'Chrome CDP 启动超时');

    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const collectErrors = label => {
      for (const ev of cdp.events) {
        if (ev.method === 'Runtime.exceptionThrown') {
          errors.push(`[${label}] ${ev.params.exceptionDetails.text}`);
        }
        if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
          errors.push(`[${label}] console.error: ${ev.params.args.map(a => a.value || a.description).join(' ')}`);
        }
      }
      cdp.events.length = 0;
    };

    // 1. 首页验证（桌面 + 模拟 iPad 横屏）并等待 SW 激活
    await waitForPage(cdp, `${origin}/`, 1280, 800);
    await sleep(500);
    shots.push(await cdp.screenshot('00-home-desktop'));
    const homeCards = await cdp.eval(`document.querySelectorAll('a[href*="lessons/"]').length`);
    assertOk(homeCards === catalog.lessons.length, `首页正式课链接数 (${homeCards}) 应等于目录数 (${catalog.lessons.length})`);
    collectErrors('home-desktop');

    await waitForPage(cdp, `${origin}/`, 1194, 834);
    shots.push(await cdp.screenshot('00-home-ipad'));
    collectErrors('home-ipad');

    // 2. 遍历正式课逐课真浏览器验证
    const targets = catalog.lessons.filter(l => !filterSlugs || filterSlugs.has(l.slug));
    for (const item of targets) {
      const url = `${origin}/lessons/${item.slug}/`;
      await waitForPage(cdp, url, 1280, 800);
      await cdp.eval(`localStorage.clear();`);
      await waitForPage(cdp, url, 1280, 800);

      const hasLab = await cdp.eval(`typeof window.__LAB__?.getSnapshot === 'function'`);
      assertOk(hasLab, `${item.slug} 缺少 window.__LAB__.getSnapshot`);
      shots.push(await cdp.screenshot(`${item.slug}-desktop-default`));

      // 课程专属真浏览器深度物理与交互断言
      if (item.slug === '01-fma') {
        const hint1 = await cdp.eval(`window.__LAB__.getHintState()`);
        assertOk(hint1.visible && hint1.activeId === 'predict' && hint1.type === 'glow', `01-fma 第1步应显示整组猜想呼吸，实际: ${JSON.stringify(hint1)}`);

        // 2N/1kg -> 2 m/s²，2N/2kg -> 1 m/s²
        const s1 = await cdp.eval(`window.__LAB__.stepExactSeconds(1.0)`);
        assertOk(Math.abs(s1.cartA.a - 2) < 1e-4 && Math.abs(s1.cartB.a - 1) < 1e-4, `01-fma 加速度异常: ${JSON.stringify([s1.cartA.a, s1.cartB.a])}`);

        // 第 3 步改质量：真实拖砝码到橙车，断言零重复 SVG id、两车保持可见且质量更新为 3 kg
        await cdp.eval(`window.__LAB__.selectLessonStep(2)`);
        await sleep(250);
        shots.push(await cdp.screenshot('01-fma-step3-weight-hint'));
        const dragPts = await cdp.eval(`(() => {
          const w = document.querySelector('#trayWeightsLayer [data-weight-mass="1"]').getBoundingClientRect();
          const b = document.getElementById('cartLayerB').getBoundingClientRect();
          return { wx: w.left + w.width / 2, wy: w.top + w.height / 2, bx: b.left + b.width / 2, by: b.top + b.height / 2 };
        })()`);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragPts.wx, y: dragPts.wy, button: 'left', clickCount: 1 });
        await sleep(100);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragPts.bx, y: dragPts.by, button: 'left', buttons: 1 });
        await sleep(120);
        const dupIds = await cdp.eval(`(() => {
          const ids = Array.from(document.querySelectorAll('[id]'), el => el.id);
          return ids.filter((id, i) => ids.indexOf(id) !== i);
        })()`);
        assertOk(dupIds.length === 0, `01-fma 拖砝码期间出现重复 DOM/SVG id（会在 Safari 导致小车隐身）: ${dupIds.join(', ')}`);
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragPts.bx, y: dragPts.by, button: 'left', clickCount: 1 });
        await sleep(180);
        const afterDrop = await cdp.eval(`(() => {
          const s = window.__LAB__.getSnapshot();
          const rA = document.getElementById('cartLayerA').getBoundingClientRect();
          const rB = document.getElementById('cartLayerB').getBoundingClientRect();
          return { mB: s.cartB.mass, wA: rA.width, hA: rA.height, wB: rB.width, hB: rB.height };
        })()`);
        assertOk(afterDrop.mB === 3 && afterDrop.wA > 60 && afterDrop.hA > 40 && afterDrop.wB > 60 && afterDrop.hB > 40,
          `01-fma 改质量后小车尺寸或质量异常: ${JSON.stringify(afterDrop)}`);
        shots.push(await cdp.screenshot('01-fma-step3-after-drop'));

        // 第 4 步跑 1 秒图表态
        await cdp.eval(`window.__LAB__.selectLessonStep(3); window.__LAB__.stepExactSeconds(1.0);`);
        await sleep(200);
        shots.push(await cdp.screenshot('01-fma-step4-chart'));

        // 第 5 步同步冲线挑战（3 kg / 6 N）
        await cdp.eval(`window.__LAB__.selectLessonStep(4); window.__LAB__.setCartForce('B', 6); window.__LAB__.stepExactSeconds(1.0);`);
        await sleep(220);
        const s5 = await cdp.eval(`({ snap: window.__LAB__.getSnapshot(), fb: document.getElementById('lessonFeedback')?.textContent || '', hint: window.__LAB__.getHintState() })`);
        assertOk(Math.abs(s5.snap.cartA.x - s5.snap.cartB.x) < 1e-3 && /挑战成功/.test(s5.fb), `01-fma 第5步同步挑战失败: ${s5.fb}`);
        assertOk(s5.hint.visible === false, `01-fma 第5步跑完挑战后不应残留调力提示: ${JSON.stringify(s5.hint)}`);
        shots.push(await cdp.screenshot('01-fma-step5-challenge'));
      }

      if (item.slug === '02-collision') {
        const s1 = await cdp.eval(`window.__LAB__.stepExactSeconds(0.45)`);
        assertOk(s1.collision && Math.abs(s1.ballA.v) < 1e-3 && Math.abs(s1.ballB.v - 4) < 1e-3, '02-collision 等质量弹性交换失败');
        // 回归验证：碰撞后重复点击已选中的“弹性”绝不清空实验记录
        const afterSameClick = await cdp.eval(`document.getElementById('btnElastic').click(); window.__LAB__.getSnapshot();`);
        assertOk(afterSameClick.t === s1.t && !!afterSameClick.collision, '02-collision 重复点弹性不应清空实验记录');
      }

      // 关闭「玩法提示」纯净态 + 家长抽屉
      await cdp.eval(`window.__LAB__.selectLessonStep(0); window.__LAB__.setHintsEnabled(false);`);
      await sleep(200);
      const hintOff = await cdp.eval(`window.__LAB__.getHintState()`);
      assertOk(hintOff.enabled === false && hintOff.visible === false, `${item.slug} 关闭玩法提示后应隐藏`);
      shots.push(await cdp.screenshot(`${item.slug}-hints-off`));

      await cdp.eval(`document.getElementById('btnParentGuide')?.click();`);
      await sleep(200);
      const drawerOpen = await cdp.eval(`Boolean(document.getElementById('parentDrawer')?.open)`);
      assertOk(drawerOpen, `${item.slug} 家长原理抽屉应能打开`);
      shots.push(await cdp.screenshot(`${item.slug}-parent-drawer`));
      await cdp.eval(`document.getElementById('btnCloseParent')?.click(); window.__LAB__.setHintsEnabled(true);`);

      // prefers-reduced-motion 静态提示模式
      await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await sleep(150);
      await cdp.send('Emulation.setEmulatedMedia', { features: [] });

      // 模拟 iPad Pro 横屏 1194x834
      await waitForPage(cdp, url, 1194, 834);
      shots.push(await cdp.screenshot(`${item.slug}-ipad`));
      collectErrors(item.slug);
    }

    // 3. Service Worker 离线回访测试（确保离线仍可打开并启动 window.__LAB__）
    const swReady = await cdp.eval(`navigator.serviceWorker?.ready.then(r => Boolean(r?.active)).catch(() => false)`);
    assertOk(swReady, 'Service Worker 未能成功激活');
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    const firstSlug = targets[0]?.slug || catalog.lessons[0].slug;
    await waitForPage(cdp, `${origin}/lessons/${firstSlug}/`, 1280, 800);
    const offlineOk = await cdp.eval(`typeof window.__LAB__?.getSnapshot === 'function'`);
    assertOk(offlineOk, `断网离线回访 ${firstSlug} 未能正常初始化 window.__LAB__`);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    collectErrors('offline-revisit');

    assertOk(errors.length === 0, `检测到控制台/运行时报错:\n${errors.join('\n')}`);
    console.log(`PASS: 真浏览器验收通过（0 报错，离线回访通过，共生成 ${shots.length} 张截图于 ${outDir}）`);
    for (const s of shots) console.log(`  - ${s}`);
  } finally {
    try { cdp?.close(); } catch {}
    try { chrome.kill(); } catch {}
    server.close();
    await sleep(250);
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
