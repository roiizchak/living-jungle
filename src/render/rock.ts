import * as THREE from 'three/webgpu';
import { BED, jointDir, type Rock } from '../sim/rock';
import type { World } from '../sim/world';
import { MAT } from '../workers/paint';
import { U, canopyAt, ign, motion, mrt, noiseTex, shade, sprayAt } from './core';
import { Fn, If, attribute, dFdx, dFdy, dot, float, floor, int, log2, max, min, mix, normalize, pow, renderGroup, saturate, screenCoordinate, select, smoothstep, sqrt, texture, uint, uniform, varying, vec2, vec3, vec4 } from './tsl';

/** Same numbers as h2, line and cell in sim/rock.ts, so the fine cracks drawn here run along the real joints. */
const h2 = Fn(([a, b]: any) => { const h = uint(a).mul(uint(0x9e3779b1)).bitXor(uint(b).mul(uint(0x85ebca6b))).toVar(); h.assign(h.bitXor(h.shiftRight(15)).mul(uint(0xc2b2ae35))); h.assign(h.bitXor(h.shiftRight(13)).mul(uint(0x27d4eb2f))); return float(h.bitXor(h.shiftRight(16))).div(4294967296); }, { a: 'int', b: 'int', return: 'float' } as any);
/** x = cell index, y = metres to the lower border, z = to the upper border. */
const cell = Fn(([v, salt, size]: any) => { const i0 = floor(v.div(size)), l0 = i0.add(h2(int(i0), salt).mul(0.6)).mul(size), i = select(v.lessThan(l0), i0.sub(1), i0).toVar(), a = i.add(h2(int(i), salt).mul(0.6)).mul(size), b = i.add(1).add(h2(int(i).add(1), salt).mul(0.6)).mul(size); return vec3(i, v.sub(a), b.sub(v)); }, { v: 'float', salt: 'int', size: 'float', return: 'vec3' } as any);

