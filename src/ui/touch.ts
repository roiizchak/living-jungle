import type { Input } from '../sim/player';

export type Zone = 'stick' | 'look' | 'jump' | 'crouch' | 'use' | 'throw';
/** Way of the thumb in pixels for full walking speed; much further = run. */
const REACH = 52, RUN = 1.3, DEAD = 0.14;

/** What the fingers do, without any drawing. Every finger belongs to the zone where it landed. */
export class Fingers {
  private at = new Map<number, { zone: Zone; x0: number; y0: number; x: number; y: number }>(); private taps = new Set<Zone>(); crouch = false;
  constructor(private look: (dx: number, dy: number) => void) {}
  down(id: number, zone: Zone, x: number, y: number) { if (zone === 'stick' && this.held('stick')) zone = 'look'; this.at.set(id, { zone, x0: x, y0: y, x, y }); this.taps.add(zone); if (zone === 'crouch') this.crouch = !this.crouch; if (zone === 'jump') this.crouch = false; }
  /** A finger that landed on a button turns the view too, so nobody has to let go to look round. */
  move(id: number, x: number, y: number) { const p = this.at.get(id); if (!p) return; if (p.zone !== 'stick') this.look(x - p.x, y - p.y); p.x = x; p.y = y; }
  up(id: number) { this.at.delete(id); }
  clear() { this.at.clear(); this.taps.clear(); this.crouch = false; }
  held(zone: Zone) { for (const p of this.at.values()) if (p.zone === zone) return p; return null; }
  /** Read once per tick. A tap that began and ended between two ticks still counts for one. */
  read(i: Input) {
    const s = this.held('stick'), press = (z: Zone) => !!this.held(z) || this.taps.has(z);
    if (s) { const dx = (s.x - s.x0) / REACH, dy = (s.y - s.y0) / REACH, l = Math.hypot(dx, dy); if (l > DEAD) { const k = Math.min(1, (l - DEAD) / (1 - DEAD)) / l; i.r = dx * k; i.f = -dy * k; i.run = l > RUN; } }
    i.jump = press('jump'); i.use = press('use'); i.hold = press('throw'); i.crouch = this.crouch; this.taps.clear();
  }
}

/** An upright iPhone shows the picture turned by a quarter to the right (.turned in ui.ts). */
export const turned = () => document.documentElement.classList.contains('turned') && matchMedia('(orientation:portrait)').matches;
/** From a place on the upright screen, W wide, to the place in the turned picture. */
export const toPicture = (x: number, y: number, W: number): [number, number] => [y, W - x];
const spot = (e: PointerEvent): [number, number] => (turned() ? toPicture(e.clientX, e.clientY, innerWidth) : [e.clientX, e.clientY]);

/** The words of a hint for fingers: what the action button says, and what is written in the picture. */
export function touchHint(h: { key: string; text: string } | null): { button: string; text: string } {
  if (!h) return { button: '', text: '' };
  if (h.key === 'E') return { button: h.text.split(' · ')[0], text: '' };
  if (h.key === 'W S') return { button: '', text: 'push the stick to climb · jump to let go' };
  if (h.key === 'C + S') return { button: '', text: 'crouch and pull the stick to climb down · or jump' };
  return { button: '', text: h.key === 'Space' ? 'jump to ' + h.text : h.text };
}

