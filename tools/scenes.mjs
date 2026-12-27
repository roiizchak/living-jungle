// Fixed pictures of the big waterfall and the cliff beside it: node tools/scenes.mjs [url]  -> shots/judge/waterfall.jpg, cliff.jpg. Rule and cameras: tools/judge.json
import { chromium } from 'playwright'; import { mkdirSync, readFileSync } from 'node:fs';
const C = JSON.parse(readFileSync(new URL('./judge.json', import.meta.url))), url = process.argv[2] ?? 'http://localhost:5180/', S = C.scenes, P = C.page; mkdirSync('shots/judge', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1320,860'] }), p = await (await b.newContext({ viewport: { width: P.width, height: P.height }, deviceScaleFactor: P.scale })).newPage(), sheet = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); p.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300)));
await p.goto(url + '?debug&mute&seed=1&time=' + S.time + '&weather=clear&res=' + P.res); await p.waitForFunction(() => window.J?.ready || window.J?.fatal, null, { timeout: 90000 });
const f = await p.evaluate(async () => { const w = J.world, s = w.start, l = w.waterfalls(s.x, s.z, 1500).map((f) => ({ ...f, h: Math.round(f.top - f.bottom), d: Math.hypot(f.x - s.x, f.z - s.z) })).sort((a, b) => b.h - a.h || a.d - b.d), f = l[0]; document.getElementById('ui').style.display = 'none'; await J.place(f.x + f.dx * 14, f.z + f.dz * 14); return { ...f, v: J.info.vendor, heights: l.map((q) => q.h) }; }); if (f.v !== 'nvidia') { console.log('NOT THE NVIDIA GPU'); process.exit(2); } console.log('fall', JSON.stringify(f));
for (const name of ['waterfall', 'cliff']) {
  const tiles = []; for (const c of Object.values(S[name])) {
    await p.evaluate(([f, c]) => { const at = (d, a) => [f.x + f.dx * d - f.dz * a, f.z + f.dz * d + f.dx * a], w = J.world, [x, z] = at(c.down, c.across), [tx, tz] = at(c.to[0], c.to[1]), y = (c.top ? Math.max(f.top, w.groundHeight(x, z)) : Math.max(w.groundHeight(x, z), w.waterHeight(x, z))) + c.up, ty = f.bottom + (f.top - f.bottom) * c.to[2]; J.cam = { x, y, z, yaw: Math.atan2(x - tx, z - tz), pitch: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)), roll: 0, fov: 70 }; }, [f, c]);
    await p.waitForTimeout(S.seconds * 1000); tiles.push(await p.screenshot({ type: 'jpeg', quality: 95 }));
  }
  await sheet.setContent('<body style="margin:0;display:grid;grid-template-columns:960px 960px">' + tiles.map((t) => '<img width=960 height=540 src="data:image/jpeg;base64,' + t.toString('base64') + '">').join('') + '</body>'); await sheet.waitForTimeout(200); await sheet.screenshot({ path: 'shots/judge/' + name + '.jpg', type: 'jpeg', quality: 92 });
}
await b.close();
