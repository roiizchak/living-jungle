import * as THREE from 'three/webgpu';
import { F_FRUIT, KINDS, L, MAX_TREES, MAX_UNDER, STRIDE, TREE_KINDS, VARIANTS } from '../sim/flora';
import type { Painted } from '../workers/paint';
import type { PlantOut } from '../workers/plants';
import { VERT } from '../workers/plants';
import { Q } from './quality';
import { arrayTexture, SLOTS } from './ground';
import { SHADOW_R, U, bumpNormal, canopyAt, ign, motion, mrt, noiseTex, shade, windAt } from './core';
import { Discard, Fn, If, Loop, atan, atomicAdd, atomicLoad, atomicStore, attribute, cos, dot, float, floor, frontFacing, fwidth, instanceIndex, int, max, min, mix, normalize, outputStruct, pow, reflect, saturate, screenCoordinate, select, sin, smoothstep, storage, texture, uint, uniform, uniformArray, varying, vec2, vec3, vec4 } from './tsl';

export const USLOTS = 30;
const T0 = SLOTS * MAX_TREES, POOL = T0 + USLOTS * MAX_UNDER;
const ARCH = KINDS.length * VARIANTS, NT = TREE_KINDS.length * VARIANTS, LODS = 4;
/** Outer distance of each detail level in metres, for a plant of reference size. */
const TREE_D = [26, 72, 190, 480], UNDER_D = [9, 24, 105, 0];
/** Views: eye + 3 shadow cascades. Which detail level each cascade uses for [trees, undergrowth] (-1 = none). */
const CASC: [number, number][] = [[1, 1], [2, 2], [3, -1]];

