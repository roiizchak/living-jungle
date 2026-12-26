import * as THREE from 'three/webgpu';
import type { Waterfall } from '../sim/world';
import { FALL_C, FALL_R } from '../workers/chunk';
import { NEAR, U, canopyAt, motion, mrt, noiseTex, sunShadow } from './core';
import { attribute, cross, float, floor, fract, instanceIndex, int, max, mix, normalize, saturate, screenCoordinate, select, sign, sin, smoothstep, texture, uniformArray, varying, vec2, vec3, vec4 } from './tsl';

const NF = 8, PUFFS = 34, N = FALL_C * FALL_R;
const rnd = (n: any) => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** Falling water: three loose sheets of strands, mist at the foot, and churned foam on the pool. Blended over the finished water. */
export class FallsGfx {
  readonly group = new THREE.Group(); private slots: (Waterfall | null)[] = Array(NF).fill(null);
  private pos = new THREE.BufferAttribute(new Float32Array(NF * N * 4), 4); private inf = new THREE.BufferAttribute(new Float32Array(NF * N * 3), 3);
  private A = Array.from({ length: NF }, () => new THREE.Vector4()); private B = Array.from({ length: NF }, () => new THREE.Vector4()); private C = Array.from({ length: NF }, () => new THREE.Vector4());
  /** a: lip x, z, impact x, z. b: flow x, z, half width, fall time. c: pool height, drop, on, seed. */
  private a = uniformArray(this.A, 'vec4'); private b = uniformArray(this.B, 'vec4'); private c = uniformArray(this.C, 'vec4');

