import * as THREE from 'three/webgpu';
import { CHUNK, type Waterfall, type World } from '../sim/world';
import { MAX_UNDER, STRIDE, type Solid, type Spot } from '../sim/flora';
import type { Pool } from '../workers/pool';
import type { ChunkData } from '../workers/chunk';
import { CANOPY_N, canopyTex } from './core';
import { SLOTS, type GroundGfx } from './ground';
import type { RockGfx } from './rock';
import { USLOTS, type VegGfx } from './veg';

export const RADIUS = 8; // chunks
/** The canopy map wraps after 16 chunks: two chunks 16 apart would overwrite each other there, so only -8..7 around the player are ever held. */
const own = (i: number, j: number) => i >= -8 && i < 8 && j >= -8 && j < 8;
export interface Chunk { ci: number; cj: number; slot: number; under: number; lo: number; hi: number; wet: boolean; solids: Solid[]; spots: Spot[]; falls: Waterfall[]; rock?: ReturnType<RockGfx['add']> }
/** Diagnosis only: what was uploaded lately. */
const mark = (s: string) => { const m = (globalThis as any).J?.marks; if (m) { m.push([performance.now(), s]); if (m.length > 60) m.shift(); } };
const key = (i: number, j: number) => i * 1048583 + j;

/** Undergrowth of the soil and the plants on the rock share one slot. */
const withRock = (u: Float32Array, p?: Float32Array) => { if (!p?.length) return u; const m = Math.min(p.length, MAX_UNDER * STRIDE - u.length), o = new Float32Array(u.length + m); o.set(u); o.set(p.subarray(0, m), u.length); return o; };

/** Keeps the ring of chunks around the player loaded, a little work per frame. */
export class Stream {
  readonly chunks = new Map<number, Chunk>();
  private wait = new Set<number>(); private done: ChunkData[] = []; private uDone: [number, Float32Array][] = []; private uWait = new Set<number>();
  private free = Array.from({ length: SLOTS }, (_, i) => i); private uFree = Array.from({ length: USLOTS }, (_, i) => i);
  private ci = 1e9; private cj = 1e9; private px = 0; private pz = 0; private farAt = { x: 1e9, z: 1e9, busy: false }; private canopyDirty = 0;
  onAdd: (c: Chunk) => void = () => {}; onDrop: (c: Chunk) => void = () => {};
  constructor(private w: World, private pool: Pool, private ground: GroundGfx, private veg: VegGfx, private rocks: RockGfx) {}
  get(ci: number, cj: number) { return this.chunks.get(key(ci, cj)); }
  at(x: number, z: number) { return this.get(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); }
  /** The last job that a worker could not do. */ failed: Error | null = null;
  /** Share of the wanted chunks that are ready. */
  progress() { return Math.min(1, this.chunks.size / 195) * 0.7 + 0.3 * Math.min(1, [...this.chunks.values()].filter((c) => c.under >= 0).length / 9); }
  private dist(ci: number, cj: number) { const dx = Math.max(Math.abs((ci + 0.5) * CHUNK - this.px) - CHUNK / 2, 0), dz = Math.max(Math.abs((cj + 0.5) * CHUNK - this.pz) - CHUNK / 2, 0); return Math.hypot(dx, dz); }