interface Entry { ci: number; cj: number; lo: number; hi: number; geo: THREE.BufferGeometry[]; main: THREE.Mesh[]; shadow: THREE.Mesh[][]; /** Buffers on the GPU after a few frames; then the arrays here are let go. */ data: { array: any }[] | null; seen: number }
/** Positions are stored modulo WRAP, so all chunks share one offset and need no uniform of their own. */
const NO_SPHERE = new THREE.Sphere(); // else three.js walks through all points to make one
const WRAP = 4096, wrap = (v: number) => ((v % WRAP) + WRAP) % WRAP;
/** Bed whose blocks a bed shares; see root in sim/rock.ts. */
const root = Fn(([k]: any) => { const own = h2(k, int(23)).lessThan(0.42), below = h2(k.sub(1), int(23)).lessThan(0.42); return select(own.and(below.not()), k.sub(1), k); }, { k: 'int', return: 'int' } as any);
/** Draws the detailed rock of the loaded chunks: one mesh per chunk and level, all with one material. */
export class RockGfx {
  readonly group = new THREE.Group(); readonly shadow = [0, 1, 2].map(() => new THREE.Group());
  private all = new Set<Entry>(); private mat: THREE.Material; private shMat: THREE.Material[];
  /** Direction of the first joint set in the ground plane. */
  private dir = uniform(new THREE.Vector2(1, 0));
  private org = uniform(new THREE.Vector2()).setGroup(renderGroup); private hidden: THREE.Object3D[][] = [];
  private place() { const p = attribute('position', 'vec3'), d = p.xz.sub(this.org), q = d.sub(floor(d.div(WRAP).add(0.5)).mul(WRAP)); return vec3(q.x, p.y, q.y); }
  constructor(private tex: any, private texN: any, w: World) {
    this.dir.value.set(...jointDir(w));
    this.mat = this.material(); this.shMat = [0, 1, 2].map((i) => { const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'rockShadow' + i; m.vertexNode = U.sh[i].mul(vec4(this.place(), 1)); m.fragmentNode = vec4(0); return m; });
    // One hidden triangle, so the pipelines are built during loading.
    const e = this.add(0, 0, 0, 0, { pos: new Float32Array(9), joint: new Float32Array(9), info: new Uint8Array(24), index: new Uint32Array([0, 1, 2, 0, 1, 2]), fine: 3 }); this.all.delete(e); this.hidden = [e.main, ...e.shadow];
  }
  add(ci: number, cj: number, lo: number, hi: number, m: Rock['mesh']): Entry {
    const X = wrap(ci * 64), Z = wrap(cj * 64); for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] += X; m.pos[i + 2] += Z; }
    const at = { position: new THREE.BufferAttribute(m.pos, 3), joint: new THREE.BufferAttribute(m.joint, 3) }, ib = new THREE.InterleavedBuffer(m.info, 8), index = new THREE.BufferAttribute(m.index, 1);
    const geo = [[0, m.fine], [m.fine, m.index.length - m.fine]].map(([s, n]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', at.position); g.setAttribute('joint', at.joint); g.setAttribute('nrm', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); g.setAttribute('info', new THREE.InterleavedBufferAttribute(ib, 4, 4, true)); g.setIndex(index); g.setDrawRange(s, n); g.boundingSphere = NO_SPHERE; return g; });
    const mesh = (g: THREE.BufferGeometry, mt: THREE.Material) => { const o = new THREE.Mesh(g, mt); o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; return o; };
    const e: Entry = { ci, cj, lo, hi, geo, main: geo.map((g) => mesh(g, this.mat)), shadow: this.shMat.map((s) => geo.map((g) => mesh(g, s))), data: [at.position, at.joint, ib, index], seen: 0 }; this.all.add(e); m.pos = m.joint = new Float32Array(0); m.info = new Uint8Array(0); m.index = new Uint32Array(0); return e;
  }
  drop(e: Entry) { this.all.delete(e); for (const g of e.geo) g.dispose(); }
  /** Per frame: only what is seen is in the scene. view 0 = eye, 1..3 = shadow cascades. */
  update(ox: number, oz: number, cx: number, cz: number, visible: (v: number, x: number, z: number, lo: number, hi: number) => boolean) {
    this.org.value.set(wrap(ox), wrap(oz)); const to = [this.group, ...this.shadow]; to.forEach((g, i) => { g.children = [...this.hidden[i]]; });
    for (const e of this.all) {
      const x = e.ci * 64 - ox + 32, z = e.cj * 64 - oz + 32, d = Math.hypot(Math.max(Math.abs(x - cx) - 32, 0), Math.max(Math.abs(z - cz) - 32, 0)), l = d < 75 ? 0 : 1;
      for (let v = 0; v < 4; v++) if (visible(v, x, z, e.lo, e.hi)) { const o = (v ? e.shadow[v - 1] : e.main)[v === 3 ? 1 : l]; o.visible = true; to[v].children.push(o); if (!v && e.data && ++e.seen > 5) { for (const a of e.data) a.array = new a.array.constructor(0); e.data = null; } }
    }
  }

  private material() {
    const m = new THREE.NodeMaterial(); m.name = 'rock';
    const p = this.place().toVar(); m.vertexNode = U.jvp.mul(vec4(p, 1));
    const P = varying(p), Nv = varying(attribute('nrm', 'vec4').mul(2).sub(1)), J = varying(attribute('joint', 'vec3')), I = varying(attribute('info', 'vec4')), now = varying(U.vp.mul(vec4(p, 1))), prev = varying(U.pvp.mul(vec4(p, 1))), vis = varying(canopyAt(p));
    m.fragmentNode = mrt(() => {
      const far = U.cam.sub(P).length(), nf = normalize(dFdx(P).cross(dFdy(P))), ns = normalize(Nv.xyz).toVar(), aoV = Nv.w.mul(0.5).add(0.5), wet0 = max(I.x, sprayAt(P).mul(0.85)).toVar(), top = I.y, q3 = vec3(P.x.add(U.org.x), P.y, P.z.add(U.org.y)), px = max(dFdx(P).length(), dFdy(P).length()), V = normalize(U.cam.sub(P)).toVar();
      // Flat parts keep their smooth normal; next to an edge the triangle's own one, so edges stay hard.
      const n0 = normalize(mix(ns, nf, smoothstep(0.015, 0.12, float(1).sub(dot(ns, nf))).mul(0.85))).toVar();
      // One projection axis per pixel, chosen by chance near the borders; the temporal filter blends them.
      const w3 = pow(normalize(mix(ns, nf, smoothstep(0.04, 0.16, float(1).sub(dot(ns, nf))))).abs(), vec3(6)), rn = ign(screenCoordinate.xy.add(31)).mul(w3.x.add(w3.y).add(w3.z)), ax = rn.lessThan(w3.x).toVar(), ay = rn.greaterThan(w3.x.add(w3.z)).toVar();
      const dx = dFdx(P).toVar(), dy = dFdy(P).toVar(), pick = (v: any) => select(ax, v.zy, select(ay, v.xz, v.xy)), uv0 = pick(q3).toVar(), gx = pick(dx).toVar(), gy = pick(dy).toVar(), /* One skewed plane for the slow masks: colours run on across edges and facets instead of changing with the projection. */ skew = (v: any) => vec2(v.x.mul(0.8).add(v.y.mul(0.6)), v.z.mul(0.8).sub(v.y.mul(0.55))), sk = skew(q3).toVar(), sx = skew(dx).toVar(), sy = skew(dy).toVar(), noise = (k: number) => texture(noiseTex, sk.div(k)).grad(sx.div(k), sy.div(k));
      const nA = noise(7.3).toVar(), nB = noise(1.9).toVar(), nC = texture(noiseTex, q3.xz.div(41).add(q3.y.div(67))).toVar();
      // Joints: the same cells as the shape, with a little wobble.
      const wob = nB.rgb.sub(0.5).mul(0.11), a = J.x.add(wob.x), b = J.y.add(wob.y), s = J.z.add(wob.z), S = cell(s, int(11), float(BED)).toVar(), kb = int(S.x), k = root(kb).toVar(), size = float(0.95).add(h2(k, int(17)).mul(h2(k, int(18))).mul(1.9)).add(h2(k, int(19)).mul(0.35)), A = cell(a, k.mul(7).add(21), size).toVar(), B = cell(b, k.mul(7).add(22), size).toVar();
      const hx = a.add(b.mul(0.73)).toVar(), flat = (n: any) => sqrt(max(float(1).sub(n.mul(n)), 0.02)), dA = min(A.y, A.z).div(flat(dot(n0, vec3(this.dir.x, 0, this.dir.y)))), dB = min(B.y, B.z).div(flat(dot(n0, vec3(this.dir.y.negate(), 0, this.dir.x)))), dS = min(select(k.lessThan(kb), float(9), S.y), select(root(kb.add(1)).equal(kb), float(9), S.z)).div(flat(n0.y));
      const id = h2(int(A.x).mul(31).add(k), int(B.x).mul(17).add(3)).toVar(), bedT = h2(k, int(31)).toVar(), w = mix(0.006, 0.03, nA.b), line = (d: any, o: any) => smoothstep(w.add(px.mul(0.8)), w.mul(0.2), d).mul(o).mul(saturate(w.mul(2.2).div(px))), open = smoothstep(0.35, 0.62, nA.a.mul(0.6).add(nC.a.mul(0.4))).mul(0.75).add(0.25);
      const crack = max(max(line(dA, open), line(dB, open)), line(dS, open)).toVar(), rim = smoothstep(0.16, 0.0, min(min(dA, dB), dS)).mul(open);
      // Every block shows another part of the texture, so nothing repeats; close by it gets real depth: the eye's ray is followed into the relief.
      const uv = uv0.add(vec2(id.mul(7.7), bedT.mul(5.3).add(id.mul(3.1)))).toVar(), slope = ns.y.add(nA.g.sub(0.5).mul(0.25)), near = smoothstep(9, 5, far);
      If(near.greaterThan(0.01), () => {
        const lv = max(log2(px.mul(1024 / 2.7)), 0), Vp = pick(V).div(max(select(ax, V.x, select(ay, V.y, V.z)).abs(), 0.5)).mul(0.08 / 6).mul(near), st = ign(screenCoordinate.xy.add(7)).toVar(), t = Vp.mul(st).toVar(), go = float(1).toVar(), was = float(-0.4).toVar();
        for (let i = 0; i < 6; i++) { const over = texture(this.tex, uv.sub(t).div(2.7)).depth(int(MAT.rock)).level(lv).a.add(st.add(i).div(6)).sub(1).toVar(), hit = over.greaterThan(0); t.addAssign(Vp.mul(go).mul(select(hit, over.negate().div(max(over.sub(was), 0.02)).max(-1), i < 5 ? 1 : 0))); go.mulAssign(select(hit, 0, 1)); was.assign(over); }
        uv.subAssign(t);
      });
      const tx = (l: number, s: number) => texture(this.tex, uv.div(s)).depth(int(l)).grad(gx.div(s), gy.div(s)), tn = (l: number, s: number) => texture(this.texN, uv.div(s)).depth(int(l)).grad(gx.div(s), gy.div(s));
      // Some beds are split into thin courses, each a little further out or in than the next, with a shadow line under it.
      const T = cell(s.add(nA.g.sub(0.5).mul(0.14)).add(nB.a.sub(0.5).mul(0.05)), int(51), float(0.34)).toVar(), course = smoothstep(0.35, 0.5, h2(k, int(37)).add(nC.g.sub(0.5).mul(0.6))).mul(smoothstep(0.75, 0.35, ns.y.abs())).mul(smoothstep(0.07, 0.025, px)).toVar(), tc = h2(int(T.x), int(int(A.x).mul(3).add(int(B.x)))).toVar(), notch = smoothstep(0.045, 0.0, T.z).mul(smoothstep(0.35, 0.8, tc)).mul(course).toVar();
      const c1 = tx(MAT.rock, 2.7).toVar(), c2 = tx(MAT.rock, 0.71).toVar(), d1 = tn(MAT.rock, 2.7).toVar(), d2 = tn(MAT.rock, 0.71), hgt = c1.a.mul(0.7).add(c2.a.mul(0.3)).toVar(), wall = smoothstep(0.75, 0.35, ns.y.abs()).toVar();
      const lam = texture(noiseTex, vec2(s.mul(2.6), a.add(b).mul(0.16))).grad(vec2(px.mul(2.6), 0), vec2(0, px.mul(0.16))).r.mul(0.6).add(texture(noiseTex, vec2(s.mul(0.9).add(0.4), a.sub(b).mul(0.1))).grad(vec2(px.mul(0.9), 0), vec2(0, px.mul(0.1))).g.mul(0.4)).toVar();
      // Colour: grey limestone, warmer and cooler beds, single blocks, big pale and dark areas; faces that broke off lately are pale and clean.
      const fresh = smoothstep(0.8, 0.86, id.add(nA.b.sub(0.5).mul(0.12))).mul(wall).mul(wet0.oneMinus().mul(0.7).add(0.3)).toVar(), old = smoothstep(0.32, 0.55, nC.r.mul(0.5).add(nA.a.mul(0.35)).add(hgt.mul(0.15))).mul(fresh.oneMinus()).toVar();
      const alb = c1.rgb.mul(c2.rgb.mul(2.8).add(0.42)).mul(mix(vec3(1.06, 0.99, 0.88), vec3(0.95, 1.0, 1.05), smoothstep(0.25, 0.75, bedT.mul(0.5).add(nC.g.mul(0.5))))).mul(mix(0.82, 1.22, bedT)).mul(mix(0.86, 1.14, id)).mul(1.5).mul(mix(1, mix(0.8, 1.2, smoothstep(0.25, 0.75, lam)), wall)).toVar();
      alb.mulAssign(mix(vec3(1.12), vec3(0.5, 0.52, 0.53), old.mul(0.85))); alb.mulAssign(mix(vec3(1), vec3(0.6, 0.57, 0.5), smoothstep(0.45, 0.85, ns.y))); alb.assign(mix(alb, alb.mul(vec3(1.25, 1.17, 1.05)), fresh));
      // Within arm's reach a third, finer layer of grain and pits.
      const close = smoothstep(4.5, 1.2, far), fine = vec2(0).toVar(); If(close.greaterThan(0.01), () => { const c3 = tx(MAT.rock, 0.19); fine.assign(tn(MAT.rock, 0.19).xy.sub(0.5).mul(close).mul(0.9)); alb.mulAssign(mix(vec3(1), c3.rgb.mul(4.6).add(0.12), close.mul(0.65))); });
      // Water: runs down in narrow bands. Black where it seeps, white where lime comes out, rust under the joints. Bands break up on the relief.
      const hw0 = hx.add(nB.g.sub(0.5).mul(0.5)).add(nA.a.sub(0.5).mul(1.2)), band = (p: number, q: number, o: number) => texture(noiseTex, vec2(hw0.div(p).add(o), q3.y.div(q))), r1 = band(4.2, 60, 0), r2 = band(0.9, 19, 0.37), grit = hgt.sub(0.5).mul(0.3);
      const streak = smoothstep(0.48, 0.56, r1.r.mul(0.6).add(r2.g.mul(0.4)).add(wet0.mul(0.1)).add(nC.a.sub(0.5).mul(0.3)).sub(grit)).mul(wall).toVar(), lime = smoothstep(0.56, 0.72, r1.b.mul(0.5).add(r2.a.mul(0.5)).add(nC.b.sub(0.5).mul(0.25)).add(grit)).mul(wall).mul(streak.oneMinus()).toVar(), rust = smoothstep(0.57, 0.68, r1.g.mul(0.35).add(r2.r.mul(0.25)).add(nA.r.mul(0.4)).add(rim.mul(0.04))).mul(streak.oneMinus());
      alb.assign(mix(alb, vec3(0.4, 0.385, 0.34).mul(hgt.mul(0.6).add(0.6)), lime.mul(0.55))); alb.assign(mix(alb, alb.mul(vec3(1.55, 0.92, 0.45)), rust.mul(0.6))); alb.mulAssign(mix(vec3(1), vec3(0.34, 0.35, 0.34), streak.mul(0.8)));
      // Fluting: runnels a hand wide with sharp ribs between them.
      const flutes = smoothstep(0.5, 0.62, nC.g.mul(0.45).add(nA.g.mul(0.55)).add(wet0.mul(0.06))).mul(wall).mul(smoothstep(0.06, 0.02, px)).toVar(), fl = hx.div(0.21).add(r2.b.mul(1.6)).add(nB.r.mul(0.35)).fract().sub(0.5).toVar(); alb.mulAssign(mix(1, fl.abs().mul(0.9).add(0.72), flutes));
      // Lichen spots with a clear edge.
      const li = smoothstep(0.6, 0.63, nB.a.mul(0.6).add(nA.g.mul(0.25)).add(c2.a.mul(0.15))).mul(wet0.oneMinus()).mul(fresh.oneMinus()); alb.assign(mix(alb, mix(vec3(0.36, 0.38, 0.31), vec3(0.4, 0.33, 0.12), smoothstep(0.62, 0.66, nA.b)), li.mul(0.6)));
      // Green film where water stays, moss on tops, in cracks and near the falls.
      const hw = I.z.mul(12.75).sub(5), low = smoothstep(1.1, 0.25, hw.add(nA.r.sub(0.5).mul(0.6))), algae = saturate(smoothstep(0.5, 0.78, nA.g.mul(0.5).add(nB.r.mul(0.25)).add(wet0.mul(0.3)).add(aoV.oneMinus().mul(0.2))).mul(0.6).add(low.mul(0.45))); alb.mulAssign(mix(1, 0.36, smoothstep(0.95, 0.45, hw.add(nB.g.sub(0.5).mul(0.5)).add(nA.r.sub(0.5).mul(0.4)))));
      alb.assign(mix(alb, alb.mul(vec3(0.5, 0.66, 0.24)).add(vec3(0.004, 0.012, 0)), algae.mul(mix(0.35, 0.85, smoothstep(0.35, 0.65, nC.r.mul(0.5).add(nA.b.mul(0.5)))))));
      // Moss sits in hollows and on ledges first; its edge is a cushion that stands out from the rock.
      const mossH = slope.mul(0.5).add(nA.a.mul(0.24)).add(nB.b.mul(0.2)).sub(hgt.sub(0.5).mul(0.34)).sub(0.08).add(I.w.mul(0.15)).add(wet0.mul(0.13)).add(crack.add(rim.mul(0.5)).mul(0.1)).add(nC.b.sub(0.5).mul(0.3)).toVar(), mossy = smoothstep(0.545, 0.6, mossH).toVar(), mossN = vec2(0).toVar(), lip = smoothstep(0.5, 0.55, mossH).mul(mossy.oneMinus()).toVar();
      If(mossy.greaterThan(0.01), () => { const mc = tx(MAT.moss, 0.8), pad = smoothstep(0.545, 0.72, mossH); alb.assign(mix(alb, mc.rgb.mul(mix(vec3(0.6, 0.7, 0.7), vec3(1.35, 1.2, 0.9), nB.g.mul(0.6).add(mc.a.mul(0.4)))).mul(mix(0.6, 1.15, pad)), mossy)); mossN.assign(tn(MAT.moss, 0.8).xy.sub(0.5).mul(mossy).mul(1.7)); });
      // Leaf litter lies on the flat top where the wall ends.
      const soil = float(0).toVar(); If(top.greaterThan(0.05).and(slope.greaterThan(0.6)), () => { const li = tx(MAT.litter, 2); soil.assign(smoothstep(0.4, 0.55, top.mul(0.85).add(nA.b.sub(0.5).mul(0.7)).add(li.a.sub(0.5).mul(0.35))).mul(smoothstep(0.62, 0.8, slope))); alb.assign(mix(alb, li.rgb, soil)); });
      alb.mulAssign(mix(1, 0.65, I.w.mul(I.w).mul(mossy.oneMinus())));
      alb.assign(mix(max(alb, mix(vec3(0.05, 0.048, 0.042), vec3(0.085, 0.08, 0.068), hgt)), alb, max(mossy, soil))); // even wet and stained, limestone is not black
      const bare = mossy.oneMinus().mul(soil.oneMinus()).toVar(); alb.mulAssign(mix(1, 0.14, crack.mul(soil.oneMinus()).mul(mossy.mul(0.5).oneMinus()))); alb.mulAssign(mix(1, 0.6, lip)); alb.mulAssign(mix(1, 0.3, notch.mul(bare))); alb.mulAssign(mix(1, tc.mul(0.4).add(0.8), course.mul(bare)));
      // Relief along the chosen axis.
      const nm = d1.xy.sub(0.5).mul(mix(0.7, 1.9, smoothstep(0.35, 0.65, nA.r.mul(0.6).add(id.mul(0.4))))).add(d2.xy.sub(0.5).mul(1.5)).mul(mix(0.25, 1, bare)).add(mossN).add(fine.mul(bare)).add(vec2(fl.mul(flutes).mul(bare).mul(0.9), 0)), bend = select(ax, vec3(0, nm.y, nm.x), select(ay, vec3(nm.x, 0, nm.y), vec3(nm.x, nm.y, 0)));
      const edge = (d: any, lo: any, hi: any, v: any) => v.mul(smoothstep(0.07, 0.0, d)).mul(select(lo.lessThan(hi), -1, 1)).mul(0.5).mul(open), n1 = normalize(n0.add(bend).add(vec3(0, tc.sub(0.45).mul(0.8).add(smoothstep(0.05, 0.0, T.y).mul(0.7)).sub(notch.mul(0.8)).mul(course).mul(bare), 0)).add(edge(dA, A.y, A.z, vec3(this.dir.x, 0, this.dir.y))).add(edge(dB, B.y, B.z, vec3(this.dir.y.negate(), 0, this.dir.x))).add(edge(dS, S.y, S.z, vec3(0, 1, 0)))), n = normalize(n1.add(V.mul(max(float(0.22).sub(dot(n1, V)), 0))));
      const wet = saturate(max(max(U.wet.mul(mix(0.35, 1, vis.x)), wet0.mul(mix(0.45, 1, max(streak, smoothstep(0.6, 0.4, hgt))))), max(low, streak.mul(0.4)))).toVar(); alb.mulAssign(mix(1, 0.7, wet.mul(0.9)).mul(mix(1, 0.78, wet0)));
      const rough = mix(mix(d1.z, 0.95, bare.oneMinus()), mix(mix(0.34, 0.6, hgt), 0.85, mossy), wet), ao = mix(0.42, 1, aoV).mul(mix(d1.w, 1, 0.2)).mul(mix(1, 0.35, crack));
      return [shade({ alb, n, p: P, rough, ao, vis, f0: float(0.035) }), vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), rough)];
    });
    return m;
  }
}
