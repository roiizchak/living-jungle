import * as THREE from 'three/webgpu';
import { NEAR, U, canopyAt, canopyTex, ign, litAt, noiseTex, shadowCoord, skyColor, waveTex } from './core';
import { Q } from './quality';
import { Fn, If, clamp, dot, exp, float, floor, fract, int, ivec2, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, cos, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Camera ray basis: P = cam + (fwd + right * ndc.x + up * ndc.y) * viewZ. */
export const ray = { right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()), fwd: uniform(new THREE.Vector3()) };
export const opts = { aces: uniform(1), sharpen: uniform(0.55), vig: uniform(1), drops: uniform(0) };

const hdr = (w: number, h: number, type: any = THREE.HalfFloatType, format: any = THREE.RGBAFormat) => { const t = new THREE.RenderTarget(w, h, { type, format, depthBuffer: false }); t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; t.texture.generateMipmaps = false; return t; };

export class Post {
  readonly main: THREE.RenderTarget; readonly refr: { color: THREE.Texture; depth: THREE.DepthTexture };
  private ao: THREE.RenderTarget; private vol: THREE.RenderTarget; private comp: THREE.RenderTarget; private hist: THREE.RenderTarget[]; private pdepth: THREE.DepthTexture;
  private quad = new THREE.QuadMesh(new THREE.NodeMaterial()); private mAo: THREE.NodeMaterial; private mVol: THREE.NodeMaterial; private mComp: THREE.NodeMaterial; private mTaa: THREE.NodeMaterial; private mOut: THREE.NodeMaterial;
  private histNode: any; private outNode: any; private flip = 0; private g1: THREE.RenderTarget; private g2: THREE.RenderTarget; private mG1: THREE.NodeMaterial; private mG2: THREE.NodeMaterial;
  readonly reset = uniform(1);
  w = 0; h = 0; W = 0; H = 0;

