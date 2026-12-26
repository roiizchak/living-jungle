/** What each species is like. Sizes in metres, speeds in m/s, times in seconds. */
export type Home = 'ground' | 'tree' | 'bird' | 'croc' | 'snake' | 'frog';
export type Temper = 'shy' | 'curious' | 'bold' | 'territorial';
export interface Sp {
  id: string; name: string; body: string; young: string; reg: [number, number, number]; home: Home; sh: number; r: number; walk: number; run: number; stamina: number;
  group: [number, number]; kids: number; /** Chance of a group per 160 m cell. */ dens: number; /** Where they like to live: distance to water. */ shore: number;
  graze: number; fruit: number; temper: Temper; flee: number; sight: number; hear: number; hits: number; /** Preferred hours: day, dusk, night activity. */ act: [number, number, number];
  prey?: string[]; scav?: string[]; swims?: boolean; wallow?: boolean; fears?: string[]; gap: number; view: number; patterns?: number;
}
const S = (id: string, name: string, o: Partial<Sp>): Sp => { const s = { id, name, body: id, young: id, reg: [0, 0, 0], home: 'ground', sh: 0.7, r: 0.35, walk: 1.1, run: 9, stamina: 8, group: [1, 1], kids: 0, dens: 0.3, shore: 40, graze: 0, fruit: 0, temper: 'shy', flee: 14, sight: 45, hear: 1, hits: 3, act: [1, 1, 0.4], gap: 30, view: 0, ...o } as Sp; s.view ||= Math.min(200, 88 + s.sh * 46); return s; };
export const SPECIES: Sp[] = [
  S('jaguar', 'jaguar', { reg: [1, 0, 0], r: 0.42, run: 13, walk: 1.15, stamina: 5.5, dens: 0.26, shore: 25, temper: 'bold', flee: 7, sight: 60, hits: 4, act: [0.6, 1, 0.9], kids: 0.25, prey: ['capybara', 'tapirYoung'], scav: ['jaguar'], swims: true, gap: 55 }),
  S('spider', 'spider monkey', { reg: [1, 0, 0], home: 'tree', sh: 0.45, r: 0.2, run: 5, walk: 1.2, group: [3, 6], kids: 0.5, dens: 0.55, fruit: 1, temper: 'curious', flee: 7, hits: 2, act: [1, 0.7, 0.05], gap: 22, view: 120 }),
  S('capybara', 'capybara', { reg: [1, 0, 0], sh: 0.56, r: 0.36, run: 8.6, walk: 0.9, stamina: 9, group: [3, 6], kids: 0.6, dens: 0.55, shore: 6, graze: 1, fruit: 0.5, temper: 'curious', flee: 7, hits: 3, act: [0.9, 1, 0.4], swims: true, wallow: true, fears: ['jaguar'], gap: 26 }),
  S('tapir', 'tapir', { reg: [1, 0, 0], young: 'tapirYoung', sh: 0.95, r: 0.5, run: 9.5, walk: 0.95, group: [1, 2], kids: 0.6, dens: 0.3, shore: 15, graze: 0.7, fruit: 1, flee: 13, hits: 5, act: [0.6, 1, 0.9], swims: true, wallow: true, fears: ['jaguar'], gap: 40 }),
  S('macaw', 'scarlet macaw', { reg: [1, 0, 0], home: 'bird', sh: 0.4, r: 0.15, run: 12, walk: 0.4, group: [1, 3], dens: 0.7, fruit: 1, temper: 'curious', flee: 7, hits: 1, act: [1, 0.8, 0], gap: 16, view: 170 }),
  S('gorilla', 'gorilla', { reg: [0, 1, 0], sh: 1.15, r: 0.6, run: 8, walk: 0.95, group: [3, 5], kids: 0.6, dens: 0.3, graze: 1, fruit: 1, temper: 'territorial', flee: 9, hits: 99, act: [1, 0.7, 0.05], gap: 34 }),
  S('elephant', 'forest elephant', { reg: [0, 1, 0], sh: 2.35, r: 1.15, run: 6.4, walk: 1.25, group: [2, 4], kids: 0.6, dens: 0.24, shore: 20, graze: 1, fruit: 1, temper: 'territorial', flee: 10, hits: 99, act: [1, 1, 0.6], swims: true, wallow: true, gap: 38 }),
  S('croc', 'Nile crocodile', { reg: [0, 1, 0], home: 'croc', sh: 0.55, r: 0.7, run: 5, walk: 0.55, stamina: 2.5, group: [1, 2], dens: 0.4, shore: -2, temper: 'bold', flee: 4, sight: 35, hits: 8, act: [0.8, 1, 0.8], prey: ['hog', 'leopard', 'gorilla', 'capybara', 'deer', 'tapir'], scav: ['croc'], swims: true, gap: 60 }),
  S('leopard', 'leopard', { reg: [0, 1, 0], sh: 0.66, r: 0.36, run: 14, walk: 1.15, stamina: 5.5, dens: 0.25, temper: 'shy', flee: 13, sight: 60, hits: 3, act: [0.5, 1, 1], prey: ['hog'], scav: ['leopard'], kids: 0.2, gap: 55 }),
  S('hog', 'red river hog', { reg: [0, 1, 0], young: 'hogYoung', sh: 0.68, r: 0.34, run: 10, walk: 1, group: [3, 6], kids: 0.7, dens: 0.5, shore: 15, graze: 0.8, fruit: 1, flee: 11, hits: 3, act: [0.7, 1, 0.9], scav: ['hog'], wallow: true, swims: true, fears: ['leopard', 'croc'], gap: 18 }),
  S('parrot', 'grey parrot', { reg: [0, 1, 0], home: 'bird', sh: 0.28, r: 0.1, run: 13, walk: 0.3, group: [3, 7], dens: 0.7, fruit: 1, temper: 'curious', flee: 8, hits: 1, act: [1, 0.8, 0], gap: 11, view: 140 }),
  S('viper', 'gaboon viper', { reg: [0, 1, 0], home: 'snake', sh: 0.12, r: 0.25, run: 0.9, walk: 0.16, dens: 0.45, temper: 'bold', flee: 1.6, sight: 8, hits: 2, act: [0.3, 1, 1], prey: ['frog'], gap: 40, view: 60 }),
  S('tiger', 'tiger', { reg: [0, 0, 1], sh: 0.95, r: 0.52, run: 14, walk: 1.25, stamina: 5.5, dens: 0.24, shore: 25, temper: 'territorial', flee: 9, sight: 65, hits: 7, act: [0.6, 1, 0.9], prey: ['deer'], scav: ['tiger'], kids: 0.25, swims: true, gap: 60 }),
  S('macaque', 'long-tailed macaque', { reg: [0, 0, 1], home: 'tree', sh: 0.4, r: 0.18, run: 6, walk: 1, group: [4, 7], kids: 0.6, dens: 0.55, shore: 20, fruit: 1, temper: 'curious', flee: 5, hits: 2, act: [1, 0.8, 0.05], gap: 16, view: 115 }),
  S('deer', 'sambar deer', { reg: [0, 0, 1], sh: 1.32, r: 0.45, run: 12.4, walk: 1.05, stamina: 12, group: [2, 4], kids: 0.6, dens: 0.55, shore: 25, graze: 1, fruit: 0.7, flee: 18, sight: 60, hits: 4, act: [0.7, 1, 0.8], wallow: true, swims: true, fears: ['tiger'], gap: 28 }),
  S('bear', 'sun bear', { reg: [0, 0, 1], sh: 0.7, r: 0.42, run: 8.5, walk: 0.9, dens: 0.3, graze: 0.3, fruit: 1, temper: 'shy', flee: 11, hits: 6, act: [0.8, 1, 0.7], kids: 0.45, scav: ['bear'], fears: ['tiger'], gap: 40 }),
  S('hornbill', 'great hornbill', { reg: [0, 0, 1], home: 'bird', sh: 0.55, r: 0.2, run: 11, walk: 0.4, group: [1, 3], dens: 0.6, fruit: 1, flee: 9, temper: 'shy', hits: 1, act: [1, 0.8, 0], gap: 18, view: 170 }),
  S('cobra', 'king cobra', { reg: [0, 0, 1], home: 'snake', sh: 0.2, r: 0.35, run: 2.6, walk: 0.35, dens: 0.4, temper: 'territorial', flee: 2.4, sight: 14, hits: 2, act: [1, 1, 0.3], prey: ['frog'], gap: 40, view: 80 }),
  S('frog', 'frog', { reg: [1, 1, 1], body: 'greenfrog', young: 'greenfrog', home: 'frog', sh: 0.06, r: 0.05, run: 2.2, walk: 1.4, group: [2, 5], dens: 1.7, shore: 3, temper: 'shy', flee: 1.3, sight: 3, hits: 1, act: [0.6, 1, 1], fears: ['viper', 'cobra'], gap: 7, view: 34 }),
];
export const spOf = (id: string) => SPECIES.find((s) => s.id === id)!;