  update(x: number, z: number, budget = 1) {
    this.px = x; this.pz = z;
    const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK);
    if (ci !== this.ci || cj !== this.cj) {
      this.ci = ci; this.cj = cj;
      for (const [k, c] of this.chunks) if (Math.hypot(c.ci - ci, c.cj - cj) > RADIUS + 1.6 || !own(c.ci - ci, c.cj - cj)) this.drop(k, c);
      for (let i = -RADIUS; i <= RADIUS; i++) for (let j = -RADIUS; j <= RADIUS; j++) {
        if (Math.hypot(i, j) > RADIUS || !own(i, j)) continue;
        const a = ci + i, b = cj + j, k = key(a, b);
        if (this.chunks.has(k) || this.wait.has(k)) continue;
        this.wait.add(k);
        this.pool.run<ChunkData>('chunk', [a, b], () => this.dist(a, b)).then((d) => { this.done.push(d); }, (e) => { this.wait.delete(k); this.failed = e; console.error(e); });
      }
    }
    for (let n = 0; n < budget && this.done.length; n++) this.add((mark('chunk'), this.done.shift()!));
    // Undergrowth only close by.
    for (const [k, c] of this.chunks) {
      const d = this.dist(c.ci, c.cj);
      if (c.under >= 0 && d > 128) { this.veg.clearUnder(c.under); this.uFree.push(c.under); c.under = -1; }
      else if (c.under < 0 && d < 100 && !this.uWait.has(k)) { this.uWait.add(k); this.pool.run<Float32Array>('under', [c.ci, c.cj], () => this.dist(c.ci, c.cj) - 200).then((u) => this.uDone.push([k, u]), (e) => { this.uWait.delete(k); this.failed = e; }); }
    }
    for (let n = 0; n < budget && this.uDone.length; n++) { const [k, u] = this.uDone.shift()!, c = this.chunks.get(k); this.uWait.delete(k); if (!c || c.under >= 0 || !this.uFree.length) continue; c.under = this.uFree.pop()!; this.veg.setUnder(c.under, withRock(u, this.w.rock(c.ci, c.cj)?.plants)); mark('under'); }
    if (!this.farAt.busy && Math.hypot(x - this.farAt.x, z - this.farAt.z) > 130) {
      this.farAt.busy = true; const fx = Math.round(x / 64) * 64, fz = Math.round(z / 64) * 64;
      this.pool.run('far', [fx, fz], 150).then((f) => { mark('far'); this.ground.setFar(f.cx, f.cz, f.data); this.farAt = { x: fx, z: fz, busy: false }; }, (e) => { this.farAt.busy = false; this.failed = e; });
    }
    if (this.canopyDirty && --this.canopyDirty === 0) { canopyTex.needsUpdate = true; mark('canopy'); }
  }
  get farReady() { return this.farAt.x < 1e8; }
  private add(d: ChunkData) {
    const k = key(d.ci, d.cj); this.wait.delete(k);
    if (Math.hypot(d.ci - this.ci, d.cj - this.cj) > RADIUS + 1.6 || !own(d.ci - this.ci, d.cj - this.cj) || this.chunks.has(k) || !this.free.length) return;
    const slot = this.free.pop()!, c: Chunk = { ci: d.ci, cj: d.cj, slot, under: -1, lo: d.lo - 1, hi: d.hi + 0.5, wet: d.wet, solids: d.solids, spots: d.spots, falls: d.falls };
    this.w.setHeights(d.ci, d.cj, d.heights); this.w.setRock(d.ci, d.cj, d.rock); if (d.rock) c.rock = this.rocks.add(d.ci, d.cj, c.lo, c.hi, d.rock.mesh); this.ground.upload(slot, d.ground, d.flow); this.veg.setTrees(slot, d.trees);
    const T = canopyTex.image.data as unknown as Uint16Array, H = THREE.DataUtils.toHalfFloat, M = CANOPY_N - 1, bx = (d.ci * 32) & M, bz = (d.cj * 32) & M;
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const q = (((bz + j) & M) * CANOPY_N + ((bx + i) & M)) * 4, s = (j * 32 + i) * 2; T[q] = H(d.canopy[s] / 255); T[q + 1] = H((d.heights[j * 2 * 65 + i * 2] + d.canopy[s + 1] / 4) / 512); T[q + 3] = H(1); }
    this.canopyDirty ||= 12;
    this.chunks.set(k, c); this.onAdd(c);
  }
  private drop(k: number, c: Chunk) { this.chunks.delete(k); this.w.dropHeights(c.ci, c.cj); this.veg.clearTrees(c.slot); this.free.push(c.slot); if (c.rock) this.rocks.drop(c.rock); if (c.under >= 0) { this.veg.clearUnder(c.under); this.uFree.push(c.under); } this.onDrop(c); }
}
