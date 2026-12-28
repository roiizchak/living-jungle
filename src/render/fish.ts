import * as THREE from 'three/webgpu';
import type { Shoal } from '../sim/shoals';
import { U, canopyAt, motion, mrt, shade } from './core';
import { attribute, cos, cross, dot, float, floor, fract, instanceIndex, max, mix, normalize, select, sin, smoothstep, storage, varying, vec3, vec4 } from './tsl';

const NF = 420, FAR = 34;
/** The small fish of the shoals, distant piranhas, and fish carried in a mouth. Per fish: centre + length, previous centre + tint, direction + kind. */
export class FishGfx {
  readonly mesh: THREE.Mesh; private a = new THREE.StorageBufferAttribute(new Float32Array(NF * 12), 4); private had = false; warm = false;
  constructor() { this.mesh = new THREE.Mesh(geo(), this.mat()); (this.mesh as any).count = 0; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; }
  /** near = piranhas closer than this are drawn as full bodies elsewhere. */
  update(shoals: Iterable<Shoal>, mouths: number[][], region: (x: number, z: number) => number, alpha: number, px: number, pz: number, ox: number, oz: number, near: number) {
    const F = this.a.array as Float32Array; let n = 0; const put = (x: number, y: number, z: number, qx: number, qy: number, qz: number, l: number, tint: number, dx: number, dy: number, dz: number, kind: number) => { if (n < NF) F.set([x - ox, y, z - oz, l, qx - ox, qy, qz - oz, tint, dx, dy, dz, kind], n++ * 12); };
    for (const m of mouths) put(m[0], m[1], m[2], m[0], m[1], m[2], m[3], 0.3, m[4], 0, m[5], 4);
    for (const s of shoals) { if (Math.hypot(s.x - px, s.z - pz) > FAR + 6) continue; const kind = s.piranha ? 3 : region(s.x, s.z), P = s.pos, O = s.old, V = s.vel; for (let i = 0; i < s.n; i++) { const j = i * 3, x = O[j] + (P[j] - O[j]) * alpha, y = O[j + 1] + (P[j + 1] - O[j + 1]) * alpha, z = O[j + 2] + (P[j + 2] - O[j + 2]) * alpha, d = Math.hypot(x - px, z - pz); if (d > FAR || (s.piranha && d < near)) continue; put(x, y, z, O[j], O[j + 1], O[j + 2], s.size * (0.85 + ((i * 7) % 10) * 0.03), (s.tint + ((i * 13) % 10) * 0.004) % 1, V[j], V[j + 1], V[j + 2], kind); } }
    if (n || this.had) { this.a.clearUpdateRanges(); this.a.addUpdateRange(0, Math.max(n, 1) * 12); this.a.needsUpdate = true; } this.had = n > 0; (this.mesh as any).count = this.warm ? Math.max(1, n) : n; this.mesh.visible = n > 0 || this.warm;
  }
  private mat() {
    const s = storage(this.a, 'vec4', NF * 3).toReadOnly(), a = s.element(instanceIndex.mul(3)), b = s.element(instanceIndex.mul(3).add(1)), c = s.element(instanceIndex.mul(3).add(2)), p = attribute('position', 'vec3'), nr = attribute('normal', 'vec3'), kind = c.w, seed = fract(float(instanceIndex).mul(0.618)), sp = c.xyz.length(), d = normalize(c.xyz.mul(vec3(1, 0.6, 1)).add(vec3(1e-4, 0, 1e-4))), sd = normalize(cross(vec3(0, 1, 0), d)), up = cross(d, sd);
    // deep bodies for piranhas and Amazon disc fish, long ones for the others
    const deep = select(kind.greaterThan(2.5).and(kind.lessThan(3.5)), 1.7, mix(0.85, 1.45, fract(b.w.mul(7.3)))), q = p.mul(vec3(1, deep, 1)), wig = (t: any) => sin(t.mul(sp.mul(7).add(5)).add(seed.mul(30)).sub(q.z.mul(5))).mul(q.z.negate().add(0.5).max(0)).mul(sp.mul(0.03).add(0.045)).mul(select(kind.greaterThan(3.5), 2.4, 1));
    const at = (o: any, t: any) => o.add(d.mul(q.z)).add(sd.mul(q.x.add(wig(t)))).add(up.mul(q.y)); const pos = at(vec3(0), U.time).mul(a.w).add(a.xyz), was = at(vec3(0), U.ptime).mul(a.w).add(a.xyz), m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.vertexNode = U.jvp.mul(vec4(pos, 1));
    const P = varying(pos), now = varying(U.vp.mul(vec4(pos, 1))), prev = varying(U.pvp.mul(vec4(was, 1))), Q = varying(p), N = varying(sd.mul(nr.x).add(up.mul(nr.y)).add(d.mul(nr.z))), T = varying(vec4(b.w, kind, seed, 0)), vis = varying(canopyAt(pos.add(vec3(0, 0.4, 0))));
    m.fragmentNode = mrt(() => {
      const V = normalize(U.cam.sub(P)), n0 = normalize(N), n = select(dot(n0, V).lessThan(0), n0.negate(), n0).toVar(), y = Q.y, z = Q.z, t = T.x, k = T.y, fin = smoothstep(0.012, 0.004, Q.x.abs()).mul(max(smoothstep(-0.3, -0.36, z), smoothstep(0.13, 0.16, y.abs())));
      const cell = vec3(z.mul(34), y.mul(34).add(fract(floor(z.mul(34)).mul(0.5))), 0), scale = smoothstep(0.5, 0.2, fract(cell.xy).sub(0.5).length()), back = smoothstep(-0.02, 0.11, y), belly = smoothstep(0.0, -0.1, y);
      const band = smoothstep(0.022, 0.012, y.sub(0.015).abs()), bars = smoothstep(0.35, 0.6, sin(z.mul(mix(18, 30, t))).mul(0.5).add(0.5)), pick = floor(t.mul(4));
      const base0 = mix(vec3(0.34, 0.33, 0.27), vec3(0.09, 0.095, 0.06), back).toVar(), silver = mix(base0, vec3(0.62, 0.62, 0.56), belly);
      const amazon = select(pick.lessThan(1), mix(silver, mix(vec3(0.02, 0.35, 0.6), vec3(0.6, 0.04, 0.02), smoothstep(0.0, -0.04, y).mul(smoothstep(0.15, 0.0, z))), max(band, smoothstep(-0.02, -0.06, y).mul(smoothstep(0.1, -0.1, z)))), select(pick.lessThan(2), mix(silver, vec3(0.45, 0.16, 0.03), 0.55), select(pick.lessThan(3), mix(silver, vec3(0.03), bars.mul(0.8)), silver)));
      const congo = select(pick.lessThan(2), mix(silver, mix(vec3(0.2, 0.33, 0.45), vec3(0.6, 0.42, 0.1), smoothstep(-0.03, 0.05, y)), 0.6), mix(silver, vec3(0.16, 0.1, 0.05), bars.mul(0.7)));
      const asia = select(pick.lessThan(2), mix(mix(silver, vec3(0.5, 0.3, 0.06), 0.55), vec3(0.03, 0.03, 0.025), smoothstep(0.7, 0.8, bars)), mix(silver, vec3(0.05, 0.12, 0.3), band));
      const pir = mix(mix(vec3(0.2, 0.21, 0.2), vec3(0.045, 0.05, 0.055), back), vec3(0.5, 0.07, 0.015), smoothstep(0.02, -0.08, y).mul(smoothstep(-0.3, 0.1, z)));
      const alb = select(k.lessThan(0.5), amazon, select(k.lessThan(1.5), congo, select(k.lessThan(2.5), asia, select(k.lessThan(3.5), pir, silver)))).mul(scale.mul(0.35).add(0.75)).toVar();
      const e = vec3(0, 0.028, 0.365), ed = vec3(0, y.sub(e.y), z.sub(e.z)).length(), eye = smoothstep(0.036, 0.03, ed), pupil = smoothstep(0.019, 0.014, ed); alb.assign(mix(mix(alb, vec3(0.55, 0.5, 0.36), eye), vec3(0.004), pupil)); alb.assign(mix(alb, alb.mul(0.7).add(vec3(0.05, 0.045, 0.03)), fin)); const gill = smoothstep(0.012, 0.0, z.sub(0.245).add(y.mul(y).mul(3)).abs()).mul(smoothstep(0.1, 0.05, y.abs())); alb.mulAssign(gill.mul(-0.55).add(1));
      return [shade({ alb: alb.mul(0.75), n: normalize(n.add(vec3(0, 0.15, 0))), p: P, rough: mix(0.24, 0.5, fin), vis, f0: mix(0.22, 0.05, max(fin, back)), trans: alb.mul(fin).mul(0.7) }), vec4(motion(now, prev), 0, 0), vec4(n.mul(0.5).add(0.5), 1)];
    }); void cos; return m;
  }
}
/** One fish of length 1 along +z: body rings, tail, back, belly and side fins. */
function geo() {
  const p: number[] = [], i: number[] = [], R = [[0.5, 0.004, 0.012, 0], [0.47, 0.022, 0.034, 0.002], [0.41, 0.04, 0.062, 0.006], [0.31, 0.055, 0.09, 0.008], [0.18, 0.062, 0.115, 0.004], [0.04, 0.058, 0.12, 0], [-0.1, 0.046, 0.1, 0], [-0.22, 0.03, 0.068, 0], [-0.32, 0.015, 0.038, 0], [-0.38, 0.006, 0.034, 0]], S = 10;
  for (const [z, w, h, y] of R) for (let k = 0; k < S; k++) { const a = (k / S) * 6.28318; p.push(Math.sin(a) * w, Math.cos(a) * h + y, z); } for (let r = 0; r < R.length - 1; r++) for (let k = 0; k < S; k++) { const a = r * S + k, b = r * S + ((k + 1) % S); i.push(a, a + S, b, b, a + S, b + S); }
  const flat = (q: number[][], t: number[][]) => { const o = p.length / 3; for (const v of q) p.push(v[0], v[1], v[2]); for (const f of t) i.push(...f.map((v) => v + o)); }, fan = (n: number) => Array.from({ length: n - 2 }, (_, k) => [0, k + 1, k + 2]);
  flat([[0, 0, -0.35], [0, 0.035, -0.38], [0, 0.13, -0.58], [0, 0.085, -0.56], [0, 0, -0.47], [0, -0.085, -0.56], [0, -0.13, -0.58], [0, -0.035, -0.38]], fan(8)); flat([[0, 0.11, 0.12], [0, 0.205, 0.0], [0, 0.18, -0.08], [0, 0.085, -0.14]], fan(4)); flat([[0, -0.085, -0.08], [0, -0.165, -0.15], [0, -0.13, -0.2], [0, -0.055, -0.24]], fan(4)); for (const s of [-1, 1]) { flat([[0.05 * s, -0.03, 0.21], [0.125 * s, -0.06, 0.1], [0.1 * s, -0.075, 0.08], [0.055 * s, -0.05, 0.16]], fan(4)); flat([[0.03 * s, -0.09, 0.08], [0.06 * s, -0.16, 0.0], [0.035 * s, -0.11, 0.02]], fan(3)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}
