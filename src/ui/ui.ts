import { WEATHERS } from '../sim/sky';
import type { Settings } from '../sim/save';

/** Start screen and menu on a small screen: a phone held sideways, or one that shows the picture turned. */
const SMALL = `#start h1{font-size:34px}#bar{margin:16px 0 8px}#keys{margin-top:16px;gap:4px 18px;font-size:12px}#box{width:min(560px,86%);max-height:88%;padding:14px 20px;touch-action:pan-y}#box label{margin:7px 0}`;
/** .turned: an iPhone cannot turn the screen for us, so an upright phone gets everything turned by a quarter (toPicture in touch.ts does the same to fingers). */
const CSS = `#ui{position:fixed;inset:0;pointer-events:none;user-select:none;--sl:env(safe-area-inset-left);--sr:env(safe-area-inset-right);--st:env(safe-area-inset-top);--sb:env(safe-area-inset-bottom)}
#dot{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:#fff;opacity:.6;box-shadow:0 0 2px 1px #0007}
#hint{position:absolute;left:50%;top:57%;transform:translateX(-50%);font-size:15px;letter-spacing:.02em;color:#f3f6ee;text-shadow:0 1px 4px #000c;opacity:.95;visibility:hidden}#hint b{display:inline-block;min-width:1.2em;padding:1px 7px;margin-right:8px;border:1px solid #ffffff90;border-radius:5px;text-align:center;font-weight:600;font-size:13px}
#charge{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px;border-radius:50%;opacity:0}
#perf{position:absolute;left:12px;top:10px;font:12px/1.5 Consolas,monospace;color:#dff5cf;background:#0009;padding:6px 10px;border-radius:6px;white-space:pre;display:none}
#fade{position:absolute;inset:0;background:#050805;transition:opacity 1.4s;opacity:1}
.panel{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:auto}
#start{flex-direction:column;background:radial-gradient(ellipse at 50% 35%,#12200f 0,#060a06 70%);transition:opacity 1.2s;text-align:center}#start h1{font-weight:300;font-size:58px;letter-spacing:.16em;margin:0 0 6px;color:#e9f2df}#start p{margin:0;color:#9fb492}#bar{width:min(420px,70%);height:5px;margin:38px 0 12px;background:#22301e;border-radius:3px;overflow:hidden}#fill{height:100%;width:0;background:#a9d17f;transition:width .25s}#go{min-height:28px;font-size:18px;color:#e9f2df}#go.ok{animation:p 2s infinite;cursor:pointer}@keyframes p{50%{opacity:.45}}
#keys{display:grid;grid-template-columns:repeat(4,auto);gap:6px 26px;margin-top:46px;color:#8fa383;font-size:13px;text-align:left}#keys b{color:#d3e2c6;font-weight:600}
#menu{background:#050905a8;display:none}#box{width:430px;max-height:92vh;overflow:auto;background:#0d140cf2;border:1px solid #2c3d27;border-radius:12px;padding:22px 26px}#box h2{margin:0 0 14px;font-weight:400;letter-spacing:.06em}#box label{display:grid;grid-template-columns:150px 1fr 52px;align-items:center;gap:12px;margin:9px 0;font-size:14px}#box output{text-align:right;color:#a9bd9c;font-variant-numeric:tabular-nums}#box input[type=range]{width:100%;accent-color:#a9d17f}#box input[type=checkbox]{width:18px;height:18px;accent-color:#a9d17f}#box select,#box button{font:inherit;color:#e9f2df;background:#1c2919;border:1px solid #3a5033;border-radius:7px;padding:7px 12px}#box button{cursor:pointer;width:100%;margin-top:8px}#box button:hover,#box button:focus-visible{background:#2a3d25}#box hr{border:0;border-top:1px solid #253320;margin:14px 0}#resume{background:#3b5a2f!important;font-size:16px!important}
#turn{position:fixed;inset:0;z-index:20;display:none;align-items:center;justify-content:center;background:#060a06f2;font-size:22px;pointer-events:auto;text-align:center}@media (orientation:portrait) and (pointer:coarse){#turn{display:flex}}#tolow{display:none}
@media (max-height:520px){${SMALL}}
@media (orientation:portrait){.turned{${SMALL}#view,#ui{inset:auto;left:0;top:0;width:100dvh;height:100vw;transform-origin:0 0;transform:translateX(100vw) rotate(90deg)}#ui{--sl:env(safe-area-inset-top);--sr:env(safe-area-inset-bottom);--st:env(safe-area-inset-right);--sb:env(safe-area-inset-left)}#turn{display:none}#box{touch-action:auto}}}
#report{position:absolute;left:50%;top:4px;transform:translateX(-50%);z-index:30;max-width:56%;max-height:96%;overflow:hidden;font:10px/1.35 Consolas,ui-monospace,monospace;color:#dff5cf;background:#000a;padding:4px 8px;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left}
#msg{max-width:560px;line-height:1.6;font-size:18px;text-align:center}`;
const KEYS = [['W A S D', 'walk'], ['Shift', 'run'], ['Space', 'jump, swim up'], ['C', 'crouch, dive'], ['Mouse', 'look'], ['E', 'use, pick, climb, drink'], ['Left mouse', 'hold, let go: throw'], ['Esc', 'menu']];
const THUMBS = [['Left thumb', 'walk, push far to run'], ['Right thumb', 'look'], ['jump', 'jump, hold to swim up'], ['crouch', 'crouch or dive, on and off'], ['The word button', 'use, pick, climb, drink'], ['throw', 'hold, let go']];

