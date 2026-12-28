import * as THREE from 'three/webgpu';
import type { Waterfall } from '../sim/world';
import { FALL_C, FALL_J, FALL_R, FALL_V } from '../workers/chunk';
import { NEAR, U, canopyAt, motion, mrt, noiseTex, skyColor, sunShadow, sunShadowV, tornTex, waveTex } from './core';
import { Discard, attribute, cross, dot, float, floor, fract, instanceIndex, int, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, smoothstep, storage, texture, uint, uniformArray, varying, vec2, vec3, vec4, vertexIndex } from './tsl';

const NF = 8, N = FALL_C * FALL_R, LAYERS = 3, BITS = 1500, PUFFS = 46;
const rnd = (n: any) => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** Falling water: three loose sheets that tear into clumps, thrown clumps and drops around them, splashes at the foot and mist. The foam on the pool is part of the water surface. Blended over the finished water. */
export class FallsGfx {
  readonly group = new THREE.Group(); private slots: (Waterfall | null)[] = Array(NF).fill(null);
  /** Two vec4 per grid point: x, y, z from the lip centre, metres along the lip; seconds of fall, distance to the side edge, direction away from the rock x, z. */
  private data = new THREE.StorageBufferAttribute(new Float32Array(NF * N * 8), 4); private sData = storage(this.data, 'vec4', NF * N * 2).toReadOnly();
  private A = Array.from({ length: NF }, () => new THREE.Vector4()); private B = Array.from({ length: NF }, () => new THREE.Vector4());
  /** a: lip x, z, pool height, drop. b: half width, fall time, on, seed. */
  private a = uniformArray(this.A, 'vec4'); private b = uniformArray(this.B, 'vec4');

