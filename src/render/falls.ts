import * as THREE from 'three/webgpu';
import type { Waterfall } from '../sim/world';
import { FALL_C, FALL_J, FALL_R, FALL_V } from '../workers/chunk';
import { NEAR, U, canopyAt, dropTex, motion, mrt, noiseTex, skyColor, sunShadow, sunShadowV, tornTex, waveTex } from './core';
import { Discard, attribute, cross, dFdx, dFdy, dot, float, floor, fract, instanceIndex, int, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, step, storage, texture, uint, uniformArray, varying, vec2, vec3, vec4, vertexIndex } from './tsl';

const NF = 8, N = FALL_C * FALL_R, LAYERS = 3, BITS = 1500, PUFFS = 46;
/** Water with cover a over a film with cover f. */
const over = (c: any, film: any, f: any, a: any) => { const k = f.mul(a.oneMinus()), t = a.add(k); return vec4(c.mul(a).add(film.mul(k)).div(max(t, 1e-4)), t); };
const rnd = (n: any) => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** Falling water: three loose sheets that tear into clumps, thrown clumps and drops around them, splashes at the foot and mist. The foam on the pool is part of the water surface. Blended over the finished water. */
export class FallsGfx {
  readonly group = new THREE.Group(); private slots: (Waterfall | null)[] = Array(NF).fill(null);
  /** Two vec4 per grid point: x, y, z from the lip centre, metres along the lip; seconds of fall, distance to the side edge, direction away from the rock x, z. */
  private data = new THREE.StorageBufferAttribute(new Float32Array(NF * N * 16), 4); private sData = storage(this.data, 'vec4', NF * N * 4).toReadOnly();
  private A = Array.from({ length: NF }, () => new THREE.Vector4()); private B = Array.from({ length: NF }, () => new THREE.Vector4());
  /** a: lip x, z, pool height, drop. b: half width, fall time, on, seed. */
  private a = uniformArray(this.A, 'vec4'); private b = uniformArray(this.B, 'vec4');

