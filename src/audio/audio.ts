import type { Ev } from '../sim/fauna';
import type { Sim } from '../sim/sim';
import { LAYERS, SR } from './synth';
import type { Pool } from '../workers/pool';
import { clamp, sat, smooth } from '../sim/rng';
import { Q } from '../render/quality';

/** Loudness and reach in metres of each voice. */
export const LOUD: Record<string, [number, number]> = { jaguar: [0.9, 34], leopard: [0.8, 30], tiger: [1, 42], gorilla: [0.9, 30], elephant: [1, 48], croc: [0.8, 26], tapir: [0.45, 18], capybara: [0.5, 14], hog: [0.55, 14], deer: [0.8, 34], bear: [0.6, 16], spider: [0.7, 30], macaque: [0.6, 24], macaw: [0.85, 38], parrot: [0.6, 26], hornbill: [0.85, 40], viper: [0.45, 5], cobra: [0.5, 7], frog: [0.35, 9], greenfrog: [0.35, 9], dartfrog: [0.25, 7], dartfrog2: [0.25, 7], brownfrog: [0.4, 10], dolphin: [0.6, 16], otter: [0.75, 26], otter2: [0.6, 20], piranha: [0.4, 5], arapaima: [0.7, 16], podocnemis: [0.25, 4], softshell: [0.25, 4], terrapin: [0.25, 4], tigerfish: [0.6, 14], carp: [0.5, 12], hippo: [1, 46], sloth: [0.5, 20], toucan: [0.75, 34], okapi: [0.45, 12], chimp: [1, 46], orang: [1, 50], buffalo: [0.75, 24], heron: [0.8, 30], lizard: [0.3, 8], bat: [0.22, 9] };
/** How loud a mood is: calm, alarm, anger, pain, contact. */
export const MOOD = [0.75, 1, 1, 0.95, 0.5];
/** Share of calm calls that are the soft contact call; hunters keep it for company at close range. */
const contact = (id: string, d: number) => (['jaguar', 'leopard', 'tiger'].includes(id) ? (d < 25 ? 0.4 : 0) : id === 'orang' || id === 'croc' ? 0.6 : 0.4);
/** These also call under water. */
const SWIMS = new Set(['dolphin', 'piranha', 'arapaima', 'tigerfish', 'carp', 'podocnemis', 'softshell', 'terrapin', 'hippo']);
const FX = ['leaf', 'mud', 'grass', 'rock', 'splash', 'plop', 'wade', 'thud', 'knock', 'rustle', 'wing', 'throw', 'eat', 'sip', 'thunder', 'jump'], SONGS = 14;
/** Water, steps and birdsong are computed in the workers while the game loads; animal calls when they are needed, so that no two are alike. */
export async function bakeSounds(pool: Pool): Promise<Map<string, Float32Array>> {
  const out = new Map<string, Float32Array>(), jobs: Promise<void>[] = [], go = (k: string, a: any[]) => jobs.push(pool.run<Float32Array>('sound', a, 60).then((d) => void out.set(k, d)));
  for (const l of LAYERS) go('L' + l, ['layer', l]); for (const f of FX) for (let v = 0; v < 3; v++) go('F' + f + v, ['fx', f, v + 1]); for (let v = 0; v < 2; v++) go('Fecho' + v, ['fx', 'echo', v + 1]); for (let r = 0; r < 3; r++) for (let v = 0; v < SONGS; v++) go('S' + r + v, ['song', r, v]);
  await Promise.all(jobs); return out;
}
/** Makes one call: species, kind (+10 = young), animal, take, size of its body against the average. */
export type MakeCall = (id: string, kind: number, who: number, take: number, size?: number) => Promise<Float32Array>;
interface Loop { g: GainNode; p?: PannerNode; want: number }
interface Place { x: number; y: number; z: number; k: number; /** Size of the source in metres: a big one stays loud further out. */ ref: number }
const NOWHERE: Place = { x: 0, y: 0, z: 0, k: 0, ref: 4 };
/** Which place each loop in the world belongs to. */
const AT: Record<string, number> = { river: 0, wide: 0, lap: 0, fall: 1, roar: 1, spray: 1, flies: 2 };