  constructor(private depth: any) {
    const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * N * 3), 3));
    for (let s = 0; s < NF; s++) for (let j = 0; j < FALL_R - 1; j++) for (let i = 0; i < FALL_C - 1; i++) { const q = s * N + j * FALL_C + i; idx.push(q, q + FALL_C, q + 1, q + 1, q + FALL_C, q + FALL_C + 1); }
    g.setIndex(idx); const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); quad.setIndex([0, 1, 2, 1, 3, 2]);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, order: number) => { const o = new THREE.Mesh(geo, m); (o as any).count = n; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; this.group.add(o); };
    add(g, this.sheet(), LAYERS, 12); add(quad, this.bits(), NF * BITS, 13); add(quad, this.mist(), NF * PUFFS, 14);
  }
  /** Colour is blended, its alpha keeps what shines through (the sky needs it). Where the water is thick its own motion replaces the one behind, or the temporal filter would smear it. */
  private mat(name: string, on: any, pos: any, was: any, frag: (P: any) => any, solid = 2, lift: any = 1) {
    const m = new THREE.NodeMaterial(); m.name = name; m.side = THREE.DoubleSide; m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = select(on, U.jvp.mul(vec4(pos, 1)).mul(vec4(1, 1, lift, 1)), vec4(0, 0, -1, 1)); const P = varying(pos), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(was, 1)));
    m.fragmentNode = mrt(() => { const zb = float(NEAR).div(max(texture(this.depth, screenCoordinate.xy.div(U.res)).level(0).r, 1e-6)), c = frag({ P, gap: zb.sub(now.w) }).toVar(); Discard(c.a.lessThan(0.004)); return [c, vec4(motion(now, prev), 0, select(c.a.greaterThan(solid), 1, 0)), vec4(0, 0, 0, 0)]; });
    return m;
  }
  /** Torn water is white; seen against the sun it glows. */
  private lit(P: any, vis: any, shadow: any) { const V = normalize(P.sub(U.cam)); return U.ambTop.mul(vis.x).mul(0.62).add(U.sunCol.mul(shadow).mul(pow(saturate(dot(V, U.sunDir)), 4).mul(0.12).add(0.25))).add(U.flash.mul(0.5)); }

  private sheet() {
    const p = this.sData.element(vertexIndex.mul(2)).toVar(), q = this.sData.element(vertexIndex.mul(2).add(1)).toVar(), s = int(vertexIndex.div(N)), a = this.a.element(s), b = this.b.element(s), L = float(instanceIndex), t = q.x, f = saturate(t.div(b.y)), dir = q.zw;
    // Layers part as they fall; slow swinging keeps the outline alive.
    const out = L.mul(0.2).mul(saturate(t.mul(1.6))).add(sin(p.w.mul(1.3).add(L.mul(2.1)).add(U.time.mul(0.9)).sub(t.mul(3))).mul(0.16).mul(f)).add(L.mul(0.35).mul(f)), wide = p.w.sign().mul(smoothstep(3, 0, q.y)).mul(f).mul(L.mul(0.5).add(0.3)), xz = p.xz.add(dir.mul(out)).add(vec2(dir.y.negate(), dir.x).mul(wide)).add(a.xy), pos = vec3(xz.x, p.y.add(L.mul(0.012)), xz.y);
    const vel = vec3(dir.x.mul(1.8), max(t, 0).mul(-9.81), dir.y.mul(1.8)), was = pos.sub(vel.mul(U.dt));
    const V = varying(vec4(p.w, t, q.y, f)), S = varying(vec4(b.w, L, b.x, a.w)), vis = varying(canopyAt(pos)), Dr = varying(dir);
    return this.mat('fall', b.z.greaterThan(0.5), pos, was, ({ P, gap }) => {
      const u = V.x, tau = V.y, fall = V.w, sd = S.x.mul(7.3).add(S.y.mul(3.7)), v = max(tau, 0).mul(9.81).add(1), born = U.time.sub(tau), drop = max(tau, 0).mul(max(tau, 0)).mul(4.905);
      // Large strands and pulses keep the shape they had when they left the lip. Clumps and strings form anew on the way: they fall with the water, but do not stretch for ever.
      const wob = texture(noiseTex, vec2(u.mul(0.04).add(sd), born.mul(0.11))).level(2).r.sub(0.5).mul(1.1).mul(max(tau, 0)), x = u.add(wob);
      const big = texture(noiseTex, vec2(x.mul(0.085).add(sd), born.mul(0.2))).r, strand = texture(noiseTex, vec2(x.mul(0.31).add(sd), born.mul(0.34))).g;
      const k = 1.9, ph = U.time.mul(k).add(rnd(floor(L)).mul(0.5)), pa = fract(ph), pb = fract(ph.add(0.5)), ca = floor(ph), cb = floor(ph.add(0.5)), w = pa.sub(0.5).abs().mul(2);
      const tear = (sx: number, sy: number, up: number) => { const at = (h: any, c: any) => texture(tornTex, vec2(x.div(sx).add(c.mul(0.37)).add(sd), drop.sub(up).sub(v.mul(h.sub(0.5).div(k))).div(sy).add(c.mul(0.61)))); return mix(at(pa, ca), at(pb, cb.add(0.3)), w); };
      const c1 = tear(2.7, 7.5, 0), c2 = tear(0.95, 3.1, 0), c1u = tear(2.7, 7.5, 0.35), c3 = tear(0.37, 1.5, 0), fast = smoothstep(0.12, 0.6, tau);
      const early = texture(tornTex, vec2(x.mul(0.9).sub(sd), born.mul(0.75))), clump = mix(early.b.mul(0.6).add(early.r.mul(0.4)), c1.r.mul(0.42).add(c2.g.mul(0.36)).add(c3.r.mul(0.22)), fast), strings = saturate(smoothstep(0.62, 0.9, c2.b).add(smoothstep(0.66, 0.92, c3.a).mul(0.7))).mul(fast), d = big.mul(0.3).add(strand.mul(0.22)).add(clump.mul(0.48));
      // Holes open with the time of fall; broad falls carry more water and stay closed longer.
      const full = smoothstep(2, 12, S.z), th = mix(mix(0.3, 0.24, full), mix(0.53, 0.44, full), smoothstep(0.1, 1, fall)).add(S.y.mul(0.075)), body = smoothstep(th, th.add(mix(0.22, 0.07, fast)), d);
      const edge = smoothstep(0, mix(0.35, 1.5, fall), V.z.sub(strand.sub(0.35).mul(1.5).mul(fall.add(0.25)))), lip = smoothstep(-1.55, -0.85, tau.add(strand.sub(0.45).mul(0.4))), foot = smoothstep(1.0, 0.93, fall.add(clump.sub(0.5).mul(0.1)));
      // At the lip the water is still whole: smooth and dark, bending over the edge with first white threads.
      const N0 = normalize(vec3(Dr.x, float(0.35).add(smoothstep(0.35, -0.6, tau).mul(1.6)), Dr.y)), wv = texture(waveTex, vec2(x.mul(0.35), born.mul(0.8))).rg.sub(0.5), n = normalize(N0.add(vec3(Dr.y.negate(), 0, Dr.x).mul(wv.x.mul(0.8))).add(vec3(0, wv.y.mul(0.5), 0))), Vw = normalize(U.cam.sub(P)), sh = sunShadow(P, vec3(Dr.x, 0.3, Dr.y).mul(2), vis.y), sun = this.lit(P, vis, sh);
      const fres = pow(float(1).sub(saturate(dot(n, Vw).abs())), 5).mul(0.9).add(0.04), Rf = Vw.negate().add(n.mul(dot(n, Vw).mul(2))), glass = U.waterAlb.mul(U.sunCol.mul(mix(vis.y, sh, 0.55)).mul(U.sunDir.y.max(0.1).mul(0.75)).add(U.ambTop.mul(vis.x).mul(0.9))).add(skyColor(vec3(Rf.x, Rf.y.abs(), Rf.z)).mul(vis.x).mul(fres)).add(U.sunCol.mul(sh).mul(pow(saturate(dot(n, normalize(Vw.add(U.sunDir)))), 300)).mul(0.6));
      const torn = saturate(smoothstep(mix(0.6, 0.05, smoothstep(-0.7, 0.25, tau)), mix(0.95, 0.5, smoothstep(-0.7, 0.25, tau)), early.r.mul(0.5).add(strand.mul(0.5))).add(smoothstep(0.3, 0.75, tau)));
      // Light: thick clumps are bright on top and grey below, thin places let the dark rock through.
      const relief = saturate(c1.r.sub(c1u.r).mul(3.2).add(0.5)), thick = smoothstep(th, th.add(0.3), d), shade = mix(0.16, 1.24, relief.mul(0.3).add(thick.mul(0.24)).add(c2.b.mul(0.22)).add(c3.a.mul(0.24))), white = mix(mix(vec3(0.62, 0.72, 0.76), vec3(1, 1, 0.985), shade), U.waterAlb.mul(2.6).add(0.45), 0.13).mul(shade).mul(sun).mul(mix(0.45, 1, smoothstep(-0.35, 0.3, dot(Vw.xz, Dr)))); // from behind, the curtain is in its own shade
      const al = mix(select(S.y.lessThan(0.5), 0.97, 0), max(body.mul(0.95), strings.mul(mix(0.5, 0.8, full)).mul(S.y.mul(-0.25).add(1))), torn.mul(fast.mul(0.5).add(0.5)));
      return vec4(mix(glass, white, torn), saturate(al).mul(edge).mul(lip).mul(foot).mul(smoothstep(0.0, 0.07, gap)));
    }, 0.45, select(t.lessThan(0.2), 1.04, 1)); // the smooth part lies on the river: a little nearer in depth, so that the river does not cut through it
  }
  /** A place on the path of the water: column 0..1 along the lip, seconds since the lip. Gives position and direction away from the rock. */
  private path(s: any, col: any, tau: any, T: any) {
    const c = col.clamp(0, 0.9999).mul(FALL_C - 1), i = floor(c), r = tau.div(T).clamp(0, 0.9999).mul(FALL_R - 1 - FALL_J).add(FALL_J), j = floor(r), at = (di: number, dj: number) => uint(s).mul(N).add(uint(j).add(dj).mul(FALL_C)).add(uint(i).add(di)).mul(2);
    const e = (o: number) => mix(mix(this.sData.element(at(0, 0).add(o)), this.sData.element(at(1, 0).add(o)), c.sub(i)), mix(this.sData.element(at(0, 1).add(o)), this.sData.element(at(1, 1).add(o)), c.sub(i)), r.sub(j));
    return { p: e(0).toVar(), q: e(1).toVar() };
  }
  /** Loose water: 0 = clumps torn off the sheet, 1 = drops around it, 2 = splashes thrown up at the foot. Every piece is a pure function of its number and the time. */
  private bits() {
    const id = float(instanceIndex), s = int(instanceIndex.div(BITS)), a = this.a.element(s), b = this.b.element(s), h = (k: number) => rnd(id.mul(0.7311).add(k * 17.31)), kind = floor(h(9).mul(3)), fall = kind.lessThan(1.5), clumpy = kind.lessThan(0.5), T = b.y, k = saturate(a.w.div(16)), corner = attribute('position', 'vec3');
    const span = select(fall, T.sub(0.12), mix(0.55, 1.5, h(1)).mul(k.mul(0.75).add(0.35))), cyc = U.time.div(span).add(h(2)), n = floor(cyc), age = fract(cyc).mul(span).toVar(), g = (q: number) => rnd(id.mul(0.7311).add(n.mod(97).mul(3.17)).add(q * 7.7));
    const tau = select(fall, age.add(0.12), T), { p, q } = this.path(s, g(1), tau, T), f = tau.div(T), edge = smoothstep(0, 1, q.y), dir = q.zw, side = vec2(dir.y.negate(), dir.x), a1 = g(2), a2 = g(3).sub(0.5);
    // Drops leave the sheet outwards and sideways; splashes fly up and out in an arc.
    const v0 = mix(1.5, 7.5, g(4).mul(g(4))).mul(k.mul(0.75).add(0.25)), hv = mix(0.4, 3.4, a1).mul(k.mul(0.7).add(0.3)), outV = select(fall, a1.mul(select(clumpy, 0.9, 1.7)).mul(f.mul(f)).add(0.12), hv.mul(age)), sideV = select(fall, a2.mul(select(clumpy, 0.7, 2.6)).mul(f), a2.mul(5).mul(age).mul(k)), y = select(fall, p.y.add(g(5).sub(0.4).mul(0.5).mul(f)), a.z.add(v0.mul(age)).sub(age.mul(age).mul(4.905)));
    const xz = p.xz.add(a.xy).add(dir.mul(outV)).add(side.mul(sideV)), c = vec3(xz.x, y, xz.y), vel = select(fall, vec3(dir.x.mul(1.8), tau.mul(-8.6), dir.y.mul(1.8)), vec3(dir.x.mul(hv), v0.sub(age.mul(9.81)), dir.y.mul(hv)).add(vec3(side.x, 0, side.y).mul(a2.mul(5).mul(k))));
    const cd = c.sub(U.cam), dist = cd.length(), F = cd.div(max(dist, 0.01)), sp = max(vel.length(), 0.01), up = vel.div(sp), across = normalize(cross(F, up).add(vec3(1e-4, 0, 0)));
    const life = select(fall, float(1), age.div(span)), r0 = select(clumpy, mix(0.04, 0.17, g(6).mul(g(6))).mul(k.mul(0.6).add(0.4)), select(fall, mix(0.006, 0.02, g(6)), mix(0.03, 0.13, g(6)).mul(life.mul(2.4).add(0.7)).mul(k.mul(0.8).add(0.3)))), r = max(r0, dist.mul(0.0009)), ln = r.mul(select(clumpy, mix(2, 4.5, g(7)), mix(1.1, 1.8, g(7)))).add(sp.mul(select(fall, 0.012, 0.018)));
    const pos = c.add(across.mul(corner.x.mul(r))).add(up.mul(corner.y.mul(ln))), few = h(10).lessThan(saturate(b.x.mul(a.w).div(select(kind.greaterThan(1.5), 60, 260))).mul(0.95).add(0.05));
    const Q = varying(vec4(corner.xy, g(8), select(clumpy, 0, select(fall, 1, 2)))), vis = varying(canopyAt(c)), shd = varying(sunShadowV(c, vec3(dir.x, 0.2, dir.y).mul(1.5), canopyAt(c).y)), al = varying(select(fall, smoothstep(0.12, 0.4, f).mul(edge.mul(0.8).add(0.2)), smoothstep(1, 0.35, life).mul(edge)).mul(saturate(r0.div(r)).mul(0.85).add(0.1)).mul(smoothstep(0.25, 1.2, dist)));
    return this.mat('fallbits', b.z.greaterThan(0.5).and(few).and(y.greaterThan(a.z.sub(0.1))), pos, pos.sub(vel.mul(U.dt)), ({ P, gap }) => {
      const e = saturate(float(1).sub(dot(Q.xy, Q.xy))), nz = texture(noiseTex, Q.xy.mul(vec2(0.24, 0.4)).add(Q.z.mul(7.3))), rag = smoothstep(0.4, 0.95, nz.g.mul(0.6).add(nz.b.mul(0.4)).add(e.mul(0.6)).sub(0.32)), drop = smoothstep(0, 0.5, e), soft = select(Q.w.lessThan(0.5), rag.mul(smoothstep(0, 0.7, e)).mul(0.8), select(Q.w.lessThan(1.5), drop, rag.mul(e).mul(e).mul(0.8)));
      return vec4(this.lit(P, vis, shd).mul(mix(0.6, 1.05, nz.r.mul(0.6).add(Q.y.mul(0.2)).add(0.2))), soft.mul(al).mul(smoothstep(0, 0.15, gap)).mul(0.9));
    }, 0.6);
  }
  private mist() {
    const id = float(instanceIndex), s = int(floor(id.div(PUFFS))), a = this.a.element(s), b = this.b.element(s), n = (k: number) => rnd(id.add(k * 17.31)), k = saturate(a.w.div(20)).toVar(), life = fract(U.time.mul(mix(0.1, 0.24, n(1)).div(k.mul(0.8).add(0.5))).add(n(2))).toVar(), corner = attribute('position', 'vec3'), { p, q } = this.path(s, n(4), b.y, b.y), dir = q.zw;
    const go = life.mul(mix(0.6, 7.5, n(3).mul(n(3)))).mul(k.add(0.25)), xz = p.xz.add(a.xy).add(dir.mul(go.sub(k.mul(0.8)))).add(vec2(dir.y.negate(), dir.x).mul(n(5).sub(0.5).mul(life).mul(5).mul(k))).add(U.wind.xy.mul(life.mul(U.wind.z).mul(1.8).mul(k.add(0.3)))), y = a.z.add(life.mul(mix(0.3, 5.2, n(6).mul(n(6)))).mul(k.add(0.12))).add(k.mul(0.5).add(0.1)), ctr = vec3(xz.x, y, xz.y), R = mix(0.5, 2.5, life.sqrt()).mul(mix(0.65, 1.35, n(7))).mul(k.mul(0.95).add(0.22));
    const f = normalize(ctr.sub(U.cam)), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f), pos = ctr.add(r.mul(corner.x).add(u.mul(corner.y)).mul(R)), Q = varying(vec4(corner.xy, life, n(8))), V2 = canopyAt(ctr), vis = varying(V2), shd = varying(sunShadowV(ctr, vec3(dir.x, 0.5, dir.y), V2.y)), near = varying(smoothstep(0.4, 3.2, ctr.sub(U.cam).length().sub(R.mul(0.5)))), wide = n(9).lessThan(saturate(b.x.div(7)).mul(0.75).add(0.25));
    return this.mat('fallmist', b.z.greaterThan(0.5).and(wide), pos, pos, ({ P, gap }) => {
      const e = saturate(float(1).sub(dot(Q.xy, Q.xy))), nz = texture(noiseTex, Q.xy.mul(0.13).add(Q.w.mul(9)).add(vec2(0, Q.z.mul(-0.25)))).r.mul(0.55).add(texture(noiseTex, Q.xy.mul(0.34).add(Q.w.mul(5)).sub(vec2(0, Q.z.mul(0.45)))).g.mul(0.45));
      return vec4(this.lit(P, vis, shd).mul(mix(0.78, 1, nz)), e.mul(smoothstep(0.28, 0.85, nz.add(e.mul(0.28)))).mul(smoothstep(0, 0.08, Q.z)).mul(smoothstep(1, 0.3, Q.z)).mul(smoothstep(0, 1.2, gap)).mul(near).mul(0.36));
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
        this.slots[i] = f; this.wait = 0; (this.data.array as Float32Array).set(f.sheet!, i * N * FALL_V); this.data.addUpdateRange(i * N * FALL_V, N * FALL_V); this.data.needsUpdate = true;
        this.B[i].set(f.hw!, f.time!, 1, (f.id % 997) / 997);
      }
      this.near = want.slice(0, 2).map((q) => { const S = q.sheet!, a = (FALL_R - 1) * FALL_C * FALL_V, e = a + (FALL_C - 1) * FALL_V, m = a + (FALL_C >> 1) * FALL_V; let dx = -(S[e + 2] - S[a + 2]), dz = S[e] - S[a]; const l = Math.hypot(dx, dz) || 1, g = dx * S[m + 6] + dz * S[m + 7] < 0 ? -1 : 1; dx *= g / l; dz *= g / l; return [q.ix!, q.iz!, q.iy!, q.top - q.bottom, dx, dz, l / 2]; });
    }
    let any = false; for (let i = 0; i < NF; i++) { const f = this.slots[i]; this.B[i].z = f ? 1 : 0; if (f) { any = true; this.A[i].set(f.x - ox, f.z - oz, f.iy!, f.top - f.bottom); } } this.group.visible = any || this.warm;
    const Fs = (U.falls as any).array as THREE.Vector4[]; for (let i = 0; i < 2; i++) { const f = this.near[i]; if (f) { Fs[i * 2].set(f[0] - ox, f[1] - oz, f[2], f[3]); Fs[i * 2 + 1].set(f[4], f[5], f[6], 1); } else Fs[i * 2 + 1].w = 0; }
  }
  private near: number[][] = [];
  warm = false;
}
void min;
