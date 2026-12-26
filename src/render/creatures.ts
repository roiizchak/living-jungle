import * as THREE from 'three/webgpu';
import { BV, type BodyMesh } from '../bodies/sdf';
import { U, canopyAt, ign, motion, mrt, noiseTex, shade } from './core';
import { Discard, If, atan, attribute, cos, dot, float, floor, fract, instanceIndex, int, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, storage, texture, varying, vec2, vec3, vec4, Fn, sign, abs } from './tsl';

const MAXA = 220, MAXBONES = 220 * 46, MAXL = 4096, MAXD = 420;
export interface Look { pattern: number; dark: number[]; seed: number; scale: number; wet: number; blood: number; furK: number; tint: number }

/** Hash of a 3D cell, 0..1. */
const h3 = (p: any) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const h33 = (p: any) => fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))).mul(43758.5453));
const vnoise = Fn(([p]: any) => { const i = floor(p), f = fract(p), u = f.mul(f).mul(float(3).sub(f.mul(2))); const c = (x: number, y: number, z: number) => h3(i.add(vec3(x, y, z))); return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u.x), mix(c(0, 1, 0), c(1, 1, 0), u.x), u.y), mix(mix(c(0, 0, 1), c(1, 0, 1), u.x), mix(c(0, 1, 1), c(1, 1, 1), u.x), u.y), u.z); }, { p: 'vec3', return: 'float' } as any);
/** Nearest cell point in 3D: x = distance, y = gap to the second, z = cell id. */
const cell3 = Fn(([p]: any) => {
  const i = floor(p), f = fract(p), a = float(9).toVar(), b = float(9).toVar(), id = float(0).toVar();
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const o = vec3(x, y, z), r = o.add(h33(i.add(o)).mul(0.86).add(0.07)).sub(f), d = dot(r, r).toVar(), n = d.lessThan(a); b.assign(select(n, a, min(b, d))); id.assign(select(n, h3(i.add(o).add(3.3)), id)); a.assign(min(a, d)); }
  return vec3(sqrt(a), sqrt(b).sub(sqrt(a)), id);
}, { p: 'vec3', return: 'vec3' } as any);