export interface MenuState { hour: number; weather: string; auto: boolean; paused: boolean; low: boolean }
export interface UiHooks { enter(): void; resume(): void; change(s: Settings): void; hour(h: number): void; weather(w: string): void; pause(p: boolean): void; fresh(): void; /** Full screen and sideways, where the browser can. */ wide(): void; quality(v: Settings['quality']): void; state(): MenuState }

/** Start screen, menu and the few marks shown while playing. */
export class Ui {
  private el: Record<string, HTMLElement> = {}; menuOpen = false; private sure = 0;
  constructor(root: HTMLElement, private s: Settings, private h: UiHooks, private thumbs = false) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    root.innerHTML = `<div id="fade"></div><div id="dot"></div><canvas id="charge" width="92" height="92"></canvas><div id="hint" role="status"></div><div id="perf"></div>
<div id="menu" class="panel" role="dialog" aria-label="Menu"><div id="box"><h2>Living Jungle</h2><button id="resume">Resume</button><button id="tolow">The game is slow here: use low power mode</button><hr>
<label>Picture<select id="quality"><option value="auto">chooses by itself</option><option value="low">low power</option><option value="full">full</option></select><output></output></label>
<label>Volume<input id="volume" type="range" min="0" max="1" step="0.01"><output></output></label><label>Look sensitivity<input id="sens" type="range" min="0.1" max="4" step="0.05"><output></output></label><label>Field of view<input id="fov" type="range" min="50" max="100" step="1"><output></output></label>
<label>Camera bob<input id="bob" type="checkbox"><span></span></label><label>Softer lightning<input id="calm" type="checkbox"><span></span></label><label>Performance overlay<input id="perfbox" type="checkbox"><span></span></label><hr>
<label>Time of day<input id="hour" type="range" min="0" max="23.9" step="0.1"><output></output></label><label>Weather<select id="weather"><option value="auto">changes by itself</option>${WEATHERS.map((w) => `<option>${w}</option>`).join('')}</select><span></span></label><label>Pause the clock<input id="paused" type="checkbox"><span></span></label><hr><button id="fresh">New jungle</button></div></div>
<div id="start" class="panel"><h1>LIVING JUNGLE</h1><p id="what">Waking the forest</p><div id="bar"><div id="fill"></div></div><div id="go"></div><div id="keys">${(thumbs ? THUMBS : KEYS).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')}</div></div><div id="turn">Turn your phone sideways,<br>or tap here</div>`;
    root.querySelectorAll<HTMLElement>('[id]').forEach((e) => (this.el[e.id] = e)); const E = this.el, inp = (id: string) => E[id] as HTMLInputElement;
    const show = (id: string, t: string) => { const o = inp(id).nextElementSibling; if (o) o.textContent = t; }, clock = (v: number) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.floor((v % 1) * 60)).padStart(2, '0')}`;
    (this as any).sync = () => { const s = this.s, m = this.h.state(); (E.quality as HTMLSelectElement).value = s.quality; show('quality', m.low ? 'low' : 'full'); inp('volume').value = String(s.volume); show('volume', Math.round(s.volume * 100) + '%'); inp('sens').value = String(s.sens); show('sens', s.sens.toFixed(2)); inp('fov').value = String(s.fov); show('fov', s.fov + '°'); inp('bob').checked = s.bob; inp('calm').checked = s.calm; inp('perfbox').checked = s.perf; inp('hour').value = String(m.hour); show('hour', clock(m.hour)); (E.weather as HTMLSelectElement).value = m.auto ? 'auto' : m.weather; inp('paused').checked = m.paused; E.perf.style.display = s.perf ? 'block' : 'none'; };
    for (const k of ['volume', 'sens', 'fov'] as const) inp(k).oninput = () => { this.s[k] = +inp(k).value; this.h.change(this.s); this.sync(); }; inp('bob').onchange = () => { this.s.bob = inp('bob').checked; this.h.change(this.s); }; inp('calm').onchange = () => { this.s.calm = inp('calm').checked; this.h.change(this.s); }; inp('perfbox').onchange = () => { this.s.perf = inp('perfbox').checked; this.h.change(this.s); this.sync(); };
    inp('hour').oninput = () => { this.h.hour(+inp('hour').value); show('hour', clock(+inp('hour').value)); }; (E.weather as HTMLSelectElement).onchange = () => this.h.weather((E.weather as HTMLSelectElement).value); inp('paused').onchange = () => this.h.pause(inp('paused').checked);
    (E.quality as HTMLSelectElement).onchange = () => this.h.quality((E.quality as HTMLSelectElement).value as Settings['quality']); E.tolow.onclick = () => this.h.quality('low'); E.turn.onclick = () => this.h.wide(); E.resume.onclick = () => this.h.resume(); E.fresh.onclick = () => { if (Date.now() - this.sure < 6000 && this.sure) this.h.fresh(); else { this.sure = Date.now(); E.fresh.textContent = 'This jungle will be lost. Click again to confirm.'; setTimeout(() => { this.sure = 0; E.fresh.textContent = 'New jungle'; }, 6000); } }; E.start.onclick = () => { if (E.go.classList.contains('ok')) this.h.enter(); }; this.sync();
  }
  sync() {}
  progress(f: number, what: string) { this.el.fill.style.width = Math.round(f * 100) + '%'; this.el.what.textContent = what; this.el.go.textContent = Math.round(f * 100) + '%'; }
  ready() { this.el.fill.style.width = '100%'; this.el.what.textContent = 'The forest is awake'; this.el.go.textContent = (this.thumbs ? 'tap to enter' : 'click to enter'); this.el.go.classList.add('ok'); }
  /** Chrome builds a draw program the first time a faded layer shows, and that can stall a frame. Show each layer once, almost unseen, over the start screen. */
  async prime() {
    const E = this.el, l = [E.charge, E.fade, E.menu]; this.charge(0.5); E.menu.style.display = 'flex'; E.start.style.transition = 'opacity .15s'; E.start.style.opacity = '0.97';
    for (const e of l) { e.style.zIndex = '9'; e.style.pointerEvents = 'none'; e.style.transition = 'opacity .15s'; e.style.opacity = '0.02'; } await new Promise((r) => setTimeout(r, 260));
    E.menu.style.display = 'none'; E.start.style.opacity = '1'; for (const e of l) e.style.opacity = '0'; await new Promise((r) => setTimeout(r, 200));
    for (const e of [...l, E.start]) for (const k of ['z-index', 'pointer-events', 'transition']) e.style.removeProperty(k); E.fade.style.opacity = '1'; E.menu.style.opacity = '';
  }
  enter() { this.el.start.style.opacity = '0'; this.el.start.style.pointerEvents = 'none'; this.el.fade.style.opacity = '0'; setTimeout(() => (this.el.start.style.display = 'none'), 1300); }
  menu(on: boolean) { this.menuOpen = on; this.el.menu.style.display = on ? 'flex' : 'none'; if (on) { this.sync(); this.el.resume.textContent = 'Resume'; } }
  /** The game is slow on this computer: say it once. The mouse is locked while playing, so the button waits in the menu. */
  slow() { this.el.tolow.style.display = 'block'; this.note = 'The game is slow here. Press Esc for low power mode'; setTimeout(() => { this.note = ''; }, 12000); } private note = '';
  waitClick() { this.el.resume.textContent = 'Click once more to resume'; }
  hint(k: { key: string; text: string } | null) { if (this.note) k = { key: '!', text: this.note }; const e = this.el.hint, t = k ? k.key + '|' + k.text : ''; if (e.dataset.t === t) return; e.dataset.t = t; if (k) { e.innerHTML = '<b></b><span></span>'; e.children[0].textContent = k.key; e.children[1].textContent = k.text; (e.children[0] as HTMLElement).style.display = k.key ? '' : 'none'; } e.style.visibility = k ? 'visible' : 'hidden'; }
  charge(v: number) { const c = this.el.charge as HTMLCanvasElement; c.style.opacity = v > 0.02 ? '0.85' : '0'; if (v <= 0.02) return; const g = c.getContext('2d')!; g.clearRect(0, 0, 92, 92); g.lineWidth = 4; g.strokeStyle = '#f3f6ee'; g.beginPath(); g.arc(46, 46, 36, -1.57, -1.57 + v * 6.283); g.stroke(); }
  perf(t: string) { if (this.s.perf) this.el.perf.textContent = t; }
  /** The end: one sentence for the player, and in small print what a photo of the screen should tell us. */
  fatal(t: string, more = '') { document.getElementById('ui')!.innerHTML = '<div class="panel" style="flex-direction:column;background:#060a06"><div id="msg"></div><div id="more" style="margin-top:18px;max-width:80%;font-size:11px;line-height:1.4;color:#9fb492;white-space:pre-wrap;overflow-wrap:anywhere"></div></div>'; document.getElementById('msg')!.textContent = t; document.getElementById('more')!.textContent = more; }
}
