import * as THREE from 'three/webgpu';
import { Fn, If, Loop, clamp, cross, dFdx, dFdy, dot, exp, float, floor, fract, int, length, mat4, max, min, mix, normalize, pow, renderGroup, saturate, screenCoordinate, select, sin, smoothstep, sqrt, texture, uniform, uniformArray, vec2, vec3, vec4 } from './tsl';

import { Q } from './quality';
const u = (v: any, t?: string) => (t ? uniform(v, t) : uniform(v)).setGroup(renderGroup);
export const NEAR = 0.07;
/** Radius in metres of each shadow cascade. */
export const SHADOW_R = [13, 46, 170];
export const CANOPY_N = 512; // 2 m texels, wraps every 1024 m

/** Uniforms shared by every shader. Positions are relative to the render origin. */
export const U = {
  time: u(0), ptime: u(0), dt: u(0.008), frame: u(0),
  vp: u(new THREE.Matrix4()), pvp: u(new THREE.Matrix4()), jvp: u(new THREE.Matrix4()), ivp: u(new THREE.Matrix4()),
  cam: u(new THREE.Vector3()), camFwd: u(new THREE.Vector3(0, 0, -1)), pcam: u(new THREE.Vector3()),
  /** Render origin in world metres, wrapped to 1024 m so tiling noise stays continuous. */
  org: u(new THREE.Vector2()),
  jitter: u(new THREE.Vector2()), res: u(new THREE.Vector2(1, 1)), outRes: u(new THREE.Vector2(1, 1)),
  sunDir: u(new THREE.Vector3(0.4, 0.8, 0.3)), sunCol: u(new THREE.Vector3(3, 2.8, 2.4)),
  ambTop: u(new THREE.Vector3(0.5, 0.6, 0.8)), ambBot: u(new THREE.Vector3(0.12, 0.14, 0.08)),
  fogCol: u(new THREE.Vector3(0.5, 0.6, 0.6)), fogDens: u(0.004), fogHaze: u(0.5), fogBase: u(0), fogThick: u(30),
  skyZen: u(new THREE.Vector3(0.1, 0.25, 0.6)), skyHor: u(new THREE.Vector3(0.6, 0.7, 0.8)), sunDisk: u(new THREE.Vector3(1, 1, 1)), sunAim: u(new THREE.Vector3(0, 1, 0)), moonAim: u(new THREE.Vector3(0, 1, 0)), night: u(0), cloud: u(0.3), flash: u(0),
  wet: u(0), rain: u(0), wind: u(new THREE.Vector4(1, 0, 0.5, 0)), windOff: u(new THREE.Vector2()), pwindOff: u(new THREE.Vector2()),
  exposure: u(1), under: u(0), underCol: u(new THREE.Vector3(0.05, 0.14, 0.1)), waterY: u(-1e4),
  sh: [0, 1, 2].map(() => u(new THREE.Matrix4())),
  /** Things that push plants aside: xyz + radius. */
  bend: uniformArray(Array.from({ length: 12 }, () => new THREE.Vector4(0, -999, 0, 0.001)), 'vec4').setGroup(renderGroup),
  nBend: u(0, 'int'),
  /** Moving water: up to 24 rings from swimmers. x, z relative to the render origin, strength 0..1, age in seconds (each ring spreads 0.9 m/s and is gone after 4 s). A swimmer that leaves one every 0.2 s draws a wake. Fill the first nRings. */
  rings: uniformArray(Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 99)), 'vec4').setGroup(renderGroup),
  nRings: u(0, 'int'),
  /** Water of the region the eye is in: light it scatters back (as an albedo) and what it swallows per metre. */
  waterAlb: u(new THREE.Vector3(0.1, 0.07, 0.03)), waterAbs: u(new THREE.Vector3(1, 1.4, 2.2)),
  /** The two nearest falls: [foot x, z, pool height, drop], [unit vector away from the rock x, z, half width, on]. */
  falls: uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -999, 0)), 'vec4').setGroup(renderGroup),
};

/** Built by makeShadows, when the quality is known. */
export const shadowRT: THREE.RenderTarget[] = [];
export const makeShadows = () => { shadowRT.push(...Q.shadow.map((s) => {
  const rt = new THREE.RenderTarget(s, s, { count: 0, depthBuffer: true } as any);
  const d = new THREE.DepthTexture(s, s, THREE.FloatType);
  d.compareFunction = THREE.GreaterEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  rt.depthTexture = d;
  return rt;
})); };

