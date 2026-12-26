import { World, newGround } from '../src/sim/world';
import { writeFileSync } from 'node:fs';
const seed = +(process.argv[2] ?? 1), S = +(process.argv[3] ?? 4), N = 500, w = new World(seed), g = newGround();
const buf = Buffer.alloc(N * N * 3);
const t0 = performance.now();
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = w.start.x + (i - N / 2) * S, z = w.start.z + (j - N / 2) * S;
  w.sample(x, z, g); const h = g.h, wet = g.shore < 0; const h2 = w.sample(x + 2, z + 2, g).h;
  const r = w.regions(x, z), sh = Math.max(0.2, Math.min(1.4, 0.9 + (h2 - h) * 0.25)) * (0.4 + (h - 60) / 350), k = (j * N + i) * 3;
  const f = w.forest(x, z) * 0.4 + 0.6;
  buf[k] = Math.min(255, wet ? 40 : 255 * sh * (r[0] * 0.3 + r[1] * 0.75 + r[2] * 0.35) / f);
  buf[k + 1] = Math.min(255, wet ? 110 : 255 * sh * (r[0] * 0.75 + r[1] * 0.6 + r[2] * 0.5) / f);
  buf[k + 2] = Math.min(255, wet ? 240 : 255 * sh * (r[0] * 0.3 + r[1] * 0.25 + r[2] * 0.85) / f);
}
console.log('us/sample', ((performance.now() - t0) * 1000) / (N * N * 2.2), 'start', w.start, 'falls', w.waterfalls(w.start.x, w.start.z, 900).map((f) => [Math.round(f.x - w.start.x), Math.round(f.z - w.start.z), +(f.top - f.bottom).toFixed(1), +f.width.toFixed(1)].join('/')).join(' '));
writeFileSync('shots/map.ppm', Buffer.concat([Buffer.from('P6 ' + N + ' ' + N + ' 255\n'), buf]));
