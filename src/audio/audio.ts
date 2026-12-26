import type { Ev } from '../sim/fauna';
import type { Sim } from '../sim/sim';
import { CALL_IDS, LAYERS, SR } from './synth';
import type { Pool } from '../workers/pool';
import { clamp, sat, smooth } from '../sim/rng';

/** Loudness and reach in metres of each voice. */
const LOUD: Record<string, [number, number]> = { jaguar: [0.9, 34], leopard: [0.8, 30], tiger: [1, 42], gorilla: [0.9, 30], elephant: [1, 48], croc: [0.8, 26], tapir: [0.45, 18], capybara: [0.5, 14], hog: [0.55, 14], deer: [0.8, 34], bear: [0.6, 16], spider: [0.7, 30], macaque: [0.6, 24], macaw: [0.85, 38], parrot: [0.6, 26], hornbill: [0.85, 40], viper: [0.45, 5], cobra: [0.5, 7], frog: [0.35, 9] };
const FX = ['leaf', 'mud', 'grass', 'rock', 'splash', 'plop', 'wade', 'thud', 'knock', 'rustle', 'wing', 'throw', 'eat', 'sip', 'thunder'], SONGS = 14;
/** All samples are computed in the workers while the game loads. */
export async function bakeSounds(pool: Pool): Promise<Map<string, Float32Array>> {
  const out = new Map<string, Float32Array>(), jobs: Promise<void>[] = [], go = (k: string, a: any[]) => jobs.push(pool.run<Float32Array>('sound', a, 60).then((d) => void out.set(k, d)));
  for (const l of LAYERS) go('L' + l, ['layer', l]); for (const id of CALL_IDS) for (const k of [0, 1, 2, 3]) go('C' + id + k, ['call', id, k]); for (const f of FX) for (let v = 0; v < 3; v++) go('F' + f + v, ['fx', f, v + 1]); for (let r = 0; r < 3; r++) for (let v = 0; v < SONGS; v++) go('S' + r + v, ['song', r, v]);
  await Promise.all(jobs); return out;
}
interface Loop { g: GainNode; p?: PannerNode; want: number }

