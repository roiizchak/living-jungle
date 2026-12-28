import { describe, expect, it } from 'vitest';
import { CHUNK, World } from '../src/sim/world';
import { N, Q, type Rock } from '../src/sim/rock';
import { Sim } from '../src/sim/sim';
import { noInput } from '../src/sim/player';

/** Falls and other steep places of a seed: [ci, cj]. */
const cliffs = (w: World, n: number) => { const s = w.start, out: { x: number; z: number; h: number }[] = w.waterfalls(s.x, s.z, 1200).map((f) => ({ x: f.x, z: f.z, h: f.top - f.bottom })).sort((a, b) => b.h - a.h).slice(0, n - 1); const c = w.lookout(s.x, s.z); if (c) out.push({ x: c.x + c.r * 0.6, z: c.z, h: c.h }); return out; };
const chunkOf = (p: { x: number; z: number }): [number, number] => [Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK)];
/** Highest drawn rock surface under a height at (x, z), from the fine triangles. */
const meshTop = (r: Rock, x: number, z: number, from: number) => { const P = r.mesh.pos, I = r.mesh.index; let best = -Infinity; for (let i = 0; i < r.mesh.fine; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2]; if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(az, bz, cz) > z || Math.max(az, bz, cz) < z) continue; const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue; const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u < 0 || v < 0 || u + v > 1) continue; const y = u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1]; if (y <= from && y > best) best = y; } return best; };

