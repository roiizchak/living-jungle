// node tools/shot.mjs '{"shots":[{"name":"a","q":"time=9"}]}'  -> shots/<name>.jpg
import { chromium } from 'playwright';
const cfg = JSON.parse(process.argv[2] ?? '{}'), url = cfg.url ?? 'http://localhost:5180/';
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--window-size=1320,860', '--window-position=40,40', ...(cfg.args ?? [])] });
const log = new Map(), p = await (await b.newContext({ viewport: { width: cfg.vw ?? 1280, height: cfg.vh ?? 720 } })).newPage();
const add = (s) => log.set(s.slice(0, 1500), (log.get(s.slice(0, 1500)) ?? 0) + 1);
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) add(m.type() + ': ' + m.text()); }); p.on('pageerror', (e) => add('pageerror: ' + (e.stack ?? e)));
for (const s of cfg.shots ?? []) {
  if (s.q !== undefined) {
    await p.goto(url + '?' + s.q); const t = Date.now();
    await p.waitForFunction(() => window.J?.ready || window.J?.fatal, null, { timeout: cfg.timeout ?? 90000 }).catch(() => add('TIMEOUT waiting for ready'));
    const i = await p.evaluate(() => ({ info: J.info, loadMs: J.loadMs, fatal: J.fatal }));
    if (i.info?.vendor !== 'nvidia') { console.log('NOT THE NVIDIA GPU', JSON.stringify(i)); await b.close(); process.exit(2); }
    console.log(s.name ?? '', 'load', Math.round(i.loadMs), 'wait', Date.now() - t, i.fatal ?? '');
  }
  if (s.js) { const r = await p.evaluate(s.js).catch((e) => 'JS FAIL ' + e); if (r !== undefined && r !== null) console.log((s.name ?? '') + ' =>', typeof r === 'string' ? r : JSON.stringify(r)); }
  if (s.wait) await p.waitForTimeout(s.wait);
  if (s.name && !s.noshot) await p.screenshot({ path: 'shots/' + s.name + '.jpg', type: 'jpeg', quality: 88, ...(s.clip ? { clip: s.clip } : {}) });
}
const err = await p.evaluate(() => window.J?.errors ?? []).catch(() => []);
let c = 0; for (const [k, n] of log) if (!k.includes('powerPreference') && !k.startsWith('error: WEBGPU') && !/^warning: .*invalid due/.test(k) && c++ < 9) console.log('[' + n + 'x]', k.slice(0, 700)); if (err.length) console.log('GPU ERRORS', err.length, err[0].slice(0, 300));
await b.close();
