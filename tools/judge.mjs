// The fixed realism test: node tools/judge.mjs [bodies|all] [url]  -> shots/judge/<body>-1.jpg (four views) and -2.jpg (face). Cameras and light: tools/judge.json
import { chromium } from 'playwright'; import { mkdirSync, readFileSync } from 'node:fs';
const C = JSON.parse(readFileSync(new URL('./judge.json', import.meta.url))), [which = 'all', url = 'http://localhost:5180/', extra = ''] = process.argv.slice(2), S = C.stage, V = C.views, P = C.page;
const all = [...Object.keys(C.bodies), ...C.young.map((y) => y + '~')], list = which === 'all' ? all : which.split(','); mkdirSync('shots/judge', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1320,860'] }), ctx = await b.newContext({ viewport: { width: P.width, height: P.height }, deviceScaleFactor: P.scale }), p = await ctx.newPage(), sheet = await (await b.newContext({ viewport: { width: 1600, height: 1200 } })).newPage();
p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 900)); }); p.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300)));
const put = async (tiles, cols, w, h, path, size = 'cover') => { await sheet.setViewportSize({ width: cols * w, height: Math.ceil(tiles.length / cols) * h }); await sheet.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(' + cols + ',' + w + 'px)">' + tiles.map((t) => '<div style="width:' + w + 'px;height:' + h + 'px;background:url(data:image/jpeg;base64,' + t.toString('base64') + ') center/' + size + '"></div>').join('') + '</body>'); await sheet.waitForTimeout(150); await sheet.screenshot({ path, type: 'jpeg', quality: 92 }); };
for (const key of list) {
  const young = key.endsWith('~'), id = key.replace('~', ''), o = C.bodies[id] ?? C.bodies[id.replace('Young', '')], k = o.k ?? 1;
  await p.goto(url + '?stage=' + id + (young ? '&young' : '') + '&debug&seed=1&fixed&lod=1&res=' + P.res + '&x=' + (o.water ? S.water.x : S.x) + '&z=' + (o.water ? S.water.z : S.z) + (o.water ? '&water=' + S.water.down : '') + '&time=' + S.time + '&yaw=' + S.yaw + '&' + S.flags + extra); await p.waitForFunction(() => window.J?.ready || window.J?.fatal, null, { timeout: 90000 });
  const i = await p.evaluate(() => ({ v: J.info?.vendor, f: J.fatal })); if (i.v !== 'nvidia' || i.f) { console.log('BAD', key, JSON.stringify(i)); await b.close(); process.exit(2); }
  // Whole steps of 1/60 s, then on until the eyes are open, then the clock stops and the picture settles.
  const run = async (n) => { await p.evaluate((n) => (J.fix = n), n); await p.waitForFunction(() => J.fix === 0); for (let q = 0; q < 60 && !(await p.evaluate(() => (J.an.blink ?? 1) >= 1)); q++) { await p.evaluate(() => (J.fix = 1)); await p.waitForFunction(() => J.fix === 0); } };
  const pic = async (v, head) => { await p.evaluate(([v, head, k]) => { J.headCam = head ? 1 : 0; Object.assign(J.view, head ? { a: v.a, d: v.d } : { a: v.a, d: J.D0 * v.d * k, h: v.h, at: v.at }); J.e.post.reset.value = 1; J.w0 = J.frames; }, [v, head, k]); await p.waitForFunction((n) => J.frames > J.w0 + n, S.settle); return p.screenshot({ type: 'jpeg', quality: 95 }); };
  await run(S.warm); const side = await pic(V.side), front = await pic(V.front), three = await pic(V.threeq);
  if (o.faceAct) { await p.evaluate((a) => J.setAct(a), o.faceAct); await run(S.move); } const face = await pic({ ...V.face, d: o.face * (young ? 0.62 : 1) }, true);
  await p.evaluate(([o, young]) => { J.setAct(o.act ?? ''); J.body.speed = o.speed ?? (o.walk ?? 0) * (young ? 0.7 : 1); J.air = !!o.air; if (o.up) J.body.y += o.up; }, [o, young]); await run(S.move); const move = await pic({ ...V.move, ...o.mv });
  await put([side, front, three, move], 2, 800, 600, 'shots/judge/' + key.replace('~', '-young') + '-1.jpg'); await put([face], 1, 1440, 1000, 'shots/judge/' + key.replace('~', '-young') + '-2.jpg', '2560px'); console.log(key, 'done');
}
await b.close();