  constructor(private depth: any) {
    const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', this.pos); g.setAttribute('info', this.inf);
    for (let s = 0; s < NF; s++) for (let j = 0; j < FALL_R - 1; j++) for (let i = 0; i < FALL_C - 1; i++) { const q = s * N + j * FALL_C + i; idx.push(q, q + FALL_C, q + 1, q + 1, q + FALL_C, q + FALL_C + 1); }
    g.setIndex(idx); const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); quad.setIndex([0, 1, 2, 1, 3, 2]);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, order: number) => { const o = new THREE.Mesh(geo, m); (o as any).count = n; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; this.group.add(o); };
    add(quad, this.foam(), NF, 11); add(g, this.sheet(), 3, 12); add(quad, this.mist(), NF * PUFFS, 13);
  }
  /** Blends colour only: the other targets get alpha 0 and keep what is behind. */
  private mat(name: string, on: any, pos: any, was: any, frag: (P: any) => any) {
    const m = new THREE.NodeMaterial(); m.name = name; m.side = THREE.DoubleSide; m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    m.vertexNode = select(on, U.jvp.mul(vec4(pos, 1)), vec4(0, 0, -1, 1)); const P = varying(pos), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(was, 1)));
    m.fragmentNode = mrt(() => { const zb = float(NEAR).div(max(texture(this.depth, screenCoordinate.xy.div(U.res)).level(0).r, 1e-6)), c = frag({ P, gap: zb.sub(now.w) }); return [c, vec4(motion(now, prev), 0, 0), vec4(0, 0, 0, 0)]; });
    return m;
  }
  private light(P: any, vis: any) { return U.ambTop.mul(vis.x).mul(0.8).add(U.sunCol.mul(sunShadow(P, U.sunDir, vis.y)).mul(0.42)); }

  private sheet() {
    const p = attribute('position', 'vec4'), q = attribute('info', 'vec3'), s = int(q.z.add(0.5)), a = this.a.element(s), b = this.b.element(s), c = this.c.element(s), L = float(instanceIndex), t = q.x, f = saturate(t.div(b.w)), side = vec2(b.y.negate(), b.x);
    // Layers part as they fall; slow swinging keeps the outline alive.
    const out = L.mul(0.16).mul(saturate(t.mul(2))).add(sin(p.w.mul(1.9).add(L.mul(2.1)).add(U.time.mul(0.7)).sub(t.mul(3))).mul(0.12).mul(f)), wide = p.w.mul(f.mul(0.07).mul(L.add(0.5))), xz = p.xz.add(b.xy.mul(out)).add(side.mul(wide)).add(a.xy), pos = vec3(xz.x, p.y.add(L.mul(0.012)), xz.y);
    const V = varying(vec4(p.w, t, q.y, f)), S = varying(vec3(c.w, L, b.w)), vis = varying(canopyAt(pos));
    return this.mat('fall', c.z.greaterThan(0.5), pos, pos, ({ P, gap }) => {
      const u = V.x, tau = V.y, fall = V.w, sd = S.x.mul(7.3).add(S.y.mul(3.7)), born = U.time.sub(tau).mul(S.y.mul(0.05).add(1));
      // The pattern depends on when a drop left the lip, so streaks speed up and stretch on the way down by themselves.
      const wob = texture(noiseTex, vec2(u.mul(0.06).add(sd), born.mul(0.09))).a.sub(0.5).mul(1.1).mul(max(tau, 0)), x = u.add(wob);
      const big = texture(noiseTex, vec2(x.mul(0.19).add(sd), born.mul(0.33))).r, mid = texture(noiseTex, vec2(x.mul(0.62).add(sd), born.mul(0.62))).g, fine = texture(noiseTex, vec2(x.mul(1.9).sub(sd), born.mul(1.05))).b, gapN = texture(noiseTex, vec2(u.mul(0.085).add(sd.mul(1.7)), U.time.mul(0.006))).r;
      const d = big.mul(0.36).add(mid.mul(0.34)).add(fine.mul(0.3)).add(gapN.sub(0.5).mul(0.42)), th = mix(0.3, 0.47, smoothstep(0.05, 0.85, fall)).add(S.y.mul(0.045));
      const body = smoothstep(th, th.add(mix(0.3, 0.17, fall)), d), edge = smoothstep(0, 0.55, V.z.add(mid.sub(0.45).mul(0.9)));
      const lip = smoothstep(-1.95, -1.05, tau.add(mid.sub(0.45).mul(0.9))), foot = smoothstep(1.0, 0.9, fall.add(mid.sub(0.5).mul(0.12)));
      const al = saturate(body.mul(0.92).add(0.1).add(smoothstep(0.42, 0.05, tau).mul(0.75))).mul(edge).mul(lip).mul(foot).mul(smoothstep(0.0, 0.22, gap));
      // Clear and green where it is still whole, white where it is torn up with air.
      const air = saturate(smoothstep(0.02, 0.5, tau).mul(0.75).add(body.mul(0.35))), tint = mix(vec3(0.42, 0.5, 0.45), vec3(0.93, 0.97, 1), air), deep = mix(0.42, 1.08, smoothstep(0.25, 0.78, mid.mul(0.5).add(fine.mul(0.5))));
      return vec4(this.light(P, vis).mul(tint).mul(deep).mul(mix(0.8, 1, S.y.mul(0.5))), al.mul(mix(0.55, 1, max(air, smoothstep(0.42, 0.05, tau)))));
    });
  }
  private mist() {
    const id = float(instanceIndex), s = int(floor(id.div(PUFFS))), a = this.a.element(s), b = this.b.element(s), c = this.c.element(s), n = (k: number) => rnd(id.add(k * 17.31)), life = fract(U.time.mul(mix(0.11, 0.2, n(1))).add(n(2))), k = saturate(c.y.div(14)), side = vec2(b.y.negate(), b.x), p = attribute('position', 'vec3');
    const hang = fract(id.div(3)).lessThan(0.2), go = life.mul(mix(1, 3.8, n(3))).mul(k.add(0.35)), xz = a.zw.add(side.mul(n(4).sub(0.5).mul(2).mul(b.z.add(0.5)).mul(life.mul(0.7).add(0.8)))).add(b.xy.mul(go.add(0.2))).add(U.wind.xy.mul(life.mul(U.wind.z).mul(1.5))), y = c.x.add(select(hang, n(5).mul(c.y).mul(0.55), life.mul(mix(0.3, 2.6, n(6))).mul(k.add(0.2)).add(0.25))), ctr = vec3(xz.x, y, xz.y), R = mix(0.55, 2.1, life).mul(mix(0.7, 1.3, n(7))).mul(k.mul(0.7).add(0.4));
    const f = normalize(ctr.sub(U.cam)), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f), pos = ctr.add(r.mul(p.x).add(u.mul(p.y)).mul(R)), Q = varying(vec4(p.xy, life, n(8))), vis = varying(canopyAt(ctr)), near = varying(smoothstep(0.6, 3, ctr.sub(U.cam).length()));
    return this.mat('fallmist', c.z.greaterThan(0.5), pos, pos, ({ P, gap }) => {
      const e = saturate(float(1).sub(Q.xy.dot(Q.xy))), nz = texture(noiseTex, Q.xy.mul(0.16).add(Q.w.mul(9)).add(vec2(0, Q.z.mul(-0.2)))).r.mul(0.6).add(texture(noiseTex, Q.xy.mul(0.4).add(Q.w.mul(5)).sub(vec2(0, Q.z.mul(0.3)))).g.mul(0.4));
      return vec4(this.light(P, vis).mul(0.92), e.mul(e).mul(smoothstep(0.2, 0.75, nz)).mul(smoothstep(0, 0.12, Q.z)).mul(smoothstep(1, 0.45, Q.z)).mul(smoothstep(0, 0.8, gap)).mul(near).mul(0.34));
    });
  }
  private foam() {
    const s = int(instanceIndex), a = this.a.element(s), b = this.b.element(s), c = this.c.element(s), p = attribute('position', 'vec3'), side = vec2(b.y.negate(), b.x), cx = p.x.mul(b.z.add(5)), al = p.y.mul(0.5).add(0.5).mul(12).sub(3), xz = a.zw.add(side.mul(cx)).add(b.xy.mul(al)), pos = vec3(xz.x, c.x.add(0.045), xz.y), Q = varying(vec3(cx, al, b.z)), K = varying(vec2(c.y, c.w)), vis = varying(canopyAt(pos));
    return this.mat('fallfoam', c.z.greaterThan(0.5), pos, pos, ({ P, gap }) => {
      const out = vec2(sign(Q.x).mul(max(Q.x.abs().sub(Q.z.mul(0.6)), 0)), max(Q.y, 0)), d = out.length(), dir = out.add(vec2(Q.x.mul(0.05), 0.35)).div(d.add(0.4)), sp = mix(1.7, 0.35, smoothstep(0, 6, d)), k = 0.45;
      const wave = (sc: number, o: number) => { const t0 = fract(U.time.mul(k).add(o)), t1 = fract(U.time.mul(k).add(o + 0.5)), w = t0.sub(0.5).abs().mul(2), at = (t: any, z: number) => texture(noiseTex, Q.xy.sub(dir.mul(sp).mul(t.sub(0.5).div(k))).div(sc).add(K.y.add(z))); return mix(at(t0, 0), at(t1, 0.43), w); };
      const n1 = wave(3.1, 0), n2 = wave(1.15, 0.3), lace = n1.r.mul(0.5).add(n2.g.mul(0.5)), th = mix(0.1, 0.72, smoothstep(0, float(4.5).add(K.x.mul(0.22)), d)), al = smoothstep(th, th.add(0.2), lace).mul(smoothstep(9, 5.5, d)).mul(smoothstep(-3, -1.5, Q.y)).mul(smoothstep(0, 0.12, gap));
      return vec4(this.light(P, vis).mul(mix(0.6, 1.02, n2.b)), al.mul(0.9));
    });
  }

  private wait = 0;
  /** all = the falls of every loaded chunk; the nearest ones get a slot. */
  update(dt: number, all: () => Iterable<Waterfall>, x: number, z: number, ox: number, oz: number) {
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.4; const want = [...all()].filter((f) => f.sheet).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z)).slice(0, NF);
      for (let i = 0; i < NF; i++) if (this.slots[i] && !want.some((f) => f.id === this.slots[i]!.id)) this.slots[i] = null;
      const f = want.find((q) => !this.slots.some((s) => s?.id === q.id)), i = this.slots.indexOf(null);
      if (f && i >= 0) {
        this.slots[i] = f; this.wait = 0; const P = this.pos.array as Float32Array, I = this.inf.array as Float32Array, S = f.sheet!;
        for (let k = 0; k < N; k++) { const o = k * 6, a = (i * N + k) * 4, b = (i * N + k) * 3; P[a] = S[o]; P[a + 1] = S[o + 1]; P[a + 2] = S[o + 2]; P[a + 3] = S[o + 3]; I[b] = S[o + 4]; I[b + 1] = S[o + 5]; I[b + 2] = i; }
        this.pos.addUpdateRange(i * N * 4, N * 4); this.inf.addUpdateRange(i * N * 3, N * 3); this.pos.needsUpdate = this.inf.needsUpdate = true;
        this.B[i].set(f.dx, f.dz, f.hw!, f.time!); this.C[i].set(f.iy!, f.top - f.bottom, 1, (f.id % 997) / 997);
      }
    }
    let any = false; for (let i = 0; i < NF; i++) { const f = this.slots[i]; this.C[i].z = f ? 1 : 0; if (f) { any = true; this.A[i].set(f.x - ox, f.z - oz, f.ix! - ox, f.iz! - oz); } } this.group.visible = any || this.warm;
  }
  warm = false;
}