const bundle = (): THREE.Group => (Q.bundles ? new THREE.BundleGroup() : new THREE.Group());
/** All plants: one instance pool on the GPU, culled by compute, drawn by a handful of multi-draws. */
export class VegGfx {
  readonly pool = new THREE.StorageBufferAttribute(new Float32Array(POOL * STRIDE), 4);
  readonly counts = new Uint32Array(SLOTS + USLOTS);
  private slotA = new THREE.StorageBufferAttribute(new Float32Array((SLOTS + USLOTS) * 4), 4);
  private visible: THREE.StorageBufferAttribute; private sVis: any;
  private args: THREE.IndirectStorageBufferAttribute;
  private cnt: THREE.StorageBufferAttribute;
  readonly group = bundle(); readonly shadow = [0, 1, 2].map(bundle);
  readonly compute: any[] = [];
  private planes = uniformArray(Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 1e9)), 'vec4');
  private lodBias = uniform(Q.reach); private used = uniform(0, 'uint');
  readonly density = uniform(Q.density);
  private tex: THREE.DataArrayTexture; private texN: THREE.DataArrayTexture;
  private sPool: any; private sSlot: any;

  constructor(meshes: PlantOut[], leaves: Painted[], private mat: THREE.DataArrayTexture, private matN: THREE.DataArrayTexture) {
    this.tex = arrayTexture(leaves.map((l) => l.color)); this.texN = arrayTexture(leaves.map((l) => l.normal));
    this.tex.wrapS = this.tex.wrapT = this.texN.wrapS = this.texN.wrapT = THREE.ClampToEdgeWrapping;
    this.sPool = storage(this.pool, 'vec4', POOL * 2).toReadOnly(); this.sSlot = storage(this.slotA, 'vec4', SLOTS + USLOTS).toReadOnly();
    // ---- merge all meshes; remember index ranges ----
    let nv = 0, ni = 0; for (const m of meshes) { nv += (m.leafV.length + m.barkV.length) / VERT; ni += m.leafI.length + m.barkI.length; }
    const V = new Float32Array(nv * VERT), I = new Uint32Array(ni), rL: number[][] = [], rB: number[][] = [];
    let v = 0, i = 0;
    for (const m of meshes) for (const [mv, mi, r] of [[m.leafV, m.leafI, rL], [m.barkV, m.barkI, rB]] as any) { V.set(mv, v * VERT); r.push([i, mi.length]); for (let k = 0; k < mi.length; k++) I[i + k] = mi[k] + v; v += mv.length / VERT; i += mi.length; }
    const ib = new THREE.InterleavedBuffer(V, VERT), index = new THREE.BufferAttribute(I, 1);
    // ---- draw table: views x archetypes x levels ----
    const D = 4 * ARCH * LODS, cap = (a: number, l: number, view: number) => { const t = a < NT; if (view) return t ? [0, 420, 1100, 3000][l] : [0, 1500, 9000, 0][l]; return t ? [200, 700, 2600, 6500][l] : [700, 2600, 16000, 0][l]; };
    const args = new Uint32Array(D * 2 * 5), caps = new Uint32Array(D * 2); let off = 0;
    const lists = [0, 1, 2, 3].map(() => ({ leaf: [] as number[], bark: [] as number[] }));
    for (let view = 0; view < 4; view++) for (let l = 0; l < LODS; l++) for (let a = 0; a < ARCH; a++) {
      const d = (view * ARCH + a) * LODS + l, m = a * LODS + l, want = view === 0 ? !(a >= NT && l === 3) : CASC[view - 1][a < NT ? 0 : 1] === l, c = want ? cap(a, l, view) : 0;
      caps[d * 2] = off; caps[d * 2 + 1] = c;
      for (const [k, r, key] of [[0, rL, 'leaf'], [1, rB, 'bark']] as any) { const o = (d * 2 + k) * 5; args[o] = r[m][1]; args[o + 2] = r[m][0]; args[o + 4] = off; if (want && r[m][1]) (lists[view] as any)[key].push(o * 4); }
      off += c;
    }
    this.visible = new THREE.StorageBufferAttribute(new Uint32Array(off), 1); this.sVis = storage(this.visible, 'uint', off).toReadOnly();
    this.args = new THREE.IndirectStorageBufferAttribute(args, 5); this.cnt = new THREE.StorageBufferAttribute(new Uint32Array(D), 1);
    this.buildCompute(D, caps, off);
    // ---- meshes ----
    const mesh = (ranges: number[], m: THREE.Material) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('nrm', new THREE.InterleavedBufferAttribute(ib, 4, 3)); g.setAttribute('uvl', new THREE.InterleavedBufferAttribute(ib, 4, 7)); g.setIndex(index); (g as any).setIndirect(this.args, ranges); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; return o; };
    this.group.add(mesh(lists[0].bark, this.barkMaterial()), mesh(lists[0].leaf, this.leafMaterial()));
    for (let c = 0; c < 3; c++) { if (c < 2 || Q.trunks) this.shadow[c].add(mesh(lists[c + 1].bark, this.shadowMaterial(c, false))); this.shadow[c].add(mesh(lists[c + 1].leaf, this.shadowMaterial(c, true))); }
  }

  private buildCompute(D: number, caps: Uint32Array, off: number) {
    const cnt = storage(this.cnt, 'uint', D).toAtomic(), args = storage(this.args, 'uint', D * 10), vis = storage(this.visible, 'uint', off), pool = this.sPool, slot = this.sSlot;
    const capA = storage(new THREE.StorageBufferAttribute(caps, 2), 'uvec2', D).toReadOnly();
    const kinds = new Float32Array(ARCH * 4);
    for (let a = 0; a < ARCH; a++) { const K = KINDS[(a / VARIANTS) | 0], R = Math.max(K.crown ?? 0, K.form === 'log' ? K.h / 2 : K.r); kinds.set([K.h, Math.max(R, 0.3) + (K.form === 'tree' ? 2.2 : 0.3), a < NT ? Math.max(0.42, Math.min(1.5, (K.h + R) / 26)) : Math.max(0.55, Math.min(1.9, (K.h + (K.crown ?? 0.3)) / 1.5)), a < NT ? 1 : 0], a * 4); }
    const kA = storage(new THREE.StorageBufferAttribute(kinds, 4), 'vec4', ARCH).toReadOnly();
    const reset = Fn(() => { atomicStore(cnt.element(instanceIndex), 0); })().compute(D);
    const cull = Fn(() => {
      const id = instanceIndex, tree = id.lessThan(T0), sl = select(tree, id.div(MAX_TREES), id.sub(T0).div(MAX_UNDER).add(SLOTS)), li = select(tree, id.mod(MAX_TREES), id.sub(T0).mod(MAX_UNDER));
      const s = slot.element(sl);
      If(float(li).lessThan(s.z), () => {
        const a = pool.element(id.mul(2)), b = pool.element(id.mul(2).add(1)), arch = uint(b.z.add(0.5)), K = kA.element(arch), scale = a.w;
        const h = K.x.mul(scale), r = K.y.mul(scale), c = vec3(a.x.add(s.x), a.y.add(h.mul(0.5)), a.z.add(s.y)), R = max(r, h.mul(0.5)).add(r.mul(0.35));
        const inView = (v: number) => { let ok: any = dot(this.planes.element(v * 6), vec4(c, 1)).greaterThan(R.negate()); for (let p = 1; p < (v ? 4 : 5); p++) ok = ok.and(dot(this.planes.element(v * 6 + p), vec4(c, 1)).greaterThan(R.negate())); return ok; };
        const emit = (view: number, l: any, fade: any) => {
          const d = arch.add(uint(view * ARCH)).mul(LODS).add(l).toVar(), cp = capA.element(d).toVar();
          If(cp.y.greaterThan(uint(0)), () => { const n = atomicAdd(cnt.element(d), 1).toVar(); If(n.lessThan(cp.y), () => { vis.element(cp.x.add(n)).assign(id.bitOr(uint(fade).shiftLeft(24))); }); });
        };
        const dist = c.sub(U.cam).length(), q = dist.div(K.z.mul(this.lodBias)), rnd = b.y;
        If(inView(0), () => {
          const D4 = select(tree, vec4(...TREE_D), vec4(...UNDER_D));
          // Beyond the last level plants fade out one by one.
          /* low power: far trees go one by one from 190 m on; the bumpy forest surface stands behind them */ const lim = select(tree, Q.low ? float(TREE_D[3]).mul(mix(0.4, 1, rnd)) : float(TREE_D[3]), float(UNDER_D[2] * Q.reach).mul(K.z).mul(mix(0.45, 1, rnd))), dd = select(tree, dist, dist);
          If(dd.lessThan(lim).and(tree.or(rnd.lessThan(this.density))), () => {
            const band = float(0.12), l = select(q.lessThan(D4.x), 0, select(q.lessThan(D4.y), 1, select(q.lessThan(D4.z).or(tree.not()), 2, 3))).toVar();
            const edge = select(l.equal(0), D4.x, select(l.equal(1), D4.y, select(l.equal(2).and(tree), D4.z, float(1e9)))), f = saturate(edge.sub(q).div(edge.mul(band)));
            const out = smoothstep(lim, lim.mul(0.86), dd), w = f.mul(out).toVar();
            // Fade 1..127 keeps noise < f; 128..254 keeps noise >= f. 0 = solid.
            If(w.greaterThanEqual(0.999), () => { emit(0, uint(l), float(0)); }).Else(() => { emit(0, uint(l), floor(w.mul(126)).add(1)); If(f.lessThan(0.999), () => { emit(0, uint(l).add(1), floor(f.mul(126)).add(128)); }); });
          });
        });
        for (let k = 0; k < 3; k++) {
          const [lt, lu] = CASC[k];
          const size = k === 1 ? tree.or(K.x.mul(scale).greaterThan(0.75)) : lu < 0 ? tree : tree.or(tree.not());
          If(inView(k + 1).and(size).and(tree.or(rnd.lessThan(Q.density))), () => { emit(k + 1, select(tree, uint(lt), uint(Math.max(lu, 0))), float(0)); });
        }
      });
    })().compute(POOL, [128]);
    const finish = Fn(() => {
      const c = min(atomicLoad(cnt.element(instanceIndex)), capA.element(instanceIndex).y).toVar(), o = instanceIndex.mul(10);
      args.element(o.add(1)).assign(c); args.element(o.add(6)).assign(c);
    })().compute(D);
    this.compute.push(reset, cull, finish);
  }

  /** Instance fetch + wind: gives present and last frame's position in render space. */
  private vertex(leaf: boolean, prevToo: boolean) {
    const e = this.sVis.element(instanceIndex).toVar(), id = e.bitAnd(0xffffff).toVar(), fade = float(e.shiftRight(24));
    const a = this.sPool.element(id.mul(2)).toVar(), b = this.sPool.element(id.mul(2).add(1)).toVar(), tree = id.lessThan(T0), s = this.sSlot.element(select(tree, id.div(MAX_TREES), id.sub(T0).div(MAX_UNDER).add(SLOTS))).toVar();
    const p = attribute('position', 'vec3'), n4 = attribute('nrm', 'vec4'), uvl = attribute('uvl', 'vec4'), c = cos(b.x).toVar(), sn = sin(b.x).toVar();
    const rot = (v: any) => vec3(v.x.mul(c).add(v.z.mul(sn)), v.y, v.z.mul(c).sub(v.x.mul(sn)));
    const root = vec3(a.x.add(s.x), a.y, a.z.add(s.y)).toVar(), lp = rot(p).mul(a.w).toVar(), phase = b.y.mul(37).add(lp.x.add(lp.z).mul(0.6));
    const hgt = max(lp.y, 0);
    const sway = (t: any, off: any) => {
      const g = windAt(root.xz.add(lp.xz.mul(0.4)), off), amp = select(tree, pow(hgt.mul(0.035), 1.7).mul(0.5), pow(hgt, 1.4).mul(0.2)), osc = sin(t.mul(select(tree, 0.9, 2.1)).add(phase.mul(0.35))).mul(0.45).add(0.7);
      const fl = n4.w.mul(g.mul(0.9).add(0.1)).mul(select(tree, 0.09, 0.03)), dir = U.wind.xy;
      const m = vec3(dir.x, float(-0.12), dir.y).mul(g.mul(amp).mul(osc));
      return m.add(vec3(sin(t.mul(3.1).add(phase.mul(2.3))), sin(t.mul(4.3).add(phase.mul(3.1))).mul(0.8), cos(t.mul(3.7).add(phase.mul(1.9)))).mul(fl));
    };
    // Plants lean away from bodies that push through them.
    const push = pushAway(root, lp, hgt, tree).toVar();
    const base = root.add(lp).add(push), now = base.add(sway(U.time, U.windOff)).toVar();
    const prev = prevToo ? base.add(sway(U.ptime, U.pwindOff)) : now;
    return { now, prev, fade, n: rot(n4.xyz), uvl, b, a, lp, root, tree, hgt };
  }
  private leafAlpha(uvl: any) {
    const c = texture(this.tex, uvl.xy).depth(int(uvl.z.add(0.5))).bias(-0.6), al = c.a;
    return { c, cut: al.sub(0.42).div(max(fwidth(al), 0.004)).add(0.5) };
  }
  private fadeCut(fade: any) {
    const n = ign(screenCoordinate.xy.add(17)), f = fade.add(0.5).floor();
    return select(f.lessThan(0.5), false, select(f.lessThan(127.5), n.greaterThan(f.div(127)), n.lessThanEqual(f.sub(127).div(127))));
  }
  private shadowMaterial(i: number, leaf: boolean) {
    const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.name = 'vegShadow' + i;
    const v = this.vertex(leaf, false); m.vertexNode = U.sh[i].mul(vec4(v.now, 1));
    if (!leaf) { m.fragmentNode = vec4(0); return m; }
    const uvl = varying(v.uvl);
    m.fragmentNode = (Fn(() => { Discard(texture(this.tex, uvl.xy).depth(int(uvl.z.add(0.5))).a.lessThan(0.4)); return vec4(0); }) as any)();
    return m;
  }
  private leafMaterial() {
    const m = new THREE.NodeMaterial(); m.name = 'leaf'; m.side = THREE.DoubleSide;
    const v = this.vertex(true, true); m.vertexNode = U.jvp.mul(vec4(v.now, 1));
    const P = varying(v.now), Nv = varying(v.n), uvl = varying(v.uvl), now = varying(U.vp.mul(vec4(v.now, 1))), prev = varying(U.pvp.mul(vec4(v.prev, 1))), fade = varying(v.fade), vis = varying(canopyAt(v.now.add(vec3(0, 0.3, 0))));
    const tints = uniformArray(KINDS.flatMap((k) => [0, 1].map(() => new THREE.Vector3(...(k.tint ?? [1, 1, 1])))), 'vec3');
    const kt = tints.element(int(v.b.z.add(0.5))), r = v.b.y, tint = varying(kt.mul(mix(vec3(0.8, 0.84, 0.8), vec3(1.22, 1.14, 1.02), r)).mul(mix(1, 0.86, r.mul(7.3).fract())));
    const ao = varying(v.uvl.w.mul(select(v.tree, 1, smoothstep(-0.1, 0.55, v.hgt).mul(0.65).add(0.35))));
    m.fragmentNode = mrt(() => {
      const { c, cut } = this.leafAlpha(uvl);
      Discard(cut.lessThan(0.5).or(this.fadeCut(fade)).or(ign(screenCoordinate.xy.add(31)).greaterThan(P.sub(U.cam).length().sub(0.14).div(0.2)))); // leaves that touch the lens fade away
      const nt = texture(this.texN, uvl.xy).depth(int(uvl.z.add(0.5))), n0 = normalize(Nv), V = normalize(U.cam.sub(P));
      const n1 = bumpNormal(n0, P, uvl.xy, nt.xy.mul(2).sub(1).mul(1.1).mul(select(frontFacing, 1, -1))), nv = dot(n1, V), n = normalize(n1.sub(V.mul(min(nv, 0).mul(1.25))));
      const solid = uvl.z.greaterThan(14.5), alb = c.rgb.mul(tint).mul(vec3(0.9, 0.95, 1.12)).mul(select(solid, vec3(0.22, 0.17, 0.1), vec3(1))).mul(mix(1, 0.72, U.wet)).toVar();
      const trans = alb.mul(vec3(1.35, 1.5, 0.5)).mul(nt.z).mul(select(solid, 0.15, 1)), rough = mix(nt.w, 0.3, U.wet.mul(0.7).mul(vis.x.mul(0.6).add(0.4)));
      const col = shade({ alb, n, p: P, rough, trans, ao, vis, wrap: 0.25 }).toVar();
      // The wax of a leaf mirrors the pale sky: cool shine on blades that lie flat or are seen from the side.
      const up = reflect(V.negate(), n).y; col.rgb.addAssign(U.ambTop.mul(vec3(0.88, 0.97, 1.08)).mul(vis.x.mul(ao)).mul(smoothstep(0, 0.7, up)).mul(pow(saturate(nv.abs()).oneMinus(), 3).mul(0.34).add(0.05)).mul(select(solid, 0.2, 1)));
      return [col, vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    return m;
  }
  private barkMaterial() {
    const m = new THREE.NodeMaterial(); m.name = 'bark'; m.side = THREE.FrontSide;
    const v = this.vertex(false, true); m.vertexNode = U.jvp.mul(vec4(v.now, 1));
    const P = varying(v.now), Nv = varying(v.n), uvl = varying(v.uvl), now = varying(U.vp.mul(vec4(v.now, 1))), prev = varying(U.pvp.mul(vec4(v.prev, 1))), fade = varying(v.fade), vis = varying(canopyAt(v.now.add(vec3(0, 0.3, 0)))), rnd = varying(v.b.y), hg = varying(v.hgt), rock = varying(select(v.uvl.z.equal(3), 1, 0)), climb = varying(v.b.w);
    m.side = THREE.DoubleSide;
    m.fragmentNode = mrt(() => {
      Discard(this.fadeCut(fade));
      const lay = int(uvl.z.add(0.5)), c = texture(this.mat, uvl.xy).depth(lay), nt = texture(this.matN, uvl.xy).depth(lay), n0 = normalize(Nv).mul(select(frontFacing, 1, -1));
      const n = bumpNormal(n0, P, uvl.xy, nt.xy.mul(2).sub(1).mul(1.3)), q = P.xz.add(U.org).add(P.y.mul(0.6)), nz = texture(noiseTex, q.div(5.3));
      // Moss grows upwards from the ground, on top sides and in patches.
      const moss = saturate(smoothstep(0.1, 0.75, n.y.mul(0.75).add(nz.r).sub(0.32)).add(smoothstep(1.9, 0.1, hg).mul(smoothstep(0.35, 0.65, nz.b)).mul(0.85))).mul(mix(0.85, 1, rock)).mul(smoothstep(0.25, 0.55, nz.a.add(c.a.mul(0.35)))).toVar();
      const mc = texture(this.mat, uvl.xy.mul(1.7)).depth(int(2)), alb = mix(c.rgb.mul(mix(0.72, 1.25, rnd)), mc.rgb.mul(0.95), moss).toVar();
      // Climbable trees carry worn, pale hand and foot notches.
      const isClimb = floor(climb.add(0.5)).mod(2).greaterThan(0.5), hs = hg.mul(1.7), rung = smoothstep(0.2, 0.08, hs.fract().sub(0.5).abs()).mul(smoothstep(0.2, 0.1, atan(Nv.x, Nv.z).mul(3 / 6.2832).add(floor(hs).mod(2).mul(0.33)).fract().sub(0.5).abs())).mul(step01(hg)); /* worn steps left and right, three rows round the trunk */ alb.assign(mix(alb, vec3(0.34, 0.25, 0.15), select(isClimb, rung.mul(0.7), 0)));
      const wet = U.wet.mul(vis.x.mul(0.5).add(0.5)); alb.mulAssign(mix(1, 0.55, wet));
      const rough = mix(nt.z, 0.35, wet.mul(0.8));
      const col = shade({ alb, n, p: P, rough, ao: nt.w.mul(uvl.w), vis });
      return [col, vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    });
    return m;
  }

  setTrees(slot: number, d: Float32Array) { this.put(slot * MAX_TREES, d, slot); }
  setUnder(slot: number, d: Float32Array) { this.put(T0 + slot * MAX_UNDER, d, SLOTS + slot); }
  clearTrees(slot: number) { this.counts[slot] = 0; }
  clearUnder(slot: number) { this.counts[SLOTS + slot] = 0; }
  private put(at: number, d: Float32Array, slot: number) {
    (this.pool.array as Float32Array).set(d, at * STRIDE); this.counts[slot] = d.length / STRIDE;
    if (d.length) { this.pool.addUpdateRange(at * STRIDE, d.length); this.pool.needsUpdate = true; }
  }
  /** Slot offsets each frame; planes = 6 per view (inward normals). */
  update(off: (slot: number) => [number, number], planes: THREE.Vector4[]) {
    const S = this.slotA.array as Float32Array;
    for (let i = 0; i < SLOTS + USLOTS; i++) { S[i * 4 + 2] = this.counts[i]; if (!this.counts[i]) continue; const o = off(i); S[i * 4] = o[0]; S[i * 4 + 1] = o[1]; }
    this.slotA.needsUpdate = true;
    planes.forEach((p, i) => (this.planes.array as any)[i].copy(p));
  }
}
/** How far bodies nearby push a plant vertex aside. */
const pushAway = Fn(([root, lp, hgt, tree]: any) => {
  const push = vec3(0).toVar();
  If(tree.not(), () => {
    Loop({ start: int(0), end: U.nBend, type: 'int', condition: '<' }, ({ i }: any) => {
      const q = U.bend.element(i), d = root.xz.add(lp.xz.mul(0.7)).sub(q.xz), l = max(d.length(), 0.03), k = saturate(float(1).sub(l.div(q.w))).mul(smoothstep(0, 0.35, hgt)).mul(smoothstep(q.w.mul(1.6), q.w.mul(0.4), root.y.sub(q.y).abs()));
      push.addAssign(vec3(d.x.div(l), float(-0.55), d.y.div(l)).mul(k.mul(min(hgt, 0.9)).mul(0.9)));
    });
  });
  return push;
});
const step01 = (h: any) => smoothstep(0.3, 0.8, h);
void [F_FRUIT, L, SHADOW_R, vec2];
