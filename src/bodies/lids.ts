import { M, add, cross, dot, mixV, norm, sub, type Body, type RGB, type V3 } from './sdf';
import { clamp, lerp, sat, smooth } from '../sim/rng';

/** Lids as skin of their own. Lengths in eyeball radii, angles in radians on the ball. */
export interface Lids {
  /** How deep the middle of the ball lies under the face, in radii (0.66). */ seat?: number;
  /** Colour of the bare margin, and how far it runs out into the coat (0..1). */ skin: RGB; margin?: number;
  /** Half width of the opening; by default where the ball meets the face. */ wide?: number; /** How arched the upper and the lower edge are: small = nearly straight. */ arch?: [number, number]; /** Highest point of the upper lid, + = towards the nose. */ peak?: number; /** How much lower the inner corner lies. */ drop?: number;
  /** Fold over the upper lid: height above the edge, how far it hangs over. */ crease?: number; hood?: number; /** Bag under the eye. */ bag?: number;
  /** Where the lids end on the face: outwards, up, down, to the nose. */ reach?: [number, number, number, number]; /** Wrinkles round the eye above and below, and their depth. */ folds?: [number, number]; deep?: number;
  /** Wet edge and tear corner. */ wet?: RGB; tear?: RGB; tearR?: number; /** Lashes of the upper lid: how many, length, colour. */ lash?: [number, number, RGB]; /** Forward direction of the iris, x = outwards. */ gaze?: V3;
}
export interface Ball { r: number; iris: RGB; irisR: number; slit: number; open: [number, number]; tilt: number; deep: number }

