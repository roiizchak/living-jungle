import * as THREE from 'three/webgpu';
import { World } from '../sim/world';
import { KINDS, VARIANTS } from '../sim/flora';
import { lightOf, type Sky } from '../sim/sky';
import { clamp, lerp, sat, smooth } from '../sim/rng';
import { Pool } from '../workers/pool';
import type { Painted } from '../workers/paint';
import type { PlantOut } from '../workers/plants';
import { CANOPY_N, NEAR, SHADOW_R, U, canopyTex, makeShadows, shadowRT } from './core';
import { Q } from './quality';
import { GroundGfx, SLOTS } from './ground';
import { RockGfx } from './rock';
import { frameBatch } from './batch';
import { Post, ray } from './post';
import { Stream } from './stream';
import { VegGfx } from './veg';

/** Rivers of [Amazon, Congo, Asia]: clay, dark tea, green-brown. */
const WATER_ALB = [[0.075, 0.05, 0.025], [0.017, 0.0095, 0.004], [0.032, 0.041, 0.02]], WATER_ABS = [[1.0, 1.35, 2.1], [0.75, 1.5, 2.8], [1.0, 0.95, 1.6]];
export interface View { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; fov: number }

export async function makeRenderer(canvas: HTMLCanvasElement) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('NO_WEBGPU');
  const lim = adapter.limits, renderer = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: false, depth: false, reversedDepthBuffer: true, powerPreference: 'high-performance', requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(12, lim.maxStorageBuffersPerShaderStage), maxBufferSize: Math.min(lim.maxBufferSize, 1 << 30), maxStorageBufferBindingSize: Math.min(lim.maxStorageBufferBindingSize, 1 << 30), maxColorAttachmentBytesPerSample: lim.maxColorAttachmentBytesPerSample } } as any);
  await renderer.init();
  if (!(renderer.backend as any).isWebGPUBackend || /* the reduced WebGPU of old chips: plants, ground and animals read buffers there */ ((renderer.backend as any).device.limits.maxStorageBuffersInVertexStage ?? 8) < 5) throw new Error('NO_WEBGPU');
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = true; renderer.setClearColor(0, 1);
  return { renderer, info: adapter.info };
}

/** Owns the GPU side of the world and draws one frame. */
export class Engine {
  readonly pool: Pool; rocks!: RockGfx; ground!: GroundGfx; veg!: VegGfx; stream!: Stream; post!: Post;
  readonly scene = new THREE.Scene(); readonly wet = new THREE.Scene(); readonly shScene = [0, 1, 2].map(() => new THREE.Scene());
  readonly cam = new THREE.PerspectiveCamera(70, 16 / 9, NEAR, 1000); private sCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Render origin in world metres, always a multiple of 256. */
  ox = 0; oz = 0; rebases = 0;
  private frame = 0; private pvp = new THREE.Matrix4(); private planes = Array.from({ length: 24 }, () => new THREE.Vector4()); private expo = 1; private expoSet = false; private windOff = [0, 0]; private pTime = 0;
  private cascM = [0, 1, 2].map(() => new THREE.Matrix4()); private sunL = new THREE.Vector3();
  shift: [number, number] = [0, 0];
  gpuMs = 0; private timing = false; readonly gpuSamples: number[] = []; recordGpu = false;
  private timer: any; private batch: ReturnType<typeof frameBatch>;
  /** Called with (engine) before drawing, for animals and other movers. */
  readonly pre: ((e: Engine) => void)[] = [];

