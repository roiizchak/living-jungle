// Finds buffers and textures written again, with new content, after the first submit of a frame. Those would break with one submit per frame.
import { chromium } from 'playwright';
const [url = 'http://localhost:5180/?debug&seed=1&time=10&res=2560x1440&weather=clear&spawn=jaguar:12:1'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1320,860'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
await p.goto(url); await p.waitForFunction(() => window.J?.ready, null, { timeout: 90000 }); await p.waitForTimeout(4000);
console.log(JSON.stringify(await p.evaluate(async () => {
  const Q = GPUQueue.prototype, w = Q.writeBuffer, s = Q.submit, t = Q.writeTexture, out = {}, late = {}; let sub = 0, m = new Map(); const st = () => new Error().stack.split('\n').slice(3, 9).map((l) => l.trim().replace(/^at /, '').replace(/\(?http.*\/([^/?]+)[^:]*(:\d+):\d+\)?/, '$1$2')).join(' < ');
  Q.submit = function (l) { sub++; return s.call(this, l); };
  Q.writeTexture = function (...a) { if (sub) { const k = 'TEX ' + a[0].texture.label + ' ' + st(); late[k] = (late[k] ?? 0) + 1; } return t.apply(this, a); };
  Q.writeBuffer = function (b, o, d, x = 0, n) { const e = d.BYTES_PER_ELEMENT ?? 1, u = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset + x * e, (n ?? d.length - x) * e) : new Uint8Array(d, x, n); let h = 0; for (let i = 0; i < u.length; i++) h = (h * 31 + u[i]) | 0; const k = b.label + '@' + o, old = m.get(b)?.[o]; if (sub && old !== undefined && old !== h) { const q = k + ' ' + st(); out[q] = (out[q] ?? 0) + 1; } else if (sub && old === undefined) late[b.label] = (late[b.label] ?? 0) + 1; if (!m.has(b)) m.set(b, {}); m.get(b)[o] = h; return w.call(this, b, o, d, x, n); };
  let f = 0; await new Promise((r) => { const g = () => { sub = 0; m = new Map(); if (++f > 300) r(); else requestAnimationFrame(g); }; requestAnimationFrame(g); }); return { out, lateCount: Object.values(late).reduce((a, b) => a + b, 0) / f, late: Object.entries(late).sort((a, b) => b[1] - a[1]).slice(0, 40) };
}), null, 1)); await b.close();