/** All animals: one material, bones in a storage buffer, fur as instanced shells. */
export class CreatureGfx {
  private bones = new THREE.StorageBufferAttribute(new Float32Array(MAXBONES * 24), 4); private anim = new THREE.StorageBufferAttribute(new Float32Array(MAXA * 12), 4);
  private list = new THREE.StorageBufferAttribute(new Uint32Array(MAXL), 1); private args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(MAXD * 5), 5);
  private sB = storage(this.bones, 'vec4', MAXBONES * 6).toReadOnly(); private sA = storage(this.anim, 'vec4', MAXA * 3).toReadOnly(); private sL = storage(this.list, 'uint', MAXL).toReadOnly();
  private meshes = new Map<string, { slot: number; m: BodyMesh; q: number[][] }>(); private nSlots = 0; private nA = 0; private nB = 0;
  private prev = new Map<number, { d: Float32Array; f: number }>(); private frame = 0; private shift: [number, number] = [0, 0];
  readonly group = new THREE.Group(); readonly shadow = [new THREE.Group(), new THREE.Group()];
  private mat = this.material(); private smat = [0, 1].map((i) => this.shadowMat(i));
  warm = false;
  has(k: string) { return this.meshes.has(k); }
  get(k: string) { return this.meshes.get(k)?.m; }
  add(key: string, m: BodyMesh) {
    if (this.meshes.has(key)) return;
    const slot = this.nSlots; this.nSlots += 4; const g = () => { const g0 = new THREE.BufferGeometry(); return g0; };
    const ib = new THREE.InterleavedBuffer(m.data, BV), at = (g0: THREE.BufferGeometry) => { [['position', 3, 0], ['nrm', 3, 3], ['col', 3, 6], ['misc', 3, 9], ['fdir', 3, 12]].forEach(([n, c, o]: any) => g0.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, c, o))); g0.setAttribute('bi', bi); g0.setAttribute('bw', bw); g0.setIndex(ix); };
    const bi = new THREE.BufferAttribute(m.bones, 4), bw = new THREE.BufferAttribute(m.weights, 4, true), ix = new THREE.BufferAttribute(m.index, 1), A = this.args.array as Uint32Array;
    const mk = (s: number, count: number, mt: THREE.Material, grp: THREE.Object3D) => { const g0 = g(); at(g0); (g0 as any).setIndirect(this.args, s * 20); A[s * 5] = count; const o = new THREE.Mesh(g0, mt); o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; grp.add(o); return o; };
    const o = [mk(slot, m.index.length, this.mat, this.group), mk(slot + 1, m.furIndex, this.mat, this.group), mk(slot + 2, m.index.length, this.smat[0], this.shadow[0]), mk(slot + 3, m.index.length, this.smat[1], this.shadow[1])];
    (this as any)['o' + slot] = o; this.meshes.set(key, { slot, m, q: [[], [], [], []] });
  }
  begin(sx = 0, sz = 0) { this.nA = this.nB = 0; this.frame++; this.shift = [sx, sz]; for (const m of this.meshes.values()) for (const q of m.q) q.length = 0; }
  /** Queue one animal. bones = Rig.finish output relative to the render origin. */
  draw(key: string, id: number, bones: Float32Array, L: Look, shells: number, shadow: number) {
    const e = this.meshes.get(key), n = bones.length / 12; if (!e || this.nA >= MAXA || this.nB + n > MAXBONES) return;
    const B = this.bones.array as Float32Array, a = this.nA++, b = this.nB; this.nB += n; let p = this.prev.get(id);
    if (!p || p.d.length !== bones.length || p.f !== this.frame - 1) { p = { d: bones.slice(), f: 0 }; this.prev.set(id, p); } else if (this.shift[0] || this.shift[1]) for (let i = 0; i < n; i++) { p.d[i * 12 + 3] -= this.shift[0]; p.d[i * 12 + 11] -= this.shift[1]; }
    B.set(bones, b * 24); B.set(p.d, b * 24 + n * 12); p.d.set(bones); p.f = this.frame;
    (this.anim.array as Float32Array).set([b * 6, L.seed, L.pattern, L.furK, L.dark[0], L.dark[1], L.dark[2], L.scale, L.wet, L.blood, n * 3, L.tint], a * 12);
    e.q[0].push(a); for (let s = 1; s <= shells; s++) e.q[1].push(a | (s << 12) | (shells << 20)); if (shadow > 0) e.q[2].push(a); if (shadow > 1) e.q[3].push(a);
  }
  end() {
    const L = this.list.array as Uint32Array, A = this.args.array as Uint32Array; let o = 0;
    for (const e of this.meshes.values()) { const ob = (this as any)['o' + e.slot] as THREE.Mesh[]; e.q.forEach((q, i) => { const n = Math.min(q.length, MAXL - o); A[(e.slot + i) * 5 + 1] = n; A[(e.slot + i) * 5 + 4] = o; for (let k = 0; k < n; k++) L[o++] = q[k]; ob[i].visible = n > 0 || this.warm; }); }
    if (this.nA) { this.bones.clearUpdateRanges(); this.bones.addUpdateRange(0, this.nB * 24); this.anim.clearUpdateRanges(); this.anim.addUpdateRange(0, this.nA * 12); this.list.clearUpdateRanges(); this.list.addUpdateRange(0, Math.max(1, o)); this.bones.needsUpdate = this.anim.needsUpdate = this.list.needsUpdate = true; } this.args.clearUpdateRanges(); this.args.addUpdateRange(0, this.nSlots * 5); this.args.needsUpdate = true;
    if (this.frame % 600 === 0) for (const [k, p] of this.prev) if (p.f < this.frame - 60) this.prev.delete(k);
  }
  private skin(prev: boolean) {
    const e = this.sL.element(instanceIndex).toVar(), a = e.bitAnd(4095).toVar(), st = float(e.shiftRight(12).bitAnd(255)).div(max(float(e.shiftRight(20)), 1)).toVar();
    const A0 = this.sA.element(a.mul(3)).toVar(), A1 = this.sA.element(a.mul(3).add(1)).toVar(), A2 = this.sA.element(a.mul(3).add(2)).toVar(), bi = attribute('bi', 'uvec4'), bw = attribute('bw', 'vec4'), base = A0.x.add(0.5).toUint();
    const row = (off: any, r: number) => { const f = (c: string) => this.sB.element(base.add(off).add((bi as any)[c].mul(3)).add(r)); return f('x').mul(bw.x).add(f('y').mul(bw.y)).add(f('z').mul(bw.z)).add(f('w').mul(bw.w)).toVar(); };
    const p0 = attribute('position', 'vec3'), n = attribute('nrm', 'vec3'), misc = attribute('misc', 'vec3'), fd = attribute('fdir', 'vec3'), isFur = misc.y.lessThan(0.5), len = select(isFur, misc.x, 0).mul(A0.w);
    // Hairs leave the skin upright and lie down along the coat.
    const p = p0.add(normalize(n.mul(float(1.05).sub(st.mul(0.55))).add(fd.mul(st.mul(0.95).add(0.12)))).mul(len.mul(st)));
    const M = [0, 1, 2].map((r) => row(0, r)), h = vec4(p, 1), pos = vec3(dot(M[0], h), dot(M[1], h), dot(M[2], h)), rot = (q: any) => vec3(dot(M[0].xyz, q), dot(M[1].xyz, q), dot(M[2].xyz, q));
    let was: any = pos; if (prev) { const o = A2.z.add(0.5).toUint(), Q = [0, 1, 2].map((r) => row(o, r)); was = vec3(dot(Q[0], h), dot(Q[1], h), dot(Q[2], h)); }
    return { pos, was, n: normalize(rot(n)), dir: rot(fd), p0, n0: n, misc, st, A0, A1, A2 };
  }
  private shadowMat(i: number) { const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'creatureShadow'; m.vertexNode = U.sh[i].mul(vec4(this.skin(false).pos, 1)); m.fragmentNode = vec4(0); return m; }
  private material() {
    const m = new THREE.NodeMaterial(); m.name = 'creature'; m.side = THREE.DoubleSide; const s = this.skin(true); m.vertexNode = U.jvp.mul(vec4(s.pos, 1));
    const P = varying(s.pos), N = varying(s.n), D = varying(s.dir), O = varying(s.p0), On = varying(s.n0), C = varying(attribute('col', 'vec3')), X = varying(s.misc), st = varying(s.st), A0 = varying(s.A0), A1 = varying(s.A1), A2 = varying(s.A2), mFlat = varying(attribute('misc', 'vec3').y).setInterpolation(THREE.InterpolationSamplingType.FLAT, THREE.InterpolationSamplingMode.EITHER), now = varying(U.vp.mul(vec4(s.pos, 1))), was = varying(U.pvp.mul(vec4(s.was, 1))), vis = varying(canopyAt(s.pos.add(vec3(0, 0.3, 0))));
    m.fragmentNode = mrt(() => {
      const mt = floor(mFlat.add(0.5)), fur = mt.lessThan(0.5), toCam = U.cam.sub(P), dist = toCam.length(), V = toCam.div(dist), n0 = normalize(N), n = select(dot(n0, V).lessThan(-0.15), n0.negate(), n0).toVar();
      const q = O.div(A1.w).toVar(), pat = int(A0.z.add(0.5)), alb = C.toVar(), rough = float(0.62).toVar(), ao = X.z.toVar(), trans = vec3(0).toVar(), f0 = float(0.04).toVar();
      // ---- hair strands ----
      If(st.greaterThan(0.001), () => {
        Discard(fur.not().or(X.x.lessThan(0.0008)));
        const den = mix(620, 300, smoothstep(2, 9, dist)), c = O.mul(den), id = floor(c), r = h3(id), f = fract(c).sub(0.5), w = r.mul(0.75).add(0.35), thin = float(1).sub(st.div(w));
        const near = smoothstep(3.2, 1.1, dist), core = dot(f, f).mul(near).lessThan(thin.mul(0.62));
        Discard(thin.lessThan(0).or(core.not()).or(ign(screenCoordinate.xy.add(st.mul(97))).greaterThan(mix(0.72, 1.05, near).mul(saturate(thin.mul(1.9).add(0.1))))));
      });
      // ---- coat patterns, in the animal's own rest pose ----
      const seed = A0.y.mul(31.7), wob = vec3(vnoise(q.mul(9).add(seed)), vnoise(q.mul(9).add(seed.add(7))), vnoise(q.mul(9).add(20))).sub(0.5), dk = float(0).toVar(), warm = float(0).toVar();
      If(fur, () => {
        If(pat.equal(1).or(pat.equal(2)), () => {
          // Rosettes on the trunk, solid spots on head, legs and belly.
          const jag = pat.equal(1), trunk = smoothstep(0.42, 0.52, q.y).mul(smoothstep(0.52, 0.4, q.z.add(q.y.sub(0.72).mul(0.6)))).mul(smoothstep(-0.62, -0.42, q.z)), sc = select(jag, float(11.5), float(17));
          const c1 = cell3(q.mul(vec3(1, 1.08, 0.9)).mul(sc).add(wob.mul(0.75)).add(seed)), ringD = c1.x, br = vnoise(q.mul(sc.mul(2.3)).add(seed)), ring = smoothstep(0.22, 0.28, ringD).mul(smoothstep(0.52, 0.45, ringD)).mul(smoothstep(0.3, 0.4, br)), dotc = select(jag, smoothstep(0.1, 0.06, ringD.sub(c1.z.mul(0.03))).mul(step2(c1.z, 0.35)), 0), rim = smoothstep(0.06, 0.13, c1.y);
          const c2 = cell3(q.mul(select(jag, float(19), float(24))).add(wob.mul(0.6)).add(seed)), spot = smoothstep(0.37, 0.3, c2.x.add(c2.z.mul(0.09)));
          const spine = smoothstep(0.03, 0.012, abs(q.x)).mul(smoothstep(0.62, 0.66, q.y)).mul(smoothstep(0.4, 0.62, vnoise(q.mul(vec3(1, 1, 17)))));
          dk.assign(max(mix(spot, max(ring.mul(rim), dotc), trunk), spine.mul(trunk))); warm.assign(smoothstep(0.4, 0.3, ringD).mul(trunk).mul(0.55));
        });
        If(pat.equal(3), () => { // tiger stripes: warped bands across the body, forked
          const w1 = vnoise(q.mul(vec3(7, 3.2, 4)).add(seed)).sub(0.5), w2 = vnoise(q.mul(vec3(3, 9, 9)).add(seed)).sub(0.5), a = q.z.mul(9.5).add(w1.mul(2.6)).add(w2.mul(0.55)).add(abs(q.x).mul(3)).add(sign(q.x).mul(0.27)), tri = abs(fract(a).sub(0.5)).mul(2), th = mix(0.2, 0.36, vnoise(q.mul(5).add(seed.add(3)))).mul(smoothstep(0.2, 0.55, q.y).mul(0.5).add(0.5));
          const legs = abs(fract(q.y.mul(13).add(w1.mul(1.5)).add(q.z.mul(3))).sub(0.5)).mul(2), low = smoothstep(0.5, 0.36, q.y), br = smoothstep(0.16, 0.3, vnoise(q.mul(vec3(4, 6, 12)).add(seed)));
          dk.assign(smoothstep(th.add(0.05), th.sub(0.05), mix(tri, legs.add(0.1), low)).mul(mix(br, br.mul(0.75), low)));
        });
        If(pat.equal(4), () => { const s1 = abs(fract(q.y.mul(11).add(vnoise(q.mul(3)).mul(0.3))).sub(0.5)).mul(2), brk = smoothstep(0.45, 0.6, vnoise(q.mul(vec3(1, 13, 22)).add(seed))); dk.assign(smoothstep(0.42, 0.25, s1).mul(brk).mul(smoothstep(0.3, 0.42, q.y))); });
        // Tufts and strands along the coat, darker above than below, so no coat is flat.
        const tuft = vnoise(O.mul(vec3(36, 36, 10)).add(seed)), strand = vnoise(O.mul(vec3(170, 150, 26))); alb.mulAssign(mix(0.62, 1.26, tuft.mul(0.45).add(strand.mul(0.55)))); alb.mulAssign(mix(1.1, 0.9, saturate(On.y.mul(0.5).add(0.5))));
        alb.mulAssign(mix(0.82, 1.18, vnoise(O.mul(vec3(60, 60, 26))).mul(0.6).add(vnoise(O.mul(9).add(seed)).mul(0.4))).mul(A2.w));
        alb.assign(mix(alb, alb.mul(vec3(0.8, 0.62, 0.5)), warm)); alb.assign(mix(alb, select(pat.equal(4), A1.xyz.mul(1), A1.xyz), dk.mul(select(pat.equal(4), 0.9, 0.94))));
        const depth = mix(0.72, 1.08, st); alb.mulAssign(select(A0.w.mul(X.x).greaterThan(0.001), depth, 1)); ao.mulAssign(mix(0.8, 1, st)); trans.assign(alb.mul(st.mul(0.35)));
        rough.assign(0.7); n.assign(normalize(n.add(D.mul(strand.sub(0.4).mul(1.1).add(tuft.sub(0.5).mul(0.7)))).add(h33(floor(O.mul(260))).sub(0.5).mul(0.55))));
      });
      // ---- bare skin, scales, horn, nose ----
      If(mt.equal(1).or(mt.equal(5)), () => {
        If(pat.equal(5), () => { alb.assign(mix(alb, A1.xyz, smoothstep(0.5, 0.68, vnoise(q.mul(vec3(3.2, 4, 5)).add(seed))).mul(0.6).mul(smoothstep(-0.2, 0.3, On.y)))); });
        If(pat.equal(6), () => { // gaboon viper: pale hourglasses on the spine, dark triangles on the flanks
          const z = q.z.mul(11.5), a = abs(q.x).mul(19), c1 = abs(fract(z).sub(0.5)).mul(2), top = smoothstep(0.62, 0.55, a.add(c1.oneMinus().mul(0.28))).mul(smoothstep(0.12, 0.2, c1)), tri = smoothstep(0.08, 0, a.sub(0.62).abs().add(c1.sub(0.5).mul(0.5)).sub(0.3)), body = smoothstep(-0.02, -0.08, q.z).mul(smoothstep(-0.5, 0, On.y));
          alb.assign(mix(alb, A1.xyz.mul(1.25), tri.mul(body))); alb.assign(mix(alb, vec3(0.5, 0.38, 0.24), top.mul(body))); alb.assign(mix(alb, vec3(0.25, 0.12, 0.09), smoothstep(0.16, 0.1, c1).mul(smoothstep(0.62, 0.5, a)).mul(body))); alb.assign(mix(alb, vec3(0.055, 0.035, 0.025), smoothstep(0.012, 0.004, abs(q.x)).mul(smoothstep(0.0, 0.02, q.z)).mul(0.8)));
        });
        If(pat.equal(7), () => { const b = abs(fract(q.z.mul(5.2).add(abs(q.x).mul(4)).add(0.3)).sub(0.5)).mul(2); alb.assign(mix(alb, A1.xyz, smoothstep(0.24, 0.12, b).mul(0.62).mul(smoothstep(0.02, -0.12, q.z)))); });
        const big = A0.w.greaterThan(2), c = cell3(O.mul(select(big, A0.w, float(430)))), crease = smoothstep(0.0, 0.16, c.y), wr = vnoise(O.mul(vec3(38, 120, 38)));
        alb.mulAssign(mix(select(big, 0.55, 0.9), 1.05, crease).mul(mix(0.85, 1.1, wr))); const fold = (v: any) => smoothstep(0.0, 0.1, abs(vnoise(O.mul(v)).sub(0.5))); alb.mulAssign(select(big.and(pat.equal(0)), mix(0.5, 1.06, fold(vec3(7, 26, 7)).mul(0.6).add(fold(vec3(24, 62, 24)).mul(0.4))), 1)); rough.assign(select(mt.equal(5), 0.42, 0.66)); n.assign(normalize(n.add(h33(floor(O.mul(140))).sub(0.5).mul(0.22)).add(D.mul(crease.oneMinus().mul(0.4)))));
      });
      If(mt.equal(2), () => { rough.assign(0.38); alb.mulAssign(mix(0.8, 1.05, vnoise(O.mul(vec3(90, 20, 90))))); });
      If(mt.equal(6), () => { rough.assign(0.24); const fs = cell3(q.mul(105).add(seed)); If(pat.equal(8), () => { alb.assign(mix(alb, A1.xyz, smoothstep(0.42, 0.34, fs.x.add(fs.z.mul(0.18))).mul(smoothstep(-0.3, 0.2, On.y)))); }); If(pat.equal(9), () => { alb.assign(mix(alb, A1.xyz, smoothstep(0.5, 0.56, vnoise(q.mul(vec3(85, 60, 48)).add(seed))))); }); If(pat.equal(10), () => { alb.assign(mix(alb, A1.xyz, smoothstep(0.52, 0.66, vnoise(q.mul(75).add(seed))).mul(0.75))); }); alb.mulAssign(mix(0.88, 1.06, smoothstep(0, 0.2, cell3(O.mul(950)).y))); });
      If(mt.equal(4), () => { rough.assign(0.3); });
      If(mt.equal(7), () => { rough.assign(0.6); // overlapping feathers with a dark gap below each edge, and fine barbs
        const fe = cell3(O.mul(vec3(118, 92, 66))), gapF = smoothstep(0, 0.4, fe.y), barb = vnoise(O.mul(vec3(520, 420, 70))); alb.mulAssign(mix(0.76, 1.05, gapF).mul(mix(0.88, 1.1, fe.z)).mul(mix(0.78, 1.14, barb))); n.assign(normalize(n.add(D.mul(gapF.oneMinus().mul(0.5))).add(vec3(fe.z.sub(0.5), fe.x.sub(0.4), fe.y.sub(0.3)).mul(0.35)))); trans.assign(alb.mul(0.4)); });
      // ---- eyes ----
      If(mt.equal(3), () => {
        const ph = X.x, th = X.z.mul(6.28318), k = mFlat.sub(3).mul(2.5), pr = float(0.26), c = cos(th), sN = sin(th), ex = c.mul(ph).div(mix(1, 0.2, k)), ey = sN.mul(ph).div(mix(1, 1.6, k)), sl = sqrt(ex.mul(ex).add(ey.mul(ey)));
        const iris = smoothstep(0.86, 0.8, ph), pupil = smoothstep(pr.add(0.03), pr.sub(0.03), sl), rays = vnoise(vec3(th.mul(9), ph.mul(3), 1)).mul(0.5).add(0.7), ringk = smoothstep(0.84, 0.66, ph);
        alb.assign(mix(vec3(0.1, 0.07, 0.055), C.mul(rays).mul(mix(0.35, 1, ringk)), iris)); alb.assign(mix(alb, vec3(0.003), pupil)); rough.assign(0.07); ao.assign(0.85); n.assign(n0); f0.assign(0.05);
        // A lit eye always shows the sky: a small steady glint keeps it alive.
        alb.addAssign(pow(saturate(dot(n0, normalize(V.add(vec3(0.25, 0.75, 0.1))))), 90).mul(0.5).mul(U.ambTop).mul(vis.x.add(0.25)));
      });
      const bl = A2.y.mul(smoothstep(0.45, 0.75, vnoise(O.mul(17).add(4)))).mul(smoothstep(0.2, 0.6, vnoise(O.mul(5)))); alb.assign(mix(alb, vec3(0.16, 0.012, 0.008), bl.mul(0.75)));
      const wet = max(A2.x, U.wet.mul(vis.x).mul(0.7)); alb.mulAssign(mix(1, 0.62, wet)); rough.assign(mix(rough, 0.3, wet.mul(0.7)));
      const col = shade({ alb, n, p: P, rough, ao, vis, trans, wrap: float(0.18), f0 }).toVar();
      // Soft light along the hair at the rim.
      col.rgb.addAssign(alb.mul(U.sunCol).mul(pow(float(1).sub(saturate(dot(n, V))), 3).mul(select(fur, 0.12, 0)).mul(vis.y).mul(saturate(dot(n, U.sunDir).add(0.4)))));
      return [col, vec4(motion(now, was), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    return m;
  }
}
const step2 = (a: any, b: number) => smoothstep(b - 0.02, b + 0.02, a);
void [On0, atan, texture, noiseTex, vec2]; function On0() {}
