import * as THREE from 'three/webgpu';
import { CHUNK } from '../sim/world';
import { MAT, type Painted } from '../workers/paint';
import { FAR_A, FAR_R } from '../workers/chunk';
import { Q } from './quality';
import { CANOPY_N, U, bumpNormal, canopyAt, canopyTex, ign, motion, mrt, noiseTex, shade, sprayAt, sunShadow, tornTex, waveTex } from './core';
import { Discard, Fn, If, Loop, bitcast, dFdx, dFdy, dot, float, fract, instanceIndex, int, max, min, mix, normalize, outputStruct, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, storage, texture, uint, unpackSnorm2x16, unpackUnorm4x8, varying, vec2, vec3, vec4, vertexIndex, attribute, uvec4, cos, exp } from './tsl';

export const SLOTS = 320;
const N = 65, VN = N * N;

export function arrayTexture(layers: Uint8Array[], srgb = false) {
  const n = layers[0].length, S = Math.sqrt(n / 4), d = new Uint8Array(n * layers.length);
  layers.forEach((l, i) => d.set(l, i * n));
  const t = new THREE.DataArrayTexture(d, S, S, layers.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Q.low ? 2 : 8; t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Terrain, water and the distant canopy. Every chunk is an instance of the same grid. */
export class GroundGfx {
  readonly data = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * VN * 4), 4);
  readonly flow = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * VN * 2), 2);
  /** Per slot: offset x, z from the render origin, appearance time, unused. */
  readonly slots = new THREE.StorageBufferAttribute(new Float32Array(SLOTS * 4), 4);
  readonly list = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * 4 * 5), 1);
  readonly args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(5 * 5 * 5), 5);
  readonly sData: any; readonly sSlots: any; readonly sList: any; readonly sFlow: any;
  readonly mat: THREE.DataArrayTexture; readonly matN: THREE.DataArrayTexture;
  readonly main: THREE.Mesh; readonly shadow: THREE.Mesh[] = []; readonly water: THREE.Mesh; readonly far: THREE.Mesh;
  private grids: { start: number; count: number }[] = [];
  private geo: THREE.BufferGeometry;
  private farAttr: THREE.BufferAttribute; private farOff = U_new();
  private farCenter = { x: 0, z: 0 };

  constructor(mats: Painted[], public refraction: { color: any; depth: any }) {
    this.mat = arrayTexture(mats.map((m) => m.color)); this.matN = arrayTexture(mats.map((m) => m.normal));
    this.sData = storage(this.data, 'uvec4', SLOTS * VN).toReadOnly(); this.sSlots = storage(this.slots, 'vec4', SLOTS).toReadOnly();
    this.sList = storage(this.list, 'uint', SLOTS * 20).toReadOnly(); this.sFlow = storage(this.flow, 'uvec2', SLOTS * VN).toReadOnly();
    // One index buffer holds the grid at 1, 2 and 4 m steps, each with a skirt that hides cracks.
    const pos: number[] = [], idx: number[] = [];
    for (const st of [1, 2, 4]) {
      const s0 = idx.length, base = pos.length / 3, m = CHUNK / st, w = m + 1;
      for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) pos.push(i * st, 0, j * st);
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = base + j * w + i; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
      const ring: number[] = [];
      for (let i = 0; i < m; i++) ring.push(i); for (let j = 0; j < m; j++) ring.push(j * w + m); for (let i = m; i > 0; i--) ring.push(m * w + i); for (let j = m; j > 0; j--) ring.push(j * w);
      const k0 = pos.length / 3; for (const q of ring) pos.push(pos[(base + q) * 3], -1, pos[(base + q) * 3 + 2]);
      ring.forEach((q, k) => { const n = (k + 1) % ring.length; idx.push(base + q, base + ring[n], k0 + k, base + ring[n], k0 + n, k0 + k); });
      this.grids.push({ start: s0, count: idx.length - s0 });
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const A = this.args.array as Uint32Array;
    for (let v = 0; v < 5; v++) for (let l = 0; l < 5; l++) { const g = this.grids[Math.min(2, l)], o = (v * 5 + l) * 5; A[o] = g.count; A[o + 2] = g.start; A[o + 4] = (v * 5 + l) * SLOTS / 5 | 0; }
    this.main = this.mesh(0, this.material(), 3);
    for (let i = 0; i < 3; i++) this.shadow.push(this.mesh(1 + i, this.shadowMaterial(i), 3));
    this.water = this.mesh(4, this.waterMaterial(), 2);
    this.farAttr = new THREE.BufferAttribute(new Float32Array(FAR_A * FAR_R * 6), 6); this.farAttr.setUsage(THREE.DynamicDrawUsage);
    this.far = this.farMesh();
  }
  private mesh(view: number, m: THREE.Material, lods: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.geo.getAttribute('position')); g.setIndex(this.geo.index);
    (g as any).setIndirect(this.args, Array.from({ length: lods }, (_, l) => (view * 5 + l) * 20));
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; return o;
  }
  /** Shared vertex fetch: chunk-local grid point -> render-space position and packed data. */
  private fetch(water = false) {
    const slot = this.sList.element(instanceIndex).toVar(), p = attribute('position', 'vec3'), vi = uint(p.x.add(p.z.mul(N)).add(0.5)).add(slot.mul(VN));
    const d = this.sData.element(vi).toVar(), s = this.sSlots.element(slot);
    const h = bitcast(water ? d.w : d.x, 'float'), skirt = water ? float(0) : min(p.y, 0).mul(1.6);
    return { pos: vec3(p.x.add(s.x), h.add(skirt), p.z.add(s.y)), d, vi, s };
  }
  private shadowMaterial(i: number) {
    const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide;
    m.vertexNode = U.sh[i].mul(vec4(this.fetch().pos, 1)); m.fragmentNode = vec4(0); return m;
  }

  private material() {
    const m = new THREE.NodeMaterial(), f = this.fetch();
    m.name = 'terrain';
    m.vertexNode = U.jvp.mul(vec4(f.pos, 1));
    const P = varying(f.pos), nxz = unpackSnorm2x16(f.d.y), Nv = varying(vec3(nxz.x, sqrt(max(float(1).sub(dot(nxz, nxz)), 0.01)), nxz.y)), Wt = varying(unpackUnorm4x8(f.d.z));
    const now = varying(U.vp.mul(vec4(f.pos, 1))), prev = varying(U.pvp.mul(vec4(f.pos, 1))), wl = varying(bitcast(f.d.w, 'float')), vis = varying(canopyAt(f.pos.add(vec3(0, 0.4, 0)))), river = varying(float(this.sFlow.element(f.vi).y.shiftRight(16).bitAnd(255)).div(255)), spray = varying(sprayAt(f.pos));
    m.fragmentNode = mrt(() => {
      const n0 = normalize(Nv), q = P.xz.add(U.org), dist = P.sub(U.cam).length();
      const big = texture(noiseTex, q.div(64)), det = texture(noiseTex, q.div(8));
      const uvA = q.div(2.0), gx = dFdx(uvA), gy = dFdy(uvA);
      const col = vec3(0).toVar(), nr = vec4(0).toVar(), tot = float(0).toVar(), acc = float(0).toVar();
      const layer = (w0: any, l: number, scale: number, uvIn?: any, ax?: any, ay?: any) => {
        const w = w0.toVar();
        If(w.greaterThan(0.02), () => {
          const uu = (uvIn ?? uvA).mul(scale), a = (ax ?? gx).mul(scale), b = (ay ?? gy).mul(scale);
          const c = texture(this.mat, uu).depth(int(l)).grad(a, b), n = texture(this.matN, uu).depth(int(l)).grad(a, b);
          const k = pow(saturate(w.mul(1.15).add(c.a.mul(0.55)).sub(0.4)), 2.2).add(w.mul(0.02)).toVar();
          col.addAssign(c.rgb.mul(k)); nr.addAssign(n.mul(k)); tot.addAssign(k); acc.addAssign(c.a.mul(k));
        });
      };
      const rest = saturate(float(1).sub(max(max(Wt.x, Wt.y.mul(0.85)), max(Wt.z, Wt.w))));
      layer(rest, MAT.litter, 1); layer(Wt.x, MAT.soil, 0.8); layer(Wt.y, MAT.moss, 1.4); layer(Wt.z, MAT.gravel, 0.9);
      // Rock is projected along its main axis so cliffs do not smear.
      const an = normalize(dFdy(P).cross(dFdx(P))).abs(), side = an.y.lessThan(0.72), pick = (v3: any) => select(side, select(an.x.greaterThan(an.z), v3.zy, v3.xy), v3.xz).div(3.2), uvR = pick(P).add(select(side, vec2(0), U.org.div(3.2)));
      layer(Wt.w, MAT.rock, 1, uvR, pick(dFdx(P)), pick(dFdy(P)));
      // Cliffs: large light and dark areas, dark water runs, moss where water stays.
      const cw = Wt.w.mul(select(side, 1, 0.25)), hx = select(an.x.greaterThan(an.z), q.y, q.x), run1 = texture(noiseTex, vec2(hx.div(9), P.y.div(130))).r, blot = texture(noiseTex, vec2(hx.div(26), P.y.div(15))).g, tuft = texture(noiseTex, vec2(hx.div(5), P.y.div(4))).b;
      const k = max(tot, 1e-4); col.divAssign(k); nr.divAssign(k); const hgt = acc.div(k);
      // Grains and fibres that the 2 mm texels cannot hold, seen from close by.
      const close = smoothstep(2.2, 0.5, dist).toVar(); If(close.greaterThan(0), () => { const g1 = texture(noiseTex, q.mul(2.9)), g2 = texture(noiseTex, q.mul(9.7)); col.mulAssign(mix(1, g1.g.mul(0.5).add(g2.r.mul(0.7)).add(0.4), close)); nr.assign(vec4(nr.xy.add(g1.rg.add(g2.gb).sub(1).mul(0.16).mul(close)), nr.zw)); });
      col.mulAssign(mix(0.72, 1.28, big.r).mul(mix(0.88, 1.12, det.g)));
      col.mulAssign(mix(1, mix(0.5, 1.35, smoothstep(0.25, 0.75, blot)).mul(mix(0.42, 1.05, smoothstep(0.34, 0.6, run1))), cw)); col.assign(mix(col, vec3(0.055, 0.085, 0.022).mul(mix(0.6, 1.5, det.b)), smoothstep(0.52, 0.72, blot.mul(0.45).add(tuft.mul(0.35)).add(n0.y.mul(0.35)).add(hgt.mul(0.12))).mul(cw).mul(0.85)));
      // Wide rivers lie in mud: smooth, dark and shiny at the water, cracked and paler higher up, silt on the bed.
      const lvl = P.y.sub(wl), mudN = det.r.mul(0.6).add(big.g.mul(0.4)), mud = river.mul(smoothstep(0.95, 0.35, lvl.add(mudN.mul(0.9)).sub(0.25))).mul(Wt.w.oneMinus()).toVar();
      col.assign(mix(col, mix(vec3(0.15, 0.1, 0.055), vec3(0.3, 0.215, 0.13), smoothstep(0.15, 0.6, lvl)).mul(mix(0.75, 1.2, mudN)).mul(mix(0.8, 1.1, hgt)), mud.mul(0.93)));
      const slopeN = nr.xy.mul(2).sub(1).mul(mix(1.25, 0.35, mud));
      const n = normalize(vec3(n0.x.add(slopeN.x), n0.y, n0.z.add(slopeN.y)));
      // Wet: rain, river margin and puddles in the low spots.
      const edge = max(smoothstep(0.55, 0.02, lvl.add(det.g.sub(0.5).mul(0.3))), spray.mul(smoothstep(0.1, 0.5, spray.add(det.b.mul(0.35))))), pud = U.wet.mul(smoothstep(0.62, 0.85, big.b.add(det.r.mul(0.2)))).mul(smoothstep(0.93, 0.985, n0.y)).mul(smoothstep(0.65, 0.35, hgt));
      const wet = saturate(max(U.wet.mul(mix(0.35, 1, vis.x)), edge)).toVar();
      col.mulAssign(mix(1, 0.52, wet.mul(0.9))); const soaked = mud.mul(smoothstep(0.2, 0.05, lvl.add(mudN.sub(0.5).mul(0.22)))).toVar(); col.mulAssign(mix(1, 0.5, soaked)); // the last hand's breadth above the water never dries
      const rough = mix(mix(mix(nr.z, 0.55, mud), mix(nr.z.mul(0.42), mix(0.3, 0.16, soaked), mud), wet.mul(smoothstep(-0.12, 0.02, lvl))), 0.05, pud), nn = normalize(mix(n, vec3(0, 1, 0), pud.mul(0.95)));
      const under = smoothstep(0.02, -0.25, lvl); // stream bed: bent sunlight
      const caus = caustics(q, lvl.negate());
      const c = shade({ alb: col.mul(mix(1, caus, under)), n: nn, p: P, rough, ao: mix(nr.w, 1, mud.mul(0.6).add(0.2)), vis, f0: mix(0.035, 0.02, pud) }).toVar(); c.rgb.addAssign(col.mul(spray).mul(U.ambTop.mul(0.4).add(U.sunCol.mul(0.05)))); // white water lights the rock around it
      void dist;
      return [c, vec4(motion(now, prev), 0, 0), vec4(nn.mul(0.5).add(0.5), rough)];
    });
    return m;
  }

  private waterMaterial() {
    const m = new THREE.NodeMaterial(), f = this.fetch(true);
    m.name = 'water'; m.side = THREE.DoubleSide;
    const fw = this.sFlow.element(f.vi).toVar(), fl = fw.x, byte = (v: any, s: number) => float(v.shiftRight(s).bitAnd(255)), sh = byte(fl, 16).sub(128).div(8), bed = bitcast(f.d.x, 'float'), foamV = byte(fw.y, 8).div(255);
    const flow = vec2(byte(fl, 0).sub(128), byte(fl, 8).sub(128)).div(40);
    // Dry vertices sink so the sheet ends inside the bank. The pool below a fall heaves.
    const heave = (t: any) => sin(f.pos.x.mul(1.7).add(t.mul(3.1))).add(sin(f.pos.z.mul(2.1).sub(t.mul(3.7)))).add(sin(f.pos.x.add(f.pos.z).mul(1.1).sub(t.mul(2.3)))).mul(foamV.mul(foamV)).mul(0.07);
    const y = f.pos.y.sub(smoothstep(1.3, 3.1, sh).mul(1.6)).add(heave(U.time)), pos = vec3(f.pos.x, y, f.pos.z);
    const kill = sh.greaterThan(3.5);
    m.vertexNode = select(kill, vec4(0, 0, -1, 1), U.jvp.mul(vec4(pos, 1)));
    const P = varying(pos), F = varying(vec3(flow, sh)), D = varying(y.sub(bed)), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(pos, 1))), vis = varying(canopyAt(pos)), fall = varying(vec2(byte(fw.y, 0).div(255), foamV));
    const { color, depth } = this.refraction;
    m.fragmentNode = mrt(() => {
      const q = P.xz.add(U.org), sp = F.xy.length(), slopeN = normalize(dFdy(P).cross(dFdx(P))), gs = select(slopeN.y.lessThan(0), slopeN.negate(), slopeN), gn = normalize(mix(gs, vec3(0, 1, 0), smoothstep(0.4, 1.2, F.z))), steep = smoothstep(0.985, 0.72, gs.y), lip = fall.x, boil = fall.y;
      // Over the lip of a fall the falling sheet takes over (falls.ts).
      Discard(lip.greaterThan(0.6).or(gs.y.lessThan(0.88)));
      const toCam = U.cam.sub(P), dist = toCam.length(), V = toCam.div(dist), below = U.under.greaterThan(0.5);
      // Ripples: real waves, carried by the stream in two phases that hide the reset, bent by slow swirls, stronger where the water is fast. No scale repeats with another.
      const n64 = texture(noiseTex, q.div(61).add(U.time.mul(0.002))), swirl = texture(noiseTex, q.div(23).sub(F.xy.mul(U.time.mul(0.004)))).rg.sub(0.5), qs = q.add(swirl.mul(1.1)), turn = (v: any, c: number, s: number) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
      const wave = (tex: any, p: any, s: number, k: number, c: number, sn: number, own: any) => { const a = fract(U.time.mul(k)), b = fract(U.time.mul(k).add(0.5)), at = (t: any, o: number) => texture(tex, turn(p.sub(F.xy.mul(t.sub(0.5).div(k))), c, sn).div(s).add(own).add(o)); return mix(at(a, 0), at(b, 0.37), a.sub(0.5).abs().mul(2)); };
      const back = (v: any, c: number, s: number) => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)));
      const wA = wave(waveTex, qs, 13.7, 0.21, 0.94, 0.342, vec2(U.time.mul(0.018), U.time.mul(0.007))), wB = wave(waveTex, qs, 4.3, 0.43, 0.29, 0.957, vec2(U.time.mul(-0.03), U.time.mul(0.045))), wC = texture(waveTex, turn(qs, -0.6, 0.8).div(1.37).add(vec2(U.time.mul(0.09), U.time.mul(-0.05))));
      const rough0 = smoothstep(0.52, 0.8, n64.r.add(U.wind.z.mul(0.18)).add(swirl.x.mul(0.35))), quick = smoothstep(0.35, 1.6, sp), near = smoothstep(60, 6, dist);
      const slope = (w: any, c: number, s: number) => back(w.rg.sub(0.5).mul(2), c, s);
      const amp = mix(0.012, 0.1, rough0).add(quick.mul(0.24)).add(boil.mul(0.7)).add(lip.mul(0.25)).mul(select(below, 0.2, 1)), nx = slope(wA, 0.94, 0.342).mul(amp).add(slope(wB, 0.29, 0.957).mul(amp.mul(0.8))).add(slope(wC, -0.6, 0.8).mul(amp).mul(near.mul(0.7))).mul(mix(0.55, 1, near)).add(rings(P.xz, U.time)).add(swirl.mul(0.02)).add(surge(P.xz));
      const n = normalize(vec3(gn.x.add(nx.x), gn.y, gn.z.add(nx.y))), N1 = select(below, n.negate(), n), nv = saturate(dot(N1, V));
      // From below, light only comes in through a round window; around it the surface is a mirror.
      const eta = 1.33, sin2 = float(eta * eta).mul(nv.mul(nv).oneMinus()), total = below.and(sin2.greaterThan(0.995)), r0 = nv.oneMinus(), fres = select(below, select(total, 1, float(0.03).add(pow(sin2.clamp(0, 1), 9).mul(0.8))), float(0.025).add(pow(r0, 3.6).mul(0.975)));
      // Refraction: look through at the already drawn bed.
      const zHere = now.w, off = N1.xz.mul(min(D, 1.2).mul(0.16)).div(max(dist.mul(0.35), 1)), s0 = screenCoordinate.xy.div(U.res);
      const zAt = (uvv: any) => float(0.07).div(max(texture(depth, uvv).level(0).r, 1e-6));
      const uv1 = s0.add(off), ok = zAt(uv1).greaterThan(zHere), uvR = select(ok, uv1, s0), thick = min(zAt(uvR).sub(zHere).mul(dist.div(zHere)).max(0), D.max(0).mul(V.y.abs().add(0.12).reciprocal()).add(0.25).mul(1.5));
      const bedC = texture(color, uvR).level(0).rgb, tr = U.waterAbs.mul(thick.negate().mul(0.6)).exp();
      const shd = sunShadow(P, vec3(0, 1, 0), vis.y), sun = U.sunCol.mul(shd), sunv = U.sunCol.mul(mix(vis.y, shd, 0.2)).mul(U.sunDir.y.max(0.1).mul(0.75)).add(U.ambTop.mul(vis.x).mul(0.9)).add(U.flash.mul(0.3)), silt = mix(0.72, 1.25, n64.g.mul(0.6).add(swirl.y.add(0.5).mul(0.4))), murk = U.waterAlb.mul(silt).mul(sunv);
      const through = bedC.mul(tr).add(murk.mul(tr.oneMinus()));
      // The mirror picture, or from below the bent view up through the window.
      const mirror = V.negate().add(N1.mul(dot(N1, V).mul(2))), up = V.negate().mul(eta).add(N1.mul(nv.mul(eta).sub(sin2.oneMinus().max(0).sqrt()))), R = normalize(select(below.and(total.not()), up, mirror)).toVar();
      R.y.assign(select(below, R.y, max(R.y, 0.025)));
      const refl = forestRef(P, R, vis, mix(F.z.mul(-3).max(4), 150, smoothstep(18, 60, dist))).toVar(), beam = saturate(dot(R, U.sunDir)); refl.assign(select(total, U.waterAlb.mul(0.35).add(vec3(0.01, 0.022, 0.016)).mul(sunv), select(below, refl.mul(1.5).add(sun.mul(pow(beam, 60).mul(0.5).add(pow(beam, 900).mul(6)))), refl)));
      const pt = (t: any) => { const c = U.jvp.mul(vec4(P.add(R.mul(t)), 1)); return vec3(c.x.div(c.w).mul(0.5).add(0.5), c.y.div(c.w).mul(-0.5).add(0.5), c.w); };
      // Coarse steps find a crossing, halving makes it exact. No random step length: it showed as grain.
      const t0 = float(0).toVar(), t1 = float(0).toVar(), found = float(0).toVar();
      Loop(Q.mirror, ({ i }: any) => { If(found.lessThan(0.5), () => { const t = pow(float(Math.pow(1.52, 14 / (Q.mirror - 1))), float(i)).mul(0.45).toVar(), c = pt(t).toVar(); If(c.z.lessThan(0.1).or(c.x.lessThan(0)).or(c.x.greaterThan(1)).or(c.y.lessThan(0)).or(c.y.greaterThan(1)), () => { found.assign(2); }).Else(() => { const z = zAt(c.xy); If(c.z.greaterThan(z).and(c.z.sub(z).lessThan(t.mul(0.45).add(0.5))), () => { t1.assign(t); found.assign(1); }).Else(() => { t0.assign(t); }); }); }); });
      If(found.greaterThan(0.5).and(found.lessThan(1.5)), () => {
        for (let i = 0; i < (Q.low ? 3 : 5); i++) { const mid = t0.add(t1).mul(0.5).toVar(), c = pt(mid), h = c.z.greaterThan(zAt(c.xy)); t1.assign(select(h, mid, t1)); t0.assign(select(h, t0, mid)); }
        const c = pt(t1).toVar(), gap = c.z.sub(zAt(c.xy)).abs(), fade = smoothstep(0, 0.12, c.y).mul(smoothstep(0, 0.16, c.x)).mul(smoothstep(1, 0.84, c.x)).mul(smoothstep(t1.mul(0.08).add(0.6), t1.mul(0.03).add(0.2), gap)); const px = vec2(0, float(1.5).div(U.res.y)), seen = texture(color, c.xy).level(0).rgb.mul(0.5).add(texture(color, c.xy.add(px)).level(0).rgb.mul(0.25)).add(texture(color, c.xy.sub(px)).level(0).rgb.mul(0.25)); refl.assign(mix(refl, select(below, seen, airy(seen, t1)), fade.mul(select(total, 0.6, 1))));
      });
      const H = normalize(V.add(U.sunDir)), gl = pow(saturate(dot(N1, H)), mix(260, 2600, near)).mul(mix(5, 22, near)), glint = select(below, vec3(0), sun.mul(gl).div(amp.mul(16).add(0.5)));
      const col = mix(select(below, refl, through), select(below, refl, refl.add(glint)), fres).toVar();
      // Foam: only where water is torn: rapids, the lip and the pool of a fall, and thin lines that drift on slow water.
      const fA = wave(noiseTex, qs, 7.9, 0.4, 0.94, 0.342, vec2(0)), fB = wave(tornTex, qs, 3.1, 0.7, 0.29, 0.957, vec2(0)), net = max(float(1).sub(fA.g.sub(0.5).abs().mul(7)), float(1).sub(fB.r.sub(0.5).abs().mul(5)).mul(0.8)).max(0), lace = fA.r.mul(0.38).add(fB.g.mul(0.24)).add(net.mul(0.28)).add(n64.a.mul(0.1)), rapid = max(steep, smoothstep(2.1, 3.2, sp)).mul(0.75).mul(smoothstep(1.6, 0.5, D));
      const churn = max(rapid, boil), old = texture(tornTex, qs.div(0.83)), body = smoothstep(churn.oneMinus().mul(0.72).add(0.16), churn.oneMinus().mul(0.72).add(0.42), lace).mul(smoothstep(0.03, 0.2, churn)).mul(mix(smoothstep(0.42, 0.7, old.g.mul(0.6).add(old.b.mul(0.4))).mul(smoothstep(0.05, 0.5, churn)).mul(0.6), 1, smoothstep(0.45, 0.8, churn))); // foam far from the fall is only bubbles
      const line = smoothstep(0.035, 0.0, texture(noiseTex, qs.div(17)).b.sub(0.5).abs()).mul(smoothstep(0.55, 0.8, lace)).mul(smoothstep(0.55, 0.7, n64.b)).mul(smoothstep(30, 6, dist)).mul(smoothstep(0.5, 0.72, texture(noiseTex, qs.div(0.37)).g)).mul(0.08), foam = saturate(max(body, line)).mul(select(below, 0.5, 1)).toVar();
      const fd = F.xy.div(max(sp, 0.05)), run = vec2(q.x.mul(fd.y).sub(q.y.mul(fd.x)), q.x.mul(fd.x).add(q.y.mul(fd.y)).sub(U.time.mul(2.4))), str = texture(noiseTex, run.mul(vec2(0.33, 0.07))).r.mul(0.5).add(texture(noiseTex, run.mul(vec2(1.1, 0.19)).add(0.3)).g.mul(0.5)); foam.assign(max(foam, smoothstep(0.66, 0.9, str.add(lip.mul(0.16))).mul(smoothstep(0.25, 0.85, lip)).mul(0.35)));
      const froth = fB.r.mul(0.5).add(fA.r.mul(0.2)).add(old.r.mul(0.3)); col.assign(mix(col, sunv.mul(mix(0.3, 1.12, smoothstep(0.2, 0.75, froth))).mul(mix(vec3(0.68, 0.78, 0.8), vec3(0.92, 0.93, 0.9), smoothstep(0.25, 0.6, froth))), foam.mul(mix(0.8, 0.95, boil))));
      // Leaves float by, one here and there. Each rides the stream for some seconds, then sinks.
      If(dist.lessThan(26).and(sh2(F.z)), () => { for (const [cell, o] of [[2.3, 0], [3.7, 11.3]]) {
        const id = q.div(cell).add(o).floor(), r = texture(noiseTex, id.mul(vec2(0.137, 0.271)).add(0.5 / 128)).level(0), r2 = fract(sin(id.dot(vec2(12.9898, 78.233))).mul(43758.5453)), age = fract(U.time.div(9).add(r2)), c = id.add(0.5).sub(o).mul(cell).add(F.xy.clamp(-0.12, 0.12).mul(age.sub(0.5).mul(9))).add(r.rg.sub(0.5).mul(cell * 0.5)), an = r2.mul(40).add(U.time.mul(0.1)), d = turn2(q.sub(c), an), ln = mix(0.035, 0.1, fract(r2.mul(17))), e = d.x.div(ln), wd = e.mul(e).oneMinus().max(0).mul(ln.mul(0.42)), leaf = smoothstep(0.004, -0.004, d.y.abs().sub(wd)).mul(smoothstep(1, 0.96, e.abs())).mul(step2(r2, 0.42)).mul(smoothstep(0, 0.08, age)).mul(smoothstep(1, 0.92, age));
        const tint = mix(mix(vec3(0.3, 0.2, 0.05), vec3(0.14, 0.07, 0.025), fract(r2.mul(31))), vec3(0.1, 0.16, 0.03), step2(fract(r2.mul(53)), 0.3)); col.assign(mix(col, tint.mul(sunv).mul(smoothstep(0, 0.006, d.y.abs()).mul(0.4).add(0.6)).add(refl.mul(0.05)), leaf));
      } });
      const edge = smoothstep(0.0, 0.05, thick);
      col.assign(select(below, col, mix(bedC, col, max(edge, foam))));
      return [vec4(col, 0), vec4(motion(now, prev), 0, 0), vec4(N1.mul(0.5).add(0.5), 0.05)];
    });
    return m;
  }

  private farMesh() {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(this.farAttr.array as any, 6); ib.setUsage(THREE.DynamicDrawUsage);
    (this as any).farIB = ib;
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('info', new THREE.InterleavedBufferAttribute(ib, 3, 3));
    const idx: number[] = [];
    for (let r = 0; r < FAR_R - 1; r++) for (let a = 0; a < FAR_A; a++) { const b = (a + 1) % FAR_A, p = r * FAR_A + a, q = r * FAR_A + b; idx.push(p, q, p + FAR_A, q, q + FAR_A, p + FAR_A); }
    g.setIndex(idx);
    const m = new THREE.NodeMaterial(); m.name = 'far'; m.side = THREE.DoubleSide;
    const lp = attribute('position', 'vec3'), info = varying(attribute('info', 'vec3')), pos = vec3(lp.x.add(this.farOff.x), lp.y, lp.z.add(this.farOff.y));
    m.vertexNode = U.jvp.mul(vec4(pos, 1));
    const P = varying(pos), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(pos, 1)));
    m.fragmentNode = mrt(() => {
      const d = P.xz.sub(U.cam.xz).length();
      Discard(d.lessThan(mix(410, 470, ign(screenCoordinate.xy))));
      const gn = normalize(dFdy(P).cross(dFdx(P))), g0 = select(gn.y.lessThan(0), gn.negate(), gn), q = P.xz.add(U.org);
      const a = texture(noiseTex, q.div(64)), b = texture(noiseTex, q.div(23)), c = texture(noiseTex, q.div(9));
      const bump = vec2(dFdx(b.r), dFdy(b.r));
      void bump;
      const cw = crownCell(q.div(mix(9, 13, a.g))), crown = cw.z.mul(0.75).add(c.r.mul(0.25)).add(cw.w.sub(0.5).mul(0.3)), fz = smoothstep(2600, 700, d), n = normalize(g0.add(vec3(cw.x, 0.15, cw.y).mul(1.5).mul(fz)).add(vec3(c.g.sub(0.5), 0, c.b.sub(0.5)).mul(0.9)));
      const tint = mix(mix(vec3(0.045, 0.092, 0.024), vec3(0.052, 0.08, 0.024), info.x), vec3(0.038, 0.085, 0.032), info.y).mul(mix(0.6, 1.5, a.r)).mul(mix(0.35, 1.25, crown));
      const alb = mix(tint, vec3(0.02, 0.03, 0.025), info.z);
      const col = shade({ alb, n: mix(n, vec3(0, 1, 0), info.z), p: P, rough: float(0.85), trans: alb.mul(0.8), vis: vec2(1, 1), ao: mix(0.4, 1, crown), shadow: smoothstep(0.25, 0.6, crown.add(n.dot(U.sunDir).mul(0.3))) });
      return [col, vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o;
  }
  setFar(cx: number, cz: number, d: Float32Array) { const ib = (this as any).farIB as THREE.InterleavedBuffer; (ib.array as Float32Array).set(d); ib.needsUpdate = true; this.farCenter = { x: cx, z: cz }; }

  upload(slot: number, ground: Float32Array, flow: Uint32Array) {
    (this.data.array as Uint32Array).set(new Uint32Array(ground.buffer, ground.byteOffset, ground.length), slot * VN * 4);
    this.data.addUpdateRange(slot * VN * 4, VN * 4); this.data.needsUpdate = true;
    (this.flow.array as Uint32Array).set(flow, slot * VN * 2); this.flow.addUpdateRange(slot * VN * 2, VN * 2); this.flow.needsUpdate = true;
  }
  /** Per frame: slot offsets and visible lists. view 0 = eye, 1..3 = shadow cascades, 4 = water. */
  update(chunks: Iterable<{ slot: number; ci: number; cj: number; lo: number; hi: number; wet: boolean }>, ox: number, oz: number, visible: (view: number, x: number, z: number, lo: number, hi: number) => boolean, cx: number, cz: number) {
    const S = this.slots.array as Float32Array, L = this.list.array as Uint32Array, A = this.args.array as Uint32Array, cap = (SLOTS / 5) | 0;
    void cap;
    const lists: number[][] = Array.from({ length: 25 }, () => []);
    for (const c of chunks) {
      const x = c.ci * CHUNK - ox, z = c.cj * CHUNK - oz; S[c.slot * 4] = x; S[c.slot * 4 + 1] = z;
      const dx = Math.max(Math.abs(x + 32 - cx) - 32, 0), dz = Math.max(Math.abs(z + 32 - cz) - 32, 0), d = Math.hypot(dx, dz), lod = d < 70 ? 0 : d < 200 ? 1 : 2;
      for (let v = 0; v < 4; v++) if (visible(v, x + 32, z + 32, c.lo, c.hi)) { lists[v * 5 + (v ? Math.max(1, lod) : lod)].push(c.slot); if (v === 0 && c.wet) lists[20 + (d < 140 ? 0 : 1)].push(c.slot); }
    }
    let o = 0;
    for (let i = 0; i < 25; i++) { A[i * 5 + 1] = lists[i].length; A[i * 5 + 4] = o; for (const s of lists[i]) L[o++] = s; }
    this.list.clearUpdateRanges(); this.list.addUpdateRange(0, Math.max(1, o)); this.slots.needsUpdate = this.list.needsUpdate = this.args.needsUpdate = true;
    this.farOff.value.set(this.farCenter.x - ox, this.farCenter.z - oz);
  }
}
import { uniform } from './tsl';
function U_new() { return uniform(new THREE.Vector2()); }
import { skyColor } from './core';
const sh2 = (s: any) => s.lessThan(0.2), step2 = (v: any, k: number) => select(v.lessThan(k), 1, 0), turn2 = (v: any, a: any) => { const c = cos(a), s = sin(a); return vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))); };
/** What a ray that leaves the water meets when the screen does not show it: tree crowns from the canopy map, else the sky. */
const forestRef = Fn(([p, R, vis, bank]: any) => {
  const open = float(1).toVar(), wood = vec3(0).toVar();
  for (let i = 0; i < 10; i++) {
    const t = 3.2 * Math.pow(1.66, i), at = p.add(R.mul(t)), c = texture(canopyTex, at.xz.add(U.org).div(CANOPY_N * 2)).level(0), top = c.g.mul(512).add(texture(noiseTex, at.xz.add(U.org).div(31)).level(0).r.mul(5).sub(3)), low = top.sub(at.y);
    const a = smoothstep(-0.5, 2.5, low).mul(smoothstep(0.12, 0.5, c.r)).mul(open), lit = smoothstep(14, 0, low);
    wood.addAssign(airy(mix(vec3(0.012, 0.018, 0.008), vec3(0.05, 0.078, 0.022), lit).mul(U.ambTop.mul(1.1).add(U.sunCol.mul(lit.mul(0.3)))), float(t)).mul(a)); open.mulAssign(a.oneMinus());
  }
  // Further out there is forest everywhere: a dark line above the horizon.
  const line = smoothstep(0.05, 0.015, R.y).mul(open); wood.addAssign(airy(vec3(0.026, 0.04, 0.014).mul(U.ambTop.mul(1.1).add(U.sunCol.mul(0.12))), bank).mul(line)); open.mulAssign(line.oneMinus());
  void vis; return wood.add(airy(skyColor(R), float(60)).mul(open));
}, { p: 'vec3', R: 'vec3', vis: 'vec2', bank: 'float', return: 'vec3' } as any);
/** The haze between the water and what it mirrors, as in the light shafts pass (post.ts) but without the marching. */
const airy = (c: any, t: any) => mix(U.fogCol.mul(0.6).add(U.sunCol.mul(0.02)), c, U.fogDens.mul(t).mul(-0.85).exp());
/** Sunlight gathered by the waves on what lies `d` metres below the surface: 1 on average. */
export const caustics = (q: any, d: any) => { const a = texture(waveTex, q.div(3.9).add(vec2(U.time.mul(0.021), U.time.mul(0.013)))).a, b = texture(waveTex, vec2(q.y, q.x.negate()).div(5.3).sub(vec2(U.time.mul(0.017), U.time.mul(-0.019)))).a; return mix(1, min(a, b).mul(2.1).add(0.35), smoothstep(0, 0.5, d).mul(smoothstep(9, 2, d).mul(0.75).add(0.25))); };
/** Nearest tree crown on a jittered grid: xy = slope, z = height 0..1, w = tree id. */
const crownCell = Fn(([p]: any) => {
  const i = p.floor(), f = p.fract(), best = float(9).toVar(), o = vec3(0).toVar();
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { const c = i.add(vec2(x, y)), r = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))).mul(43758.5453)), d = f.sub(vec2(x, y)).sub(r.mul(0.8).add(0.1)), l = dot(d, d).toVar(); o.assign(select(l.lessThan(best), vec3(d, r.x), o)); best.assign(min(best, l)); }
  return vec4(o.xy, saturate(float(1).sub(best.mul(1.5))), o.z);
}, { p: 'vec2', return: 'vec4' } as any);
/** Rain rings and splashes on water, as a slope. */
export const splashes = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0));
import { uniformArray } from './tsl';
export const uSplash = uniformArray(splashes, 'vec4');
/** Waves that a big fall sends out over its pool. */
const surge = (xz: any) => { let s: any = vec2(0); for (let i = 0; i < 2; i++) { const a = U.falls.element(i * 2), b = U.falls.element(i * 2 + 1), d = xz.sub(a.xy), al = dot(d, vec2(b.y.negate(), b.x)), v = d.sub(vec2(b.y.negate(), b.x).mul(al.clamp(b.z.negate(), b.z))), l = max(v.length(), 0.3), k = l.mul(2.6).sub(U.time.mul(4.6)).add(sin(al.mul(0.5)).mul(0.8)); s = s.add(v.div(l).mul(sin(k).add(sin(k.mul(1.63).add(al)).mul(0.6))).mul(exp(l.mul(-0.11))).mul(smoothstep(0.5, 3, l)).mul(saturate(a.w.div(14))).mul(b.w).mul(0.1)); } return s; };
const rings = (xz: any, t: any) => {
  let s: any = vec2(0);
  for (let i = 0; i < Q.splashes; i++) { const e = uSplash.element(i), d = xz.sub(e.xy), l = max(d.length(), 0.05), age = t.sub(e.z), w = l.sub(age.mul(1.3)); s = s.add(d.div(l).mul(sin(w.mul(9)).mul(w.mul(w).mul(-3).exp()).mul(e.w).mul(age.mul(-0.8).exp()).mul(0.5))); }
  const more = vec2(0).toVar();
  Loop({ start: int(0), end: U.nRings, type: 'int', condition: '<' }, ({ i }: any) => { const e = U.rings.element(i), d = xz.sub(e.xy), l = max(d.length(), 0.03), w = l.sub(e.w.mul(0.9).add(0.12)); more.addAssign(d.div(l).mul(sin(w.mul(13)).mul(w.mul(w).mul(-9).exp()).mul(e.z).mul(smoothstep(4, 0.4, e.w)).mul(0.3))); });
  s = s.add(more);
  for (const [c, k] of [[0.55, 1.3], [0.83, 1.05]]) {
    const q = xz.add(U.org).div(c), id = q.floor(), f = q.fract().sub(0.5), rn = texture(noiseTex, id.add(0.5).mul(vec2(0.137, 0.271))).level(0), a = fract(t.mul(k).add(rn.r.mul(7))), d = f.sub(rn.gb.sub(0.5).mul(0.5)), l = max(d.length(), 0.01), w = l.sub(a.mul(0.42));
    s = s.add(d.div(l).mul(sin(w.mul(55)).mul(w.mul(w).mul(-500).exp()).mul(float(1).sub(a)).mul(U.rain).mul(0.45)));
  }
  return s;
};
void [Discard, normalize, uvec4, vertexIndex];