describe('rock', () => {
  it('is the same from any approach and meets at chunk borders', () => {
    const a = new World(1), b = new World(1), [f] = cliffs(a, 3), [i, j] = chunkOf(f); b.rock(i + 1, j); b.rock(i, j + 1); a.rock(i, j - 1); const p = a.rock(i, j)!, q = b.rock(i, j)!; expect(p.mesh.pos.length).toBeGreaterThan(3000);
    expect(p.val).toEqual(q.val); expect(p.mesh.pos).toEqual(q.mesh.pos); expect(p.plants).toEqual(q.plants);
    let n = 0; const D = N + 1, run = (r: Rock, c: number) => [r.at[c + 1] - r.at[c] && r.y0[c], ...r.val.subarray(r.at[c], r.at[c + 1])];
    for (const [r, s, at, to] of [[p, b.rock(i + 1, j), (k: number) => k * D + N, (k: number) => k * D], [p, b.rock(i, j + 1), (k: number) => N * D + k, (k: number) => k]] as [Rock, Rock | null, (k: number) => number, (k: number) => number][]) for (let k = 0; k <= N; k++) { const u = run(r, at(k)); if (u.length > 1) n++; if (s) expect(run(s, to(k))).toEqual(u); else expect(u.length).toBe(1); }
    expect(n).toBeGreaterThan(5);
  });
  it('only takes away from the land, so falling water and animals are never inside it', () => {
    const w = new World(1); let n = 0; for (const f of cliffs(w, 5)) { const [i, j] = chunkOf(f), r = w.rock(i, j)!; for (let k = 0; k < 4000; k++) { const x = i * CHUNK + ((k * 37.7) % 64), z = j * CHUNK + ((k * 91.3) % 64), h = w.groundHeight(x, z); if (w.solid(x, h + 0.35, z) >= 1) continue; n++; if (w.sample(x, z).shore < 1.5) continue; expect(w.solid(x, h + 0.35, z)).toBeGreaterThanOrEqual(0); expect(w.stand(x, z)).toBeLessThan(h + 0.16); } expect(r).toBeTruthy(); }
    expect(n).toBeGreaterThan(500);
  });
  it('stands where the drawn mesh is', () => {
    // Left out: the border strip (it belongs to the next chunk's mesh) and plain ground (drawn by the ground mesh).
    const w = new World(1), off: number[] = []; for (const f of cliffs(w, 5)) { const [i, j] = chunkOf(f), r = w.rock(i, j)!; for (let k = 0; k < 3000 && off.length < 2500; k++) { const x = (k * 37.713) % 64, z = (k * 91.337) % 64, X = i * CHUNK + x, Z = j * CHUNK + z, g = w.stand(X, Z), a = Math.min(63, Math.floor(x)), b = Math.min(63, Math.floor(z)); if (w.solid(X, g - 0.3, Z) >= 0.5 || r.near[b * 65 + a] > 3.8 || Math.max(x, z) > 63.6 || Math.abs(g - w.groundHeight(X, Z)) < 1e-6) continue; const s = Math.max(...[[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].map(([p, q]) => Math.abs(w.stand(X + p, Z + q) - g))); if (s > 0.3) continue; const e = Math.abs(meshTop(r, x, z, g + 0.6) - g); off.push(e); } }
    off.sort((a, b) => a - b); console.log('standing points', off.length, 'median', off[off.length >> 1].toFixed(3), 'p99', off[Math.floor(off.length * 0.99)].toFixed(3), 'max', off[off.length - 1].toFixed(3)); expect(off.length).toBeGreaterThan(500); expect(off[off.length - 1]).toBeLessThan(0.5); expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.15);
  });
  it('stops thrown stones and lets them come to rest on what is drawn', () => {
    const s = new Sim(new World(1)); s.sync = true; s.fauna.density = 0; const w = s.world, p = s.player, [f] = cliffs(w, 2); let hits = 0, rest = 0;
    for (let k = 0; k < 24; k++) { const a = k * 0.26; p.place(f.x + f.h * 0.3 * Math.cos(a) + 6 * Math.cos(a), f.z + 6 * Math.sin(a)); p.yaw = a + Math.PI / 2; p.pitch = 0.2; s.giveHand({ type: 'stone', tint: 0.5, size: 0.08 }); s.throwItem(1); const it = s.items[s.items.length - 1]; for (let n = 0; n < 60 * 9; n++) { s.tick({ ...noInput(), yaw: p.yaw, pitch: p.pitch }); s.events.length = 0; const d = w.solid(it.x, it.y, it.z); if (d < 0.12) hits++; expect(d, 'stone in rock').toBeGreaterThan(-0.12); } if (it.rest) { rest++; const g = w.floorAt(it.x, it.z, it.y + 0.2); if (g === g) expect(Math.abs(it.y - g)).toBeLessThan(0.3); } }
    expect(hits).toBeGreaterThan(20); expect(rest).toBeGreaterThan(8);
  });
  it('lets the player walk a minute around cliffs without falling through or getting stuck', () => {
    for (const f of cliffs(new World(1), 5)) for (const side of [0, 1.7, 3.6]) {
      const s = new Sim(new World(1)); s.sync = true; s.fauna.density = 0; const w = s.world, p = s.player; p.place(f.x + Math.cos(side) * 7, f.z + Math.sin(side) * 7, 0); const seen = new Set<string>(); let still = 0, bx = p.x, bz = p.z, lx = p.x, lz = p.z, ly = p.y, yaw = side;
      for (let n = 0; n < 3600; n++) {
        const i = noInput(); i.f = 1; i.run = n % 900 > 600; i.jump = still > 20 || n % 140 === 0; if (n % 120 === 119) { if (Math.hypot(p.x - bx, p.z - bz) < 1) yaw += 1.9; bx = p.x; bz = p.z; } i.yaw = yaw + Math.sin(n / 240) * 0.8; s.tick(i); s.events.length = 0;
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); expect(w.solid(p.x, p.y + 0.9, p.z), 'body in rock at ' + [f.x, f.z, side, n, p.x, p.y, p.z]).toBeGreaterThan(-0.05); const g = w.floorAt(p.x, p.z, p.y + 0.5); if (g === g) expect(p.y, 'under the floor').toBeGreaterThan(g - 0.3);
        still = Math.hypot(p.x - lx, p.y - ly, p.z - lz) < 0.008 ? still + 1 : 0; lx = p.x; ly = p.y; lz = p.z; if (n % 30 === 0) seen.add(Math.round(p.x / 3) + ',' + Math.round(p.z / 3));
      }
      expect(seen.size, 'stays in one place at ' + [f.x, f.z, side, p.x, p.y, p.z]).toBeGreaterThan(7);
    }
  });
});
void Q;