  constructor(private r: THREE.WebGPURenderer, W: number, H: number, scale: number) {
    this.W = W; this.H = H; const w = (this.w = Math.round(W * scale)), h = (this.h = Math.round(H * scale));
    this.main = new THREE.RenderTarget(w, h, { count: 3, type: THREE.HalfFloatType, depthBuffer: true } as any);
    const [c, v, n] = this.main.textures; c.name = 'color'; v.name = 'motion'; n.name = 'normal'; v.format = THREE.RGFormat; n.type = THREE.UnsignedByteType;
    for (const t of this.main.textures) { t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; } v.minFilter = v.magFilter = THREE.NearestFilter;
    const depthTex = () => { const d = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; return d; };
    this.main.depthTexture = depthTex();
    const rc = c.clone(); rc.name = 'refr'; (rc as any).isRenderTargetTexture = false;
    const rcT = hdr(w, h); const dT = new THREE.RenderTarget(w, h, { count: 0, depthBuffer: true, depthTexture: depthTex() } as any);
    this.refr = { color: rcT.texture, depth: dT.depthTexture! }; (this as any).keep = [rcT, dT, rc];
    this.ao = hdr(w >> 1, h >> 1, THREE.UnsignedByteType, THREE.RedFormat); this.vol = hdr(Math.round(w / 3), Math.round(h / 3)); this.comp = hdr(w, h); this.hist = [hdr(W, H), hdr(W, H)];
    this.pdepth = this.refr.depth;
    U.res.value.set(w, h); U.outRes.value.set(W, H);
    r.initRenderTarget(rcT); r.initRenderTarget(dT); r.initRenderTarget(this.main);
    const D = texture(this.main.depthTexture as any), C = texture(c), M = texture(v), N = texture(n);
    const zOf = (d: any) => float(NEAR).div(max(d, 1.2e-5));
    const pos = (uvv: any, z: any) => U.cam.add(ray.fwd.add(ray.right.mul(uvv.x.mul(2).sub(1))).add(ray.up.mul(float(1).sub(uvv.y.mul(2)))).mul(z));
    const mat = (f: any, name: string) => { const m = new THREE.NodeMaterial(); m.fragmentNode = f; m.name = name; m.depthTest = m.depthWrite = false; return m; };
    const px = screenCoordinate.xy;

    // ---- ambient occlusion, half size ----
    this.mAo = mat((Fn(() => {
      const u0 = uv(), z = zOf(D.sample(u0).level(0).r), P = pos(u0, z), n = normalize(N.sample(u0).level(0).xyz.mul(2).sub(1)), R = min(float(0.55).add(z.mul(0.035)), 2.2), rad = R.div(z).mul(0.62), a0 = ign(px).mul(6.2832), j = ign(px.add(43)), occ = float(0).toVar();
      const P1 = P.add(n.mul(z.mul(0.004)));
      for (let i = 0; i < Q.ao; i++) {
        const t = float(i).add(j).div(Q.ao), a = a0.add(i * 2.39996), o = vec2(cos(a), sin(a).mul(U.res.x.div(U.res.y))).mul(rad.mul(t.mul(t).mul(0.92).add(0.08))).mul(0.5), us = u0.add(o), q = pos(us, zOf(D.sample(us).level(0).r)).sub(P1), l2 = dot(q, q).add(1e-4), l = l2.sqrt();
        occ.addAssign(max(dot(n, q).div(l).sub(0.08), 0).mul(smoothstep(R.mul(1.6), R.mul(0.3), l)));
      }
      return vec4(select(z.greaterThan(250), 1, saturate(float(1).sub(occ.mul((0.27 * 9) / Q.ao))).pow(1.35)), 0, 0, 1);
    }) as any)(), 'ao');

    // ---- light shafts and haze, one third size ----
    const dens = (p: any) => {
      const h = exp(p.y.sub(U.fogBase).div(U.fogThick).max(-1.5).negate()), q = p.xz.add(U.org), nz = texture(noiseTex, q.div(64).add(U.windOff.mul(0.004))).level(0).r.mul(0.65).add(texture(noiseTex, q.add(p.y).div(19).sub(U.windOff.mul(0.007))).level(0).g.mul(0.35));
      return U.fogDens.mul(h).mul(nz.mul(1.7).add(0.15)).add(cloudAt(p, q));
    };
    // The cloud of spray that a fall throws up: thick at the foot, thinning out upwards and downstream, rolling.
    const cloudAt = (p: any, q: any) => { let s: any = float(0); const far = smoothstep(5, 32, p.sub(U.cam).length()); const r = texture(noiseTex, q.div(13).add(vec2(p.y.mul(0.05).sub(U.time.mul(0.045)), U.time.mul(0.03)))).level(0).r.mul(0.6).add(texture(noiseTex, vec2(q.x.add(q.y).div(9), p.y.div(8).sub(U.time.mul(0.16)))).level(0).g.mul(0.4)); for (let i = 0; i < 2; i++) { const a = U.falls.element(i * 2), b = U.falls.element(i * 2 + 1), d = p.xz.sub(a.xy), side = max(dot(d, vec2(b.y.negate(), b.x)).abs().sub(b.z.mul(0.75)), 0).div(a.w.mul(0.12).add(2)), out = dot(d, b.xy), e = select(out.greaterThan(0), out.div(a.w.mul(0.17).add(2)), out.div(1.3)), up = max(p.y.sub(a.z), 0).div(a.w.mul(0.12).add(0.5)); s = s.add(exp(side.mul(side).add(e.mul(e)).add(up.mul(up.mul(0.35).add(0.65))).negate()).mul(b.w).mul(min(a.w.div(16), 1.3)).mul(smoothstep(0.42, 0.85, r).mul(1.6).add(0.02))); } return s.mul(far).mul(0.012); };
    // Under water the light comes down in moving shafts, shaped by the waves above.
    const shafts = (p: any) => { const up = max(U.waterY.sub(p.y), 0), q = p.xz.add(U.org).add(U.sunDir.xz.div(max(U.sunDir.y, 0.35)).mul(up).mul(0.75)); return min(texture(waveTex, q.div(7.3).add(vec2(U.time.mul(0.011), U.time.mul(0.006)))).level(1).a, texture(waveTex, vec2(q.y, q.x.negate()).div(9.1).sub(vec2(U.time.mul(0.009), 0))).level(1).a).sub(0.2).max(0).mul(2.6).mul(exp(up.mul(-0.16))); };
    const tap = (i: number, p: any) => { const s = shadowCoord(i, p); return { s: litAt(i, s), e: max(s.x.sub(0.5).abs(), s.y.sub(0.5).abs()) }; };
    this.mVol = mat((Fn(() => {
      const u0 = uv(), z = zOf(D.sample(u0).level(0).r), rd = ray.fwd.add(ray.right.mul(u0.x.mul(2).sub(1))).add(ray.up.mul(float(1).sub(u0.y.mul(2)))).toVar(), k = rd.length(), dir = rd.div(k), dist = min(z.mul(k), 120).toVar(), j = ign(px);
      const mu = dot(dir, U.sunDir), g = 0.62, ph = float((1 - g * g) / 12.566).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).mul(0.85).add(0.022);
      const T = float(1).toVar(), S = vec3(0).toVar(), prev = float(0).toVar(), n = Q.haze;
      for (let i = 0; i < n; i++) {
        const t = pow(float(i).add(j).div(n), 1.8).mul(dist).toVar(), dt = t.sub(prev).toVar(), p = U.cam.add(dir.mul(t)).toVar(); prev.assign(t);
        const vis = canopyAt(p), a = tap(1, p), b = tap(2, p), sh = select(a.e.lessThan(0.48), a.s, select(b.e.lessThan(0.49), b.s.mul(mix(vis.y, 1, 0.75)), vis.y));
        const wet = U.under.greaterThan(0.5), d = select(wet, float(0.03), dens(p).mul(mix(1, 0.5, vis.x))).mul(dt), li = select(wet, U.waterAlb.mul(2.2).add(vec3(0.02, 0.05, 0.035)).mul(U.sunCol.mul(sh).mul(shafts(p)).mul(ph.mul(5).add(0.6)).mul(2.6)), U.sunCol.mul(sh).mul(ph.mul(7.5)).add(U.fogCol.mul(vis.x.mul(0.62).add(0.06))).add(U.flash.mul(vis.x))), a1 = float(1).sub(exp(d.negate()));
        S.addAssign(li.mul(a1).mul(T)); T.mulAssign(a1.oneMinus());
      }
      return vec4(S, T);
    }) as any)(), 'vol');

