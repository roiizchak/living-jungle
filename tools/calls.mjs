// Compare our animal calls with real recordings, by numbers and pictures.
//   node tools/calls.mjs get            recordings from Wikimedia Commons -> refs/calls/<species>/ with credits.json (git-ignored, never loaded by the game)
//   node tools/calls.mjs see [species]  whole recordings as spectrograms -> shots/calls/ref-<species>-<n>.jpg
//   node tools/calls.mjs [name ...]     recording above, own call below -> shots/calls/<name>.jpg, and the measured differences
// REFS = folder of the recordings when it is not ./refs/calls (a git worktree has none).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { LIMITS, PAIRS, REFS as FILES } from './calls.list.mjs';
import { measure, diff } from './calls.measure.mjs';
const dir = process.env.REFS ?? 'refs/calls', out = 'shots/calls', SR = 32000, args = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ff = (a, input) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { input, maxBuffer: 1 << 28 });
const file = (sp, n) => dir + '/' + sp + '/' + n + '.' + FILES[sp][n].split('.').pop();
const decode = (f, from = 0, to = 0) => { const b = ff(['-ss', String(from), ...(to ? ['-t', String(to - from)] : []), '-i', f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-']); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); };
/** Only the range where the animal stands out from wind and insects; for both sounds alike. */
const range = (o, b) => { if (!b) return o; const r = ff(['-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-af', `highpass=f=${b[0]},highpass=f=${b[0]},lowpass=f=${b[1]},lowpass=f=${b[1]}`, '-f', 'f32le', '-'], Buffer.from(o.buffer, o.byteOffset, o.byteLength)); return new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + (r.length & ~3))); };
/** Spectrograms one above the other, same time and frequency scale. */
const picture = (list, name, top, secs) => { mkdirSync(out, { recursive: true }); const raw = list.map((o, i) => { const n = Math.ceil(secs * SR), p = new Float32Array(n); p.set(o.subarray(0, n)); const f = out + '/.' + i + '.f32'; writeFileSync(f, Buffer.from(p.buffer)); return ['-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', f]; }).flat(); ff([...raw, '-filter_complex', list.map((_, i) => `[${i}]showspectrumpic=s=1100x360:scale=log:fscale=lin:stop=${top}:drange=70:color=magma:win_func=hann[v${i}]`).join(';') + (list.length > 1 ? ';' + list.map((_, i) => `[v${i}]`).join('') + `vstack=${list.length}[v]` : ''), '-map', list.length > 1 ? '[v]' : '[v0]', '-frames:v', '1', out + '/' + name + '.jpg']); };

if (args[0] === 'get') {
  const UA = { 'User-Agent': 'reference-photo-fetch/1.0' }, api = 'https://commons.wikimedia.org/w/api.php?format=json&action=query&prop=imageinfo&iiprop=url|extmetadata&titles=';
  const get = async (u) => { for (let i = 0; i < 6; i++) { const r = await fetch(u, { headers: UA }).catch(() => null); if (r?.ok) return r; await wait(Math.max(8000 * (i + 1), 1000 * (+r?.headers.get('retry-after') || 0))); } throw new Error('no answer: ' + u); };
  for (const [sp, l] of Object.entries(FILES)) { mkdirSync(dir + '/' + sp, { recursive: true }); const cr = []; for (let n = 0; n < l.length; n++) { const p = Object.values((await (await get(api + encodeURIComponent('File:' + l[n]))).json()).query.pages)[0], i = p.imageinfo?.[0]; if (!i) { console.log(sp, 'missing', l[n]); continue; } cr.push({ file: n, title: p.title, page: i.descriptionurl, licence: i.extmetadata?.LicenseShortName?.value }); if (!existsSync(file(sp, n))) writeFileSync(file(sp, n), Buffer.from(await (await get(i.url)).arrayBuffer())); await wait(3000); } writeFileSync(dir + '/' + sp + '/credits.json', JSON.stringify(cr, null, 1)); console.log(sp, cr.length); }
} else if (args[0] === 'see') {
  for (const [sp, l] of Object.entries(FILES)) if (!args[1] || args[1] === sp) l.forEach((_, n) => { const o = decode(file(sp, n)), s = Math.min(o.length / SR, 60); picture([o], 'ref-' + sp + '-' + n, sp === 'elephant' ? 2000 : 8000, s); console.log(sp, n, (o.length / SR).toFixed(1) + ' s', l[n].slice(0, 60)); });
} else {
  const { createServer } = await import('vite'), vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }), S = await vite.ssrLoadModule('/src/audio/synth.ts');
  const f = (x) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2)); let bad = 0; const names = args.filter((a) => a !== '-v');
  for (const [name, p] of [...Object.entries(PAIRS), ...S.CALL_IDS.flatMap((id) => [0, 1, 2, 4].map((k) => [id + k, { id, k }])).filter(([n]) => !PAIRS[n])]) {
    if (names.length && !names.some((a) => name.startsWith(a))) continue; const ref = p.ref ? decode(file(p.ref[0], p.ref[1]), p.ref[2], p.ref[3]) : null;
    // Three animals, so that the numbers are of the voice and not of one lucky take.
    const own = [3, 5, 8].map((v) => S.call(p.id, p.k, v, 1)), O = own.map((o) => measure(range(o, p.band), SR, p.f0)), R = ref && measure(range(ref, p.band), SR, p.f0);
    picture(ref ? [ref, own[0]] : [own[0]], name, p.top ?? 8000, Math.max(ref?.length ?? 0, own[0].length) / SR); if (!R) { const mid = (k) => O.map((o) => o[k]).sort((a, b) => a - b)[1], off = Object.entries(p.pub ?? {}).filter(([k, [a, b]]) => mid(k) < a || mid(k) > b).map(([k, [a, b]]) => k + ' ' + f(mid(k)) + ' not in ' + a + '-' + b); bad += off.length > 0; console.log(name.padEnd(14), p.pub ? (off.length ? 'NO, ' + off.join(', ') : 'inside published values') + ' (' + p.src + ') |' : 'no recording |', Object.entries(O[0]).filter(([, v]) => typeof v === 'number').map(([k, v]) => k + ' ' + f(v)).join('  ')); continue; }
    const D = O.map((o) => diff(R, o)), med = Object.fromEntries(Object.keys(D[0]).map((k) => [k, D.map((d) => d[k]).sort((a, b) => a - b)[1]])), fail = Object.keys(LIMITS).filter((k) => med[k] > LIMITS[k] && !(p.part && ['length', 'notes'].includes(k))); bad += fail.length > 0;
    console.log(name.padEnd(14), fail.length ? (fail.length <= 2 ? 'partly' : 'NO    ') : 'fits  ', p.like ? '(' + p.like + ')' : '', fail.length ? 'outside: ' + fail.join(' ') : ''); console.log('   real', Object.entries(R).filter(([, v]) => typeof v === 'number').map(([k, v]) => k + ' ' + f(v)).join('  '), '\n   own ', Object.entries(O[0]).filter(([, v]) => typeof v === 'number').map(([k, v]) => k + ' ' + f(v)).join('  '), '\n   diff', Object.entries(med).map(([k, v]) => k + ' ' + f(v)).join('  ')); if (args.includes('-v')) console.log('   bands real', R.bands.map((b) => b.toFixed(0)).join(' '), '\n   bands own ', O[0].bands.map((b) => b.toFixed(0)).join(' '));
  }
  await vite.close(); console.log(bad, 'outside the limits');
}
