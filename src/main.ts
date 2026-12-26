import { World } from './sim/world';
import { Sky, type WeatherId } from './sim/sky';
import { Engine, makeRenderer, type View } from './render/engine';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? +q.get(k)! : d);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const J: any = ((window as any).J = { ready: false, errors: [] });
(async () => {
  const { renderer, info } = await makeRenderer(canvas);
  J.info = { vendor: info.vendor, arch: info.architecture };
  const device = (renderer.backend as any).device as GPUDevice; device.addEventListener('uncapturederror', (e: any) => { J.errors.push(e.error.message); console.error('WEBGPU', e.error.message); });
  const world = new World(num('seed', 1)), [W, H] = (q.get('res') ?? innerWidth + 'x' + innerHeight).split('x').map(Number);
  const sky = new Sky(world.seed); sky.hour = num('time', 9); sky.paused = true; sky.set((q.get('weather') ?? 'clear') as WeatherId, true);
  const e = new Engine(renderer, world, W, H, num('scale', 0.67)), s = world.start, t0 = performance.now();
  await e.load((f) => (J.progress = f));
  const v: View = { x: num('x', s.x), z: num('z', s.z), y: 0, yaw: num('yaw', s.yaw), pitch: num('pitch', 0), roll: 0, fov: num('fov', 72) };
  const eye = num('eye', 1.7); v.y = world.groundHeight(v.x, v.z) + eye;
  await e.settle(v.x, v.z); J.loadMs = performance.now() - t0;
  Object.assign(J, { e, v, sky, world, cpu: [] as number[], frames: 0, eye });
  if (q.has('stage')) await (await import('./stage')).stage(e, v, J, q);
  let last = performance.now(), time = 0;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    const a = performance.now(); J.step?.(dt); sky.tick(dt); e.stream.update(v.x, v.z); e.render(v, sky, dt, time);
    J.cpu.push(performance.now() - a); if (J.cpu.length > 4000) J.cpu.splice(0, 2000);
    if (++J.frames === 40) J.ready = true;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})().catch((err) => { J.fatal = String(err?.stack ?? err); console.error(err); });