    // ---- put it together at render size ----
    const V = texture(this.vol.texture), A = texture(this.ao.texture);
    this.mComp = mat((Fn(() => {
      const u0 = uv(), d = D.load(ivec2(px)).r, z = zOf(d), c = C.load(ivec2(px)), rd = ray.fwd.add(ray.right.mul(u0.x.mul(2).sub(1))).add(ray.up.mul(float(1).sub(u0.y.mul(2)))), k = rd.length(), dir = rd.div(k), dist = z.mul(k), isSky = d.lessThan(1.3e-5);
      // Depth-aware upsample of AO; fog is smooth enough for bilinear plus jitter.
      const hs = vec2(1).div(U.res.mul(0.5)), ao = float(0).toVar(), ws = float(1e-4).toVar();
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const us = u0.add(vec2(x, y).mul(hs)), w = exp(zOf(D.sample(us).level(0).r).sub(z).abs().div(z).mul(-45)).add(1e-4); ao.addAssign(A.sample(us).level(0).r.mul(w)); ws.addAssign(w); }
      ao.divAssign(ws);
      const surf = c.rgb.mul(mix(1, ao, c.a.mul(0.88).add(0.12)));
      const col = select(isSky, sky(dir).mul(c.a).add(c.rgb), surf).toVar(); // over the sky alpha is what blended things let through
      const j = vec2(ign(px), ign(px.add(91))).sub(0.5).mul(vec2(3).div(U.res)), hz = vec2(3).div(U.res), v = Q.low ? /* the grain of the few steps, averaged over 4 x 4 texels */ [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => V.sample(u0.add(hz.mul(vec2(x, y)))).level(0)).reduce((a: any, b: any) => a.add(b)).mul(0.25).toVar() : V.sample(u0.add(j)).level(0);
      // Beyond the marched range: closed-form haze.
      const far = max(min(dist, min(float(5000), float(95).div(max(dir.y, 0.012)))).sub(120), 0), hy = exp(U.cam.y.add(dir.y.mul(min(dist, 900).mul(0.5))).sub(U.fogBase).div(U.fogThick.mul(2.2)).max(-1).negate()), od = far.mul(U.fogDens).mul(hy).mul(0.55).add(far.mul(0.00016)), mu = max(dot(dir, U.sunDir), 0), fc = U.fogCol.mul(0.8).add(U.sunCol.mul(pow(mu, 5).mul(0.07).add(0.022)));
      col.assign(mix(fc, col, select(U.under.greaterThan(0.5), 1, exp(od.negate()))));
      col.assign(col.mul(v.a).add(v.rgb));
      // Under water: colour drains with distance. Clearer than the real rivers, so that animals show at 10 m.
      If(U.under.greaterThan(0.5), () => { const a = U.waterAbs.mul(0.03).add(vec3(0.036, 0.01, 0.017)).mul(min(dist, 80)).negate().exp(), sh = canopyAt(vec3(U.cam.x, U.waterY, U.cam.z)), deep = exp(U.waterY.sub(U.cam.y).max(0).mul(-0.13)), l = U.waterAlb.mul(0.55).add(vec3(0.007, 0.036, 0.027)).mul(U.sunCol.mul(sh.y.mul(0.5).add(0.15)).add(U.ambTop.mul(sh.x.add(0.2)))).mul(deep).mul(smoothstep(-0.9, 0.7, dir.y).mul(0.95).add(0.4)); col.assign(surf.mul(a).add(l.mul(a.oneMinus())).add(v.rgb)); });
      return vec4(max(col, 0), 1);
    }) as any)(), 'composite');

    // ---- temporal upscale ----
    const B = texture(this.comp.texture); this.histNode = texture(this.hist[0].texture);
    const toY = (c: any) => { const k = c.div(max(c.r, max(c.g, c.b)).add(1)); return vec3(dot(k, vec3(0.25, 0.5, 0.25)), k.r.sub(k.b).mul(0.5), dot(k, vec3(-0.25, 0.5, -0.25))); };
    const fromY = (y: any) => { const t = y.x.sub(y.z), k = max(vec3(t.add(y.y), y.x.add(y.z), t.sub(y.y)), 0); return k.div(max(float(1).sub(max(k.r, max(k.g, k.b))), 0.002)); };
    this.mTaa = mat((Fn(() => {
      const u0 = uv(), pin = u0.mul(U.res), tap = floor(pin.sub(U.jitter)).toVar(), hi = U.res.sub(1), sum = vec3(0).toVar(), wsum = float(0).toVar(), m1 = vec3(0).toVar(), m2 = vec3(0).toVar(), zb = float(0).toVar(), zt = tap.toVar(), near = float(0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const t = clamp(tap.add(vec2(x, y)), vec2(0), hi), c = toY(B.load(ivec2(t)).rgb).toVar(), dl = pin.sub(tap.add(vec2(x + 0.5, y + 0.5)).add(U.jitter)), d2 = dot(dl, dl).mul(1.9), w = exp(d2.mul(-1.35));
        sum.addAssign(c.mul(w)); wsum.addAssign(w); m1.addAssign(c); m2.addAssign(c.mul(c)); near.assign(max(near, w));
        const d = D.load(ivec2(t)).r; zt.assign(select(d.greaterThan(zb), t, zt)); zb.assign(max(zb, d));
      }
      const cur = sum.div(wsum), mean = m1.div(9), sd = max(m2.div(9).sub(mean.mul(mean)), 0).sqrt();
      // Sky has no geometry: its motion comes from camera rotation alone.
      const mv = M.load(ivec2(zt)).xy, rd = ray.fwd.add(ray.right.mul(u0.x.mul(2).sub(1))).add(ray.up.mul(float(1).sub(u0.y.mul(2)))), pc = U.pvp.mul(vec4(U.pcam.add(rd.mul(1000)), 1)), sm = u0.sub(vec2(pc.x.div(pc.w).mul(0.5).add(0.5), pc.y.div(pc.w).mul(-0.5).add(0.5)));
      const vel = select(zb.lessThan(1.3e-5), sm, mv), hu = u0.sub(vel), ok = hu.x.greaterThan(0).and(hu.x.lessThan(1)).and(hu.y.greaterThan(0)).and(hu.y.lessThan(1)), sp = vel.mul(U.outRes).length();
      // Five-tap Catmull-Rom keeps the history sharp while moving.
      const sz = U.outRes, sp0 = hu.mul(sz), tc = floor(sp0.sub(0.5)).add(0.5), f = sp0.sub(tc), w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)), w12 = w1.add(w2), t0 = tc.sub(1).div(sz), t3 = tc.add(2).div(sz), t12 = tc.add(w2.div(w12)).div(sz), H = (x: any, y: any) => this.histNode.sample(vec2(x, y)).level(0);
      const a = w12.x.mul(w0.y), b = w0.x.mul(w12.y), c0 = w12.x.mul(w12.y), d0 = w3.x.mul(w12.y), e = w12.x.mul(w3.y), hr = H(t12.x, t0.y).rgb.mul(a).add(H(t0.x, t12.y).rgb.mul(b)).add(H(t12.x, t12.y).rgb.mul(c0)).add(H(t3.x, t12.y).rgb.mul(d0)).add(H(t12.x, t3.y).rgb.mul(e)).div(a.add(b).add(c0).add(d0).add(e));
      const hy = toY(max(hr, 0)), g = mix(1.35, 0.85, saturate(sp.div(24))), lo = mean.sub(sd.mul(g)), hiC = mean.add(sd.mul(g)), dc = hy.sub(mean), ext = max(sd.mul(g), 1e-4), un = dc.abs().div(ext), mx = max(un.x, max(un.y, un.z)), cl = select(mx.greaterThan(1), mean.add(dc.div(mx)), hy);
      void lo; void hiC;
      const conf = near, al = mix(0.035, 0.13, conf).add(saturate(sp.div(60)).mul(0.08)), torn = dot(N.load(ivec2(clamp(tap, vec2(0), hi))).rgb, vec3(1)).lessThan(0.04).and(zb.greaterThan(0)), k = select(ok.and(this.reset.lessThan(0.5)), select(torn, max(al, 0.24), al), 1); // falling water changes shape all the time
      return vec4(fromY(mix(cl, cur, k)), 1);
    }) as any)(), 'taau');

    // ---- output ----
    this.outNode = texture(this.hist[1].texture);
    // Glow: the picture at 1/6 and 1/24 size, softened, added back faintly.
    this.g1 = hdr(Math.round(W / 6), Math.round(H / 6)); this.g2 = hdr(Math.round(W / 24), Math.round(H / 24)); const soft = (src: any, step: any, r: number) => (Fn(() => { const u0 = uv(), s = vec3(0).toVar(); for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) s.addAssign(min(src.sample(u0.add(vec2(x - 1, y - 1).mul(step).mul(r))).level(0).rgb, 40)); return vec4(s.div(9), 1); }) as any)();
    this.mG1 = mat(soft(this.outNode, vec2(1).div(U.outRes), 2), 'glow1'); this.mG2 = mat(soft(texture(this.g1.texture), vec2(6).div(U.outRes), 1.6), 'glow2'); const g2 = texture(this.g2.texture), wide = (u0: any) => { const s = vec2(24).div(U.outRes); return g2.sample(u0.add(s.mul(vec2(0.6, 0.25)))).level(0).rgb.add(g2.sample(u0.add(s.mul(vec2(-0.25, 0.6)))).level(0).rgb).add(g2.sample(u0.add(s.mul(vec2(-0.6, -0.25)))).level(0).rgb).add(g2.sample(u0.add(s.mul(vec2(0.25, -0.6)))).level(0).rgb).mul(0.25); };
    this.mOut = mat((Fn(() => {
      const u0 = uv(), e = vec2(1).div(U.outRes), S = (x: number, y: number) => this.outNode.sample(u0.add(vec2(x, y).mul(e))).level(0).rgb, c = S(0, 0), n4 = [S(0, -1), S(-1, 0), S(1, 0), S(0, 1)];
      const T = (q: any) => q.div(q.add(1)), ct = T(c), avg = n4.map(T).reduce((a: any, b: any) => a.add(b)).mul(0.25), mn = n4.map(T).reduce((a: any, b: any) => min(a, b)), mxx = n4.map(T).reduce((a: any, b: any) => max(a, b));
      const shp = clamp(ct.add(ct.sub(avg).mul(opts.sharpen)), min(mn, ct).mul(0.98), min(max(mxx, ct).mul(1.02), 0.9995)), lin = shp.div(max(shp.oneMinus(), 5e-4));
      const col = lin.mul(0.9).add(texture(this.g1.texture).sample(u0).level(0).rgb.mul(0.05)).add(wide(u0).mul(0.065)).mul(U.exposure).toVar();
      const vg = u0.sub(0.5), vv = dot(vg, vg); col.mulAssign(mix(1, float(1).sub(vv.mul(0.55)), opts.vig));
      // At night the eye sees less colour, and that bluish.
      const gray = dot(col, vec3(0.2, 0.65, 0.15)); col.assign(mix(col, vec3(0.82, 0.95, 1.25).mul(gray), U.night.mul(smoothstep(0.5, 0.05, gray)).mul(0.6)));
      // ACES fit (Stephen Hill's published approximation).
      const a = vec3(dot(col, vec3(0.59719, 0.35458, 0.04823)), dot(col, vec3(0.076, 0.90834, 0.01566)), dot(col, vec3(0.0284, 0.13383, 0.83777))), b = a.mul(a.add(0.0245786)).sub(0.000090537).div(a.mul(a.mul(0.983729).add(0.432951)).add(0.238081));
      const o = saturate(vec3(dot(b, vec3(1.60475, -0.53108, -0.07367)), dot(b, vec3(-0.10208, 1.10813, -0.00605)), dot(b, vec3(-0.00327, -0.07276, 1.07602))));
      const s = select(o.lessThan(0.0031308), o.mul(12.92), pow(max(o, 1e-5), vec3(1 / 2.4)).mul(1.055).sub(0.055));
      return vec4(s.add(ign(px).sub(0.5).div(255)), 1);
    }) as any)(), 'output');
    void [canopyTex, fract, int];
  }
  resize(W: number, H: number, scale: number) { this.W = W; this.H = H; const w = (this.w = Math.round(W * scale)), h = (this.h = Math.round(H * scale)); U.res.value.set(w, h); U.outRes.value.set(W, H); this.main.setSize(w, h); for (const t of (this as any).keep.slice(0, 2)) t.setSize(w, h); this.ao.setSize(w >> 1, h >> 1); this.vol.setSize(Math.round(w / 3), Math.round(h / 3)); this.comp.setSize(w, h); for (const t of this.hist) t.setSize(W, H); this.g1.setSize(Math.round(W / 6), Math.round(H / 6)); this.g2.setSize(Math.round(W / 24), Math.round(H / 24)); for (const t of [this.main, ...(this as any).keep.slice(0, 2)]) this.r.initRenderTarget(t); this.reset.value = 1; }
  private pass(m: THREE.NodeMaterial, t: THREE.RenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.quad.render(this.r); }
  copyForWater() { this.r.copyTextureToTexture(this.main.textures[0], this.refr.color); this.r.copyTextureToTexture(this.main.depthTexture!, this.refr.depth); }
  finish() {
    this.pass(this.mAo, this.ao); this.pass(this.mVol, this.vol); this.pass(this.mComp, this.comp);
    this.flip ^= 1; this.histNode.value = this.hist[this.flip ^ 1].texture; this.outNode.value = this.hist[this.flip].texture;
    this.pass(this.mTaa, this.hist[this.flip]); this.reset.value = 0;
    this.pass(this.mG1, this.g1); this.pass(this.mG2, this.g2); this.pass(this.mOut, null);
  }
}

