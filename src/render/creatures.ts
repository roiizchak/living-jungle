import * as THREE from 'three/webgpu';
import { BV, RW, type BodyMesh } from '../bodies/sdf';
import { U, canopyAt, ign, motion, mrt, shade, skyColor, sunShadow, sunShadowV } from './core';
import { Discard, If, atan, attribute, cos, cross, dot, dFdx, dFdy, float, floor, fract, fwidth, instanceIndex, int, max, min, mix, mod, normalize, pow, reflect, refract, saturate, screenCoordinate, select, sin, smoothstep, sqrt, storage, tex3, unpackHalf2x16, unpackSnorm4x8, unpackUnorm4x8, varying, vec2, vec3, vec4, vertexIndex, Fn, sign, abs } from './tsl';
import { bitcast } from './tsl';

const MAXA = 220, MAXBONES = 220 * 46, MAXL = 4096, MAXD = 1200, MAXROOT = 4_200_000, STRAND = 130000;
export interface Look { pattern: number; dark: number[]; seed: number; scale: number; wet: number; blood: number; furK: number; tint: number; /** Metres that the belly and ribs swell with a breath. */ breath?: number }

/** Hash of a 3D cell, 0..1. */
const h3 = (p: any) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const h33 = (p: any) => fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))).mul(43758.5453));
/** Tiling noise in 3D: r = smooth, g = one random value per texel, b = second random value, a = fine cloud. */
const N3 = 64, noise3 = (() => { const d = new Uint8Array(N3 ** 3 * 4); let s = 90210; const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296, lat = (p: number) => { const g = Float32Array.from({ length: p ** 3 }, r); return (x: number, y: number, z: number) => { const f = [x, y, z].map((q) => (q / N3) * p), i = f.map(Math.floor), t = f.map((q, k) => { const u = q - i[k]; return u * u * (3 - 2 * u); }); let o = 0; for (let c = 0; c < 8; c++) { const a = [c & 1, (c >> 1) & 1, c >> 2]; o += g[((i[0] + a[0]) % p) + p * (((i[1] + a[1]) % p) + p * ((i[2] + a[2]) % p))] * a.reduce((m, b, k) => m * (b ? t[k] : 1 - t[k]), 1); } return o; }; }, A = lat(8), B = lat(8), C = lat(16), D = lat(32); for (let z = 0; z < N3; z++) for (let y = 0; y < N3; y++) for (let x = 0; x < N3; x++) { const k = (x + N3 * (y + N3 * z)) * 4; d[k] = 255 * A(x, y, z); d[k + 1] = 255 * r(); d[k + 2] = 255 * r(); d[k + 3] = 255 * (0.5 * B(x, y, z) + 0.3 * C(x, y, z) + 0.2 * D(x, y, z)); } const t = new THREE.Data3DTexture(d, N3, N3, N3); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; })();
const n3 = (p: any) => tex3(noise3, p).level(0);
const vnoise = Fn(([p]: any) => { const i = floor(p), f = fract(p), u = f.mul(f).mul(float(3).sub(f.mul(2))); const c = (x: number, y: number, z: number) => h3(i.add(vec3(x, y, z))); return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u.x), mix(c(0, 1, 0), c(1, 1, 0), u.x), u.y), mix(mix(c(0, 0, 1), c(1, 0, 1), u.x), mix(c(0, 1, 1), c(1, 1, 1), u.x), u.y), u.z); }, { p: 'vec3', return: 'float' } as any);
/** Nearest cell point in 3D: x = distance, y = gap to the second, z = cell id. */
const cell3 = Fn(([p]: any) => {
  const i = floor(p), f = fract(p), a = float(9).toVar(), b = float(9).toVar(), id = float(0).toVar();
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const o = vec3(x, y, z), r = o.add(h33(i.add(o)).mul(0.86).add(0.07)).sub(f), d = dot(r, r).toVar(), n = d.lessThan(a); b.assign(select(n, a, min(b, d))); id.assign(select(n, h3(i.add(o).add(3.3)), id)); a.assign(min(a, d)); }
  return vec3(sqrt(a), sqrt(b).sub(sqrt(a)), id);
}, { p: 'vec3', return: 'vec3' } as any);