/** Mixes the living soundscape in 3D. Buffers are made on demand and kept. */
export class Audio {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' }); private master = this.ctx.createGain(); private world = this.ctx.createGain(); private low = this.ctx.createBiquadFilter(); private amb = this.ctx.createGain(); private buf = new Map<string, AudioBuffer>(); private loops = new Map<string, Loop>(); private voices = 0; private nextSong = 1; private lastFlash = 0; private t = 0; private quiet = 1; readonly meter = this.ctx.createAnalyser(); private near: { x: number; y: number; z: number; k: number }[] = []; private scan = 0; ready = false;
  constructor(private raw: Map<string, Float32Array>) {
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; const lim = this.ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; this.low.type = 'lowpass'; this.low.frequency.value = 20000; this.low.Q.value = 0.4;
    this.amb.connect(this.world); this.world.connect(this.low).connect(comp).connect(this.master).connect(lim).connect(this.meter).connect(this.ctx.destination); this.meter.fftSize = 2048;
  }
  prepare() { for (const l of ['cicada', 'cricket', 'frogs', 'wind', 'rain', 'under']) this.loop(l, false); for (const l of ['river', 'fall', 'flies']) this.loop(l, true); this.ready = true; }
  private make(k: string) { let b = this.buf.get(k); if (!b) { const d = this.raw.get(k) ?? new Float32Array(64); b = this.ctx.createBuffer(1, d.length, SR); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); this.buf.set(k, b); } return b; }
  private loop(id: string, pos: boolean) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.make('L' + id); s.loop = true; g.gain.value = 0; let p: PannerNode | undefined; if (pos) { p = this.panner(id === 'flies' ? 1.2 : id === 'fall' ? 9 : 4, 1.4); s.connect(p).connect(g); } else s.connect(g); g.connect(id === 'under' ? this.master : this.amb); s.start(0, Math.random() * 5); this.loops.set(id, { g, p, want: 0 }); }
  private panner(ref: number, roll = 1.2) { const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 600; return p; }
  /** One sound at a place in the world. */
  at(b: AudioBuffer, x: number, y: number, z: number, gain: number, ref = 6, rate = 1, delay = 0, muffle = 0) {
    if (this.voices > 26 || this.ctx.state !== 'running') return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.panner(ref); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; let n: AudioNode = s; if (muffle > 0) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 * Math.exp(-muffle * 2.6) + 300; n = s.connect(f); } n.connect(g).connect(p).connect(this.world); this.voices++; s.onended = () => { this.voices--; p.disconnect(); g.disconnect(); }; s.start(this.ctx.currentTime + delay);
  }
  volume(v: number) { this.master.gain.setTargetAtTime(v * v * 1.15, this.ctx.currentTime, 0.05); }
  private fx(id: string, e: { x: number; y: number; z: number }, g: number, ref = 3, rate = 1) { const v = Math.floor(Math.random() * 3); this.at(this.make('F' + id + v), e.x, e.y, e.z, g, ref, rate * (0.92 + Math.random() * 0.16)); }

  event(e: Ev, sim: Sim) {
    const p = sim.player, d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z), k = e.k ?? 1; switch (e.t) {
      case 'call': { const id = e.sp!, L = LOUD[id] ?? [0.5, 15], kind = k % 10, young = k >= 10; if (d > L[1] * 7) return; const b = this.make('C' + id + kind); this.at(b, e.x, e.y, e.z, L[0] * (kind ? 1 : 0.75), L[1] * 0.34, (young ? 1.45 : 1) * (0.93 + ((e.id ?? 0) % 7) * 0.02 + Math.random() * 0.03), 0, sat(d / 160)); return; }
      case 'step': case 'land': { const g = sim.world.sample(e.x, e.z), wet = sim.world.waterHeight(e.x, e.z) > e.y + 0.04, id = wet ? 'wade' : g.rock > 0.4 ? 'rock' : g.shore < 2.5 || (sim.sky.wet > 0.6 && Math.random() < 0.4) ? 'mud' : sim.world.forest(e.x, e.z) < 0.5 ? 'grass' : 'leaf'; this.fx(id, { x: e.x, y: e.y, z: e.z }, (e.t === 'land' ? 0.75 : 0.42) * k, 2); if (id === 'leaf' && Math.random() < 0.2) this.fx('rustle', e, 0.08, 2); return; }
      case 'foot': if (d < 32) this.fx('leaf', e, clamp(k * 0.34, 0.03, 0.8), 2 + k, k > 1.5 ? 0.55 : 1); if (d < 40 && k > 1.6) this.fx('thud', e, 0.5, 5, 0.7); return; case 'splash': this.fx('splash', e, clamp(0.35 * k, 0.05, 1), 5, clamp(1.2 - k * 0.2, 0.6, 1.2)); return; case 'plop': this.fx('plop', e, clamp(0.5 * k, 0.1, 0.9), 4, clamp(1.4 - k * 0.4, 0.7, 1.4)); return;
      case 'stroke': this.fx('wade', e, 0.45, 2, 0.8); return; case 'climb': this.fx('rustle', e, 0.22, 2, 0.8); this.fx('knock', e, 0.1, 2, 0.7); return; case 'thud': this.fx('thud', e, 0.6 * k, 4); return; case 'knock': this.fx('knock', e, 0.9 * k, 9); return; case 'rustle': if (d < 60) this.fx('rustle', e, 0.38 * k, 4); return; case 'wing': if (d < 60) this.fx('wing', e, 0.4 + k * 0.4, 4, 1.35 - k * 0.6); return; case 'burst': this.fx('rustle', e, 0.6, 6); this.fx('wing', e, 0.7, 6); return; case 'throw': this.fx('throw', e, 0.35, 2); return; case 'eat': this.fx('eat', e, 0.5, 3, k > 1.5 ? 0.6 : 1); return; case 'sip': if (d < 20) this.fx('sip', e, 0.25, 3); return; case 'drink': this.fx('sip', e, 0.6, 2); return; case 'pick': this.fx('rustle', e, 0.2, 2, 1.3); return; case 'kill': this.fx('rustle', e, 0.8, 7, 0.7); this.fx('thud', e, 0.7, 7); return;
    }
  }
  /** Follow the listener and shape the mix; dt in seconds. */
  update(sim: Sim, view: { x: number; y: number; z: number; yaw: number; pitch: number }, dt: number, canopy: number) {
    if (!this.ready || this.ctx.state !== 'running') return; const c = this.ctx, L = c.listener, now = c.currentTime, s = sim.sky, h = s.hour, p = sim.player; this.t += dt; const cp = Math.cos(view.pitch), set = (a: AudioParam, v: number) => a.setTargetAtTime(v, now, 0.02);
    set(L.positionX, view.x); set(L.positionY, view.y); set(L.positionZ, view.z); set(L.forwardX, -Math.sin(view.yaw) * cp); set(L.forwardY, Math.sin(view.pitch)); set(L.forwardZ, -Math.cos(view.yaw) * cp); set(L.upX, Math.sin(view.yaw) * Math.sin(view.pitch)); set(L.upY, cp); set(L.upZ, Math.cos(view.yaw) * Math.sin(view.pitch));
    // The forest holds its breath when a hunter is close.
    this.quiet += ((1 - 0.78 * sim.fauna.tension) - this.quiet) * (1 - Math.exp(-dt * 0.6)); const q = this.quiet, night = 1 - smooth(5.2, 6.8, h) * smooth(19.6, 18, h), day = 1 - night, dusk = Math.exp(-(((h - 18.6) / 1.1) ** 2)) + Math.exp(-(((h - 5.8) / 1) ** 2)), W = sim.world.regions(p.x, p.z), dry = 1 - s.rain * 0.85, up = p.submerged ? 1 : 0;
    this.scan -= dt; if (this.scan <= 0) { this.scan = 0.6; let rv = { x: 0, y: 0, z: 0, k: 0 }, bd = 60; for (let a = 0; a < 16; a++) for (const r of [2, 6, 12, 20, 32, 46]) { const x = p.x + Math.cos(a * 0.3927) * r, z = p.z + Math.sin(a * 0.3927) * r, g = sim.world.sample(x, z); if (g.shore < 0 && r < bd) { bd = r; rv = { x, y: g.water, z, k: 0.25 + 0.75 * sat(Math.hypot(g.fx, g.fz) / 1.6) }; } } let fv = { x: 0, y: 0, z: 0, k: 0 }, fd = 1e9; for (const f of sim.world.waterfalls(p.x, p.z, 170)) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < fd) { fd = d; fv = { x: f.x, y: (f.top + f.bottom) / 2, z: f.z, k: 0.4 + 0.6 * sat((f.top - f.bottom) / 16) }; } } let fl = { x: 0, y: 0, z: 0, k: 0 }; for (const o of sim.fauna.dead) if (o.deadT > 25 && o.sp.sh > 0.3 && Math.hypot(o.x - p.x, o.z - p.z) < 18) fl = { x: o.x, y: o.y + 0.4, z: o.z, k: 1 }; this.near = [rv, fv, fl]; }
    const gust = 0.7 + 0.3 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.91 + 1), want: Record<string, number> = { cicada: 0.2 * day * (0.35 + 0.65 * smooth(8, 13, h)) * dry * q * (0.75 + 0.35 * W[2]), cricket: 0.17 * (night + dusk * 0.5) * dry * q, frogs: (0.05 + 0.22 * (this.near[0]?.k ? 1 : 0)) * (night * 0.9 + dusk * 0.6 + s.wet * 0.25) * q * (1 - 0.4 * W[1]), wind: (0.07 + 0.3 * s.wind * gust) * (0.6 + 0.4 * canopy), rain: 0.75 * s.rain * (0.65 + 0.35 * canopy), under: up * 0.5, river: 0.85 * (this.near[0]?.k ?? 0) * (1 + 0.5 * s.wet), fall: 1.5 * (this.near[1]?.k ?? 0), flies: 0.4 * (this.near[2]?.k ?? 0) };
    for (const [id, l] of this.loops) { const v = want[id] ?? 0; if (Math.abs(v - l.want) > 0.002) { l.want = v; l.g.gain.setTargetAtTime(v, now, 0.5); } const i = ['river', 'fall', 'flies'].indexOf(id); if (l.p && i >= 0 && this.near[i]?.k) { l.p.positionX.setTargetAtTime(this.near[i].x, now, 0.4); l.p.positionY.setTargetAtTime(this.near[i].y, now, 0.4); l.p.positionZ.setTargetAtTime(this.near[i].z, now, 0.4); } } this.low.frequency.setTargetAtTime(up ? 420 : 20000, now, 0.08);
    this.nextSong -= dt * (0.25 + dusk * 1.4 + day * 0.8) * dry * q; if (this.nextSong < 0) { this.nextSong = 0.7 + Math.random() * 3.6; const r = Math.random(), reg = r < W[0] ? 0 : r < W[0] + W[1] ? 1 : 2, v = Math.floor(Math.random() * SONGS), a = Math.random() * 6.283, d = 16 + Math.random() * 60; if (day > 0.3 || Math.random() < 0.25) this.at(this.make('S' + reg + v), p.x + Math.cos(a) * d, p.y + 6 + Math.random() * 18, p.z + Math.sin(a) * d, 0.34, 11, 0.95 + Math.random() * 0.1, 0, d / 120); }
    // Thunder follows the flash at the speed of sound.
    if (s.flashes !== this.lastFlash) { this.lastFlash = s.flashes; const a = Math.random() * 6.283, d = s.flashDist, v = s.flashes % 2; this.at(this.make('Fthunder' + v), p.x + Math.cos(a) * 60, p.y + 50, p.z + Math.sin(a) * 60, clamp(1500 / d, 0.4, 2.4), 60, clamp(1.15 - d / 9000, 0.75, 1.15), d / 343, sat(d / 4200)); }
  }
  /** Peak and RMS of the last moment, for the checks. */
  level() { const a = new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData(a); let m = 0, s = 0; for (const x of a) { m = Math.max(m, Math.abs(x)); s += x * x; } return { peak: m, rms: Math.sqrt(s / a.length) }; }
}