/** Forest cover around the player: r = coverage, g = canopy top (absolute height / 512 m). */
export const canopyTex = new THREE.DataTexture(new Uint16Array(CANOPY_N * CANOPY_N * 4), CANOPY_N, CANOPY_N, THREE.RGBAFormat, THREE.HalfFloatType);
canopyTex.wrapS = canopyTex.wrapT = THREE.RepeatWrapping; canopyTex.minFilter = canopyTex.magFilter = THREE.LinearFilter;

/** Small tiling noise: four independent channels. */
export const noiseTex = (() => {
  const N = 128, d = new Uint8Array(N * N * 4);
  let s = 1234567;
  const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296;
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(N * N);
    for (let o = 0, p = [4, 8, 6, 16][c], a = 1; p <= 64; o++, p *= 2, a *= 0.5) {
      const g = Float32Array.from({ length: p * p }, r);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = (x / N) * p, fy = (y / N) * p, i = fx | 0, j = fy | 0; let tx = fx - i, ty = fy - j; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const q = (a1: number, b1: number) => g[((b1 % p) * p) + (a1 % p)];
        acc[y * N + x] += a * ((q(i, j) * (1 - tx) + q(i + 1, j) * tx) * (1 - ty) + (q(i, j + 1) * (1 - tx) + q(i + 1, j + 1) * tx) * ty);
      }
    }
    let lo = 1e9, hi = -1e9; for (const v of acc) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < N * N; i++) d[i * 4 + c] = (255 * (acc[i] - lo)) / (hi - lo);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();

/** Torn water: noise whose fine grain is as strong as the coarse one, so it stays crisp close by. rg = clumps, ba = creased into strings. */
export const tornTex = (() => {
  const N = 256, d = new Uint8Array(N * N * 4); let s = 991; const r = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(N * N); let a = 1;
    for (let p = [5, 7, 4, 6][c]; p <= 128; p *= 2, a *= 0.74) { const g = Float32Array.from({ length: p * p }, r); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fx = (x / N) * p, fy = (y / N) * p, i = fx | 0, j = fy | 0, tx = (fx - i) ** 2 * (3 - 2 * (fx - i)), ty = (fy - j) ** 2 * (3 - 2 * (fy - j)), i1 = (i + 1) % p, j1 = (j + 1) % p, v = (g[j * p + i] * (1 - tx) + g[j * p + i1] * tx) * (1 - ty) + (g[j1 * p + i] * (1 - tx) + g[j1 * p + i1] * tx) * ty; acc[y * N + x] += a * (c < 2 ? v : 1 - Math.abs(2 * v - 1) * 1.6); } }
    const q = Float32Array.from(acc).sort(), lo = q[(N * N * 0.01) | 0], hi = q[(N * N * 0.99) | 0]; for (let i = 0; i < N * N; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (255 * (acc[i] - lo)) / (hi - lo)));
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();