  constructor(private depth: any) {
    const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * N * 3), 3));
    for (let s = 0; s < NF; s++) for (let j = 0; j < FALL_R - 1; j++) for (let i = 0; i < FALL_C - 1; i++) { const q = s * N + j * FALL_C + i; idx.push(q, q + FALL_C, q + 1, q + 1, q + FALL_C, q + FALL_C + 1); }
    g.setIndex(idx); const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); quad.setIndex([0, 1, 2, 1, 3, 2]);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, order: number) => { const o = new THREE.Mesh(geo, m); (o as any).count = n; o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; this.group.add(o); };
    const f = new THREE.BufferGeometry(), fi: number[] = []; f.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * FALL_C * FALL_J * 3), 3)); for (let s = 0; s < NF; s++) for (let j = 0; j < FALL_J - 1; j++) for (let i = 0; i < FALL_C - 1; i++) { const q = (s * FALL_J + j) * FALL_C + i; fi.push(q, q + FALL_C, q + 1, q + 1, q + FALL_C, q + FALL_C + 1); } f.setIndex(fi);
    add(f, this.boil(), 1, 11); add(g, this.sheet(), LAYERS, 12); add(quad, this.bits(), NF * BITS, 13); add(quad, this.mist(), NF * PUFFS, 14);
  }
  /** Colour is blended, its alpha keeps what shines through (the sky needs it). Where the water is thick its own motion replaces the one behind, or the temporal filter would smear it. */
  private mat(name: string, on: any, pos: any, was: any, frag: (P: any) => any, solid = 2, lift: any = 1) {
    const m = new THREE.NodeMaterial(); m.name = name; m.side = THREE.DoubleSide; m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = select(on, U.jvp.mul(vec4(pos, 1)).mul(vec4(1, 1, lift, 1)), vec4(0, 0, -1, 1)); const P = varying(pos), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(was, 1)));
    m.fragmentNode = mrt(() => { const zb = float(NEAR).div(max(texture(this.depth, screenCoordinate.xy.div(U.res)).level(0).r, 1e-6)), c = frag({ P, gap: zb.sub(now.w) }).toVar(); Discard(c.a.lessThan(0.004)); const own = select(c.a.greaterThan(solid), 1, 0); return [c, vec4(motion(now, prev), 0, own), vec4(0, 0, 0, own)]; }); // a normal of zero tells the temporal filter to trust the past less
    return m;
  }
  /** Torn water is white; seen against the sun it glows. */
  private lit(P: any, vis: any, shadow: any) { const V = normalize(P.sub(U.cam)); return U.ambTop.mul(vis.x).mul(0.62).add(U.sunCol.mul(shadow).mul(pow(saturate(dot(V, U.sunDir)), 4).mul(0.12).add(0.25))).add(U.flash.mul(0.5)); }

  /** White water between the foot of the free sheet and the rock, heaving where the jets strike. */
  private boil() {
    const s = int(vertexIndex.div(FALL_C * FALL_J)), vi = uint(s).mul(N * 2).add(N).add(vertexIndex.sub(uint(s).mul(FALL_C * FALL_J))), p = this.sData.element(vi.mul(2)).toVar(), q = this.sData.element(vi.mul(2).add(1)).toVar(), a = this.a.element(s), b = this.b.element(s), k = saturate(a.w.div(16)), xz = p.xz.add(a.xy), w = sin(xz.x.mul(1.9).add(U.time.mul(4.1))).add(sin(xz.y.mul(2.3).sub(U.time.mul(4.7)))).add(sin(xz.x.sub(xz.y).mul(3.1).add(U.time.mul(6.3))).mul(0.6)), rise = smoothstep(0, 0.35, p.w).mul(smoothstep(1, 0.6, p.w)), pos = vec3(xz.x, p.y.add(0.05).add(w.mul(0.09).add(0.16).mul(rise).mul(k)), xz.y);
    const E = varying(vec3(p.w, q.y, rise.mul(k))), vis = varying(canopyAt(pos.add(vec3(0, 0.5, 0)))), O = varying(q.zw);
    return this.mat('fallboil', b.z.greaterThan(0.5), pos, pos, ({ P, gap }) => {
      const g = P.xz.add(U.org), t = U.time, m = (c: number, sp: number, o: number) => { const pa = fract(t.mul(sp).add(o)); return texture(tornTex, g.sub(O.xy.mul(pa.sub(0.5).mul(1.4))).div(c).add(floor(t.mul(sp).add(o)).mul(0.37))).mul(pa.sub(0.5).abs().mul(-2).add(1)); }, A = m(2.9, 0.9, 0).add(m(2.9, 0.9, 0.5)).toVar(), B = m(0.9, 1.4, 0.2).add(m(0.9, 1.4, 0.7)).toVar(), f = A.r.mul(0.6).add(B.g.mul(0.4)), sh = sunShadow(P, vec3(O.x, 0.8, O.y), vis.y), al = smoothstep(0.24, 0.42, f.add(E.z.mul(0.25))).mul(smoothstep(0, 0.3, E.x)).mul(smoothstep(-0.2, 0.8, E.y.add(f.sub(0.5)))).mul(smoothstep(0, 0.12, gap));
      return vec4(this.lit(P, vis, sh).mul(mix(vec3(0.42, 0.5, 0.52), vec3(1.05, 1.06, 1.04), smoothstep(0.25, 0.7, f.mul(0.7).add(B.b.mul(0.3))))), al.mul(0.96));
    });
  }
  private sheet() {
    // Layer 0 runs down the rock, 1 and 2 fall freely, the last one in front, thinner and wider.
    const L = float(instanceIndex), hug = L.lessThan(0.5), s = int(vertexIndex.div(N)), vi = vertexIndex.add(uint(s).mul(N)).add(select(hug, uint(N), uint(0))).toVar(), p = this.sData.element(vi.mul(2)).toVar(), q = this.sData.element(vi.mul(2).add(1)).toVar(), a = this.a.element(s), b = this.b.element(s), t = q.x, f = saturate(a.z.add(a.w).sub(p.y).div(a.w)), dir = q.zw, u0 = float(vertexIndex.mod(FALL_C)).div(FALL_C - 1).mul(2).sub(1).mul(b.x), side = b.x.sub(u0.abs());
    // The jets part from each other as they fall; slow swinging keeps the outline alive.
    const front = L.sub(1).max(0), out = select(hug, 0.04, front.mul(0.3).mul(saturate(t.mul(1.6))).add(sin(u0.mul(1.3).add(L.mul(2.1)).add(U.time.mul(0.9)).sub(t.mul(3))).mul(0.16).mul(f)).add(front.mul(0.7).mul(f))), wide = u0.sign().mul(smoothstep(3, 0, side)).mul(f).mul(front.mul(0.6).add(0.3)), xz = p.xz.add(dir.mul(out)).add(vec2(dir.y.negate(), dir.x).mul(wide)).add(a.xy), pos = vec3(xz.x, p.y.add(L.mul(0.012)), xz.y);
    const fallV = select(hug, min(max(t, 0).mul(4), 4.5).add(0.6), max(t, 0).mul(9.81)), vel = vec3(dir.x.mul(select(hug, 0.4, 1.8)), fallV.negate(), dir.y.mul(select(hug, 0.4, 1.8))), was = pos.sub(vel.mul(U.dt));
    const V = varying(vec4(u0, t, q.y, f)), S = varying(vec4(b.w, L, b.x, a.w)), H = varying(vec2(select(hug, p.w, 0), select(hug, q.y, side))), vis = varying(canopyAt(pos)), Dr = varying(dir);
    return this.mat('fall', b.z.greaterThan(0.5), pos, was, ({ P, gap }) => {
      const u = V.x, tau = V.y, fall = V.w, hugs = S.y.lessThan(0.5), fr = S.y.sub(1).max(0), sd = S.x.mul(7.3).add(S.y.mul(3.7)), t0 = max(tau, 0), v = select(hugs, 3.4, sqrt(t0.mul(t0).mul(96.2).add(2.9))), born = U.time.sub(tau), drop = select(hugs, fall.mul(S.w), select(tau.lessThan(0), tau.mul(1.7), sqrt(t0.mul(t0).mul(4.905).pow(2).add(t0.mul(t0).mul(2.9))))), dist = P.sub(U.cam).length();
      // Clumps, threads and drops form anew on the way: they fall with the water, but do not stretch for ever. The two phases take turns, so nothing is ever averaged to grey.
      const wob = texture(noiseTex, vec2(u.mul(0.06).add(sd), born.mul(0.11))).level(1).r.sub(0.5).mul(select(hugs, 1.6, 1.0)).mul(saturate(tau.mul(0.8))), x = u.add(wob), k = 1.9, ph = U.time.mul(k).add(texture(noiseTex, vec2(u.mul(0.09), sd)).level(2).g.mul(0.35)), pa = fract(ph), pb = fract(ph.add(0.5)), ca = floor(ph), cb = floor(ph.add(0.5)).add(0.3), w = pa.sub(0.5).abs().mul(2).toVar(), wa = saturate(w.oneMinus().mul(2.4)), wb = saturate(w.mul(2.4));
      const fly = (tex: any, sx: number, sy: number, o: number, up = 0) => { const at = (h: any, c: any) => texture(tex, vec2(x.div(sx).add(c.mul(0.37)).add(sd.mul(o)), drop.sub(up).sub(v.mul(h.sub(0.5).div(k))).div(sy).add(c.mul(0.61)))); return max(at(pa, ca).mul(wa), at(pb, cb).mul(wb)); };
      const big = fly(dropTex, 5.2, 11, 1).toVar(), mid = fly(dropTex, 1.7, 3.1, 1.7).toVar(), fine = fly(dropTex, 0.62, 1.05, 2.3).toVar(), grain = fly(tornTex, 1.3, 2.2, 0.7).toVar(), upper = fly(dropTex, 5.2, 11, 1, -0.4).b;
      // How much water there is: dense in the middle of a jet, thinner towards its torn borders and with the time of fall.
      const early = texture(tornTex, vec2(x.mul(0.9).sub(sd), born.mul(1.25))), ragged = grain.r.sub(0.45).mul(1.1).add(big.b.sub(0.35).mul(1.3)).mul(fall.mul(0.9).add(0.25)), inJet = V.z.add(ragged).add(fall.mul(mix(0.5, 1.1, fr))), full = smoothstep(2, 12, S.z), core = smoothstep(-0.05, mix(0.5, 2.4, fall), inJet).toVar();
      // On the rock the water keeps to its own few runs and bursts where it hits a ledge.
      const notch = smoothstep(0.22, 0.6, texture(noiseTex, vec2(x.mul(0.23).add(sd), born.mul(0.05))).r.mul(0.5).add(texture(noiseTex, vec2(x.mul(0.61).sub(sd), born.mul(0.09))).g.mul(0.5))).mul(0.72).add(mix(0.36, 0.38, full)); const run = texture(noiseTex, vec2(u.add(texture(noiseTex, vec2(drop.mul(0.05), sd)).level(1).g.sub(0.5).mul(2.4)).mul(0.19).add(sd), drop.mul(0.013))).r, hit = H.x.mul(grain.r.add(0.5)), amount = select(hugs, smoothstep(0.5, 0.78, run).mul(0.75).add(hit.mul(0.9)).mul(smoothstep(0, 0.6, H.y)), core.mul(mix(1, 0.6, smoothstep(0.03, 0.75, fall))).mul(mix(1, notch, smoothstep(-0.1, 0.5, tau))).mul(fr.mul(-0.38).add(1))).toVar(), fast = select(hugs, 1, smoothstep(0.1, 0.55, tau)).toVar();
      const close = smoothstep(7, 2, dist), clump = mix(max(big.b, mid.b.mul(0.85)).mul(0.6).add(grain.r.mul(0.4)), max(mid.b, fine.b).mul(0.4).add(max(fine.r, fine.a).mul(0.28)).add(grain.r.mul(0.36)), close), th = float(1).sub(amount).mul(0.72).add(mix(0.03, 0.17, saturate(fall.mul(2.5)))), body = smoothstep(th, th.add(mix(0.2, 0.09, fast)), mix(early.r.mul(0.5).add(0.45), clump, fast)), some = amount.mul(1.25).min(0.95).oneMinus();
      const thread = smoothstep(some.mul(0.8), some.mul(0.8).add(0.22), max(mid.g, fine.g.mul(0.8))).mul(0.85), beads = smoothstep(some.mul(0.95), some.mul(0.95).add(mix(0.15, 0.5, close)), max(max(fine.r, mid.r), fine.a.mul(0.8))), loose = max(thread, beads.mul(0.85)).mul(smoothstep(0.02, 0.14, amount)).mul(fast);
      // Bundles have a round body: their height along the lip gives a lit and a shaded side, and a soft milky core under the drops.
      const rope = (o: number) => texture(noiseTex, vec2(x.add(o).mul(0.62).add(sd), born.mul(0.35).add(drop.mul(0.012)))).b.mul(0.62).add(texture(noiseTex, vec2(x.add(o).mul(1.7).sub(sd), born.mul(0.8).add(drop.mul(0.03)))).r.mul(0.38)), r0 = rope(0).toVar(), along = vec3(Dr.y.negate(), 0, Dr.x), nR = normalize(vec3(Dr.x, 0.25, Dr.y).sub(along.mul(rope(0.05).sub(r0).mul(9)))), round = smoothstep(-0.35, 0.85, dot(nR, normalize(U.sunDir.add(vec3(Dr.x, 0.3, Dr.y).mul(0.6))))), milk = amount.mul(1.2).min(1).mul(smoothstep(0.25, 0.68, r0.mul(0.7).add(mix(big.b, mid.b, close).mul(0.35)))).mul(fast);
      const sides = smoothstep(-0.3, 0.15, H.y.add(ragged)), lip = select(hugs, smoothstep(-0.02, 0, tau), smoothstep(-1.55, -0.85, tau.add(early.g.sub(0.5).mul(0.5)))), foot = smoothstep(1.0, 0.94, fall.add(clump.sub(0.5).mul(0.1)));
      // At the lip the water is still whole: a thin glassy bend with first white threads. It breaks up at once.
      const N0 = normalize(vec3(Dr.x, float(0.35).add(smoothstep(0.35, -0.6, tau).mul(1.6)), Dr.y)), wv = texture(waveTex, vec2(x.mul(0.35), born.mul(0.8))).rg.sub(0.5), n = normalize(N0.add(vec3(Dr.y.negate(), 0, Dr.x).mul(wv.x.mul(1.1))).add(vec3(0, wv.y.mul(0.6), 0))), Vw = normalize(U.cam.sub(P)), sh = sunShadow(P, vec3(Dr.x, 0.3, Dr.y).mul(2), vis.y), sun = this.lit(P, vis, sh);
      const fres = pow(float(1).sub(saturate(dot(n, Vw).abs())), 5).mul(0.9).add(0.04), Rf = Vw.negate().add(n.mul(dot(n, Vw).mul(2))), glass = U.waterAlb.mul(U.sunCol.mul(mix(vis.y, sh, 0.55)).mul(U.sunDir.y.max(0.1).mul(0.75)).add(U.ambTop.mul(vis.x).mul(0.9))).add(skyColor(vec3(Rf.x, Rf.y.abs(), Rf.z)).mul(vis.x).mul(fres)).add(U.sunCol.mul(sh).mul(pow(saturate(dot(n, normalize(Vw.add(U.sunDir)))), 300)).mul(0.6));
      const torn = select(hugs, 1, saturate(smoothstep(mix(0.62, 0.05, smoothstep(-0.6, 0.3, tau)), mix(0.8, 0.35, smoothstep(-0.6, 0.3, tau)), early.r.mul(0.55).add(early.b.mul(0.45))).add(smoothstep(0.25, 0.6, tau))));
      // Light: plumes are bright in front and grey in the hollows between them; drops give the grain. Water further back lies in the shade of the water before it.
      const relief = saturate(big.b.sub(upper).mul(2.6).add(0.42)), thick = smoothstep(th, th.add(0.4), clump), spark = max(beads, thread), shade = relief.mul(0.28).add(thick.mul(0.24)).add(grain.b.mul(0.26)).add(max(mid.b, max(fine.r, fine.g)).mul(0.3)), lum = mix(select(hugs, 0.22, 0.05), 1.62, pow(saturate(max(mix(shade, max(shade, 0.72), spark.mul(body.oneMinus())), body.oneMinus().mul(0.5))), 1.35)).mul(mix(0.5, 1.22, round)), white = mix(vec3(0.55, 0.64, 0.69), vec3(1, 1, 0.985), saturate(shade.mul(1.7))).mul(lum).mul(sun).mul(select(hugs, 0.62, fr.mul(0.18).add(0.82))).mul(select(hugs, 1, mix(thick.mul(-0.5).add(0.85), 1, smoothstep(-0.35, 0.3, dot(Vw.xz, Dr))))); // from behind, the curtain is in its own shade
      const near = max(max(body.mul(0.96), milk.mul(0.78)), loose), veil = amount.mul(0.9), al = mix(select(S.y.sub(1).abs().lessThan(0.5), smoothstep(-0.25, 0.25, Vw.y).mul(0.5).add(0.38), 0).mul(smoothstep(-0.1, 0.35, V.z)), mix(near, veil, smoothstep(35, 110, dist)), torn);
      // Rock behind the fall is dark and shines with a film of running water.
      const wf = texture(waveTex, vec2(u.div(0.7), drop.div(1.5).sub(U.time.mul(0.5)))).rg.sub(0.5), nF = normalize(vec3(Dr.x, 0.35, Dr.y).add(along.mul(wf.x.mul(2.6))).add(vec3(0, wf.y.mul(2.6), 0))), rF = Vw.negate().add(nF.mul(dot(nF, Vw).mul(2))), face = select(hugs, smoothstep(0.05, 0.3, dot(normalize(cross(dFdx(P), dFdy(P))), Vw).abs()), 1).toVar(), wetF = select(hugs, face.mul(smoothstep(-0.2, 0.7, H.y.add(ragged)).mul(smoothstep(0.7, 0.2, gap)).mul(smoothstep(0, 0.1, fall)).mul(step(0, tau)).mul(0.38)), 0), film = skyColor(vec3(rF.x, rF.y.abs(), rF.z)).mul(vis.x).mul(pow(float(1).sub(saturate(dot(nF, Vw))), 4).mul(0.8).add(0.05)).add(U.sunCol.mul(sh).mul(pow(saturate(dot(nF, normalize(Vw.add(U.sunDir)))), 90)).mul(0.9));
      return over(mix(glass, white, torn), film, wetF, saturate(al).mul(sides).mul(lip).mul(foot).mul(smoothstep(0.0, 0.07, gap)).mul(smoothstep(0.8, 3.2, dist)).mul(face));
    }, 0.4, select(t.lessThan(0.2).and(hug.not()), 1.04, 1)); // the smooth part lies on the river: a little nearer in depth, so that the river does not cut through it
  }
  /** A place on the path of the water: column 0..1 along the lip, seconds since the lip. Gives position and direction away from the rock. */
  private path(s: any, col: any, tau: any, T: any, rock: any = uint(0)) {
    const c = col.clamp(0, 0.9999).mul(FALL_C - 1), i = floor(c), r = tau.div(T).clamp(0, 0.9999).mul(FALL_R - 1 - FALL_J).add(FALL_J), j = floor(r), at = (di: number, dj: number) => uint(s).mul(N * 2).add(rock).add(uint(j).add(dj).mul(FALL_C)).add(uint(i).add(di)).mul(2);
    const e = (o: number) => mix(mix(this.sData.element(at(0, 0).add(o)), this.sData.element(at(1, 0).add(o)), c.sub(i)), mix(this.sData.element(at(0, 1).add(o)), this.sData.element(at(1, 1).add(o)), c.sub(i)), r.sub(j));
    return { p: e(0).toVar(), q: e(1).toVar() };
  }
  /** Loose water: 0 = clumps torn off the sheet, 1 = drops around it, 2 = splashes thrown up at the foot. Every piece is a pure function of its number and the time. */
  private bits() {
    const id = float(instanceIndex), s = int(instanceIndex.div(BITS)), a = this.a.element(s), b = this.b.element(s), h = (k: number) => rnd(id.mul(0.7311).add(k * 17.31)), kind = floor(h(9).mul(3)), fall = kind.lessThan(1.5), clumpy = kind.lessThan(0.5), T = b.y, k = saturate(a.w.div(16)), corner = attribute('position', 'vec3');
    const span = select(fall, T.sub(0.12), mix(0.55, 1.5, h(1)).mul(k.mul(0.75).add(0.35))), cyc = U.time.div(span).add(h(2)), n = floor(cyc), age = fract(cyc).mul(span).toVar(), g = (q: number) => rnd(id.mul(0.7311).add(n.mod(97).mul(3.17)).add(q * 7.7));
    const tau = select(fall, age.add(0.12), T), ledge = fall.not().and(h(11).lessThan(0.55)), { p, q } = this.path(s, g(1), select(ledge, g(8).mul(T), tau), T, select(ledge, uint(N), uint(0))), f = tau.div(T), edge = smoothstep(0, 1, q.y), dir = q.zw, side = vec2(dir.y.negate(), dir.x), a1 = g(2), a2 = g(3).sub(0.5);
    // Drops leave the sheet outwards and sideways; splashes fly up and out in an arc.
    const v0 = select(ledge, mix(0.4, 3, g(4)), mix(1.5, 8.5, g(4).mul(g(4)))).mul(k.mul(0.75).add(0.25)), hv = select(ledge, mix(0.5, 2.2, a1), mix(0.4, 3.4, a1)).mul(k.mul(0.7).add(0.3)), outV = select(fall, a1.mul(select(clumpy, 0.9, 1.7)).mul(f.mul(f)).add(0.12), hv.mul(age)), sideV = select(fall, a2.mul(select(clumpy, 0.7, 2.6)).mul(f), a2.mul(5).mul(age).mul(k)), y = select(fall, p.y.add(g(5).sub(0.4).mul(0.5).mul(f)), select(ledge, p.y, a.z).add(v0.mul(age)).sub(age.mul(age).mul(4.905)));
    const xz = p.xz.add(a.xy).add(dir.mul(outV)).add(side.mul(sideV)), c = vec3(xz.x, y, xz.y), vel = select(fall, vec3(dir.x.mul(1.8), tau.mul(-8.6), dir.y.mul(1.8)), vec3(dir.x.mul(hv), v0.sub(age.mul(9.81)), dir.y.mul(hv)).add(vec3(side.x, 0, side.y).mul(a2.mul(5).mul(k))));
    const cd = c.sub(U.cam), dist = cd.length(), F = cd.div(max(dist, 0.01)), sp = max(vel.length(), 0.01), up = vel.div(sp), across = normalize(cross(F, up).add(vec3(1e-4, 0, 0)));
    const life = select(fall, float(1), age.div(span)), r0 = select(clumpy, mix(0.04, 0.17, g(6).mul(g(6))).mul(k.mul(0.6).add(0.4)), select(fall, mix(0.006, 0.02, g(6)), mix(0.03, 0.13, g(6)).mul(life.mul(2.4).add(0.7)).mul(k.mul(0.8).add(0.3)))), r = max(r0.mul(select(ledge, 0.55, 1)), dist.mul(0.0009)), ln = r.mul(select(clumpy, mix(2, 4.5, g(7)), mix(1.1, 1.8, g(7)))).add(sp.mul(0.012).mul(smoothstep(4, 22, dist).mul(0.85).add(0.15)));
    const pos = c.add(across.mul(corner.x.mul(r))).add(up.mul(corner.y.mul(ln))), few = h(10).lessThan(saturate(b.x.mul(a.w).div(select(kind.greaterThan(1.5), 60, 260))).mul(0.95).add(0.05)).and(ledge.not().or(p.w.greaterThan(g(12).mul(0.6).add(0.12))));
    const Q = varying(vec4(corner.xy, g(8), select(clumpy, 0, select(fall, 1, 2)))), vis = varying(canopyAt(c)), shd = varying(sunShadowV(c, vec3(dir.x, 0.2, dir.y).mul(1.5), canopyAt(c).y)), al = varying(select(fall, smoothstep(0.12, 0.4, f).mul(edge.mul(0.8).add(0.2)), smoothstep(1, 0.35, life).mul(edge)).mul(saturate(r0.div(r)).mul(0.85).add(0.1)).mul(smoothstep(r0.mul(22).add(1), r0.mul(60).add(3), dist)));
    return this.mat('fallbits', b.z.greaterThan(0.5).and(few).and(y.greaterThan(a.z.sub(0.1))), pos, pos.sub(vel.mul(U.dt)), ({ P, gap }) => {
      const e = saturate(float(1).sub(dot(Q.xy, Q.xy))), nz = texture(noiseTex, Q.xy.mul(vec2(0.24, 0.4)).add(Q.z.mul(7.3))), rag = smoothstep(0.4, 0.95, nz.g.mul(0.6).add(nz.b.mul(0.4)).add(e.mul(0.6)).sub(0.32)), drop = smoothstep(0, 0.5, e), soft = select(Q.w.lessThan(0.5), rag.mul(smoothstep(0, 0.7, e)).mul(0.8), select(Q.w.lessThan(1.5), drop, rag.mul(e).mul(e).mul(0.8)));
      return vec4(this.lit(P, vis, shd).mul(mix(0.6, 1.05, nz.r.mul(0.6).add(Q.y.mul(0.2)).add(0.2))), soft.mul(al).mul(smoothstep(0, 0.15, gap)).mul(0.9));
    }, 0.6);
  }
  private mist() {
    const id = float(instanceIndex), s = int(floor(id.div(PUFFS))), a = this.a.element(s), b = this.b.element(s), n = (k: number) => rnd(id.add(k * 17.31)), k = saturate(a.w.div(20)).toVar(), life = fract(U.time.mul(mix(0.1, 0.24, n(1)).div(k.mul(0.8).add(0.5))).add(n(2))).toVar(), corner = attribute('position', 'vec3'), { p, q } = this.path(s, n(4), b.y, b.y), dir = q.zw;
    const tall = n(10).lessThan(0.3).and(a.w.greaterThan(12)), go = life.mul(mix(0.6, 7.5, n(3).mul(n(3)))).mul(k.add(0.25)), xz = p.xz.add(a.xy).add(dir.mul(go.sub(k.mul(0.8)))).add(vec2(dir.y.negate(), dir.x).mul(n(5).sub(0.5).mul(life).mul(5).mul(k))).add(U.wind.xy.mul(life.mul(U.wind.z).mul(1.8).mul(k.add(0.3)))), y = a.z.add(select(tall, life.sqrt().mul(a.w).mul(mix(0.5, 1.2, n(6))), life.mul(mix(0.3, 5.2, n(6).mul(n(6)))).mul(k.add(0.12)))).add(k.mul(0.5).add(0.1)), ctr = vec3(xz.x, y, xz.y), high = n(10).lessThan(0.3).and(a.w.greaterThan(12)), R = mix(0.5, 2.5, life.sqrt()).mul(mix(0.75, 1.55, n(7))).mul(k.mul(0.95).add(0.22)).mul(select(high, 1.9, 1));
    const f = normalize(ctr.sub(U.cam)), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f), pos = ctr.add(r.mul(corner.x).add(u.mul(corner.y)).mul(R)), Q = varying(vec4(corner.xy, life, n(8))), thin = varying(select(high, 0.34, 1)), V2 = canopyAt(ctr), vis = varying(V2), shd = varying(sunShadowV(ctr, vec3(dir.x, 0.5, dir.y), V2.y)), near = varying(smoothstep(1.5, 8, ctr.sub(U.cam).length().sub(R.mul(0.5)))), wide = n(9).lessThan(saturate(b.x.div(7)).mul(0.75).add(0.25));
    return this.mat('fallmist', b.z.greaterThan(0.5).and(wide), pos, pos, ({ P, gap }) => {
      const e = saturate(float(1).sub(dot(Q.xy, Q.xy))), nz = texture(noiseTex, Q.xy.mul(0.13).add(Q.w.mul(9)).add(vec2(0, Q.z.mul(-0.25)))).r.mul(0.55).add(texture(noiseTex, Q.xy.mul(0.34).add(Q.w.mul(5)).sub(vec2(0, Q.z.mul(0.45)))).g.mul(0.45));
      return vec4(this.lit(P, vis, shd).mul(mix(0.78, 1, nz)), e.mul(smoothstep(0.28, 0.85, nz.add(e.mul(0.28)))).mul(smoothstep(0, 0.08, Q.z)).mul(smoothstep(1, 0.3, Q.z)).mul(smoothstep(0, 1.2, gap)).mul(near).mul(thin).mul(0.54));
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
        this.slots[i] = f; this.wait = 0; (this.data.array as Float32Array).set(f.sheet!, i * N * FALL_V * 2); this.data.addUpdateRange(i * N * FALL_V * 2, N * FALL_V * 2); this.data.needsUpdate = true;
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
