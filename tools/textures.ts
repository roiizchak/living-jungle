import { paintLeaf, paintMat, TEX } from '../src/workers/paint';
import { writeFileSync } from 'node:fs';
const S = 256, cols = 8, all: Uint8Array[] = []; const t0 = performance.now();
for (let i = 0; i < 16; i++) all.push(paintLeaf(i).color); const t1 = performance.now();
for (let i = 0; i < 9; i++) all.push(paintMat(i).color);
console.log('leaf ms', (t1 - t0) / 16, 'mat ms', (performance.now() - t1) / 9);
const rows = Math.ceil(all.length / cols), W = S * cols, H = S * rows, b = Buffer.alloc(W * H * 3);
all.forEach((c, n) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const f = TEX / S; let r = 0, g = 0, bl = 0; for (let q = 0; q < f; q++) for (let p = 0; p < f; p++) { const k = ((((S - 1 - y) * f + q) * TEX) + x * f + p) * 4, a = n < 16 ? c[k + 3] / 255 : 1; r += c[k] * a + 200 * (1 - a); g += c[k + 1] * a + 200 * (1 - a); bl += c[k + 2] * a + 215 * (1 - a); }
  const o = ((Math.floor(n / cols) * S + y) * W + (n % cols) * S + x) * 3, e = (v: number) => 255 * Math.pow(v / f / f / 255, 1 / 2.2); b[o] = e(r); b[o + 1] = e(g); b[o + 2] = e(bl); } });
writeFileSync('shots/tex.ppm', Buffer.concat([Buffer.from('P6 ' + W + ' ' + H + ' 255\n'), b]));
