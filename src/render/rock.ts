import * as THREE from 'three/webgpu';
import { BED, jointDir, type Rock } from '../sim/rock';
import type { World } from '../sim/world';
import { MAT } from '../workers/paint';
import { U, canopyAt, ign, motion, mrt, noiseTex, shade } from './core';
import { Fn, If, attribute, dFdx, dFdy, dot, float, floor, int, max, min, mix, normalize, pow, renderGroup, saturate, screenCoordinate, select, smoothstep, sqrt, texture, uint, uniform, varying, vec2, vec3, vec4 } from './tsl';

/** Same numbers as h2, line and cell in sim/rock.ts, so the fine cracks drawn here run along the real joints. */
const h2 = Fn(([a, b]: any) => { const h = uint(a).mul(uint(0x9e3779b1)).bitXor(uint(b).mul(uint(0x85ebca6b))).toVar(); h.assign(h.bitXor(h.shiftRight(15)).mul(uint(0xc2b2ae35))); h.assign(h.bitXor(h.shiftRight(13)).mul(uint(0x27d4eb2f))); return float(h.bitXor(h.shiftRight(16))).div(4294967296); }, { a: 'int', b: 'int', return: 'float' } as any);
/** x = cell index, y = metres to the lower border, z = to the upper border. */
const cell = Fn(([v, salt, size]: any) => { const i0 = floor(v.div(size)), l0 = i0.add(h2(int(i0), salt).mul(0.68)).mul(size), i = select(v.lessThan(l0), i0.sub(1), i0).toVar(), a = i.add(h2(int(i), salt).mul(0.68)).mul(size), b = i.add(1).add(h2(int(i).add(1), salt).mul(0.68)).mul(size); return vec3(i, v.sub(a), b.sub(v)); }, { v: 'float', salt: 'int', size: 'float', return: 'vec3' } as any);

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
      const far = U.cam.sub(P).length(), nf = normalize(dFdx(P).cross(dFdy(P))), ns = normalize(Nv.xyz), n0 = normalize(ns.add(nf.mul(float(0.15).add(smoothstep(2, 10, far).mul(0.45))))).toVar(), aoV = Nv.w.mul(0.5).add(0.5), wet0 = I.x, top = I.y, q3 = vec3(P.x.add(U.org.x), P.y, P.z.add(U.org.y)), px = max(dFdx(P).length(), dFdy(P).length());
      // One projection axis per pixel, chosen by chance near the borders; the temporal filter blends them.
      const w3 = pow(n0.abs(), vec3(5)), rn = ign(screenCoordinate.xy.add(31)).mul(w3.x.add(w3.y).add(w3.z)), ax = rn.lessThan(w3.x), ay = rn.greaterThan(w3.x.add(w3.z));
      const dx = dFdx(P).toVar(), dy = dFdy(P).toVar(), pick = (v: any) => select(ax, v.zy, select(ay, v.xz, v.xy)), uv = pick(q3).toVar(), gx = pick(dx).toVar(), gy = pick(dy).toVar(), noise = (k: number) => texture(noiseTex, uv.div(k)).grad(gx.div(k), gy.div(k));
      const tx = (l: number, s: number) => texture(this.tex, uv.div(s)).depth(int(l)).grad(gx.div(s), gy.div(s)), tn = (l: number, s: number) => texture(this.texN, uv.div(s)).depth(int(l)).grad(gx.div(s), gy.div(s));
      const c1 = tx(MAT.rock, 2.7), c2 = tx(MAT.rock, 0.83), d1 = tn(MAT.rock, 2.7), d2 = tn(MAT.rock, 0.83), hx = select(ax, q3.z, q3.x), nA = noise(7.3).toVar(), nB = noise(1.9).toVar(), nC = texture(noiseTex, q3.xz.div(41).add(q3.y.div(67)));
      // Joints: the same cells as the shape, with a little wobble.
      const wob = nB.rgb.sub(0.5).mul(0.11), a = J.x.add(wob.x), b = J.y.add(wob.y), s = J.z.add(wob.z), S = cell(s, int(11), float(BED)).toVar(), kb = int(S.x), k = root(kb).toVar(), size = float(0.95).add(h2(k, int(17)).mul(h2(k, int(18))).mul(1.9)).add(h2(k, int(19)).mul(0.35)), A = cell(a, k.mul(7).add(21), size).toVar(), B = cell(b, k.mul(7).add(22), size).toVar();
      const flat = (n: any) => sqrt(max(float(1).sub(n.mul(n)), 0.02)), dA = min(A.y, A.z).div(flat(dot(n0, vec3(this.dir.x, 0, this.dir.y)))), dB = min(B.y, B.z).div(flat(dot(n0, vec3(this.dir.y.negate(), 0, this.dir.x)))), dS = min(select(k.lessThan(kb), float(9), S.y), select(root(kb.add(1)).equal(kb), float(9), S.z)).div(flat(n0.y));
      const id = h2(int(A.x).mul(31).add(k), int(B.x).mul(17).add(3)).toVar(), bedT = h2(k, int(31)), w = mix(0.008, 0.035, nA.b), line = (d: any, o: any) => smoothstep(w.add(px.mul(0.8)), w.mul(0.2), d).mul(o).mul(saturate(w.mul(2.2).div(px))), open = smoothstep(0.4, 0.62, nA.a.mul(0.6).add(nC.a.mul(0.4)));
      const crack = max(max(line(dA, open), line(dB, open)), line(dS, smoothstep(0.35, 0.6, nB.a.mul(0.4).add(nA.r.mul(0.6))))).toVar(), rim = smoothstep(0.16, 0.0, min(min(dA, dB), dS)).mul(open);
      const hgt = c1.a.mul(0.55).add(c2.a.mul(0.45));
      const cs = cell(s.add(nA.g.mul(0.35)), int(51), float(0.31)).toVar(), ca = cell(select(dot(n0.xz, vec2(this.dir.x, this.dir.y)).abs().greaterThan(0.7), b, a).add(s.mul(0.45)).add(nA.r.mul(0.5)), int(cs.x).mul(5).add(52), float(0.46)).toVar(), chip = h2(int(cs.x).add(k), int(ca.x)).toVar(), chip2 = h2(int(ca.x).add(9), int(cs.x)).toVar(), chipE = smoothstep(0.035, 0.0, min(min(cs.y, cs.z), min(ca.y, ca.z))).mul(smoothstep(0.03, 0.008, px)), broken = smoothstep(0.26, 0.5, nC.r.mul(0.4).add(nA.a.mul(0.6)));
      const lam = texture(noiseTex, vec2(s.mul(2.6), a.add(b).mul(0.16))).grad(vec2(px.mul(2.6), 0), vec2(0, px.mul(0.16))).r.mul(0.6).add(texture(noiseTex, vec2(s.mul(0.9).add(0.4), a.sub(b).mul(0.1))).grad(vec2(px.mul(0.9), 0), vec2(0, px.mul(0.1))).g.mul(0.4)).toVar();
      // Colour: beds, single blocks, big pale and dark areas.
      const warm = mix(vec3(1.12, 1.0, 0.84), vec3(0.9, 0.99, 1.06), smoothstep(0.25, 0.75, bedT.mul(0.6).add(nC.g.mul(0.4))));
      const alb = c1.rgb.mul(c2.rgb.mul(2.6).add(0.4)).mul(warm).mul(mix(0.78, 1.3, bedT)).mul(mix(0.82, 1.2, id)).mul(mix(0.65, 1.4, nC.r)).mul(1.55).mul(mix(1, mix(0.84, 1.16, chip), broken)).mul(mix(0.74, 1.26, smoothstep(0.25, 0.75, lam))).toVar();
      // Within arm's reach a third, finer layer of grain and pits.
      const close = smoothstep(5, 1.5, far), fine = vec2(0).toVar(); If(close.greaterThan(0.01), () => { const c3 = tx(MAT.rock, 0.21); fine.assign(tn(MAT.rock, 0.21).xy.sub(0.5).mul(close).mul(1.3)); alb.mulAssign(mix(1, c3.a.mul(1.5).add(0.25), close.mul(0.8))); });
      const slope = ns.y.add(nA.g.sub(0.5).mul(0.25)).add(hgt.sub(0.5).mul(0.2)), wall = smoothstep(0.75, 0.35, slope.abs());
      // Lichen, rust, dark runs of water.
      alb.assign(mix(alb, vec3(0.36, 0.37, 0.3), smoothstep(0.66, 0.8, nB.a.mul(0.55).add(nA.g.mul(0.45))).mul(0.55).mul(wet0.oneMinus())));
      alb.assign(mix(alb, alb.mul(vec3(1.7, 1.0, 0.5)), smoothstep(0.6, 0.85, nA.r.mul(0.6).add(nC.b.mul(0.4))).mul(0.6)));
      const run = texture(noiseTex, vec2(hx.div(4.2), q3.y.div(70))).r.mul(0.6).add(texture(noiseTex, vec2(hx.div(1.1), q3.y.div(23))).g.mul(0.4)), streak = smoothstep(0.5, 0.68, run.add(wet0.mul(0.16)).add(nC.a.sub(0.5).mul(0.25))).mul(wall).toVar();
      alb.mulAssign(mix(vec3(1), vec3(0.3, 0.31, 0.28), streak.mul(0.85)));
      // Green film where water stays, moss on tops, in cracks and near the falls.
      const hw = I.z.mul(12.75).sub(5), low = smoothstep(1.1, 0.25, hw.add(nA.r.sub(0.5).mul(0.6))), algae = saturate(smoothstep(0.45, 0.75, nA.g.mul(0.5).add(nB.r.mul(0.25)).add(wet0.mul(0.42)).add(aoV.oneMinus().mul(0.2))).mul(0.8).add(low.mul(0.45))); alb.mulAssign(mix(1, 0.42, smoothstep(0.55, 0.3, hw.add(nB.g.sub(0.5).mul(0.25)))));
      alb.assign(mix(alb, mix(vec3(0.04, 0.048, 0.02), vec3(0.085, 0.115, 0.028), nB.g).mul(mix(0.55, 1.4, hgt)), algae.mul(mix(0.35, 0.8, smoothstep(0.35, 0.65, nC.r.mul(0.5).add(nA.b.mul(0.5)))))));
      const mossy = smoothstep(0.56, 0.78, slope.mul(0.5).add(nA.a.mul(0.26)).add(nB.b.mul(0.2)).add(hgt.mul(0.12)).add(wet0.mul(0.12)).add(rim.mul(slope).mul(0.1)).add(nC.b.sub(0.5).mul(0.3))).toVar(), mossN = vec2(0).toVar();
      If(mossy.greaterThan(0.01), () => { alb.assign(mix(alb, tx(MAT.moss, 1.25).rgb.mul(mix(0.85, 1.5, nA.b)), mossy)); mossN.assign(tn(MAT.moss, 1.25).xy.sub(0.5).mul(mossy)); });
      // Leaf litter lies on the flat top where the wall ends.
      const soil = float(0).toVar(); If(top.greaterThan(0.05).and(slope.greaterThan(0.6)), () => { const li = tx(MAT.litter, 2); soil.assign(smoothstep(0.4, 0.55, top.mul(0.85).add(nA.b.sub(0.5).mul(0.7)).add(li.a.sub(0.5).mul(0.35))).mul(smoothstep(0.62, 0.8, slope))); alb.assign(mix(alb, li.rgb, soil)); });
      alb.mulAssign(mix(1, 0.55, chipE.mul(broken).mul(mossy.oneMinus()).mul(soil.oneMinus()))); alb.mulAssign(mix(1, 0.16, crack.mul(soil.oneMinus()).mul(mossy.mul(0.5).oneMinus())));
      // Fine relief along the chosen axis.
      const nm = d1.xy.sub(0.5).mul(1.1).add(d2.xy.sub(0.5).mul(0.8)).mul(mix(1, 0.35, mossy)).add(mossN).add(fine), bend = select(ax, vec3(0, nm.y, nm.x), select(ay, vec3(nm.x, 0, nm.y), vec3(nm.x, nm.y, 0)));
      const edge = (d: any, lo: any, hi: any, v: any) => v.mul(smoothstep(0.09, 0.0, d)).mul(select(lo.lessThan(hi), -1, 1)).mul(0.55).mul(open), tilt = vec3(chip.sub(0.5), chip2.sub(0.5).mul(0.8), chip.mul(7.3).fract().sub(0.5)).mul(broken).mul(0.55).mul(mossy.oneMinus()).mul(soil.oneMinus()), n1 = normalize(n0.add(bend).add(tilt).add(edge(dA, A.y, A.z, vec3(this.dir.x, 0, this.dir.y))).add(edge(dB, B.y, B.z, vec3(this.dir.y.negate(), 0, this.dir.x))).add(edge(dS, S.y, S.z, vec3(0, 1, 0)))), V = normalize(U.cam.sub(P)), n = normalize(n1.add(V.mul(max(float(0.22).sub(dot(n1, V)), 0))));
      const wet = saturate(max(max(U.wet.mul(mix(0.35, 1, vis.x)), wet0.mul(mix(0.55, 1, streak))), low)).toVar(); alb.mulAssign(mix(1, 0.5, wet.mul(0.9)));
      const rough = mix(mix(d1.z, 0.95, max(mossy, soil)), mix(mix(0.46, 0.74, nB.r), 0.85, mossy), wet), ao = mix(0.22, 1, aoV).mul(mix(d1.w, 1, 0.3)).mul(mix(1, 0.35, crack));
      return [shade({ alb, n, p: P, rough, ao, vis, f0: float(0.035) }), vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), rough)];
    });
    return m;
  }
}
