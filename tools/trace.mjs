// Records a Chrome trace until a frame gap > 25 ms happens, then lists what ran in that gap. node tools/trace.mjs [url] [gaps] [walk]
import { chromium } from 'playwright';
import { bot } from './bot.mjs';
const [url = 'http://localhost:5190/?debug&seed=1&time=10&res=2560x1440&weather=clear', count = '3', walk = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--window-size=1320,860'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
await p.goto(url); await p.waitForFunction(() => window.J?.ready, null, { timeout: 90000 }); await p.waitForTimeout(4000); await p.evaluate(bot); if (walk) await p.evaluate(() => { const B = BOT(false), f = () => { B.step(); requestAnimationFrame(f); }; f(); });
const c = await b.newBrowserCDPSession();
for (let n = 0; n < +count; n++) {
  await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 400000, includedCategories: ['toplevel', 'gpu', 'viz', 'cc', 'blink.user_timing', 'v8', 'disabled-by-default-v8.gc', 'devtools.timeline', 'gpu.dawn', 'disabled-by-default-gpu.dawn', 'ipc', 'base', 'renderer.scheduler', 'mojom'] } });
  const ev = []; c.on('Tracing.dataCollected', (d) => ev.push(...d.value));
  const g = await p.evaluate(() => new Promise((r) => { J.marks = []; let l = performance.now(), t0 = l; const f = (t) => { const g = t - l; l = t; if (t - t0 > 500 && g > 24) { performance.mark('GAP', { detail: g }); setTimeout(() => r([+((t - t0) / 1000).toFixed(1), +g.toFixed(1), J.marks.filter((m) => m[0] > t - g - 30).map((m) => m[1]).join(), J.sim.player.x.toFixed(0), J.sim.player.z.toFixed(0), J.e.rebases, 'HINT', document.getElementById('hint').textContent, document.getElementById('hint').getBoundingClientRect().x]), 60); } else if (t - t0 > 25000) r(null); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  const end = new Promise((r) => c.once('Tracing.tracingComplete', r)); await c.send('Tracing.end'); await end; c.removeAllListeners('Tracing.dataCollected');
  if (!g) { console.log('no gap in 90 s'); continue; }
  const names = {}; for (const e of ev) if (e.ph === 'M' && (e.name === 'thread_name' || e.name === 'process_name')) names[(e.name === 'process_name' ? 'P' + e.pid : e.pid + ':' + e.tid)] = e.args.name;
  const m = ev.filter((e) => e.name === 'GAP').at(-1); console.log('--- gap', JSON.stringify(g), 'events', ev.length, 'mark', !!m); if (!m) continue; const t1 = m.ts, t0 = t1 - g[1] * 1000 - 9000;
  const big = ev.filter((e) => e.ph === 'X' && e.dur > 3000 && !/VSync/.test(names[e.pid + ':' + e.tid]) && e.ts < t1 && e.ts + e.dur > t0).sort((x, y) => x.ts - y.ts);
  for (const e of big.slice(0, 40)) console.log(((e.ts - t0) / 1000).toFixed(1), (e.dur / 1000).toFixed(1) + 'ms', names['P' + e.pid], names[e.pid + ':' + e.tid], e.name, JSON.stringify(e.args ?? {}).slice(0, 160));
  // Longest silences per busy thread.
  const th = {}; for (const e of ev) if (e.ph === 'X' && e.ts > t0 - 20000 && e.ts < t1 + 8000) (th[e.pid + ':' + e.tid] ??= []).push(e);
  for (const [k, l] of Object.entries(th)) { if (l.length < 20) continue; l.sort((x, y) => x.ts - y.ts); let s = 0, at = 0, last = l[0].ts + l[0].dur; for (const e of l) { if (e.ts - last > s) { s = e.ts - last; at = last; } last = Math.max(last, e.ts + e.dur); } console.log('  thread', names['P' + k.split(':')[0]], names[k], 'n', l.length, 'silence', (s / 1000).toFixed(1), 'at', ((at - t0) / 1000).toFixed(1)); }
}
await b.close();
