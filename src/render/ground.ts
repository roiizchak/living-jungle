import * as THREE from 'three/webgpu';
import { CHUNK } from '../sim/world';
import { MAT, TEX, type Painted } from '../workers/paint';
import { FAR_A, FAR_R } from '../workers/chunk';
import { U, bumpNormal, canopyAt, ign, motion, mrt, noiseTex, shade } from './core';
import { Discard, Fn, If, bitcast, dFdx, dFdy, dot, float, fract, instanceIndex, int, max, min, mix, normalize, outputStruct, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, storage, texture, uint, unpackSnorm2x16, unpackUnorm4x8, varying, vec2, vec3, vec4, vertexIndex, attribute, uvec4 } from './tsl';

export const SLOTS = 320;
const N = 65, VN = N * N;

export function arrayTexture(layers: Uint8Array[], srgb = false) {
  const d = new Uint8Array(TEX * TEX * 4 * layers.length);
  layers.forEach((l, i) => d.set(l, i * TEX * TEX * 4));
  const t = new THREE.DataArrayTexture(d, TEX, TEX, layers.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Terrain, water and the distant canopy. Every chunk is an instance of the same grid. */
export class GroundGfx {
  readonly data = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * VN * 4), 4);
  readonly flow = new THREE.StorageBufferAttribute(new Uint32Array(SLOTS * VN), 1);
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
    this.sList = storage(this.list, 'uint', SLOTS * 20).toReadOnly(); this.sFlow = storage(this.flow, 'uint', SLOTS * VN).toReadOnly();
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
    const now = varying(U.vp.mul(vec4(f.pos, 1))), prev = varying(U.pvp.mul(vec4(f.pos, 1))), wl = varying(bitcast(f.d.w, 'float')), vis = varying(canopyAt(f.pos.add(vec3(0, 0.4, 0))));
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
      const slopeN = nr.xy.mul(2).sub(1).mul(1.25);
      const n = normalize(vec3(n0.x.add(slopeN.x), n0.y, n0.z.add(slopeN.y)));
      // Wet: rain, river margin and puddles in the low spots.
      const lvl = P.y.sub(wl), edge = smoothstep(0.55, 0.02, lvl), pud = U.wet.mul(smoothstep(0.62, 0.85, big.b.add(det.r.mul(0.2)))).mul(smoothstep(0.93, 0.985, n0.y)).mul(smoothstep(0.65, 0.35, hgt));
      const wet = saturate(max(U.wet.mul(mix(0.35, 1, vis.x)), edge)).toVar();
      col.mulAssign(mix(1, 0.52, wet.mul(0.9)));
      const rough = mix(mix(nr.z, nr.z.mul(0.42), wet), 0.05, pud), nn = normalize(mix(n, vec3(0, 1, 0), pud.mul(0.95)));
      const under = smoothstep(0.02, -0.25, lvl); // stream bed: bent sunlight
      const caus = pow(float(1).sub(texture(noiseTex, q.div(5).add(U.time.mul(0.03))).r.sub(texture(noiseTex, q.div(4.1).sub(U.time.mul(0.037))).g).abs()), 7).mul(1.6).add(0.45);
      const c = shade({ alb: col.mul(mix(1, caus, under)), n: nn, p: P, rough, ao: mix(nr.w, 1, 0.2), vis, f0: mix(0.035, 0.02, pud) });
      void dist;
      return [c, vec4(motion(now, prev), 0, 0), vec4(nn.mul(0.5).add(0.5), rough)];
    });
    return m;
  }

  private waterMaterial() {
    const m = new THREE.NodeMaterial(), f = this.fetch(true);
    m.name = 'water'; m.side = THREE.DoubleSide;
    const fl = this.sFlow.element(f.vi), sh = float(fl.shiftRight(16).bitAnd(255)).sub(128).div(8), bed = bitcast(f.d.x, 'float');
    const flow = vec2(float(fl.bitAnd(255)).sub(128), float(fl.shiftRight(8).bitAnd(255)).sub(128)).div(40);
    // Dry vertices sink so the sheet ends inside the bank.
    const y = f.pos.y.sub(smoothstep(0.6, 2.4, sh).mul(1.6)), pos = vec3(f.pos.x, y, f.pos.z);
    const kill = sh.greaterThan(3.5);
    m.vertexNode = select(kill, vec4(0, 0, -1, 1), U.jvp.mul(vec4(pos, 1)));
    const P = varying(pos), F = varying(vec3(flow, sh)), D = varying(y.sub(bed)), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(pos, 1))), vis = varying(canopyAt(pos)), brown = varying(float(fl.shiftRight(24)).div(255)), hang = varying(float(fl.shiftRight(24).bitAnd(3)).div(3));
    const { color, depth } = this.refraction;
    m.fragmentNode = mrt(() => {
      const q = P.xz.add(U.org), sp = F.xy.length(), slopeN = normalize(dFdy(P).cross(dFdx(P))), gn = select(slopeN.y.lessThan(0), slopeN.negate(), slopeN), steep = smoothstep(0.985, 0.72, gn.y);
      Discard(gn.y.lessThan(0.88).or(hang.greaterThan(0.42)));
      // Two phases of flow-mapped ripples hide the reset.
      const wave = (s: number, k: number) => {
        const a = fract(U.time.mul(k)), b = fract(U.time.mul(k).add(0.5)), w = a.sub(0.5).abs().mul(2);
        const ta = texture(noiseTex, q.sub(F.xy.mul(a.sub(0.5).div(k))).div(s)), tb = texture(noiseTex, q.sub(F.xy.mul(b.sub(0.5).div(k))).div(s).add(0.37));
        return mix(ta, tb, w);
      };
      const w1 = wave(5, 0.33), w2 = wave(1.7, 0.6), drift = texture(noiseTex, q.div(9).add(U.windOff.mul(0.01)));
      let nx: any = w1.rg.sub(0.5).mul(0.34).add(w2.ba.sub(0.5).mul(0.3)).mul(saturate(sp).mul(0.75).add(0.12)).add(drift.ba.sub(0.5).mul(0.07)).add(rings(P.xz, U.time));
      const n = normalize(vec3(gn.x.add(nx.x), gn.y, gn.z.add(nx.y))), toCam = U.cam.sub(P), dist = toCam.length(), V = toCam.div(dist), below = U.cam.y.lessThan(P.y);
      const N1 = select(below, n.negate(), n), nv = saturate(dot(N1, V)), fres = mix(0.02, 1, pow(float(1).sub(nv), 5));
      // Refraction: look through at the already drawn bed.
      const zHere = now.w, off = N1.xz.mul(min(D, 1.2).mul(0.16)).div(max(dist.mul(0.35), 1)), s0 = screenCoordinate.xy.div(U.res);
      const zAt = (uvv: any) => float(0.07).div(max(texture(depth, uvv).level(0).r, 1e-6));
      const uv1 = s0.add(off), ok = zAt(uv1).greaterThan(zHere), uvR = select(ok, uv1, s0), thick = min(zAt(uvR).sub(zHere).mul(dist.div(zHere)).max(0), D.max(0).mul(V.y.abs().add(0.12).reciprocal()).add(0.25).mul(1.5));
      const bedC = texture(color, uvR).level(0).rgb, absorb = mix(vec3(0.42, 0.2, 0.24), vec3(0.55, 0.42, 0.62), brown.mul(0.5)), tr = absorb.mul(thick.negate().mul(0.8)).exp();
      const sunv = U.sunCol.mul(vis.y).mul(0.55).add(U.ambTop.mul(vis.x)), murk = mix(vec3(0.03, 0.055, 0.03), vec3(0.06, 0.045, 0.022), brown.mul(0.7)).mul(sunv);
      // Reflection: march the depth buffer, else sky seen through the canopy.
      const R = V.negate().add(N1.mul(dot(N1, V).mul(2))).toVar(); R.y.assign(max(R.y, 0.04));
      const refl = skyRef(R, vis).toVar();
      const hit = float(0).toVar(), j = ign(screenCoordinate.xy);
      for (let i = 0; i < 9; i++) {
        const t = float(0.35).mul(Math.pow(1.75, i)).mul(j.mul(0.5).add(0.75)), c = U.jvp.mul(vec4(P.add(R.mul(t)), 1)), su = vec2(c.x.div(c.w).mul(0.5).add(0.5), c.y.div(c.w).mul(-0.5).add(0.5));
        const z = zAt(su), inside = su.x.greaterThan(0.0).and(su.x.lessThan(1)).and(su.y.greaterThan(0.0)).and(su.y.lessThan(1)).and(c.w.greaterThan(0.1));
        const h = inside.and(hit.lessThan(0.5)).and(c.w.greaterThan(z)).and(c.w.sub(z).lessThan(t.mul(0.9).add(0.4))), fade = smoothstep(0, 0.08, su.y).mul(smoothstep(0, 0.05, su.x)).mul(smoothstep(1, 0.95, su.x));
        refl.assign(select(h, mix(refl, texture(color, su).level(0).rgb, fade), refl)); hit.assign(select(h, 1, hit));
      }
      const L = U.sunDir, H = normalize(V.add(L)), gl = pow(saturate(dot(N1, H)), 420).mul(14).mul(vis.y);
      const foamN = wave(1.1, 0.9).r.mul(0.6).add(w2.g.mul(0.55)), fast = smoothstep(0.95, 2.4, sp), foam = saturate(smoothstep(0.62, 0.95, foamN.add(steep.mul(0.75)).add(fast.mul(0.18)).add(smoothstep(0.16, 0.0, D).mul(0.16))).mul(max(steep, fast.mul(0.7).add(0.12))));
      const fd = F.xy.div(max(sp, 0.05)), run = vec2(q.x.mul(fd.y).sub(q.y.mul(fd.x)), q.x.mul(fd.x).add(q.y.mul(fd.y)).sub(U.time.mul(2.2))), str = texture(noiseTex, run.mul(vec2(0.5, 0.1))).r.mul(0.5).add(texture(noiseTex, run.mul(vec2(1.5, 0.27)).add(0.3)).g.mul(0.5)), curtain = smoothstep(0.3, 0.72, str).mul(0.75).add(0.16);
      const rush = smoothstep(0.05, 0.75, hang.add(str.sub(0.5).mul(0.9))).mul(saturate(hang.mul(2.5))), through = mix(bedC.mul(tr).add(murk.mul(tr.oneMinus())), murk.mul(1.6).add(sunv.mul(vec3(0.05, 0.075, 0.06))), saturate(hang.mul(1.6)));
      const col = mix(through, refl.add(U.sunCol.mul(gl)), select(below, float(0.12), fres)).toVar();
      col.assign(mix(col, sunv.mul(0.55).mul(mix(1, curtain, steep)).mul(mix(1, 0.75, w2.r)), foam.mul(mix(1, curtain.mul(0.6).add(0.4), steep))));
      col.assign(mix(col, sunv.mul(mix(0.24, 0.5, curtain)), rush.mul(0.45)));
      const edge = smoothstep(0.0, 0.05, thick);
      col.assign(mix(bedC, col, max(edge, foam)));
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
    (this.flow.array as Uint32Array).set(flow, slot * VN); this.flow.addUpdateRange(slot * VN, VN); this.flow.needsUpdate = true;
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
/** What a mirror-flat surface sees: sky, dimmed and greened by the canopy above. */
import { skyColor } from './core';
const skyRef = (R: any, vis: any) => mix(U.ambTop.mul(vec3(0.14, 0.2, 0.09)).add(U.sunCol.mul(vec3(0.012, 0.022, 0.006))), skyColor(R), vis.x.mul(0.85));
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
const rings = (xz: any, t: any) => {
  let s: any = vec2(0);
  for (let i = 0; i < 8; i++) { const e = uSplash.element(i), d = xz.sub(e.xy), l = max(d.length(), 0.05), age = t.sub(e.z), w = l.sub(age.mul(1.3)); s = s.add(d.div(l).mul(sin(w.mul(9)).mul(w.mul(w).mul(-3).exp()).mul(e.w).mul(age.mul(-0.8).exp()).mul(0.5))); }
  for (const [c, k] of [[0.55, 1.3], [0.83, 1.05]]) {
    const q = xz.add(U.org).div(c), id = q.floor(), f = q.fract().sub(0.5), rn = texture(noiseTex, id.add(0.5).mul(vec2(0.137, 0.271))).level(0), a = fract(t.mul(k).add(rn.r.mul(7))), d = f.sub(rn.gb.sub(0.5).mul(0.5)), l = max(d.length(), 0.01), w = l.sub(a.mul(0.42));
    s = s.add(d.div(l).mul(sin(w.mul(55)).mul(w.mul(w).mul(-500).exp()).mul(float(1).sub(a)).mul(U.rain).mul(0.45)));
  }
  return s;
};
void [Discard, normalize, uvec4, vertexIndex];