const CSS = `#touch{position:absolute;inset:0;pointer-events:auto;touch-action:none;display:none;-webkit-touch-callout:none}#touch.on{display:block}
#touch button{position:absolute;touch-action:none;font:600 14px/1.15 inherit;font-family:inherit;color:#f3f6ee;background:#0b120a73;border:1.5px solid #ffffff70;border-radius:50%;width:66px;height:66px;padding:4px;text-shadow:0 1px 3px #000c}#touch button.on{background:#a9d17f80;border-color:#fff}
#touch .jump{right:calc(22px + var(--sr));bottom:calc(20px + var(--sb))}#touch .crouch{right:calc(102px + var(--sr));bottom:calc(16px + var(--sb))}
#touch .use{right:calc(22px + var(--sr));bottom:calc(102px + var(--sb));width:auto;min-width:92px;max-width:180px;border-radius:33px;padding:4px 16px;font-size:15px}#touch .throw{right:calc(182px + var(--sr));bottom:calc(24px + var(--sb))}
#touch .menu{left:calc(12px + var(--sl));top:calc(10px + var(--st));width:48px;height:48px;font-size:20px}#stick,#knob{position:absolute;border-radius:50%;pointer-events:none}#stick{width:104px;height:104px;margin:-52px;border:1.5px solid #ffffff60;background:#0b120a40}#knob{width:46px;height:46px;margin:-23px;background:#ffffff70}`;

/** The layer that fingers touch: a stick that appears under the left thumb, the view on the rest, and a few buttons. */
export class Touch {
  readonly fingers: Fingers; private el: HTMLElement; private b: Record<string, HTMLButtonElement> = {}; private ring: HTMLElement; private knob: HTMLElement; private home = '-';
  constructor(root: HTMLElement, look: (dx: number, dy: number) => void, menu: () => void) {
    this.fingers = new Fingers(look); const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const el = (this.el = document.createElement('div')); el.id = 'touch';
    el.innerHTML = '<div id="stick"></div><div id="knob"></div><button class="menu" aria-label="Menu">≡</button><button class="crouch">crouch</button><button class="jump">jump</button><button class="use"></button><button class="throw">throw</button>'; root.prepend(el);
    this.ring = el.querySelector('#stick')!; this.knob = el.querySelector('#knob')!; for (const q of el.querySelectorAll('button')) this.b[q.className] = q; this.b.menu.onclick = menu;
    const F = this.fingers; el.addEventListener('pointerdown', (e) => { const t = e.target as HTMLElement, name = t.classList[0]; if (name === 'menu') return; e.preventDefault(); el.setPointerCapture(e.pointerId); const [x, y] = spot(e); F.down(e.pointerId, t !== el ? (name as Zone) : x < el.clientWidth * 0.42 ? 'stick' : 'look', x, y); this.draw(); });
    el.addEventListener('pointermove', (e) => { F.move(e.pointerId, ...spot(e)); this.draw(); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(k, (e) => { F.up(e.pointerId); this.draw(); }); this.draw();
  }
  show(on: boolean) { this.el.classList.toggle('on', on); this.fingers.clear(); this.draw(); }
  /** use: the word on the action button, '' = nothing to do here. */
  offer(use: string, hand: boolean) { const u = this.b.use; if (u.textContent !== use) u.textContent = use; this.see(u, !!use || !!this.fingers.held('use')); this.see(this.b.throw, hand || !!this.fingers.held('throw')); this.b.crouch.classList.toggle('on', this.fingers.crouch); }
  private see(e: HTMLElement, on: boolean) { const d = on ? '' : 'none'; if (e.style.display !== d) e.style.display = d; }
  private draw() {
    const F = this.fingers, s = F.held('stick'); for (const k of ['jump', 'use', 'throw'] as const) this.b[k].classList.toggle('on', !!F.held(k)); this.b.crouch.classList.toggle('on', F.crouch);
    const at = s ? `${s.x0},${s.y0}` : ''; if (at !== this.home) { this.home = at; this.ring.style.left = s ? s.x0 + 'px' : 'calc(92px + var(--sl))'; this.ring.style.top = s ? s.y0 + 'px' : 'calc(100% - 92px)'; this.ring.style.opacity = s ? '1' : '.6'; }
    if (s) { const dx = s.x - s.x0, dy = s.y - s.y0, k = Math.min(1, 62 / (Math.hypot(dx, dy) || 1)); this.knob.style.left = s.x0 + dx * k + 'px'; this.knob.style.top = s.y0 + dy * k + 'px'; } else { this.knob.style.left = this.ring.style.left; this.knob.style.top = this.ring.style.top; }
  }
}