/** Mixes the living soundscape in 3D. Buffers are made on demand and kept. */
export class Audio {
  readonly ctx = new AudioContext({ latencyHint: Q.latency }); private nap = 0; private master = this.ctx.createGain(); private world = this.ctx.createGain(); private low = this.ctx.createBiquadFilter(); private amb = this.ctx.createGain(); private wood = this.ctx.createGain(); private comp = this.ctx.createDynamicsCompressor(); private buf = new Map<string, AudioBuffer>(); private loops = new Map<string, Loop>(); private voices = 0; private making = 0; private take = 0; private under = false; private nextSong = 1; private lastFlash = 0; private t = 0; private quiet = 1; readonly meter = this.ctx.createAnalyser(); private moving = new Map<PannerNode, number>(); near: Place[] = [NOWHERE, NOWHERE, NOWHERE]; private scan = 0; ready = false;
  constructor(private raw: Pick<Map<string, Float32Array>, 'get'>, private make1: MakeCall) {
    const comp = this.comp; comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; const lim = this.ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; this.low.type = 'lowpass'; this.low.frequency.value = 20000; this.low.Q.value = 0.4;
    // Straight up to 0.7, then bends and never reaches 1: whatever gets past the limiter cannot clip.
    const soft = this.ctx.createWaveShaper(); soft.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 2, a = Math.abs(x); return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }); const half = this.ctx.createGain(); half.gain.value = 0.5;
    this.amb.connect(this.world); this.world.connect(this.low).connect(comp).connect(this.master).connect(lim).connect(half).connect(soft).connect(this.meter).connect(this.ctx.destination); this.meter.fftSize = 2048;
  }
  prepare() {
    // The trees answer: one shared echo, fed more by far voices than by near ones.
    const l = this.raw.get('Fecho0'), r = this.raw.get('Fecho1'); if (l && r) { const q = SR / this.ctx.sampleRate, b = this.ctx.createBuffer(2, Math.floor((l.length - 1) / q), this.ctx.sampleRate); // an echo must have the rate of the device
      [l, r].forEach((o, n) => { const a = b.getChannelData(n); for (let i = 0; i < a.length; i++) { const x = i * q, j = Math.floor(x); a[i] = o[j] + ((o[j + 1] ?? 0) - o[j]) * (x - j); } }); const c = this.ctx.createConvolver(); c.buffer = b; this.wood.connect(c).connect(this.world); }
    for (const l of ['cicada', 'cricket', 'frogs', 'wind', 'rain', 'under']) this.loop(l, false); for (const l of Object.keys(AT)) this.loop(l, true); this.ready = true;
  }
  private buffer(d: Float32Array) { const b = this.ctx.createBuffer(1, d.length, SR); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; }
  private make(k: string) { let b = this.buf.get(k); if (!b) { b = this.buffer(this.raw.get(k) ?? new Float32Array(64)); this.buf.set(k, b); } return b; }
  private loop(id: string, pos: boolean) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.make('L' + id); s.loop = true; g.gain.value = 0; let p: PannerNode | undefined; if (pos) { p = this.panner(id === 'flies' ? 1.2 : 4, id === 'spray' ? 2.2 : id === 'roar' || id === 'wide' ? 1.1 : 1.4); s.connect(p).connect(g); } else s.connect(g); g.connect(id === 'under' ? this.master : this.amb); s.start(0, Math.random() * 5); this.loops.set(id, { g, p, want: 0 }); }
  private panner(ref: number, roll = 1.2) { const p = this.ctx.createPanner(); p.panningModel = Q.panning; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 600; return p; }
  /** One sound at a place in the world. far = metres to the listener: leaves and air take the high notes, the trees add an echo. */
  at(b: AudioBuffer, x: number, y: number, z: number, gain: number, ref = 6, rate = 1, delay = 0, far = 0, o: { wet?: boolean; id?: number } = {}) {
    if (this.voices > 26 || this.ctx.state !== 'running') return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = this.panner(ref), out: AudioNode[] = [p, g]; s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; let n: AudioNode = s;
    // Made under water and heard under water: past the dull filter for sounds from the air. Heard from above, almost nothing comes out.
    const through = !!o.wet && this.under, cut = o.wet && !this.under ? 600 : far > 6 ? 500 + 15500 * Math.exp(-far / 55) : 0; if (o.wet && !this.under) g.gain.value *= 0.08; if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.3; f.frequency.value = cut; n = s.connect(f); }
    n.connect(g).connect(p).connect(through ? this.comp : this.world); if (far > 6 && !o.wet) { const e = c.createGain(); e.gain.value = 0.12 + 1.1 * sat(far / 110); p.connect(e).connect(this.wood); out.push(e); } if (o.id !== undefined) this.moving.set(p, o.id);
    this.voices++; s.onended = () => { this.voices--; this.moving.delete(p); for (const q of out) q.disconnect(); }; s.start(c.currentTime + delay);
  }
  /** An animal calls; its voice is computed now, in a worker, for this one time. */
  async say(id: string, kind: number, who: number, x: number, y: number, z: number, d: number, o: { wet?: boolean; id?: number; size?: number } = {}) {
    if (this.making > 8 || this.voices > 24 || this.ctx.state !== 'running') return; this.making++; try { const t = this.ctx.currentTime, s = await this.make1(id, kind, who, ++this.take, o.size), L = LOUD[id] ?? [0.5, 15]; this.at(this.buffer(s), x, y, z, L[0] * MOOD[kind % 10], L[1] * 0.34, 1, Math.max(0, d / 343 - (this.ctx.currentTime - t)), d, o); } catch (e) { console.warn('no call', id, e); } finally { this.making--; }
  }
  volume(v: number) { this.master.gain.setTargetAtTime(v * v * 1.7, this.ctx.currentTime, 0.05); }
  private fx(id: string, e: { x: number; y: number; z: number }, g: number, ref = 3, rate = 1) { const v = Math.floor(Math.random() * 3); this.at(this.make('F' + id + v), e.x, e.y, e.z, g, ref, rate * (0.92 + Math.random() * 0.16)); }

  event(e: Ev, sim: Sim) {
    const p = sim.player, d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z), k = e.k ?? 1; switch (e.t) {
      case 'call': { let id = e.sp!, kind = e.k ?? 0; if (d > (LOUD[id]?.[1] ?? 15) * 7) return; const W = sim.world, wet = SWIMS.has(id) && W.waterHeight(e.x, e.z) > e.y + 0.05; const a = sim.fauna.live.find((q) => q.id === e.id); if (id === 'frog') id = a?.body ?? 'greenfrog'; if (kind % 10 === 0 && (id === 'dolphin' ? wet : Math.random() < contact(id, d))) kind += 4; // The seed stays with the animal; its id is new each time its group wakes.
        void this.say(id, kind, a ? Math.floor(a.seed * 2 ** 31) : 0, e.x, e.y, e.z, d, { wet, id: e.id, size: a?.scale }); return; }
      case 'step': case 'land': { const g = sim.world.sample(e.x, e.z), wet = sim.world.waterHeight(e.x, e.z) > e.y + 0.04, id = wet ? 'wade' : g.rock > 0.4 ? 'rock' : g.shore < 2.5 || (sim.sky.wet > 0.6 && Math.random() < 0.4) ? 'mud' : sim.world.forest(e.x, e.z) < 0.5 ? 'grass' : 'leaf'; this.fx(id, { x: e.x, y: e.y, z: e.z }, (e.t === 'land' ? 0.75 : 0.42) * k, 2); if (id === 'leaf' && Math.random() < 0.2) this.fx('rustle', e, 0.08, 2); return; }
      case 'foot': if (d < 32) this.fx('leaf', e, clamp(k * 0.34, 0.03, 0.8), 2 + k, k > 1.5 ? 0.55 : 1); if (d < 40 && k > 1.6) this.fx('thud', e, 0.5, 5, 0.7); return; case 'splash': this.fx('splash', e, clamp(0.35 * k, 0.05, 1), 5, clamp(1.2 - k * 0.2, 0.6, 1.2)); if (k > 1.4) this.fx('jump', e, 0.5, 6); return; case 'plop': this.fx('plop', e, clamp(0.5 * k, 0.1, 0.9), 4, clamp(1.4 - k * 0.4, 0.7, 1.4)); return;
      case 'stroke': this.fx('wade', e, 0.45, 2, 0.8); return; case 'climb': this.fx('rustle', e, 0.22, 2, 0.8); this.fx('knock', e, 0.1, 2, 0.7); return; case 'thud': this.fx('thud', e, 0.6 * k, 4); return; case 'knock': this.fx('knock', e, 0.9 * k, 9); return; case 'rustle': if (d < 60) this.fx('rustle', e, 0.38 * k, 4); return; case 'wing': if (d < 60) this.fx('wing', e, 0.4 + k * 0.4, 4, 1.35 - k * 0.6); return; case 'blow': if (d < 90) { this.fx('throw', e, 0.35 + 0.4 * k, 7, 0.85 - 0.3 * k); this.fx('wade', e, 0.12, 4, 1.5); } return; case 'gulp': this.fx('plop', e, 0.8 * k, 8, 0.6); this.fx('splash', e, 0.35 * k, 6, 0.8); return; case 'drum': this.fx('thud', e, 0.9 * k, 22, 0.75); this.fx('knock', e, 0.25 * k, 12, 0.6); return; case 'burst': this.fx('rustle', e, 0.6, 6); this.fx('wing', e, 0.7, 6); return; case 'throw': this.fx('throw', e, 0.35, 2); return; case 'eat': this.fx('eat', e, 0.5, 3, k > 1.5 ? 0.6 : 1); return; case 'sip': if (d < 20) this.fx('sip', e, 0.25, 3); return; case 'drink': this.fx('sip', e, 0.6, 2); return; case 'pick': this.fx('rustle', e, 0.2, 2, 1.3); return; case 'kill': this.fx('rustle', e, 0.8, 7, 0.7); this.fx('thud', e, 0.7, 7); return;
    }
  }
  private broad = 0; private big = 0;
  /** Bring the endless layers to these levels and their sources to the places in near. */
  mix(want: Record<string, number>) {
    const now = this.ctx.currentTime; for (const [id, l] of this.loops) { const v = want[id] ?? 0; if (Math.abs(v - l.want) > 0.002) { l.want = v; l.g.gain.setTargetAtTime(v, now, 0.5); } const n = this.near[AT[id]]; if (l.p && n?.k) { const ref = n.ref * (id === 'spray' ? 0.35 : id === 'lap' ? 0.6 : id === 'wide' ? 3 : id === 'roar' ? 1.5 : 1); if (Math.abs(l.p.refDistance - ref) > 0.2) l.p.refDistance = ref; l.p.positionX.setTargetAtTime(n.x, now, 0.4); l.p.positionY.setTargetAtTime(n.y, now, 0.4); l.p.positionZ.setTargetAtTime(n.z, now, 0.4); } }
  }
  /** Follow the listener and shape the mix; dt in seconds. */
  update(sim: Sim, view: { x: number; y: number; z: number; yaw: number; pitch: number }, dt: number, canopy: number) {
    if (!this.ready) return; if (this.ctx.state !== 'running') { /* the phone stopped it (a call, a speaker that did not start): ask again every two seconds */ if ((this.nap -= dt) < 0 && navigator.userActivation?.hasBeenActive !== false) { this.nap = 2; void this.ctx.resume().catch(() => {}); } return; } const c = this.ctx, L = c.listener, now = c.currentTime, s = sim.sky, h = s.hour, p = sim.player; this.t += dt; const cp = Math.cos(view.pitch), set = (a: AudioParam, v: number) => a.setTargetAtTime(v, now, 0.02);
    set(L.positionX, view.x); set(L.positionY, view.y); set(L.positionZ, view.z); set(L.forwardX, -Math.sin(view.yaw) * cp); set(L.forwardY, Math.sin(view.pitch)); set(L.forwardZ, -Math.cos(view.yaw) * cp); set(L.upX, Math.sin(view.yaw) * Math.sin(view.pitch)); set(L.upY, cp); set(L.upZ, Math.cos(view.yaw) * Math.sin(view.pitch));
    // The forest holds its breath when a hunter is close.
    this.quiet += ((1 - 0.78 * sim.fauna.tension) - this.quiet) * (1 - Math.exp(-dt * 0.6)); const q = this.quiet, night = 1 - smooth(5.2, 6.8, h) * smooth(19.6, 18, h), day = 1 - night, dusk = Math.exp(-(((h - 18.6) / 1.1) ** 2)) + Math.exp(-(((h - 5.8) / 1) ** 2)), W = sim.world.regions(p.x, p.z), dry = 1 - s.rain * 0.85, up = p.submerged ? 1 : 0;
    this.under = !!up; if (this.moving.size) for (const a of sim.fauna.live) for (const [n, id] of this.moving) if (a.id === id) { n.positionX.setTargetAtTime(a.x, now, 0.05); n.positionY.setTargetAtTime(a.y + a.sp.sh, now, 0.05); n.positionZ.setTargetAtTime(a.z, now, 0.05); }
    this.scan -= dt; if (this.scan <= 0) { this.scan = 0.6; let rv = NOWHERE, bd = 60, deep = 0; for (let a = 0; a < 16; a++) for (const r of [2, 6, 12, 20, 32, 46]) { const x = p.x + Math.cos(a * 0.3927) * r, z = p.z + Math.sin(a * 0.3927) * r, g = sim.world.sample(x, z); if (g.shore < 0) deep = Math.max(deep, -g.shore); if (g.shore < 0 && r < bd) { bd = r; rv = { x, y: g.water, z, k: 0.25 + 0.75 * sat(Math.hypot(g.fx, g.fz) / 1.6), ref: 4 }; } } this.broad = smooth(4, 10, deep); // The fall that is loudest here, heard from the nearest point of its curtain.
      let fv = NOWHERE, best = 0; this.big = 0; for (const f of sim.world.waterfalls(p.x, p.z, 260)) { const hw = f.width, s = clamp((p.x - f.x) * -f.dz + (p.z - f.z) * f.dx, -hw, hw), x = f.x - f.dz * s, z = f.z + f.dx * s, d = Math.hypot(x - p.x, z - p.z), H = f.top - f.bottom, size = Math.sqrt(H * hw * 2), l = (size / (8 + d)) * smooth(260, 200, d); if (l > best) { best = l; this.big = sat(size / 26); fv = { x, y: clamp(p.y, f.bottom, f.top), z, k: (0.35 + 0.65 * sat(size / 20)) * smooth(260, 200, d), ref: 5 + size * 0.45 }; } } let fl = NOWHERE; for (const o of sim.fauna.dead) if (o.deadT > 25 && o.sp.sh > 0.3 && Math.hypot(o.x - p.x, o.z - p.z) < 18) fl = { x: o.x, y: o.y + 0.4, z: o.z, k: 1, ref: 1.2 }; this.near = [rv, fv, fl]; }
    const gust = 0.7 + 0.3 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.91 + 1), want: Record<string, number> = { cicada: 0.2 * day * (0.35 + 0.65 * smooth(8, 13, h)) * dry * q * (0.75 + 0.35 * W[2]), cricket: 0.17 * (night + dusk * 0.5) * dry * q, frogs: (0.05 + 0.22 * (this.near[0]?.k ? 1 : 0)) * (night * 0.9 + dusk * 0.6 + s.wet * 0.25) * q * (1 - 0.4 * W[1]), wind: (0.07 + 0.3 * s.wind * gust) * (0.6 + 0.4 * canopy), rain: 0.75 * s.rain * (0.65 + 0.35 * canopy), under: up * 0.5, river: 0.85 * this.near[0].k * (1 + 0.5 * s.wet) * (1 - 0.7 * this.broad), wide: 0.36 * (this.near[0].k ? this.broad : 0), lap: 0.32 * (this.near[0].k ? 0.25 + 0.75 * this.broad : 0), fall: 0.8 * this.near[1].k, roar: 0.85 * this.near[1].k * this.big, spray: 0.6 * this.near[1].k * (0.35 + 0.65 * this.big), flies: 0.4 * this.near[2].k };
    this.mix(want); this.low.frequency.setTargetAtTime(up ? 420 : 20000, now, 0.08);
    this.nextSong -= dt * (0.25 + dusk * 1.4 + day * 0.8) * dry * q; if (this.nextSong < 0) { this.nextSong = 0.7 + Math.random() * 3.6; const r = Math.random(), reg = r < W[0] ? 0 : r < W[0] + W[1] ? 1 : 2, v = Math.floor(Math.random() * SONGS), a = Math.random() * 6.283, d = 16 + Math.random() * 60; if (day > 0.3 || Math.random() < 0.25) this.at(this.make('S' + reg + v), p.x + Math.cos(a) * d, p.y + 6 + Math.random() * 18, p.z + Math.sin(a) * d, 0.34, 11, 0.95 + Math.random() * 0.1, 0, d); }
    // Thunder follows the flash at the speed of sound.
    if (s.flashes !== this.lastFlash) { this.lastFlash = s.flashes; const a = Math.random() * 6.283, d = s.flashDist, v = s.flashes % 2; this.at(this.make('Fthunder' + v), p.x + Math.cos(a) * 60, p.y + 50, p.z + Math.sin(a) * 60, clamp(1500 / d, 0.4, 2.4), 60, clamp(1.15 - d / 9000, 0.75, 1.15), d / 343, d / 28); }
  }
  /** Peak and RMS of the last moment, for the checks. */
  level() { const a = new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData(a); let m = 0, s = 0; for (const x of a) { m = Math.max(m, Math.abs(x)); s += x * x; } return { peak: m, rms: Math.sqrt(s / a.length) }; }
}
