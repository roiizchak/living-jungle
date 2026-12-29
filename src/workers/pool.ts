/** A small pool of generator workers with a priority queue (lower number = sooner). */
interface Job { type: string; args: any; pri: () => number; resolve: (v: any) => void; reject: (e: any) => void }
export class Pool {
  private idle: Worker[] = [];
  private busy = new Map<Worker, Job>();
  private queue: Job[] = [];
  readonly size: number;
  constructor(seed: number, most = 10, n = Math.max(2, Math.min(most, (navigator.hardwareConcurrency || 8) - 4))) {
    this.size = n;
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' });
      w.postMessage({ type: 'seed', args: seed });
      w.onmessage = (e) => { const j = this.busy.get(w); this.busy.delete(w); this.idle.push(w); if (e.data.error) j?.reject(new Error(e.data.error)); else j?.resolve(e.data.result); this.pump(); };
      w.onerror = (e) => { const j = this.busy.get(w); this.busy.delete(w); this.idle.push(w); j?.reject(new Error(e.message)); this.pump(); };
      this.idle.push(w);
    }
  }
  run<T = any>(type: string, args: any, pri: number | (() => number) = 0): Promise<T> {
    return new Promise((resolve, reject) => { this.queue.push({ type, args, pri: typeof pri === 'number' ? () => pri : pri, resolve, reject }); this.pump(); });
  }
  get pending() { return this.queue.length + this.busy.size; }
  private pump() {
    while (this.idle.length && this.queue.length) {
      let b = 0, bp = Infinity;
      for (let i = 0; i < this.queue.length; i++) { const p = this.queue[i].pri(); if (p < bp) { bp = p; b = i; } }
      const j = this.queue.splice(b, 1)[0], w = this.idle.pop()!;
      this.busy.set(w, j);
      w.postMessage({ type: j.type, args: j.args });
    }
  }
}