/** Coat pattern in the animal's own rest pose: x = pattern colour, y = warm filling of a rosette. kind 1 = trunk, 0 = legs and neck, -1 = face. */
const pattern = Fn(([q, On, seed, pat, kind]: any) => {
  const o = vec2(0).toVar(), wob = vec3(vnoise(q.mul(14).add(seed)), vnoise(q.mul(14).add(seed.add(7))), vnoise(q.mul(14).add(20))).sub(0.5).toVar();
  If(pat.greaterThan(0.5).and(pat.lessThan(2.5)), () => {
    const jag = pat.lessThan(1.5), tr = saturate(kind), sc = select(jag, float(15.5), float(21)), c1 = cell3(q.mul(vec3(1, 1.05, 0.86)).mul(sc).add(wob.mul(0.5)).add(seed)).toVar(), br = vnoise(q.mul(sc.mul(2.7)).add(seed.mul(1.3))).toVar();
    // The ring follows the edge of its cell, so neighbours pack like tiles; it is broken into blotches.
    const e = c1.y, ring = smoothstep(0.1, 0.15, e.add(br.sub(0.5).mul(0.12))).mul(smoothstep(0.47, 0.4, e.add(wob.y.mul(0.3)))).mul(smoothstep(select(jag, 0.36, 0.4), select(jag, 0.43, 0.47), br)), dots = select(jag, smoothstep(0.13, 0.08, c1.x.add(c1.z.mul(0.05))).mul(smoothstep(0.35, 0.4, c1.z)), 0);
    const s2 = mix(select(jag, float(24), float(29)), select(jag, float(74), float(78)), saturate(kind.negate())), c2 = cell3(q.mul(vec3(1.12, 1, 0.9)).mul(s2).add(wob.mul(0.6)).add(seed)), spot = smoothstep(0.47, 0.39, c2.x.add(c2.z.mul(0.1)).add(wob.z.mul(0.25)));
    o.x.assign(mix(spot, max(ring, dots), smoothstep(0.4, 0.6, tr.add(wob.x.mul(0.3))))); o.y.assign(smoothstep(0.2, 0.42, e).mul(tr).mul(0.6));
  });
  If(pat.greaterThan(2.5).and(pat.lessThan(3.5)), () => { // tiger: pairs of thin stripes that split, run out towards the belly and ring the legs and tail
    const w1 = vnoise(q.mul(vec3(4, 3, 5)).add(seed)).sub(0.5), w2 = vnoise(q.mul(vec3(9, 11, 9)).add(seed)).sub(0.5), body = q.z.mul(13.5).add(w1.mul(2.4)).add(w2.mul(0.7)).add(abs(q.x).mul(2)).add(sign(q.x).mul(0.21)), leg = q.y.mul(17).add(w1.mul(1.6)).add(q.z.mul(4)).add(w2.mul(0.8)), tri = select(kind.add(w2.mul(0.5)).greaterThan(0.5), abs(fract(body).sub(0.5)).mul(2), abs(fract(leg).sub(0.5)).mul(2));
    const gap = smoothstep(0.24, 0.36, vnoise(q.mul(vec3(5, 5, 14)).add(seed.add(5)))), th = mix(0.16, 0.5, vnoise(q.mul(vec3(6, 9, 6)).add(seed.add(3)))), split = smoothstep(0.05, 0.1, tri).max(smoothstep(0.68, 0.6, vnoise(q.mul(vec3(5, 9, 5)).add(seed.add(9)))));
    o.x.assign(smoothstep(th.add(0.05), th.sub(0.03), tri).mul(gap).mul(split)); o.x.assign(select(kind.greaterThan(-0.5), o.x, 1));
  });
  If(pat.greaterThan(3.5).and(pat.lessThan(4.5)), () => { // young tapir and hog: rows of pale streaks and dots
    const row = q.y.mul(13).add(vnoise(q.mul(4).add(seed)).mul(0.5)), s1 = abs(fract(row).sub(0.5)).mul(2), brk = vnoise(vec3(floor(row).mul(7.3), q.z.mul(15), sign(q.x).mul(3)).add(seed)); o.x.assign(smoothstep(0.42, 0.2, s1.add(brk.sub(0.5).mul(0.3))).mul(smoothstep(0.34, 0.46, brk)).mul(saturate(kind)));
  });
  return o;
});
/** Snake bodies. S = scale under this pixel (edge, along, across, id), ang = angle from the back. */
const snakeColour = (alb: any, q: any, On: any, pat: any, dark: any, S: any, bel: any, ang: any, seed: any) => {
  If(pat.lessThan(6.5), () => { // gaboon viper: pale lozenges on the spine, brown hourglasses and purple triangles on the sides
    const z = q.z.mul(9.5).add(S.w.mul(0.05)), a = abs(ang).div(3.14159), c = abs(fract(z).sub(0.5)).mul(2), d = abs(fract(z.add(0.5)).sub(0.5)).mul(2), loz = smoothstep(0.04, -0.02, a.sub(0.085).add(smoothstep(0.55, 0.95, c).mul(0.1))), hour = smoothstep(0.03, -0.03, a.sub(d.mul(0.26).add(0.1))).mul(loz.oneMinus()), tri = smoothstep(0.03, -0.03, abs(a.sub(0.47)).sub(c.oneMinus().mul(0.2))), rim = smoothstep(0.05, 0.015, abs(a.sub(d.mul(0.26).add(0.1))));
    alb.assign(mix(alb, vec3(0.2, 0.115, 0.085), hour)); alb.assign(mix(alb, dark, tri.mul(0.85))); alb.assign(mix(alb, vec3(0.4, 0.3, 0.2), rim.mul(0.6).mul(bel.oneMinus()))); alb.assign(mix(alb, vec3(0.5, 0.4, 0.27), loz)); alb.mulAssign(mix(1, S.w.mul(0.5).add(0.72), bel.oneMinus()));
  }).Else(() => { // king cobra: olive, thin faded chevrons, darker skin between the scales
    const b = abs(fract(q.z.mul(7.5).add(abs(ang).mul(0.09)).add(0.3)).sub(0.5)).mul(2), band = smoothstep(0.2, 0.1, b.add(S.w.sub(0.5).mul(0.14))).mul(smoothstep(0.0, -0.35, q.z)).mul(bel.oneMinus()); alb.assign(mix(alb, dark, band.mul(0.5))); alb.mulAssign(mix(S.w.mul(0.22).add(0.88), 1, bel));
  });
};
const snakeHead = (alb: any, q: any, On: any, pat: any, dark: any, seed: any) => { void dark; If(pat.lessThan(6.5), () => { alb.assign(mix(alb, vec3(0.09, 0.05, 0.035), smoothstep(0.0022, 0.0008, abs(q.x)).mul(saturate(On.y.mul(2))))); alb.mulAssign(vnoise(q.mul(160).add(seed)).mul(0.35).add(0.82)); }); };
/** The large plates on a cobra's head, both sides alike: nearest of hand-placed centres, seen from above or from the side. x = distance, y = distance to the seam, z = plate number. */
const PLATES = { top: [[0, 0.98], [0.055, 0.9], [0.075, 0.79], [0, 0.64], [0.175, 0.65], [0.1, 0.44], [0.07, 0.24], [0.235, 0.42], [0.2, 0.22], [0.02, 0.08], [0.13, 0.07], [0.24, 0.05]], side: [[0.95, 0.03], [0.86, 0.07], [0.76, 0.1], [0.55, 0.1], [0.41, 0.1], [0.27, 0.1], [0.12, 0.1], [0.9, -0.03], [0.79, -0.035], [0.67, -0.035], [0.54, -0.035], [0.4, -0.03], [0.25, -0.03], [0.1, -0.03], [0.88, -0.12], [0.74, -0.125], [0.59, -0.13], [0.43, -0.135], [0.26, -0.14], [0.08, -0.14]] };
const shields = Fn(([p, On]: any) => {
  const near = (l: number[][], q: any) => { const a = float(9).toVar(), b = float(9).toVar(), id = float(0).toVar(); l.forEach((s, i) => { const d = q.sub(vec2(s[0], s[1])).length(), n = d.lessThan(a); b.assign(select(n, a, min(b, d))); id.assign(select(n, (i * 0.37) % 1, id)); a.assign(min(a, d)); }); return vec3(a, b.sub(a), id); };
  return select(On.y.greaterThan(0.55), near(PLATES.top, vec2(abs(p.x), p.z)), near(PLATES.side, vec2(p.z, p.y)));
});
/** 8 blue dart frog, 9 yellow-banded dart frog, 10 brown tree frog, 11 red-eyed tree frog. kind = 1 on the back, 0 on the limbs. */
const frogColour = (alb: any, q: any, On: any, pat: any, dark: any, seed: any, kind: any) => {
  If(pat.greaterThan(7.5).and(pat.lessThan(8.5)), () => { const c = cell3(q.mul(vec3(1, 1, 0.9)).mul(230).add(vnoise(q.mul(300)).mul(0.9)).add(seed)), sp = smoothstep(0.5, 0.4, c.x.add(c.z.mul(0.2)).add(vnoise(q.mul(420).add(seed)).sub(0.5).mul(0.3))); alb.assign(mix(alb, dark, sp.mul(smoothstep(-0.35, 0.15, On.y)).mul(kind))); });
  If(pat.greaterThan(8.5).and(pat.lessThan(9.5)), () => { const w = vnoise(q.mul(120).add(seed)).sub(0.5), b = abs(fract(q.z.mul(46).add(w.mul(0.9)).add(0.22)).sub(0.5)).mul(2), c = cell3(q.mul(190).add(seed.add(3)).add(w)), net = max(smoothstep(0.5, 0.42, b), smoothstep(0.1, 0.2, c.y).oneMinus().mul(0)), isl = smoothstep(0.34, 0.26, c.x.add(c.z.mul(0.2))); alb.assign(mix(alb, dark, max(net.mul(isl.mul(smoothstep(0.3, 0.1, b)).oneMinus()), isl.mul(smoothstep(0.55, 0.75, b))))); });
  If(pat.greaterThan(9.5).and(pat.lessThan(10.5)), () => { const n = vnoise(q.mul(vec3(150, 90, 60)).add(seed)), x = abs(q.x).mul(1000), line = smoothstep(1.4, 0.6, abs(x.sub(5.2).sub(vnoise(q.mul(90)).mul(2)))).add(smoothstep(1.2, 0.5, abs(x.sub(1.8)))); alb.assign(mix(alb, dark, saturate(smoothstep(0.52, 0.7, n).mul(0.5).add(line.mul(0.55))).mul(smoothstep(0.0, 0.5, On.y)).mul(kind.mul(0.7).add(0.3)))); alb.mulAssign(vnoise(q.mul(900)).mul(0.4).add(0.8)); });
};
/** Body colours are written as they look in a photo; the eye of the game adapts brighter than a camera, so they are drawn darker. */
const LIGHT = 0.6;
/** Share of the strands in each of the three draws. */
const SHARE = [1, 0.3, 0.09];
const strandKey = (key: string) => key.replace(/\d$/, '');
/** All animals: one material, bones in a storage buffer, hair and feathers as strips that grow from roots on the skin. */
export class CreatureGfx {
  private bones = new THREE.StorageBufferAttribute(new Float32Array(MAXBONES * 24), 4); private anim = new THREE.StorageBufferAttribute(new Float32Array(MAXA * 16), 4); private roots = new THREE.StorageBufferAttribute(new Uint32Array(MAXROOT * RW), 1); private nRoot = 0; private sR = storage(this.roots, 'uint', MAXROOT * RW).toReadOnly();
  private strands = new Map<string, { base: number; n: number; slot: number; q: number[][]; o: THREE.Mesh[] }>(); private strip = (() => { const ix = new Uint32Array(STRAND * 18); for (let i = 0; i < STRAND; i++) for (let s = 0; s < 3; s++) { const a = i * 8 + s * 2, k = i * 18 + s * 6; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); } return new THREE.BufferAttribute(ix, 1); })();
  private list = new THREE.StorageBufferAttribute(new Uint32Array(MAXL), 1); private args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(MAXD * 5), 5);
  private sB = storage(this.bones, 'vec4', MAXBONES * 6).toReadOnly(); private sA = storage(this.anim, 'vec4', MAXA * 4).toReadOnly(); private sL = storage(this.list, 'uint', MAXL).toReadOnly();
  private meshes = new Map<string, { slot: number; m: BodyMesh; q: number[][] }>(); private nSlots = 0; private nA = 0; private nB = 0;
  private prev = new Map<number, { d: Float32Array; f: number }>(); private frame = 0; private shift: [number, number] = [0, 0];
  readonly group = new THREE.Group(); readonly shadow = [new THREE.Group(), new THREE.Group()];
  private mat = this.material(); private hairMat = this.strandMaterial(false); private plumeMat = this.strandMaterial(true); private smat = [0, 1].map((i) => this.shadowMat(i));
  warm = false;
  has(k: string) { return this.meshes.has(k); }
  get(k: string) { return this.meshes.get(k)?.m; }
  add(key: string, m: BodyMesh) {
    if (this.meshes.has(key)) return;
    const slot = this.nSlots; this.nSlots += 3; const g = () => { const g0 = new THREE.BufferGeometry(); return g0; };
    const ib = new THREE.InterleavedBuffer(m.data, BV), at = (g0: THREE.BufferGeometry) => { [['position', 3, 0], ['nrm', 3, 3], ['col', 3, 6], ['misc', 3, 9], ['fdir', 3, 12], ['ext', 4, 15]].forEach(([n, c, o]: any) => g0.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, c, o))); g0.setAttribute('bi', bi); g0.setAttribute('bw', bw); g0.setIndex(ix); };
    const bi = new THREE.BufferAttribute(m.bones, 4), bw = new THREE.BufferAttribute(m.weights, 4, true), ix = new THREE.BufferAttribute(m.index, 1), A = this.args.array as Uint32Array;
    const mk = (s: number, count: number, mt: THREE.Material, grp: THREE.Object3D) => { const g0 = g(); at(g0); (g0 as any).setIndirect(this.args, s * 20); A[s * 5] = count; const o = new THREE.Mesh(g0, mt); o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; grp.add(o); return o; };
    const o = [mk(slot, m.index.length, this.mat, this.group), mk(slot + 1, m.index.length, this.smat[0], this.shadow[0]), mk(slot + 2, m.index.length, this.smat[1], this.shadow[1])];
    if (m.roots.length) this.plant(key, m.roots, !!m.meta.feathers);
    (this as any)['o' + slot] = o; this.meshes.set(key, { slot, m, q: [[], [], []] });
  }
  /** Strands belong to a body, not to one of its detail levels: three draws with fewer and fewer of them. */
  private plant(key: string, roots: Uint32Array, feather: boolean) {
    const n = Math.min(STRAND, roots.length / RW), slot = this.nSlots, base = this.nRoot; if (base + n > MAXROOT) { console.warn('no room for strands', key); return; } this.nSlots += 3; this.nRoot += n; (this.roots.array as Uint32Array).set(roots.subarray(0, n * RW), base * RW); this.roots.addUpdateRange(base * RW, n * RW); this.roots.needsUpdate = true;
    const A = this.args.array as Uint32Array, o = SHARE.map((f, i) => { const g = new THREE.BufferGeometry(); g.setIndex(this.strip); (g as any).setIndirect(this.args, (slot + i) * 20); A[(slot + i) * 5] = Math.ceil(n * f) * 18; const m = new THREE.Mesh(g, feather ? this.plumeMat : this.hairMat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); return m; }); this.strands.set(strandKey(key), { base, n, slot, q: [[], [], []], o });
  }
  begin(sx = 0, sz = 0) { this.nA = this.nB = 0; this.frame++; this.shift = [sx, sz]; for (const m of this.meshes.values()) for (const q of m.q) q.length = 0; for (const m of this.strands.values()) for (const q of m.q) q.length = 0; }
  /** Queue one animal. bones = Rig.finish output relative to the render origin. */
  draw(key: string, id: number, bones: Float32Array, L: Look, share: number, shadow: number) {
    const e = this.meshes.get(key), n = bones.length / 12; if (!e || this.nA >= MAXA || this.nB + n > MAXBONES) return;
    const B = this.bones.array as Float32Array, a = this.nA++, b = this.nB; this.nB += n; let p = this.prev.get(id);
    if (!p || p.d.length !== bones.length || p.f !== this.frame - 1) { p = { d: bones.slice(), f: 0 }; this.prev.set(id, p); } else if (this.shift[0] || this.shift[1]) for (let i = 0; i < n; i++) { p.d[i * 12 + 3] -= this.shift[0]; p.d[i * 12 + 11] -= this.shift[1]; }
    B.set(bones, b * 24); B.set(p.d, b * 24 + n * 12); p.d.set(bones); p.f = this.frame;
    const S = share > 0 ? this.strands.get(strandKey(key)) : undefined; (this.anim.array as Float32Array).set([b * 6, L.seed, L.pattern, L.furK, L.dark[0], L.dark[1], L.dark[2], L.scale, L.wet, L.blood, n * 3, L.tint, S?.base ?? 0, share, S?.n ?? 1, L.breath ?? 0], a * 16);
    e.q[0].push(a); if (S) S.q[share > SHARE[1] ? 0 : share > SHARE[2] ? 1 : 2].push(a); if (shadow > 0) e.q[1].push(a); if (shadow > 1) e.q[2].push(a);
  }
  end() {
    const L = this.list.array as Uint32Array, A = this.args.array as Uint32Array; let o = 0;
    for (const e of this.meshes.values()) { const ob = (this as any)['o' + e.slot] as THREE.Mesh[]; e.q.forEach((q, i) => { const n = Math.min(q.length, MAXL - o); A[(e.slot + i) * 5 + 1] = n; A[(e.slot + i) * 5 + 4] = o; for (let k = 0; k < n; k++) L[o++] = q[k]; ob[i].visible = n > 0 || this.warm; }); }
    for (const e of this.strands.values()) e.q.forEach((q, i) => { const n = Math.min(q.length, MAXL - o); A[(e.slot + i) * 5 + 1] = n; A[(e.slot + i) * 5 + 4] = o; for (let k = 0; k < n; k++) L[o++] = q[k]; e.o[i].visible = n > 0 || this.warm; });
    if (this.nA) { this.bones.clearUpdateRanges(); this.bones.addUpdateRange(0, this.nB * 24); this.anim.clearUpdateRanges(); this.anim.addUpdateRange(0, this.nA * 16); this.list.clearUpdateRanges(); this.list.addUpdateRange(0, Math.max(1, o)); this.bones.needsUpdate = this.anim.needsUpdate = this.list.needsUpdate = true; } this.args.clearUpdateRanges(); this.args.addUpdateRange(0, this.nSlots * 5); this.args.needsUpdate = true;
    if (this.frame % 600 === 0) for (const [k, p] of this.prev) if (p.f < this.frame - 60) this.prev.delete(k);
  }
  private record(a: any) { return [0, 1, 2, 3].map((i) => this.sA.element(a.mul(4).add(i)).toVar()); }
  private skin(prev: boolean) {
    const a = this.sL.element(instanceIndex).toVar(), [A0, A1, A2, A3] = this.record(a), bi = attribute('bi', 'uvec4'), bw = attribute('bw', 'vec4'), base = A0.x.add(0.5).toUint();
    const row = (off: any, r: number) => { const f = (c: string) => this.sB.element(base.add(off).add((bi as any)[c].mul(3)).add(r)); return f('x').mul(bw.x).add(f('y').mul(bw.y)).add(f('z').mul(bw.z)).add(f('w').mul(bw.w)).toVar(); };
    const p0 = attribute('position', 'vec3'), n = attribute('nrm', 'vec3'), misc = attribute('misc', 'vec3'), fd = attribute('fdir', 'vec3'), ext = attribute('ext', 'vec4'), p = p0.add(n.mul(A3.w.mul(ext.z)));
    const M = [0, 1, 2].map((r) => row(0, r)), h = vec4(p, 1), pos = vec3(dot(M[0], h), dot(M[1], h), dot(M[2], h)), rot = (q: any) => vec3(dot(M[0].xyz, q), dot(M[1].xyz, q), dot(M[2].xyz, q));
    let was: any = pos; if (prev) { const o = A2.z.add(0.5).toUint(), Q = [0, 1, 2].map((r) => row(o, r)); was = vec3(dot(Q[0], h), dot(Q[1], h), dot(Q[2], h)); }
    return { pos, was, n: normalize(rot(n)), dir: rot(fd), p0, n0: n, misc, ext, A0, A1, A2 };
  }
  private shadowMat(i: number) { const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'creatureShadow'; m.vertexNode = U.sh[i].mul(vec4(this.skin(false).pos, 1)); m.fragmentNode = vec4(0); return m; }

  /** Hairs and feathers: strips of three pieces, built in the vertex shader from one root each. */
  private strandMaterial(plume: boolean) {
    const m = new THREE.NodeMaterial(); m.name = plume ? 'plumage' : 'hair'; m.side = THREE.DoubleSide;
    const a = this.sL.element(instanceIndex).toVar(), [A0, A1, A2, A3] = this.record(a), ri = vertexIndex.shiftRight(3).toVar(), k = vertexIndex.bitAnd(7).toVar(), side = float(k.bitAnd(1)).mul(2).sub(1), t = float(k.shiftRight(1)).div(3).toVar(), base = A3.x.add(0.5).toUint().add(ri).mul(RW).toVar(), W = (i: number) => this.sR.element(base.add(i));
    const p0 = vec3(bits(W(0)), bits(W(1)), bits(W(2))).toVar(), nl = unpackSnorm4x8(W(3)).toVar(), dc = unpackSnorm4x8(W(4)).toVar(), lw = unpackHalf2x16(W(5)).toVar(), cs = unpackUnorm4x8(W(6)).toVar(), b4 = W(7).toVar(), w4 = unpackUnorm4x8(W(8)).toVar(), ex = unpackHalf2x16(W(9)).toVar(), B0 = A0.x.add(0.5).toUint();
    const row = (off: any, r: number) => { const f = (s: number, w: any) => this.sB.element(B0.add(off).add(b4.shiftRight(s).bitAnd(255).mul(3)).add(r)).mul(w); return f(0, w4.x).add(f(8, w4.y)).add(f(16, w4.z)).add(f(24, w4.w)).div(max(dot(w4, vec4(1)), 0.01)).toVar(); };
    const M = [0, 1, 2].map((r) => row(0, r)), Q = [0, 1, 2].map((r) => row(A2.z.add(0.5).toUint(), r)), h = vec4(p0, 1), P0 = vec3(dot(M[0], h), dot(M[1], h), dot(M[2], h)).toVar(), was0 = vec3(dot(Q[0], h), dot(Q[1], h), dot(Q[2], h)), rot = (q: any) => vec3(dot(M[0].xyz, q), dot(M[1].xyz, q), dot(M[2].xyz, q));
    const seed = cs.w, share = float(ri).div(A3.z), keep = smoothstep(A3.y.mul(1.02), A3.y.mul(0.8), share), N = normalize(rot(nl.xyz)).toVar(), D = normalize(rot(dc.xyz)).toVar(), far = float(1).div(max(A3.y, 0.03)), dist = U.cam.sub(P0).length().toVar(), wet = max(A2.x, U.wet.mul(0.5)).toVar();
    const V = U.cam.sub(P0).div(dist), vis = canopyAt(P0.add(vec3(0, 0.3, 0))).toVar(); let pos: any, T: any, S: any, wide: any; const L = lw.x.mul(keep);
    if (plume) {
      // A feather lies on the skin, its tip a little higher than the next one's root; it cups across.
      const X = normalize(cross(N, D)), lift = abs(nl.w).add(dc.w.mul(0.02)); wide = abs(lw.y).mul(0.5); T = normalize(D.add(N.mul(lift))); S = X; pos = P0.add(T.mul(L.mul(t.sub(0.12)))).add(X.mul(side.mul(wide).mul(keep))).add(N.mul(L.mul(0.02).sub(min(wide.mul(0.22), L.mul(0.068))).add(seed.mul(0.0006)))).add(X.mul(dc.w.mul(0.04).mul(L).mul(t)));
    } else {
      // Clumps: neighbours lean towards one direction. Long hair also hangs.
      const cl = n3(p0.mul(select(lw.x.greaterThan(0.03), float(0.22), float(0.45)))).xyz.toVar(), jit = vec3(fract(seed.mul(91.7)), fract(seed.mul(37.3)), fract(seed.mul(17.9))).sub(0.5), up = nl.w.mul(wet.oneMinus().mul(0.7).add(0.3)), d0 = normalize(D.add(N.mul(up.add(jit.x.mul(0.35)))).add(rot(cl.sub(0.5)).mul(wet.mul(0.8).add(0.34))).add(jit.mul(0.2))), hang = saturate(L.mul(9)).mul(0.55);
      const d1 = normalize(D.add(N.mul(up.mul(0.25))).add(d0.mul(0.55)).add(vec3(0, hang.negate(), 0)).add(cross(N, D).mul(dc.w))); T = normalize(mix(d0, d1, t)); S = normalize(cross(T, V)); const px = dist.mul(2).div(U.vp.element(0).y.mul(U.vp.element(0).y).add(U.vp.element(1).y.mul(U.vp.element(1).y)).add(U.vp.element(2).y.mul(U.vp.element(2).y)).sqrt().mul(U.res.y));
      wide = max(lw.y.mul(0.5).mul(pow(far, 0.75)), px.mul(0.42)); pos = P0.add(d0.mul(L.mul(t.sub(t.mul(t).mul(0.5))))).add(d1.mul(L.mul(t.mul(t).mul(0.5)))).add(S.mul(side.mul(wide).mul(keep).mul(t.mul(t).mul(0.8).oneMinus())));
    }
    const wp = vec4(pos, 1); m.vertexNode = U.jvp.mul(wp); const q = p0.div(A1.w), pt = pattern(q, nl.xyz, A0.y.mul(31.7), A0.z, ex.x), c0 = cs.xyz.mul(cs.xyz).toVar(), c1 = mix(mix(c0, c0.mul(vec3(0.78, 0.6, 0.48)), pt.y), A1.xyz, pt.x.mul(ex.y));
    const col = varying(plume ? c0 : c1.mul(fract(seed.mul(57.1)).mul(0.5).add(0.75)).mul(A2.w)).setInterpolation(THREE.InterpolationSamplingType.FLAT, THREE.InterpolationSamplingMode.EITHER), edge = varying(A1.xyz), P = varying(pos), Nv = varying(N), Tv = varying(T), tv = varying(vec4(t, side, seed, A0.z)), sh = varying(sunShadowV(P0, N, vis.y)), vv = varying(vec3(vis, wet)), now = varying(U.vp.mul(wp)), was = varying(U.pvp.mul(vec4(was0.add(pos.sub(P0)), 1))), bl = varying(A2.y.mul(smoothstep(0.45, 0.75, vnoise(p0.mul(17).add(4))))), Xv = varying(S), soft = plume ? varying(ex.x) : null;
    m.fragmentNode = mrt(() => {
      const n = normalize(Nv).toVar(), Tn = normalize(Tv), alb = mix(col, vec3(0.16, 0.012, 0.008), bl.mul(0.7)).mul(LIGHT).toVar(), tt = tv.x, w = vv.z;
      if (plume) {
        // Round tip, a shaft, slanting barbs with small splits at the edge.
        const s = tv.y, as = abs(s), rd = saturate(tt.sub(0.45).div(0.55)), rim = sqrt(max(0, float(1).sub(rd.mul(rd)))).mul(0.985).mul(smoothstep(-0.1, 0.25, tt).mul(0.35).add(0.65)), barb = sin(tt.mul(46).sub(as.mul(30)).add(tv.z.mul(20))).mul(0.5).add(0.5), split = smoothstep(0.985, 1, sin(tt.mul(17).sub(as.mul(11)).add(tv.z.mul(60)))).mul(0.25); Discard(as.greaterThan(rim.sub(barb.mul(0.05)).sub(split.mul(as)).sub(ign(screenCoordinate.xy).mul(soft.mul(smoothstep(0.25, 0.9, tt)).mul(0.75)))));
        const e = smoothstep(0.2, 0.03, min(rim.sub(as), tt.oneMinus().mul(1.3))).mul(smoothstep(0.3, 0.7, tt)), shaft = smoothstep(0.07, 0.02, as).mul(smoothstep(1, 0.7, tt)); alb.mulAssign(mix(0.86, 1.08, barb).mul(mix(mix(0.45, 0.9, soft), 1, smoothstep(0.1, 0.55, tt))).mul(tv.z.sub(0.47).mul(mix(0.3, 0.14, soft)).add(1))); alb.assign(mix(alb, select(tv.w.greaterThan(10.5), edge, alb.mul(0.72)), e.mul(soft.oneMinus().mul(0.75)))); alb.assign(mix(alb, alb.mul(1.35).add(0.01), shaft.mul(soft.mul(-0.5).add(0.6))));
        n.assign(normalize(n.add(normalize(Xv).mul(s.mul(mix(0.55, 0.25, soft)))).add(Tn.mul(barb.sub(0.5).mul(0.22))))); const c = hairLight(alb.mul(mix(1, 0.6, w)), n, normalize(Xv), P, vec2(vv.x, vv.y), sh, smoothstep(-0.2, 0.55, tt).mul(0.5).add(0.5), mix(0.3, 0.1, soft), w); return [c, vec4(motion(now, was), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
      }
      const c = hairLight(alb.mul(mix(0.5, 1.12, tt)).mul(mix(1, 0.5, w)), n, Tn, P, vec2(vv.x, vv.y), sh, mix(0.5, 1, tt), float(1), w); return [c, vec4(motion(now, was), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    return m;
  }
  private material() {
    const m = new THREE.NodeMaterial(); m.name = 'creature'; m.side = THREE.DoubleSide; const s = this.skin(true); m.vertexNode = U.jvp.mul(vec4(s.pos, 1));
    const P = varying(s.pos), N = varying(s.n), D = varying(s.dir), O = varying(s.p0), On = varying(s.n0), Od = varying(attribute('fdir', 'vec3')), C = varying(attribute('col', 'vec3')), X = varying(s.misc), E = varying(s.ext), A0 = varying(s.A0), A1 = varying(s.A1), A2 = varying(s.A2), mFlat = varying(attribute('misc', 'vec3').y).setInterpolation(THREE.InterpolationSamplingType.FLAT, THREE.InterpolationSamplingMode.EITHER), now = varying(U.vp.mul(vec4(s.pos, 1))), was = varying(U.pvp.mul(vec4(s.was, 1))), vis = varying(canopyAt(s.pos.add(vec3(0, 0.3, 0))));
    m.fragmentNode = mrt(() => {
      const mt = floor(mFlat.add(0.5)), fur = mt.lessThan(0.5), toCam = U.cam.sub(P), dist = toCam.length(), V = toCam.div(dist), n0 = normalize(N), n = select(dot(n0, V).lessThan(-0.15), n0.negate(), n0).toVar();
      const q = O.div(A1.w).toVar(), pat = A0.z, alb = C.toVar(), rough = float(0.62).toVar(), ao = X.z.toVar(), trans = vec3(0).toVar(), f0 = float(0.04).toVar(), wrap = float(0.15).toVar(), coat = float(0).toVar(), wet = max(A2.x, U.wet.mul(vis.x).mul(0.7)).toVar(), seed = A0.y.mul(31.7), near = smoothstep(9, 2.5, dist).toVar(), out = vec4(0).toVar();
      /** Bump from a height function of the rest pose: moves the normal along the skin. */
      const Sx = normalize(cross(n, normalize(D.add(vec3(1e-4, 2e-4, 0))))), Ox = normalize(cross(On, normalize(Od.add(vec3(1e-4, 2e-4, 0))))), bump = (f: (p: any) => any, e: number, k: any) => { const h = f(O).toVar(), hx = f(O.add(Ox.mul(e))), hd = f(O.add(Od.mul(e))); n.assign(normalize(n.sub(Sx.mul(hx.sub(h).mul(k))).sub(normalize(D.add(1e-5)).mul(hd.sub(h).mul(k))))); return h; };
      const bl = A2.y.mul(smoothstep(0.45, 0.75, vnoise(O.mul(17).add(4)))).mul(smoothstep(0.2, 0.6, vnoise(O.mul(5))));
      If(fur, () => {
        // Under the strands, and the whole coat from further away: noise drawn out along the lay of the hair.
        const pt = pattern(q, On, seed, pat, E.x); alb.assign(mix(mix(alb, alb.mul(vec3(0.78, 0.6, 0.48)), pt.y), A1.xyz, pt.x.mul(E.y)));
        const lic = (p: any, f: number, st: number) => { let v: any = float(0); for (let i = -3; i <= 3; i++) v = v.add(n3(p.add(Od.mul(i * st)).mul(f)).y); return v.div(7).sub(0.5).mul(2.4).add(0.5); }, fine = lic(O, 19, 0.0016).toVar(), broad = lic(O.add(0.013), 6.5, 0.005).toVar(), fx = lic(O.add(Ox.mul(0.0006)), 19, 0.0016);
        const cl = n3(O.mul(0.45)).x, v = mix(broad.mul(0.55).add(cl.mul(0.45)), fine.mul(0.6).add(broad.mul(0.4)), near); alb.mulAssign(v.mul(0.75).add(0.6)).mulAssign(A2.w); n.assign(normalize(n.add(Sx.mul(fine.sub(fx).mul(near).mul(0.9).add(cl.sub(0.5).mul(0.35)))))); alb.assign(mix(alb, vec3(0.16, 0.012, 0.008), bl.mul(0.75))); alb.mulAssign(mix(1, 0.55, wet));
        alb.mulAssign(LIGHT); out.assign(hairLight(alb, n, normalize(D.add(Sx.mul(broad.sub(0.5).mul(0.5)))), P, vis, sunShadow(P, n, vis.y), ao.mul(mix(0.72, 1, saturate(v))), float(0.8), wet));
      }).Else(() => {
        // ---- bare skin: pores, fine wrinkles, uneven colour ----
        // Birds: bare face with rows of soft beads (E.y 2, E.x = how strong), scutes on the feet (3), beak horn with growth lines and scuffs (2).
        const beaked = E.y.greaterThan(1.5).and(mt.lessThan(2.5)).toVar();
        If(beaked, () => {
          If(mt.equal(1), () => {
            const p0f = (p: any) => p.mul(vec3(0.05, 0.14, 0.05)).div(E.w), foot = E.y.greaterThan(2.5), k = select(foot, vec3(1, 1, 1), vec3(1, 1.35, 0.8)), f = (p: any) => cell3(p.mul(k).div(E.w)).x, e = E.w.mul(0.22), h = f(O).toVar(), hx = f(O.add(Ox.mul(e))), hd = f(O.add(Od.mul(e))), crease = smoothstep(0.075, 0.0, abs(n3(p0f(O)).w.sub(0.5))).mul(select(foot, float(0), E.x)), gr = smoothstep(0.35, 0.75, h).mul(E.x.max(select(foot, 1, 0))).add(crease.mul(0.55)).toVar(), st = select(foot, float(0.75), E.x).mul(near);
            n.assign(normalize(n.add(Sx.mul(hx.sub(h)).add(normalize(D.add(1e-5)).mul(hd.sub(h))).mul(st.mul(2.4))))); alb.mulAssign(mix(1, select(foot, 1.5, 0.62), gr)).mulAssign(n3(O.mul(1.3)).w.mul(0.4).add(0.8)); ao.mulAssign(mix(1, 0.75, gr)); rough.assign(select(foot, 0.55, 0.6)); wrap.assign(0.3); trans.assign(alb.mul(vec3(1, 0.5, 0.4)).mul(0.14));
          }).Else(() => {
            const lic = (p: any, fq: number, sl: number) => { let v: any = float(0); for (let i = -2; i <= 2; i++) v = v.add(n3(p.add(Od.mul(i * sl)).mul(fq)).y); return v.div(5); }, g1 = lic(O, 16, 0.0012).toVar(), gx = lic(O.add(Ox.mul(0.0007)), 16, 0.0012), dirt = n3(O.mul(3.1)).w.mul(0.6).add(n3(O.mul(9)).w.mul(0.4)).toVar(), scuff = smoothstep(0.54, 0.66, lic(O.add(0.031), 9, 0.003)).mul(smoothstep(0.4, 0.55, dirt)).mul(E.x), stain = smoothstep(0.5, 0.66, n3(O.mul(8).add(0.37)).w.mul(0.55).add(n3(O.mul(23)).w.mul(0.3)).add(g1.sub(0.5).mul(0.6)).add(0.1)).mul(E.x), pale = smoothstep(0.1, 0.3, alb.y).toVar();
            const fl = (p: any) => smoothstep(0.42, 0.58, n3(p.mul(11).add(0.6)).w.mul(0.7).add(n3(p.mul(31)).w.mul(0.3))), f1 = fl(O).toVar(), f2 = fl(O.add(Od.mul(0.0008))), f3 = fl(O.add(Ox.mul(0.0008)));
            n.assign(normalize(n.add(Sx.mul(gx.sub(g1).mul(1.1).add(f3.sub(f1).mul(-0.9)).mul(near).mul(E.x))).add(D.mul(f2.sub(f1).mul(-0.9).mul(near).mul(E.x))))); alb.mulAssign(mix(1, f1.mul(0.3).add(0.8), E.x)); /* worn layers of horn with thin edges */ alb.mulAssign(mix(1, dirt.mul(1.1).add(0.42), E.x)).mulAssign(g1.sub(0.5).mul(E.x).mul(1.1).add(1)); alb.assign(mix(alb, mix(alb.mul(0.6).add(vec3(0.17, 0.162, 0.15)), alb.mul(vec3(0.42, 0.3, 0.2)), pale), mix(scuff.mul(0.5), stain.mul(0.62), pale))); rough.assign(mix(0.42, 0.62, scuff.max(stain).add(dirt.mul(0.3)))); coat.assign(0.07);
          });
        });
        If(mt.equal(1).and(beaked.not()), () => {
          const ds = E.w, big = A0.w.greaterThan(2), f = float(3.2).div(ds), h = bump((p: any) => n3(p.mul(f)).w.mul(1).add(abs(n3(p.mul(f.mul(1.7)).add(0.37)).x.sub(0.5)).mul(0.9)).add(n3(p.mul(f.mul(4.5))).y.mul(0.16)), 0.0009, near.mul(0.9)); alb.mulAssign(h.mul(0.55).add(0.62)).mulAssign(n3(O.mul(0.9)).w.mul(0.5).add(0.75)); rough.assign(mix(0.62, 0.46, E.x)); wrap.assign(0.3); trans.assign(alb.mul(vec3(1, 0.4, 0.25)).mul(0.18));
          If(big, () => { // folds of thick skin run round the limbs and trunk; dry mud in the grooves
            const fold = (p: any) => { const w = n3(p.mul(0.11)).xzw.sub(0.5).mul(0.5), a = abs(n3(p.mul(vec3(0.09, 0.42, 0.13)).add(w.mul(0.12))).w.sub(0.5)), b = abs(n3(p.mul(vec3(0.34, 0.6, 0.34)).add(0.4)).w.sub(0.5)), c = abs(n3(p.mul(1.7)).w.sub(0.5)); return smoothstep(0, 0.07, a).mul(0.55).add(smoothstep(0, 0.1, b).mul(0.3)).add(smoothstep(0, 0.12, c).mul(0.15)); }, g = bump(fold, 0.004, float(1.1)); alb.mulAssign(g.mul(0.6).add(0.45)); rough.assign(0.8); trans.assign(0); });
        });
        // ---- scales ----
        If(mt.equal(5), () => {
          const snake = pat.greaterThan(5.5).and(pat.lessThan(7.5)); rough.assign(0.36); f0.assign(0.045);
          If(snake.and(q.z.lessThan(0.0)), () => {
            // Rows of overlapping scales round the body, wide plates below. Angle 0 = back.
            const ang = atan(O.x, O.y.sub(E.z)).toVar(), rows = E.x, pitch = E.w, bel = smoothstep(2.32, 2.36, abs(ang)).toVar(), b = O.z.negate().div(pitch).toVar(), a = ang.div(6.28318).mul(rows).toVar(), r0 = floor(b), sc = (r: any) => { const u = fract(a.add(mod(r, 2).mul(0.5))).sub(0.5), v = b.sub(r).div(1.9), w = v.lessThan(0.45).select(float(0.52), sqrt(max(0, float(1).sub(pow(v.sub(0.45).div(0.55), 2)))).mul(0.52)); return vec4(w.sub(abs(u)), v, u, h3(vec3(floor(a.add(mod(r, 2).mul(0.5))), r, 1))); };
            const s1 = sc(r0.sub(1)), s0 = sc(r0), S = select(s1.x.greaterThan(0), s1, s0).toVar(), bv = fract(b.mul(0.5)), plate = smoothstep(0, 0.05, bv).mul(smoothstep(1, 0.93, bv)), e = mix(smoothstep(0, 0.09, S.x).mul(smoothstep(1, 0.9, S.y)), plate, bel).toVar();
            snakeColour(alb, q, On, pat, A1.xyz, S, bel, ang, seed); alb.mulAssign(e.mul(0.78).add(0.22)).mulAssign(mix(S.w.mul(0.3).add(0.85), 1, bel)).mulAssign(mix(smoothstep(0, 0.5, S.y).mul(0.4).add(0.68), 1, bel)); const dT = normalize(D.add(vec3(1e-4))), dS = normalize(cross(n, dT)); n.assign(normalize(n.add(mix(dS.mul(S.z.mul(0.9)).sub(dT.mul(S.y.sub(0.55).mul(-0.5))), dT.mul(bv.sub(0.5).mul(0.5)), bel).mul(near)))); rough.assign(mix(0.5, mix(0.33, 0.3, bel), e)); coat.assign(e.mul(0.22)); ao.mulAssign(e.mul(0.5).add(0.5));
          }).Else(() => {
            If(snake, () => { // big symmetric shields on the head
              const c = select(pat.greaterThan(6.5), shields(O.div(E.w), On), cell3(O.mul(300))).toVar(), e = select(pat.greaterThan(6.5), smoothstep(0.004, 0.022, c.y), smoothstep(0.02, 0.2, c.y)); snakeHead(alb, q, On, pat, A1.xyz, seed); alb.mulAssign(e.mul(0.6).add(0.4)).mulAssign(c.z.mul(0.16).add(0.92)); rough.assign(0.34); ao.mulAssign(e.mul(0.4).add(0.6)); n.assign(normalize(n.add(vec3(c.z.sub(0.5)).mul(0.08))));
            }).Else(() => { // crocodile: big square plates above, small round beads on the flanks and legs
              If(pat.equal(5), () => { alb.assign(mix(alb, A1.xyz, smoothstep(0.46, 0.66, vnoise(q.mul(vec3(3.2, 4, 7)).add(seed))).mul(0.6).mul(smoothstep(-0.2, 0.3, On.y)))); }); const c = cell3(O.mul(A0.w).mul(mix(1.7, 0.75, smoothstep(0.3, 0.8, abs(On.y))))), e = smoothstep(0.02, 0.2, c.y), dome = saturate(c.x.oneMinus()); alb.mulAssign(e.mul(0.62).add(0.38)).mulAssign(c.z.mul(0.3).add(0.85)); const h = bump((p: any) => n3(p.mul(2.2)).w.add(n3(p.mul(7)).y.mul(0.2)), 0.0012, near.mul(0.7)); alb.mulAssign(h.mul(0.5).add(0.72)); n.assign(normalize(n.add(h33(vec3(c.z, 1, 2)).sub(0.5).mul(e.oneMinus().mul(0.5).add(0.1))))); ao.mulAssign(e.mul(0.45).add(0.55)); rough.assign(mix(0.7, 0.5, dome)); });
          });
        });
        If(mt.equal(2).and(beaked.not()), () => { const h = bump((p: any) => n3(p.mul(vec3(3, 0.7, 3))).w.add(n3(p.mul(vec3(9, 1.2, 9))).y.mul(0.2)), 0.001, near.mul(0.5)); rough.assign(0.4); alb.mulAssign(h.mul(0.5).add(0.72)); });
        If(mt.equal(4), () => { rough.assign(0.22); wrap.assign(0.4); trans.assign(alb.mul(0.4)); coat.assign(0.6); alb.mulAssign(n3(O.mul(2.5)).w.mul(0.5).add(0.75)); });
        // ---- wet skin: noses and frogs. Light goes in and comes out softened. ----
        If(mt.equal(6), () => {
          const fr = pat.greaterThan(7.5).and(pat.lessThan(11.5)); frogColour(alb, q, On, pat, A1.xyz, seed, E.x); const g = float(5.5).div(E.w); bump((p: any) => { const c = n3(p.mul(g)); return c.w.mul(1.3).add(n3(p.mul(g.mul(2.6))).w.mul(0.5)); }, 0.0003, select(fr, float(1.5), float(0.55)).mul(near)); alb.mulAssign(n3(O.mul(g.mul(0.35))).w.mul(0.7).add(0.66)).mulAssign(n3(O.mul(g)).w.mul(0.5).add(0.76)); rough.assign(0.5); coat.assign(select(fr, 0.16, 0.3)); wrap.assign(0.42); trans.assign(alb.mul(0.5)); f0.assign(0.045);
        });
        // ---- feather blades: wings, tail, crest ----
        If(mt.equal(7).and(E.w.greaterThan(1.5)), () => { // flight feathers and coverts: E = along, across, length in metres
          const t = E.x, s = E.y, as = abs(s), c = t.mul(E.z).sub(as.mul(E.z).mul(0.09)).div(0.00085), fine = saturate(float(1.1).sub(fwidth(c).mul(1.3))), barb = sin(c.mul(6.283)).mul(0.5).add(0.5), tuft = n3(vec3(c.mul(0.012), s.mul(0.03), E.z.mul(9))).w, shaft = smoothstep(0.06, 0.02, as.sub(t.oneMinus().mul(0.03))), rimA = smoothstep(0.86, 1, as), notch = smoothstep(0.66, 0.74, n3(vec3(c.mul(0.05), sign(s).mul(0.3), E.z.mul(31))).y).mul(smoothstep(0.35, 0.9, as));
          const fc = cross(dFdx(P), dFdy(P)); alb.assign(mix(A1.xyz, alb, select(dot(fc, n0).mul(dot(fc, V)).greaterThan(0), float(1), X.x.oneMinus()))); // lower side = pattern colour; front_facing would be one input too many
          alb.mulAssign(mix(1, mix(0.8, 1.14, barb), fine)).mulAssign(tuft.mul(0.5).add(0.74)).mulAssign(mix(1, 0.72, rimA)).mulAssign(mix(1, 0.78, notch)).mulAssign(smoothstep(-0.05, 0.6, t).mul(0.42).add(0.58)).mulAssign(s.mul(0.16).add(1)); alb.assign(mix(alb, alb.mul(0.45).add(0.008), shaft.mul(smoothstep(0.05, 0.16, E.z).mul(0.65).add(0.12))));
          n.assign(normalize(n.add(Sx.mul(s.mul(0.4))).add(D.mul(barb.sub(0.5).mul(0.3).mul(fine))).add(Sx.mul(shaft.mul(sign(s)).mul(0.25))))); rough.assign(0.66); trans.assign(alb.mul(0.85)); f0.assign(0.03);
        });
        If(mt.equal(7).and(E.w.lessThan(1.5)), () => {
          const t = E.x, s = E.y, as = abs(s), ph = t.div(max(E.z, 0.02)).mul(24), barb = sin(ph.sub(as.mul(9))).mul(0.5).add(0.5), fineB = n3(vec3(ph.mul(0.11).sub(as.mul(0.06)), s.mul(0.02), 0.3)).y, shaft = smoothstep(0.075, 0.03, as); alb.mulAssign(mix(0.86, 1.06, barb.mul(near)).mul(fineB.mul(0.2).add(0.9))).mulAssign(mix(0.7, 1.05, smoothstep(1, 0.72, as))); alb.assign(mix(alb, alb.mul(0.4).add(0.012), shaft.mul(0.75))); n.assign(normalize(n.add(D.mul(barb.sub(0.5).mul(0.2).mul(near))))); rough.assign(0.45); trans.assign(alb.mul(0.55));
        });
        If(mt.equal(3), () => { out.assign(eye(P, n0, V, normalize(D), C, mFlat.sub(3).mul(2.5), X, vis)); }).Else(() => {
          alb.assign(mix(alb, vec3(0.16, 0.012, 0.008), bl.mul(0.75))); alb.mulAssign(LIGHT); trans.mulAssign(LIGHT); alb.mulAssign(mix(1, 0.62, wet)); rough.assign(mix(rough, 0.28, wet.mul(0.7))); out.assign(shade({ alb, n, p: P, rough, ao, vis, trans, wrap, f0 }));
          // A thin film of water or slime on top.
          const cc = max(coat, wet.mul(0.5)), Hh = normalize(V.add(U.sunDir)), fr = pow(saturate(dot(n, V)).oneMinus(), 5).mul(0.9).add(0.04), R = reflect(V.negate(), n); out.rgb.addAssign(U.sunCol.mul(pow(saturate(dot(n, Hh)), 380).mul(5).add(pow(saturate(dot(n, Hh)), 60).mul(0.3))).mul(fr).mul(cc).mul(sunShadow(P, n0, vis.y))); out.rgb.addAssign(skyColor(vec3(R.x, max(R.y, 0.05), R.z)).mul(smoothstep(0.1, 0.7, R.y)).mul(fr).mul(cc).mul(vis.x).mul(ao));
        });
      });
      return [out, vec4(motion(now, was), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    return m;
  }
}
const bits = (u: any) => bitcast(u, 'float');
/** Hair and feathers in light: soft across the body, two highlights along the strand, a glow when the sun is behind. */
const hairLight = Fn(([alb, n, T, p, vis, sh, ao, k, wet]: any) => {
  const V = normalize(U.cam.sub(p)), L = U.sunDir, nl = dot(n, L), tl = dot(T, L), tv = dot(T, V), sL = sqrt(max(0, tl.mul(tl).oneMinus())), sV = sqrt(max(0, tv.mul(tv).oneMinus())), gate = saturate(nl.add(0.28).div(1.28)), diff = gate.mul(mix(1, sL, k.mul(0.45)));
  const lobe = (shift: any, e: any) => { const c = tl.add(shift).mul(tv.negate()).add(sL.mul(sV)); return pow(saturate(c), e); }, s1 = lobe(float(0.06), mix(34, 90, wet)).mul(mix(0.05, 0.22, wet)), s2 = lobe(float(-0.12), 11).mul(0.2), back = pow(saturate(dot(V.negate(), L)), 4).mul(pow(saturate(dot(n, V)).oneMinus(), 2)).mul(1.4);
  const sun = U.sunCol.mul(sh), direct = sun.mul(alb.mul(diff.add(back)).add(vec3(s1).add(alb.mul(s2).mul(1.6)).mul(k).mul(saturate(nl.add(0.35)))));
  const up = n.y.mul(0.5).add(0.5), amb0 = mix(U.ambBot, U.ambTop, up).mul(vis.x).add(U.sunCol.mul(vec3(0.02, 0.03, 0.008)).mul(vis.x.add(0.25))), rim = pow(saturate(dot(n, V)).oneMinus(), 3).mul(0.35).mul(up), amb = amb0.mul(alb.mul(rim.add(1)).add(rim.mul(0.03))).mul(ao), c = direct.mul(ao.mul(0.4).add(0.6)).add(amb).add(U.flash.mul(alb).mul(up.mul(vis.x))), lum = vec3(0.3, 0.6, 0.1);
  return vec4(c, saturate(dot(amb, lum).div(max(dot(c, lum), 1e-5))));
});
/** Wet eyeball: the iris lies behind a clear dome, the lid throws a shadow, the surface mirrors sky and trees. slit 0 = round pupil. */
const eye = Fn(([p, n, V, ax, iris, slit, X, vis]: any) => {
  const up = normalize(vec3(0, 1, 0).sub(ax.mul(ax.y))), rt = cross(up, ax), In = refract(V.negate(), n, 0.75), t = max(0, dot(n, ax).sub(0.62)).div(max(0.25, dot(In, ax).negate())), h = n.add(In.mul(t)), u = dot(h, rt), v = dot(h, up), r = sqrt(u.mul(u).add(v.mul(v))).toVar(), th = atan(v, u), R1 = X.z, r1 = r.div(R1).toVar();
  const fib = n3(vec3(th.mul(0.35), r1.mul(0.035), 0.2)).w.mul(0.6).add(n3(vec3(cos(th).mul(0.5), sin(th).mul(0.5), r1.mul(0.02))).y.mul(0.5)), col = iris.mul(fib.mul(0.9).add(0.42)).mul(mix(1.25, 0.8, smoothstep(0.35, 0.8, r1))).mul(smoothstep(1.02, 0.8, r1).mul(0.88).add(0.12));
  const pw = mix(0.36, 0.13, slit), ph = mix(0.36, 0.86, slit), pe = sqrt(u.mul(u).div(pw.mul(pw)).add(v.mul(v).div(ph.mul(ph)))).div(R1), alb = mix(mix(vec3(0.16, 0.115, 0.09).mul(n3(n.mul(0.4)).w.mul(0.5).add(0.6)), col, smoothstep(1.06, 0.97, r1)), vec3(0.002), smoothstep(1.06, 0.94, pe)).toVar();
  const lid = smoothstep(0.75, 0.1, dot(n, up)).mul(0.75).add(0.25).mul(smoothstep(-0.95, -0.35, dot(n, up)).mul(0.5).add(0.5)), sh = sunShadow(p, n, vis.y), L = U.sunDir, nl = saturate(dot(n, L).mul(0.75).add(0.25)), amb = mix(U.ambBot, U.ambTop, n.y.mul(0.5).add(0.5)).mul(vis.x.mul(0.9).add(0.1));
  const c = alb.mul(U.sunCol.mul(sh).mul(nl).add(amb)).mul(lid).toVar(), R = reflect(V.negate(), n), f = pow(saturate(dot(n, V)).oneMinus(), 5).mul(0.7).add(0.035), tree = n3(vec3(R.x, R.z, 0.1).div(max(R.y.add(0.6), 0.2)).mul(0.12)).w, sky = smoothstep(tree.mul(0.55), tree.mul(0.55).add(0.12), R.y);
  c.addAssign(mix(amb.mul(0.25), skyColor(vec3(R.x, max(R.y, 0.05), R.z)).mul(vis.x.mul(0.8).add(0.2)).mul(1.5), sky).mul(f).mul(lid)); c.addAssign(U.sunCol.mul(pow(saturate(dot(R, L)), 900).mul(2.2)).mul(sh.mul(0.85).add(0.1)));
  return vec4(c, 0.4);
});