/** Falling water with sharp grain. r = drops, g = threads that break up, b = plumes with a sharp front below and a thin tail above, a = other, larger drops. v runs down. */
export const dropTex = (() => {
  const N = 256, d = new Uint8Array(N * N * 4); let s = 4711; const r = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296), M = N - 1;
  const put = (c: number, x: number, y: number, v: number) => { const o = ((y & M) * N + (x & M)) * 4 + c, q = Math.min(255, v * 255); if (q > d[o]) d[o] = q; };
  const drop = (c: number, x: number, y: number, w: number, l: number, v: number) => { for (let j = Math.floor(y - l); j <= y + l; j++) for (let i = Math.floor(x - w); i <= x + w; i++) { const b = (j - y) / l, q = ((i - x) / w) ** 2 * (1.6 - b * 0.6) + b * b; if (q < 1) put(c, i, j, v * Math.min(1, (1 - q) * 2.4)); } };
  for (let k = 0; k < 2100; k++) { const w = 0.9 + 2.3 * r() ** 3; drop(0, r() * N, r() * N, w, w * (1.3 + 2.4 * r()), 0.3 + 0.7 * r()); }
  for (let k = 0; k < 520; k++) { const w = 1.4 + 5 * r() ** 3; drop(3, r() * N, r() * N, w, w * (1.2 + 2 * r()), 0.3 + 0.7 * r()); }
  for (let k = 0; k < 110; k++) { let x = r() * N, vx = 0; const y0 = r() * N, l = 40 + 190 * r(), w = 0.7 + 1.9 * r() * r(), v = 0.4 + 0.6 * r(), p = r() * 9; for (let j = 0; j < l; j++) { vx = vx * 0.94 + (r() - 0.5) * 0.12; x += vx; const t = j / l, q = w * (0.55 + 0.45 * Math.sin(j * 0.33 + p) * Math.sin(j * 0.13 + p * 2)) * Math.min(1, t * 6, (1 - t) * 3) + 0.25; for (let i = Math.floor(x - q); i <= x + q; i++) put(1, i, Math.floor(y0 + j), v * (1 - ((i - x) / (q + 0.5)) ** 2)); } }
  for (let k = 0; k < 95; k++) { const x = r() * N, y = r() * N, w = 5 + 19 * r() * r(), l = w * (2.2 + 3 * r()), v = 0.45 + 0.55 * r(), sk = (r() - 0.5) * 0.3, p = r() * 9; for (let j = 0; j < l; j++) { const t = j / l, q = w * Math.sqrt(Math.min(1, j / (w * 0.8))) * (1 - t * 0.55); for (let i = -Math.ceil(q); i <= q; i++) { const e = 1 - Math.abs(i / q) ** 3, g = 0.72 + 0.28 * Math.sin(i * 0.9 + p + Math.sin(j * 0.21 + p) * 1.6) * Math.sin(j * 0.17 + i * 0.31); put(2, Math.round(x + i + sk * j), Math.round(y - j), v * e * g * (1 - t) ** 0.75); } } }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();

/** Real ripples that tile: many small sine waves added up. rg = slope (0.5 = flat, full range +-1), b = height, a = light gathered on the bed below. */
export const waveTex = (() => {
  const N = 256, K = 54, F = Array.from({ length: 6 }, () => new Float32Array(N * N)); let s = 77;
  const r = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
  for (let k = 0; k < K; k++) {
    const m = 2.2 * Math.pow(18, k / (K - 1)), a = r() * 6.2832, p = Math.round(Math.cos(a) * m), q = Math.round(Math.sin(a) * m), w = 6.2832 / N, ph = r() * 6.2832, l = Math.hypot(p, q) || 1, sl = 0.09 / Math.pow(l / 3, 0.35), h = sl / l;
    const cx = Float32Array.from({ length: N }, (_, i) => Math.cos(p * i * w + ph)), sx = Float32Array.from({ length: N }, (_, i) => Math.sin(p * i * w + ph)), cy = Float32Array.from({ length: N }, (_, i) => Math.cos(q * i * w)), sy = Float32Array.from({ length: N }, (_, i) => Math.sin(q * i * w));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i, c = cx[i] * cy[j] - sx[i] * sy[j], n = sx[i] * cy[j] + cx[i] * sy[j]; F[0][o] -= (n * sl * p) / l; F[1][o] -= (n * sl * q) / l; F[2][o] += c * h; F[3][o] -= (c * sl * p * p) / l; F[4][o] -= (c * sl * q * q) / l; F[5][o] -= (c * sl * p * q) / l; }
  }
  const d = new Uint8Array(N * N * 4), b = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let o = 0; o < N * N; o++) { const f = 0.1, J = Math.abs((1 + f * F[3][o]) * (1 + f * F[4][o]) - f * f * F[5][o] * F[5][o]); d[o * 4] = b(F[0][o] * 0.5 + 0.5); d[o * 4 + 1] = b(F[1][o] * 0.5 + 0.5); d[o * 4 + 2] = b(F[2][o] * 3 + 0.5); d[o * 4 + 3] = b(0.22 / (0.16 + J)); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();

/** Screen noise that changes every frame; TAA averages it. */
export const ign = Fn(([p]: any) => fract(float(52.9829189).mul(fract(dot(p.add(U.frame.mul(5.588238)), vec2(0.06711056, 0.00583715))))));

/** 1 where nothing stands between the sun and a point c = (light-space uv, depth). */
const texel = (i: number, c: any, dx = 0, dy = 0) => { const S = Q.shadow[i], q = ivec2(clamp(c.xy.mul(S), 1, S - 2)).add(ivec2(dx, dy)); return select(c.z.greaterThanEqual((texture(shadowRT[i].depthTexture as any) as any).load(q).x), float(1), float(0)); };
export const litAt = (i: number, c: any) => (Q.texel ? texel(i, c) : texture(shadowRT[i].depthTexture as any, c.xy).level(0).compare(c.z));
/** Four neighbours blended by hand, as the sampler does where it can compare. */
const litSmooth = (i: number, c: any) => { if (!Q.texel) return litAt(i, c); const S = Q.shadow[i], f = fract(c.xy.mul(S).sub(0.5)).toVar(), o = vec3(c.xy.sub(f.sub(0.5).div(S)), c.z).toVar() /* middle of the lower left neighbour */; return mix(mix(texel(i, o), texel(i, o, 1, 0), f.x), mix(texel(i, o, 0, 1), texel(i, o, 1, 1), f.x), f.y); };
/** Offsets against false shadows grow with the size of a texel. */
const coarse = (i: number) => [2048, 2048, 1536][i] / Q.shadow[i];
const shadowTap = (i: number, c: any, r: any, a0: number) => {
  const a = a0 * coarse(i), t = (o: any) => litAt(i, vec3(c.xy.add(o), c.z));
  const s = r.x.mul(a), k = r.y.mul(a);
  return t(vec2(s, k)).add(t(vec2(k.negate(), s))).add(t(vec2(s.negate(), k.negate()).mul(0.5))).add(t(vec2(k, s.negate()).mul(0.5))).mul(0.25);
};
/** Light-space uv + depth for a cascade. */
export const shadowCoord = (i: number, p: any) => { const c = U.sh[i].mul(vec4(p, 1)); return vec3(c.x.mul(0.5).add(0.5), c.y.mul(-0.5).add(0.5), c.z); };

/** Canopy light: x = open sky seen from p (0..1), y = share of sun that the unshadowed canopy lets through. */
export const canopyAt = Fn(([p]: any) => {
  const c = texture(canopyTex, p.xz.add(U.org).div(CANOPY_N * 2)).level(0);
  const under = smoothstep(1.5, -9, p.y.sub(c.g.mul(512)));
  const cov = c.r.mul(under);
  return vec2(mix(1, 0.16, cov), mix(1, 0.1, cov));
}, { p: 'vec3', return: 'vec2' } as any);

/** Sunlight reaching p: 1 = lit. n offsets the lookup to avoid acne; far falls back to canopy cover. */
export const sunShadow = Fn(([p, n, far]: any) => { const a = ign(screenCoordinate.xy).mul(6.2831853); const r = vec2(T_cos(a), sin(a));
  const res = float(1).toVar();
  // Low power: one cascade and one smooth read instead of twelve. Nothing random here: a small picture at 30 fps does not average grain away.
  if (Q.low) {
    const at = (i: number, off: number) => shadowCoord(i, p.add(n.mul(off * coarse(i)))).toVar(), e = (c: any) => max(c.x.sub(0.5).abs(), c.y.sub(0.5).abs()).mul(2);
    const c0 = at(0, 0.025), c1 = at(1, 0.07), c2 = at(2, 0.25);
    If(e(c0).lessThan(0.97), () => { res.assign(litSmooth(0, c0)); }).ElseIf(e(c1).lessThan(0.97), () => { res.assign(litSmooth(1, c1)); }).ElseIf(e(c2).lessThan(0.97), () => { res.assign(litSmooth(2, c2).mul(mix(far, 1, 0.75))); }).Else(() => { res.assign(far); });
    return res;
  }
  const c0 = shadowCoord(0, p.add(n.mul(0.025 * coarse(0)))), c1 = shadowCoord(1, p.add(n.mul(0.07 * coarse(1)))), c2 = shadowCoord(2, p.add(n.mul(0.25 * coarse(2))));
  const s0 = shadowTap(0, c0, r, 0.0011), s1 = shadowTap(1, c1, r, 0.0009), s2 = shadowTap(2, c2, r, 0.0012);
  const e = (c: any) => max(c.x.sub(0.5).abs(), c.y.sub(0.5).abs()).mul(2);
  const w2 = smoothstep(0.99, 0.86, e(c2)), w1 = smoothstep(0.98, 0.88, e(c1)), w0 = smoothstep(0.98, 0.86, e(c0));
  res.assign(mix(far, s2.mul(mix(far, 1, 0.75)), w2)); res.assign(mix(res, s1, w1)); res.assign(mix(res, s0, w0));
  return res;
});
/** The same per vertex: compare samplers do not exist there, so it reads single texels. */
export const sunShadowV = Fn(([p, n, far]: any) => {
  const res = float(0).toVar(), one = texel;
  const e = (c: any) => max(c.x.sub(0.5).abs(), c.y.sub(0.5).abs()).mul(2), c0 = shadowCoord(0, p.add(n.mul(0.03 * coarse(0)))).toVar(), c1 = shadowCoord(1, p.add(n.mul(0.08 * coarse(1)))).toVar(), c2 = shadowCoord(2, p.add(n.mul(0.25 * coarse(2)))).toVar(), four = (i: number, c: any) => one(i, c, -1, 0).add(one(i, c, 1, 1)).add(one(i, c, 1, -1)).add(one(i, c, 0, 0)).mul(0.25);
  If(e(c0).lessThan(0.96), () => { res.assign(four(0, c0)); }).ElseIf(e(c1).lessThan(0.97), () => { res.assign(four(1, c1)); }).ElseIf(e(c2).lessThan(0.97), () => { res.assign(four(2, c2).mul(mix(far, 1, 0.75))); }).Else(() => { res.assign(far); });
  return res;
});
import T, { cos as T_cos, ivec2, outputStruct } from './tsl';
const property = T.property;

export const skyColor = Fn(([d]: any) => {
  const h = saturate(d.y), t = pow(h.oneMinus(), 3.2);
  const s = max(dot(d, U.sunAim), 0);
  const col = mix(U.skyZen, U.skyHor, t).toVar();
  col.addAssign(U.sunDisk.mul(pow(s, 6).mul(0.1).add(pow(s, 60).mul(0.18))));
  return col;
}, { d: 'vec3', return: 'vec3' } as any);

/** All surfaces are lit here. Returns colour and, in alpha, how much of it is ambient (for AO). */
export interface Surf { alb: any; n: any; p: any; rough: any; trans?: any; ao?: any; vis: any; wrap?: any; f0?: any; shadow?: any }
export function shade(s: Surf) {
  const V = normalize(U.cam.sub(s.p)), L = U.sunDir, ndl = dot(s.n, L), sh = s.shadow ?? sunShadow(s.p, s.n, s.vis.y);
  const wrap = float(s.wrap ?? 0), diff = saturate(ndl.add(wrap).div(wrap.add(1)));
  const back = s.trans ? saturate(ndl.negate().mul(0.75).add(0.3)).mul(pow(saturate(dot(V.negate(), L)), 3).mul(1.6).add(0.75)) : float(0);
  const H = normalize(V.add(L)), a2 = pow(max(s.rough, 0.09), 4), nh = saturate(dot(s.n, H)), nv = saturate(dot(s.n, V).add(0.02));
  const den = nh.mul(nh).mul(a2.sub(1)).add(1), D = a2.div(den.mul(den).mul(3.14159)), F0 = s.f0 ?? float(0.04), vh = saturate(dot(V, H));
  const F = F0.add(F0.oneMinus().mul(pow(vh.oneMinus(), 5))), spec = min(D.mul(F).mul(0.25).div(max(nv.mul(0.5).add(saturate(ndl).mul(0.5)), 0.1)), 12);
  const sun = U.sunCol.mul(sh);
  const direct = sun.mul(s.alb.mul(diff).add(s.trans ? s.trans.mul(back) : 0).add(spec.mul(saturate(ndl))));
  const ao = s.ao ?? float(1), up = s.n.y.mul(0.5).add(0.5);
  const amb0 = mix(U.ambBot, U.ambTop, up).mul(s.vis.x).add(U.sunCol.mul(vec3(0.02, 0.03, 0.008)).mul(s.vis.x.add(0.25)));
  const R = V.negate().add(s.n.mul(dot(s.n, V).mul(2))), Fa = F0.add(max(s.rough.oneMinus(), F0).sub(F0).mul(pow(nv.oneMinus(), 5)));
  // Low rays end in the forest, not in the sky: without this, wet leaves turn white.
  const refl = mix(amb0.mul(vec3(0.6, 0.68, 0.5)), skyColor(vec3(R.x, max(R.y, 0.05), R.z)), smoothstep(0.2, 0.95, R.y).mul(s.vis.x).mul(0.6)).mul(s.vis.x).mul(Fa).mul(s.rough.oneMinus().mul(1.4).add(0.12));
  const amb = amb0.mul(s.alb.add(s.trans ? s.trans.mul(0.35) : 0)).add(refl).mul(ao);
  const c = direct.add(amb).add(U.flash.mul(s.alb).mul(up.mul(s.vis.x)));
  const lum = vec3(0.3, 0.6, 0.1);
  return vec4(c, saturate(dot(amb, lum).div(max(dot(c, lum), 1e-5))));
}

/** Tangent-space normal without stored tangents. */
export const bumpNormal = (n: any, p: any, uvw: any, nm: any) => {
  const dp1 = dFdx(p), dp2 = dFdy(p), du1 = dFdx(uvw), du2 = dFdy(uvw), a = cross(dp2, n), b = cross(n, dp1);
  const T = a.mul(du1.x).add(b.mul(du2.x)), B = a.mul(du1.y).add(b.mul(du2.y)), k = max(dot(T, T), dot(B, B)).max(1e-12).inverseSqrt();
  return normalize(n.add(T.mul(k).mul(nm.x)).add(B.mul(k).mul(nm.y)));
};
/** Wind at xz: gusts travel along the wind direction. Returns 0..~1.4. */
export const windAt = Fn(([xz, off]: any) => {
  const q = xz.add(U.org), a = texture(noiseTex, q.sub(off).div(128)).level(0).r, b = texture(noiseTex, q.sub(off.mul(1.6)).div(32)).level(0).g;
  // A big fall makes its own wind.
  const f = U.falls.element(0), e = U.falls.element(1), gust = smoothstep(26, 3, xz.sub(f.xy).length().sub(e.z)).mul(e.w).mul(smoothstep(4, 20, f.w)).mul(b.mul(0.8).add(0.25));
  return U.wind.z.mul(smoothstep(0.25, 0.85, a).mul(1.1).add(b.mul(0.35)).add(0.12)).add(gust);
}, { xz: 'vec2', off: 'vec2', return: 'float' } as any);

/** How wet the spray of the nearest falls keeps a place: 1 at the foot and beside the falling water, 0 some metres away. */
export const sprayAt = Fn(([p]: any) => {
  let s: any = float(0);
  for (let i = 0; i < 2; i++) { const a = U.falls.element(i * 2), b = U.falls.element(i * 2 + 1), q = p.xz.sub(a.xy), side = max(dot(q, vec2(b.y.negate(), b.x)).abs().sub(b.z), 0), out = dot(q, b.xy), reach = a.w.mul(0.25).add(2.5), d = vec2(side, max(out, out.mul(-0.6)).mul(0.7)).length().div(reach); s = max(s, smoothstep(1.6, 0.5, d).mul(smoothstep(a.w.add(1), a.w.mul(0.55), p.y.sub(a.z))).mul(b.w)); }
  return s;
}, { p: 'vec3', return: 'float' } as any);

/** Colour + motion + normal targets from one shader body. */
export const mrt = (f: () => [any, any, any]) => {
  const M = property('vec4', 'oMotion'), N = property('vec4', 'oNormal');
  return outputStruct((Fn(() => { const [c, m, n] = f(); M.assign(m); N.assign(n); return c; }) as any)(), M, N);
};
/** Screen motion in uv units, from this and last frame's position. */
export const motion = (vNow: any, vPrev: any) => { const a = vNow.xy.div(vNow.w), b = vPrev.xy.div(max(vPrev.w, 1e-4)); return a.sub(b).mul(vec2(0.5, -0.5)); };

export { THREE };
void [If, Loop, clamp, exp, floor, int, length, mat4, select, sqrt];
