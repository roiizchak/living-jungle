// The game as a phone sees it. node tools/phone.mjs [url] [minutes] [usb] [slow=4] [q=extra&address] [limits=full] [touch]
// Without usb: Chrome here with an Android name (three.js then takes another way through the shadows), touch, a phone screen and only the WebGPU limits every phone has.
// usb: Chrome on the phone or emulator that adb shows, in a tab of its own. slow=n: brakes the main thread n times, a guess of a phone's processor. touch: every action with fingers.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { bot } from './bot.mjs';
import { fingers } from './fingers.mjs';
import { phoneTab } from './phonetab.mjs';
const [url = 'http://localhost:5180/', minutes = '1', ...rest] = process.argv.slice(2), has = (k) => rest.includes(k), opt = (k, d) => rest.find((r) => r.startsWith(k + '='))?.slice(k.length + 1) ?? d;
const usb = has('usb'), slow = +opt('slow', 1), extra = opt('q', ''), wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = new Map(), note = (t) => log.set(t.slice(0, 400), (log.get(t.slice(0, 400)) ?? 0) + 1); mkdirSync('shots', { recursive: true });
/** Runs in the page before the game: basic limits, and a count of what is held on the graphics chip. */
const spy = (basic) => {
  const G = (window.GPUMEM = { buffers: 0, textures: 0, peak: 0, big: [] }); if (!window.GPUAdapter) return;
  const base = { maxStorageBuffersPerShaderStage: 8, maxStorageBufferBindingSize: 134217728, maxBufferSize: 268435456, maxColorAttachmentBytesPerSample: 32, maxTextureDimension2D: 8192 };
  if (basic) { const g = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'limits').get; Object.defineProperty(GPUAdapter.prototype, 'limits', { get() { const l = g.call(this); return new Proxy(l, { get: (o, k) => (k in base ? base[k] : o[k]) }); } }); }
  const px = { rgba16float: 8, rg16float: 4, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, depth32float: 4, r8unorm: 1, depth24plus: 4, rgba32float: 16, r32float: 4 }, hold = (o, n, k) => { G[k] += n; G.peak = Math.max(G.peak, G.buffers + G.textures); G.big.push([k, Math.round(n / 1e6), o.label]); const d = o.destroy.bind(o); let gone = false; o.destroy = () => { if (!gone) { gone = true; G[k] -= n; } d(); }; return o; };
  const cb = GPUDevice.prototype.createBuffer, ct = GPUDevice.prototype.createTexture; GPUDevice.prototype.createBuffer = function (d) { return hold(cb.call(this, d), d.size, 'buffers'); };
  GPUDevice.prototype.createTexture = function (d) { const s = d.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1; if (!(d.format in px)) console.warn('phone.mjs: unknown format', d.format); return hold(ct.call(this, d), w * h * l * (px[d.format] ?? 4) * (d.mipLevelCount > 1 ? 4 / 3 : 1), 'textures'); };
};
let b, c, p, heat = () => '';
if (usb) {
  const adb = (process.env.LOCALAPPDATA ?? '').replaceAll('\\', '/') + '/Android/Sdk/platform-tools/adb.exe', run = (...a) => execFileSync(adb, a, { encoding: 'utf8' }).trim(), port = new URL(url).port || '5180';
  console.log('phone', run('shell', 'getprop', 'ro.product.model'), 'Android', run('shell', 'getprop', 'ro.build.version.release'), run('shell', 'cat /proc/meminfo | head -1')); if (/localhost/.test(url)) run('reverse', 'tcp:' + port, 'tcp:' + port); run('forward', 'tcp:9333', 'localabstract:chrome_devtools_remote');
  if (!/chrome_devtools_remote/.test(run('shell', 'cat /proc/net/unix | grep chrome_devtools || true'))) { run('shell', 'monkey', '-p', 'com.android.chrome', '-c', 'android.intent.category.LAUNCHER', '1'); await wait(4000); }
  p = await phoneTab('http://localhost:9333', (mark) => run('shell', `am start -a android.intent.action.VIEW -d '${url}?calls&${mark}' com.android.chrome`)); heat = () => ' battery ' + run('shell', 'dumpsys battery | grep -E "^  (level|temperature)"').replace(/\s+/g, ' ') + ' chrome MB ' + run('shell', 'dumpsys meminfo | grep -E "K: com.android.chrome" | head -6').split('\n').map((l) => l.trim().replace(/^([\d,]+)K: com.android.chrome(\S*).*/, (_, k, n) => Math.round(+k.replaceAll(',', '') / 1000) + (n.includes('sandboxed') ? ' page' : n.includes('privileged') ? ' graphics' : ' app'))).join(', ');
} else {
  b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--window-size=940,560'] });
  c = await b.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36', viewport: { width: 873, height: 393 }, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true }); p = await c.newPage();
}
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference')) note(m.text()); }); p.on('pageerror', (e) => note('PAGE ' + e.stack)); p.on('crash', () => { console.log('CRASH: the page was closed by the browser'); process.exit(3); });
await p.addInitScript(spy, opt('limits', 'basic') === 'basic' && !usb); const cdp = usb ? p : await c.newCDPSession(p); if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
await p.goto(url + (has('touch') ? '?seed=1&time=10&menu' : '?debug&seed=1&time=10') + (extra ? '&' + extra : ''), { timeout: 120000 }); const T = Date.now(); if (usb) { await wait(2500); if (await p.evaluate(() => innerHeight > innerWidth)) { const [x, y] = await p.evaluate(() => [innerWidth / 2, innerHeight / 2]); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(2500); console.log('upright, tapped:', JSON.stringify(await p.evaluate(() => [innerWidth, innerHeight, !!document.fullscreenElement]))); } }
await p.waitForFunction(() => window.J?.ready || window.J?.fatal || window.J?.none, null, { timeout: 300000 }).catch(() => {});
const mem = () => p.evaluate(() => ({ script: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), buffers: Math.round(GPUMEM.buffers / 1e6), textures: Math.round(GPUMEM.textures / 1e6), peak: Math.round(GPUMEM.peak / 1e6), big: GPUMEM.big.sort((x, y) => y[1] - x[1]).slice(0, 14).map((x) => x.join(' ')) }));
console.log('start', JSON.stringify(await p.evaluate(() => ({ ready: J.ready, fatal: J.fatal, progress: J.progress, info: J.info, quality: J.quality, loadMs: Math.round(J.loadMs ?? 0), canvas: [view.width, view.height], inner: J.e?.post && [J.e.post.w, J.e.post.h], errors: J.errors.slice(0, 4) }))), 'seconds', ((Date.now() - T) / 1000).toFixed(0), heat()); console.log('memory MB', JSON.stringify(await mem())); await p.screenshot({ path: 'shots/phone_start.jpg', type: 'jpeg', quality: 88 }).catch((e) => note('no picture: ' + e.message.split('\n')[0]));
let bad = !(await p.evaluate(() => J.ready));
if (!bad && has('touch')) bad = !(await fingers(p, cdp, wait));
if (!bad && +minutes > 0) {
  await p.evaluate(bot); const r = await p.evaluate(async (secs) => {
    const S = J.sim, tick = S.tick.bind(S); let one = 0; const world = [], gaps = [], reg = new Set(), line = []; let at = 0, from = 0; /* one entry per 20 s: seconds, mean gap, % above 40 ms, mean GPU, inner lines */ S.tick = (i, d) => { const a = performance.now(); tick(i, d); one += performance.now() - a; }; J.cpu.length = 0; J.gaps = gaps; J.gpu = true; J.e.gpuSamples.length = 0; const B = BOT(false), t0 = performance.now(); let n = J.frames;
    await new Promise((done) => { const f = () => { if (performance.now() - t0 > secs * 1000) return done(); B.step(); if (J.frames !== n) { n = J.frames; world.push(one); one = 0; } reg.add(S.world.regionAt(S.player.x, S.player.z)); if (performance.now() - t0 > (at + 1) * 20000) { at++; const g = gaps.slice(from), u = J.e.gpuSamples.slice(-60), m = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); from = gaps.length; line.push([at * 20, +m(g).toFixed(1), Math.round((100 * g.filter((x) => x > 40).length) / Math.max(1, g.length)), +m(u).toFixed(0), J.e.post.h].join(' ')); } requestAnimationFrame(f); }; f(); }); J.auto = null; delete S.tick;
    const pc = (a, q) => { a = [...a].sort((x, y) => x - y); return +(a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0).toFixed(1); }, mean = (a) => +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(1), st = (a) => ({ mean: mean(a), p50: pc(a, 0.5), p95: pc(a, 0.95), max: pc(a, 1) });
    return { line, frames: gaps.length, gap: st(gaps), over40: +((100 * gaps.filter((g) => g > 40).length) / Math.max(1, gaps.length)).toFixed(1) + ' %', main: st(J.cpu), worldOnly: st(world), gpu: st(J.e.gpuSamples), inner: [J.e.post.w, J.e.post.h], live: S.fauna.live.length, regions: [...reg], errors: J.errors.slice(0, 5) };
  }, +minutes * 60); console.log('run', JSON.stringify(r), heat()); console.log('memory MB', JSON.stringify(await mem())); await p.screenshot({ path: 'shots/phone_end.jpg', type: 'jpeg', quality: 88 }).catch(() => {}); bad = r.errors.length > 0;
}
for (const [k, n] of log) console.log('[' + n + 'x]', k); console.log(bad ? 'FAIL' : 'PASS'); await p.close(); if (!usb) await b.close(); process.exit(bad ? 1 : 0);