  constructor(readonly renderer: THREE.WebGPURenderer, readonly world: World, public W: number, public H: number, public scale = 0.67) {
    makeShadows(); this.pool = new Pool(world.seed, Q.workers); this.timer = new (THREE as any).GPUTimer(renderer); this.batch = frameBatch((renderer.backend as any).device);
  }
  async load(progress: (f: number, what: string) => void) {
    let n = 0; const jobs: Promise<any>[] = [], total = 16 + 9 + KINDS.length * VARIANTS * 4;
    const go = <T,>(t: string, a: any, p: number) => { const q = this.pool.run<T>(t, a, p).then((r) => { progress((0.45 * ++n) / total, 'Growing leaves and bark'); return r; }); jobs.push(q); return q; };
    const leaves = Array.from({ length: 16 }, (_, i) => go<Painted>('leaf', [i, Q.half], 1)), mats = Array.from({ length: 10 }, (_, i) => go<Painted>('mat', [i, Q.half], 0)), plants: Promise<PlantOut>[] = [];
    for (let k = 0; k < KINDS.length; k++) for (let v = 0; v < VARIANTS; v++) for (let l = 0; l < 4; l++) plants.push(go<PlantOut>('plant', [k, v, l], 2));
    const [L, M, P] = await Promise.all([Promise.all(leaves), Promise.all(mats), Promise.all(plants)]);
    this.renderer.setPixelRatio(1); this.renderer.setSize(this.W, this.H, false);
    this.post = new Post(this.renderer, this.W, this.H, this.scale);
    this.ground = new GroundGfx(M, this.post.refr); this.veg = new VegGfx(P, L, this.ground.mat, this.ground.matN);
    this.rocks = new RockGfx(this.ground.mat, this.ground.matN, this.world); this.scene.add(this.rocks.group, this.veg.group, this.ground.main, this.ground.far); this.wet.add(this.ground.water);
    for (let i = 0; i < 3; i++) this.shScene[i].add(this.veg.shadow[i], this.ground.shadow[i], this.rocks.shadow[i]);
    for (const s of [this.scene, this.wet, ...this.shScene]) { s.matrixAutoUpdate = false; s.matrixWorldAutoUpdate = false; }
    this.stream = new Stream(this.world, this.pool, this.ground, this.veg, this.rocks);
    progress(0.45, 'Planting the forest');
  }
  /** Load everything around a place; used at start and after a teleport. */
  async settle(x: number, z: number, progress: (f: number) => void = () => {}) {
    this.stream.failed = null; for (;;) { if (this.stream.failed) throw this.stream.failed; /* a missing chunk would keep us here for ever */ this.stream.update(x, z, 6); const p = this.stream.progress(); progress(p); if (p >= 0.999 && this.stream.farReady) break; await new Promise((r) => setTimeout(r, 8)); }
    canopyTex.needsUpdate = true; this.post.reset.value = 1; this.expoSet = false;
  }
  private setPlanes(v: number, m: THREE.Matrix4) {
    const e = m.elements, r = (i: number) => [e[i], e[i + 4], e[i + 8], e[i + 12]], w = r(3), put = (k: number, a: number[], s: number) => { const x = w[0] + s * a[0], y = w[1] + s * a[1], z = w[2] + s * a[2], d = w[3] + s * a[3], l = 1 / (Math.hypot(x, y, z) || 1); this.planes[v * 6 + k].set(x * l, y * l, z * l, d * l); };
    put(0, r(0), 1); put(1, r(0), -1); put(2, r(1), 1); put(3, r(1), -1); put(4, [0, 0, 0, 0], 0); this.planes[v * 6 + 5].set(0, 0, 0, 1e9);
  }
  private seen = (v: number, x: number, z: number, lo: number, hi: number) => {
    const y = (lo + hi) / 2, R = 46 + (hi - lo) / 2;
    for (let k = 0; k < (v ? 4 : 5); k++) { const p = this.planes[v * 6 + k]; if (p.x * x + p.y * y + p.z * z + p.w < -R) return false; }
    return true;
  };
  /** Is a sphere (world coordinates) on screen? */
  inView(x: number, y: number, z: number, R: number) { const X = x - this.ox, Z = z - this.oz; for (let k = 0; k < 5; k++) { const p = this.planes[k]; if (p.x * X + p.y * y + p.z * Z + p.w < -R) return false; } return true; }
  canopyCpu(x: number, y: number, z: number) {
    const T = canopyTex.image.data as unknown as Uint16Array, M = CANOPY_N - 1; let s = 0, F = THREE.DataUtils.fromHalfFloat;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = (((Math.floor(z / 2) + j * 2) & M) * CANOPY_N + ((Math.floor(x / 2) + i * 2) & M)) * 4; s += F(T[q]) * sat((F(T[q + 1]) * 512 - y) / 8); }
    return s / 25;
  }

  resize(W: number, H: number) { this.W = W; this.H = H; this.renderer.setSize(W, H, false); this.post.resize(W, H, this.scale); }
  /** Build every pipeline once, with all kinds of things made visible, before the player looks. */
  async warm(v: View, sky: Sky) { const hid: any[] = []; for (const s of [this.scene, this.wet, ...this.shScene]) s.traverse((o: any) => { if (o.isMesh && !o.visible) { hid.push(o); o.visible = true; } }); this.warming = true; for (let i = 0; i < 6; i++) { this.render(v, sky, 0.016, i * 0.016); await new Promise((r) => setTimeout(r, 30)); } this.warming = false; for (const o of hid) o.visible = false; await (this.renderer.backend as any).device.queue.onSubmittedWorkDone(); this.post.reset.value = 1; }
  warming = false;
  render(v: View, sky: Sky, dt: number, time: number, calmFlash = false) {
    const r = this.renderer; this.frame++;
    // ---- origin ----
    let sx = 0, sz = 0;
    if (Math.abs(v.x - this.ox) > 384 || Math.abs(v.z - this.oz) > 384) { const nx = Math.round(v.x / 256) * 256, nz = Math.round(v.z / 256) * 256; sx = nx - this.ox; sz = nz - this.oz; this.ox = nx; this.oz = nz; this.rebases++; }
    this.shift = [sx, sz]; const cx = v.x - this.ox, cy = v.y, cz = v.z - this.oz;
    if (sx || sz) { const T = new THREE.Matrix4().makeTranslation(sx, 0, sz); this.pvp.multiply(T); U.pcam.value.x -= sx; U.pcam.value.z -= sz; for (const m of this.cascM) m.multiply(T); }
    // ---- camera ----
    const C = this.cam; C.fov = v.fov; C.aspect = this.W / this.H; C.position.set(cx, cy, cz); C.rotation.set(v.pitch, v.yaw, v.roll, 'YXZ'); C.updateMatrixWorld(); C.matrixWorldInverse.copy(C.matrixWorld).invert();
    const f = 1 / Math.tan((v.fov * Math.PI) / 360), asp = C.aspect, P = new THREE.Matrix4().set(f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, NEAR, 0, 0, -1, 0), VP = P.clone().multiply(C.matrixWorldInverse);
    const e = C.matrixWorld.elements, tx = asp / f, ty = 1 / f;
    ray.right.value.set(e[0] * tx, e[1] * tx, e[2] * tx); ray.up.value.set(e[4] * ty, e[5] * ty, e[6] * ty); ray.fwd.value.set(-e[8], -e[9], -e[10]);
    const hal = (i: number, b: number) => { let q = 0, g = 1 / b; for (; i > 0; i = Math.floor(i / b), g /= b) q += (i % b) * g; return q; }, ji = (this.frame % 24) + 1, jx = hal(ji, 2) - 0.5, jy = hal(ji, 3) - 0.5;
    U.jitter.value.set(jx, jy);
    const J = new THREE.Matrix4().makeTranslation((-2 * jx) / this.post.w, (2 * jy) / this.post.h, 0);
    // A translation in clip space must scale with w, so apply it to the projection.
    U.jvp.value.copy(J).multiply(VP); U.vp.value.copy(VP); U.pvp.value.copy(this.frame === 1 ? VP : this.pvp); this.pvp.copy(VP);
    U.pcam.value.copy(this.frame === 1 ? C.position : (this as any).lastCam ?? C.position); if (sx || sz) { U.pcam.value.x -= sx; U.pcam.value.z -= sz; } (this as any).lastCam = C.position.clone();
    U.cam.value.copy(C.position); U.camFwd.value.copy(ray.fwd.value);
    U.org.value.set(((this.ox % 1024) + 1024) % 1024, ((this.oz % 1024) + 1024) % 1024);
    U.frame.value = this.frame % 1024; U.ptime.value = this.pTime; U.time.value = time % 3600; this.pTime = U.time.value; U.dt.value = dt;
    // ---- light and air ----
    const L = lightOf(sky, this.world.regions(v.x, v.z), calmFlash), s3 = (u: any, a: number[]) => u.value.set(a[0], a[1], a[2]);
    s3(U.sunDir, L.dir); s3(U.sunCol, L.sun); s3(U.ambTop, L.ambTop); s3(U.ambBot, L.ambBot); s3(U.fogCol, L.fog); s3(U.skyZen, L.zen); s3(U.skyHor, L.hor); s3(U.sunDisk, L.disk);
    const sd = sky.sunDir(); U.sunAim.value.set(sd[0], sd[1], sd[2]); U.moonAim.value.set(-sd[0], Math.max(0.3, -sd[1]), sd[2] + 0.25).normalize();
    // The eye is under water when it is lower than the surface there, also for debug cameras.
    const wy = this.world.waterHeight(v.x, v.z), rg = this.world.regions(v.x, v.z), blend = (k: number[][]) => [0, 1, 2].map((c) => k.reduce((a, q, i) => a + q[c] * rg[i], 0)); U.waterY.value = Math.max(wy, -1e4); U.under.value = v.y < wy ? 1 : 0; s3(U.waterAlb, blend(WATER_ALB)); s3(U.waterAbs, blend(WATER_ABS));
    U.night.value = L.night; U.cloud.value = sky.cloud; U.flash.value = L.flash; U.wet.value = sky.wet; U.rain.value = sky.rain; U.fogDens.value = L.fogDens; U.fogHaze.value = L.haze;
    const gy = this.world.groundHeight(v.x, v.z); U.fogBase.value = this.expoSet ? lerp(U.fogBase.value, gy, 1 - Math.exp(-dt * 0.4)) : gy; U.fogThick.value = 26;
    const ws = 1.6 + sky.wind * 5; U.pwindOff.value.set(this.windOff[0], this.windOff[1]); this.windOff[0] = (this.windOff[0] + ws * dt * 0.9) % 40960; this.windOff[1] = (this.windOff[1] + ws * dt * 0.44) % 40960; U.windOff.value.set(this.windOff[0], this.windOff[1]); U.wind.value.set(0.9, 0.44, sky.wind, 0);
    // ---- eye adapts to the shade ----
    const cov = this.canopyCpu(v.x, v.y, v.z), lum = 0.25 * (L.ambTop[1] * (1 - cov * 0.8)) + 0.05 * L.sun[1] * (1 - cov * 0.82) + 0.008, want = clamp(0.29 / lum, 0.4, 7) * lerp(0.72, 1, smooth(-0.12, 0.05, sky.sunUp)) * (U.under.value ? 1.45 : 1);
    this.expo = this.expoSet ? lerp(this.expo, want, 1 - Math.exp(-dt * 0.9)) : want; this.expoSet = true; U.exposure.value = this.expo;

    // ---- shadow cascades follow the view ----
    this.sunL.set(L.dir[0], L.dir[1], L.dir[2]);
    const zA = this.sunL, xA = new THREE.Vector3(0, 0, 1).cross(zA).normalize(), yA = zA.clone().cross(xA), fw = ray.fwd.value;
    const draw = [true, this.frame % 2 === 0 || !!(sx || sz) || this.frame < 4, this.frame % 4 === 1 || !!(sx || sz) || this.frame < 4];
    for (let i = 0; i < 3; i++) if (draw[i]) {
      const R = SHADOW_R[i], tex = (2 * R) / Q.shadow[i], fl = Math.hypot(fw.x, fw.z) || 1, k = R * 0.62, wx = v.x + (fw.x / fl) * k, wy = v.y, wz = v.z + (fw.z / fl) * k;
      const a = Math.round((xA.x * wx + xA.y * wy + xA.z * wz) / tex) * tex, b = Math.round((yA.x * wx + yA.y * wy + yA.z * wz) / tex) * tex, c = zA.x * wx + zA.y * wy + zA.z * wz, near = 130 + R, far = -90 - R, d = 1 / (near - far);
      const o = (q: THREE.Vector3) => q.x * this.ox + q.z * this.oz;
      this.cascM[i].set(xA.x / R, xA.y / R, xA.z / R, (o(xA) - a) / R, yA.x / R, yA.y / R, yA.z / R, (o(yA) - b) / R, zA.x * d, zA.y * d, zA.z * d, (o(zA) - c - far) * d, 0, 0, 0, 1);
    }
    for (let i = 0; i < 3; i++) { U.sh[i].value.copy(this.cascM[i]); this.setPlanes(i + 1, this.cascM[i]); }
    this.setPlanes(0, VP);
    // ---- data for this frame ----
    this.ground.update(this.stream.chunks.values(), this.ox, this.oz, this.seen, cx, cz);
    this.rocks.update(this.ox, this.oz, cx, cz, this.seen);
    const slotOf = this.slotMap(); this.veg.update((s) => slotOf[s] ?? [0, 0], this.planes);
    for (const p of this.pre) p(this);

    const time1 = !this.timing && this.recordGpu; if (time1) { this.timing = true; this.timer.begin(); }
    const one = Q.batch && !this.warming; if (one) this.batch.begin();
    try {
    r.compute(this.veg.compute);
    for (let i = 0; i < 3; i++) if (draw[i]) { r.setRenderTarget(shadowRT[i]); r.render(this.shScene[i], this.sCam); }
    r.setRenderTarget(this.post.main); r.render(this.scene, C);
    this.post.copyForWater(); r.autoClear = false; r.setRenderTarget(this.post.main); r.render(this.wet, C); r.autoClear = true;
    this.post.finish(); r.setRenderTarget(null);
    } finally { if (one) this.batch.end(); }
    if (time1) this.timer.end().then((q: any) => { this.timing = false; if (q) { this.gpuMs = q.delta; this.gpuSamples.push(q.delta); } }, () => (this.timing = false));
  }
  private slots: [number, number][] = [];
  private slotMap() { for (const c of this.stream.chunks.values()) { const o: [number, number] = [c.ci * 64 - this.ox, c.cj * 64 - this.oz]; this.slots[c.slot] = o; if (c.under >= 0) this.slots[SLOTS + c.under] = o; } return this.slots; }
}
