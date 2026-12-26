// Real start: click to enter, then measure what the mixer sends to the speakers. node tools/sound.mjs [url]
import { chromium } from 'playwright';
const [url = 'http://localhost:5180/'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1320,860'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('powerPreference')) console.log(m.type(), m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('PAGE', e.stack));
await p.goto(url); await p.waitForFunction(() => window.J?.ready, null, { timeout: 90000 }); await p.waitForTimeout(500); await p.mouse.click(640, 360); await p.waitForTimeout(2500);
for (let i = 0; i < 6; i++) { console.log(JSON.stringify(await p.evaluate(() => ({ state: J.audio?.ctx?.state, t: J.audio?.ctx?.currentTime, level: J.audio?.level?.(), vol: J.settings.volume, lock: !!document.pointerLockElement, entered: J.entered, loops: J.audio ? [...J.audio.loops].map(([k, l]) => k + ':' + l.want.toFixed(2)).join(' ') : null })))); await p.waitForTimeout(1200); }
await b.close();