/** Sky with clouds, stars, sun and moon. */
const sky = Fn(([d]: any) => {
  const col = skyColor(d).toVar(), up = max(d.y, 0.02), q = d.xz.div(up.add(0.12)), w = U.windOff.mul(0.0006);
  const n1 = texture(noiseTex, q.mul(0.11).add(w)).level(0), n2 = texture(noiseTex, q.mul(0.37).add(w.mul(1.7))).level(0), n3 = texture(noiseTex, q.mul(1.1).add(w.mul(2.2))).level(0), f = n1.r.mul(0.55).add(n2.g.mul(0.3)).add(n3.r.mul(0.15));
  const cov = smoothstep(mix(0.72, 0.12, U.cloud), mix(0.95, 0.5, U.cloud), f).mul(smoothstep(0.0, 0.14, d.y)), s = max(dot(d, U.sunAim), 0);
  const stars = pow(texture(noiseTex, d.xz.div(up.add(0.6)).mul(6.1)).level(0).a, 26).mul(9).mul(smoothstep(0.55, 0.75, texture(noiseTex, d.xz.div(up.add(0.6)).mul(2.3).add(0.4)).level(0).b)).mul(U.night).mul(cov.oneMinus()).mul(smoothstep(0, 0.2, d.y));
  col.addAssign(vec3(0.8, 0.9, 1).mul(stars));
  const m = max(dot(d, U.moonAim), 0); col.addAssign(vec3(0.75, 0.82, 0.95).mul(smoothstep(0.99955, 0.9997, m).mul(1.3).add(pow(m, 300).mul(0.05))).mul(U.night).mul(cov.mul(0.9).oneMinus()));
  col.addAssign(U.sunDisk.mul(smoothstep(0.99965, 0.9999, s).mul(55)).mul(cov.oneMinus()));
  const lit = U.skyHor.mul(0.75).add(U.sunCol.mul(0.085)).add(U.sunDisk.mul(pow(s, 8).mul(0.7))).mul(mix(1.1, 0.5, smoothstep(0.35, 0.95, f).mul(U.cloud))).add(U.flash.mul(0.5));
  return mix(col, lit, cov.mul(0.93));
}, { d: 'vec3', return: 'vec3' } as any);
