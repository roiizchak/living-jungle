import { KINDS } from '../src/sim/flora'; import { buildPlant } from '../src/workers/plants';
let tot = 0; const t = performance.now();
KINDS.forEach((k, i) => { const a = [0, 1, 2, 3].map((l) => { const p = buildPlant(i, 0, l); tot += p.leafV.length / 11 + p.barkV.length / 11; if (p.leafV.some(Number.isNaN) || p.barkV.some(Number.isNaN)) console.log('NAN', k.name, l); return (p.leafI.length / 3) + '+' + (p.barkI.length / 3); }); console.log(k.name.padEnd(12), a.join('  ')); });
console.log('verts', tot, 'ms', performance.now() - t);