/** Ball, upper lid on its own joint, and one ring of skin that starts at the almond opening and ends exactly on the face, so there is neither hole nor plate. Built with the mesh: only then coat and colours of the body are known. */
export function lids(b: Body, S: 'R' | 'L', c: V3, d: V3, e: Ball, o: Lids) {
  const was = b.late; b.late = (lod) => { was?.(lod); build(b, S, c, d, e, o, lod); };
}
function build(b: Body, S: 'R' | 'L', c: V3, d: V3, e: Ball, o: Lids, lod: number) {
  const r = e.r, sg = S === 'R' ? 1 : -1, x0 = norm(cross([0, 1, 0], d)), y0 = cross(d, x0), ct = Math.cos(e.tilt * sg), st = Math.sin(e.tilt * sg), x = norm(add([x0[0] * ct, x0[1] * ct, x0[2] * ct], y0, st)), y = cross(d, x), X: V3 = [x[0] * sg, x[1] * sg, x[2] * sg]; /* X = outwards */
  const head = b.joints[b.id('eye' + S)].parent, eb = b.id('eye' + S), lb = b.id('lid' + S), name = b.joints[head].name, [ou, ol] = e.open, W = o.wide ?? Math.acos(clamp(e.deep, 0.35, 0.92)) + 0.1, [au, al] = o.arch ?? [0.75, 0.8], pk = o.peak ?? 0.12, drop = o.drop ?? 0.08, near = lod < 1.5, mid = lod < 3;
  const dir = (a: number, v: number): V3 => { const p = Math.cos(a) * Math.cos(v), q = Math.sin(a), s = Math.cos(a) * Math.sin(v); return [d[0] * p + X[0] * q + y[0] * s, d[1] * p + X[1] * q + y[1] * s, d[2] * p + X[2] * q + y[2] * s]; }, at = (a: number, v: number, R: number): V3 => add(c, dir(a, v), R * r);
  const m = (u: number, k: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u + pk * (1 - u * u))), 2.2)), k), base = (u: number) => -drop * ((1 - u) / 2) ** 2, eu = (u: number) => base(u) + ou * m(u, au), el = (u: number) => base(u) - ol * m(u, al);
  const wet: RGB = o.wet ?? mixV(o.skin, [0.16, 0.085, 0.07], 0.45);
  // ---- ball; the upper lid throws its shadow on it ----
  const G = o.gaze ? norm([o.gaze[0], o.gaze[1], o.gaze[2]]) : d, gx = norm(cross(y, G)), gy = cross(G, gx), N = near ? 22 : mid ? 14 : 8, K = near ? 13 : mid ? 7 : 4, s0 = b.ex.length;
  for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) { const ph = (k / K) * 1.9, th = (i / N) * 6.28318, n = norm(add(add([G[0] * Math.cos(ph), G[1] * Math.cos(ph), G[2] * Math.cos(ph)], gx, Math.sin(ph) * Math.cos(th)), gy, Math.sin(ph) * Math.sin(th))), a = Math.asin(clamp(dot(n, X), -1, 1)), v = Math.atan2(dot(n, y), dot(n, d)), dk = lerp(0.3, 1, smooth(0, 0.4, eu(clamp(a / W, -1, 1)) - v)); b.vert(add(c, n, r), n, [e.iris[0] * dk, e.iris[1] * dk, e.iris[2] * dk], M.eye + e.slit * 0.4, eb, ph, e.irisR + (e.slit < -1.1 ? 0 : 2), G); }
  const quads = (s: number, w: number, rows: number, ring: boolean, flip = false) => { for (let k = 0; k < rows - 1; k++) for (let i = 0; i < (ring ? w : w - 1); i++) { const p = s + k * w + i, q = s + k * w + ((i + 1) % w), t = [p, q, p + w, q, q + w, p + w]; if (flip) t.reverse(); b.exI.push(...t); } };
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = s0 + k * (N + 1) + i; b.exI.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
  // ---- the face without its sockets ----
  const all = b.prims; const far = 6 * r + 0.12 * b.aoK * clamp(b.meta.size ?? 1, 0.05, 2.4); b.prims = all.filter((p) => !(p as any).socket && Math.hypot(...sub(p.c, c)) - p.R < p.k + far); /* only what is near: the whole body for every vertex would cost seconds */
  const h = Math.min(0.002, r * 0.08), grad = (p: V3): V3 => [(b.dist([p[0] + h, p[1], p[2]]) - b.dist([p[0] - h, p[1], p[2]])) / (2 * h), (b.dist([p[0], p[1] + h, p[2]]) - b.dist([p[0], p[1] - h, p[2]])) / (2 * h), (b.dist([p[0], p[1], p[2] + h]) - b.dist([p[0], p[1], p[2] - h])) / (2 * h)], nrm = (p: V3): V3 => norm(grad(p));
  /** Moves p until it lies this far above the face; the field is steeper or flatter than a real distance. */ const lift = (p: V3, to: number) => { for (let i = 0; i < 4; i++) { const g = grad(p), l = Math.max(0.35, Math.hypot(...g)), e0 = b.dist(p) / l; if (Math.abs(to - e0) < 0.01 * r) break; p = add(p, norm(g), clamp(to - e0, -0.5 * r, 0.5 * r)); } return p; }, above = (p: V3) => b.dist(p) / Math.max(0.35, Math.hypot(...grad(p)));
  const [fu, fl] = o.folds ?? [0, 0], F = near ? Math.max(fu, fl) : 0, C = near ? 30 : mid ? 16 : 10, Q = near ? 6 + F * 3 : mid ? 4 : 3, [wo, wu, wl, wi] = o.reach ?? [1.75, 1.6, 1.55, 1.4], cr = o.crease ?? 0.16, hood = o.hood ?? 0.05, bag = o.bag ?? 0.03, fk = o.deep ?? 0.05, P: V3[] = [], T: V3[] = [], info: [number, number, number][] = [], lands: V3[] = [];
  for (let k = 0; k < Q + 3; k++) for (let i = 0; i < C; i++) {
    if (k === 2) { P.push(P[C + i]); T.push(T[C + i]); info.push([0, info[C + i][1], 0]); continue; } /* same place, but skin: the wet edge must not run into the coat */
    const th = (i / C) * 6.28318, u = Math.cos(th), sn = Math.sin(th), up = smooth(0, 0.3, sn), a = W * u, open = sn >= 0 ? eu(u) + cr * Math.pow(m(u, 0.75), 0.7) : el(u), a1 = a + Math.cos(th) * 0.12, ey = open + Math.sin(th) * 0.12, tan = norm(sub(dir(a1, ey), dir(a, open)));
    if (k === 0) { P.push(at(a, open + up * 0.12, lerp(0.985, 1.03, up))); T.push(tan); info.push([0, up, sn]); continue; } /* touches the ball, or lies behind the hanging fold */
    if (k === 1) { P.push(at(a, open, lerp(1.055, 1.1, up))); T.push(tan); info.push([0, up, sn]); let land: V3 = c; for (let t = 1; t > 0.6; t -= 0.09) { const f = add(add(c, X, u * (u < 0 ? wi : wo) * r * t), y, sn * (sn > 0 ? wu + ou * 0.6 : wl + ol * 0.4) * r * t); land = b.hit(add(f, d, 3 * r), [-d[0], -d[1], -d[2]], 7 * r); const z = dot(sub(land, c), d) / r; if (z > -0.75 && z < 1.35) break; } /* not past the edge of a raised eye, nor up the nose */ lands.push(lift(land, 0)); continue; }
    const s = Math.pow((k - 2) / Q, 1.15), I = at(a + Math.cos(th) * 0.03, open + Math.sin(th) * 0.05, lerp(1.1, 1.14, up)), O = lands[i], nO = nrm(O), w0 = sub(O, c), w1 = norm(sub(w0, [d[0] * dot(w0, d), d[1] * dot(w0, d), d[2] * dot(w0, d)])), w = norm(sub(w1, [nO[0] * dot(w1, nO), nO[1] * dot(w1, nO), nO[2] * dot(w1, nO)])), l = Math.hypot(...sub(O, I)) * 0.36, B = add(I, tan, l), D = add(O, w, -l), q = 1 - s;
    let p: V3 = [0, 1, 2].map((j) => q * q * q * I[j] + 3 * q * q * s * B[j] + 3 * q * s * s * D[j] + s * s * s * O[j]) as V3; const hill = Math.sin(Math.PI * Math.min(1, s * 1.6)) * (up > 0.5 ? hood : bag) * Math.abs(sn), n0 = norm(sub(p, add(c, d, -0.4 * r)));
    let wr = 0; const nf = sn > 0 ? fu : fl; if (nf && near) { const g = (s * (nf + 0.5)) % 1; wr = Math.exp(-(((g - 0.5) / 0.16) ** 2)) * smooth(0, 0.12, s) * smooth(1, 0.75, s) * Math.pow(Math.abs(sn), 0.5); }
    p = add(p, n0, (hill - wr * fk) * r); const v = sub(p, c), R = Math.hypot(...v); if (R < 1.135 * r) p = add(c, v, (1.135 * r) / R);
    const v1 = sub(p, c), off = Math.sqrt(Math.max(0, dot(v1, v1) - dot(v1, d) ** 2)) / r, last = k === Q + 2, lim = (last ? -0.07 : lerp(-0.3, 0.045 - (wr ? 0.03 : 0), smooth(0.68, 0.88, off))) * r, e0 = above(p); /* inside the socket the body has no skin to stay above */ if (e0 < lim || last) p = lift(p, lim); P.push(p); T.push(tan); info.push([s, up, wr]);
  }
  const A = (k: number, i: number) => P[clamp(k, 0, Q + 2) * C + ((i + C) % C)], s1 = b.ex.length, mg = o.margin ?? 0.22;
  for (let k = 0; k < Q + 3; k++) for (let i = 0; i < C; i++) {
    const p = A(k, i), [s, up, wr] = info[k * C + i]; let n = norm(cross(sub(A(k === 1 ? 3 : k + 1, i), A(k === 2 ? 0 : k - 1, i)), sub(A(k, i + 1), A(k, i - 1)))); if (dot(n, sub(p, c)) < 0) n = [-n[0], -n[1], -n[2]]; const nb = nrm(p); n = norm(mixV(n, nb, smooth(0.45, 1, s))); if (k === 0) n = norm(add(d, y, up > 0.5 ? -0.6 : 0.8));
    skin(p, n, s, k < 2, up, wr > 0 && k > 1 ? wr : 0, T[k * C + i], head, k === 0 && up > 0.5);
  }
  quads(s1, C, Q + 3, true, sg < 0);
  // ---- upper lid: a stiff shell that turns with its joint and slides under the fold ----
  const L = near ? 13 : mid ? 9 : 6, rows: [number, number][] = near ? [[0, 0.995], [0, 1.07], [0.07, 1.08], [0.25, 1.07], [0.55, 1.05], [0.9, 1.03], [1.25, 1.015]] : [[0, 1.0], [0, 1.07], [0.6, 1.05], [1.2, 1.02]], s2 = b.ex.length;
  rows.forEach(([v, R], k) => { for (let i = 0; i < L; i++) { const u = lerp(-1, 1, i / (L - 1)), p = at(W * u * 1.0, eu(u) + v, R), n = k === 0 ? norm(add(dir(W * u, eu(u)), y, -1.2)) : k === 1 ? norm(add(dir(W * u, eu(u)), y, -0.35)) : dir(W * u, eu(u) + v); skin(p, n, v / 0.55, k < 2, 0, 0, y, lb, false); } });
  quads(s2, L, rows.length, false, sg < 0);
  // ---- tear corner ----
  if (near) { const tr = (o.tearR ?? 0.13), tc = at(-W * 0.9, base(-0.9) - 0.01, 0.95), s3 = b.ex.length, col: RGB = o.tear ?? mixV(wet, [0.2, 0.09, 0.075], 0.35); for (let k = 0; k < 4; k++) for (let i = 0; i < 7; i++) { const ph = (k / 3) * 1.5, th = (i / 7) * 6.28318, n = norm(add(add([d[0] * Math.cos(ph), d[1] * Math.cos(ph), d[2] * Math.cos(ph)], X, Math.sin(ph) * Math.cos(th)), y, Math.sin(ph) * Math.sin(th))), q = sub(add(add([0, 0, 0], X, dot(n, X) * 1.25), y, dot(n, y) * 0.8), [0, 0, 0]); b.vert(add(add(tc, q, tr * r), d, dot(n, d) * tr * 0.7 * r), n, col, M.wet, head, 0, 0.8, X, [0, 0, 0, 0.3]); } quads(s3, 7, 4, true); }
  if (near && o.lash) { const [n, len, col] = o.lash; for (let i = 0; i < n; i++) { const u = lerp(-0.6, 0.97, (i + 0.5) / n), j = ((i * 0.618) % 1) - 0.5, q = dir(W * u, eu(u)), ld = norm(add(add(q, X, 0.55 * u + 0.25 * j), y, -0.12 + 0.1 * j)); b.roots.push({ pos: at(W * u, eu(u) + 0.02, 1.07), n: y, d: ld, len: len * r * (0.75 + 0.5 * Math.abs(j)) * (0.7 + 0.3 * m(u * 0.8, 1)), w: r * 0.035, col, bones: [lb], wts: [255], lift: 0.25, curl: 0.1 * j, ext: [0, 0] }); } }
  b.prims = all;

  /** Occlusion as the skin of the body has it. */
  function occ(p: V3) { const n = nrm(p); let o = 0; for (const s of [0.02, 0.05, 0.11]) { const q = s * b.aoK * clamp(b.meta.size ?? 1, 0.05, 2.4); o += Math.max(0, q - b.dist(add(p, n, q))) / q; } return sat(1 - o * 0.42); }
  /** One vertex of lid skin: coat, colour and surface of the face there, bare and in the colour of the lid at the edge, wet where it touches the ball. */
  function skin(p: V3, n: V3, s: number, edge: boolean, up: number, dent: number, t: V3, bone: number, hidden: boolean) {
    const mat = b.surf?.(p, n, name) ?? (b.defMat === M.fur ? M.fur : b.defMat), pc = b.paint(p, n, name), k = smooth(mg, mg * 0.15, s), col = mixV(pc, o.skin, k), wt = edge && up < 0.5 && !hidden, dk = (1 - 0.45 * dent) * (hidden ? 0.4 : 1), hair = mat === M.fur || (mat === M.skin && (!!b.surf || !!b.hair?.hide)), c0 = b.comb(p, n, name) ?? t, c1 = dot(c0, n), cb = norm([c0[0] - n[0] * c1, c0[1] - n[1] * c1, c0[2] - n[2] * c1]);
    b.vert(p, n, wt ? wet : [col[0] * dk, col[1] * dk, col[2] * dk], wt ? M.wet : mat, bone, !hair || edge ? 0 : b.coat(p, n, name) * b.furLen * lerp(0.12, 1, smooth(0.12, 0.8, s)) * (bone === lb ? 0.2 : 1), hidden ? 0.35 : occ(p) * lerp(0.85, 1, sat(s * 2)) * (1 - 0.35 * dent), cb, wt ? [0, 0, 0, 0.35] : b.mark(p, n, name));
  }
}
