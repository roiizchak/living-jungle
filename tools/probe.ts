import { World } from '../src/sim/world';
const w = new World(1);
for (const [px,pz] of [[150,140],[300,255],[240,460],[290,360]]) { console.log('--',px,pz);
for (let k=-12;k<=30;k+=2){ const x=w.start.x+px-250, z=w.start.z+pz-250+k; const g=w.sample(x,z); console.log(k, g.h.toFixed(2), 'W',g.water.toFixed(2),'e',g.shore.toFixed(2), (w as any).base(x,z).toFixed(1)); } }
