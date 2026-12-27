// Real photos to compare with, only for building: node tools/refs.mjs <name>="<search words>" ...  -> refs/photos/<name>/<n>.jpg and credits.json. Never loaded by the game (refs/ is git-ignored).
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
const UA = { 'User-Agent': 'reference-photo-fetch/1.0' }, wait = (ms) => new Promise((r) => setTimeout(r, ms)), api = 'https://commons.wikimedia.org/w/api.php?format=json&action=query&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=960&';
const get = async (u) => { for (let i = 0; i < 6; i++) { const r = await fetch(u, { headers: UA }).catch(() => null); if (r?.ok) { const j = await r.json(); if (!j.error) return j; } await wait(2500 * (i + 1)); } return {}; };
for (const arg of process.argv.slice(2)) {
  const [name, words] = arg.split('='), dir = 'refs/photos/' + name; if (existsSync(dir + '/credits.json')) { console.log(name, 'have'); continue; } mkdirSync(dir, { recursive: true });
  const j = await get(api + 'generator=search&gsrnamespace=6&gsrlimit=24&gsrsearch=' + encodeURIComponent(words + ' filetype:bitmap')), l = Object.values(j.query?.pages ?? {}).sort((a, b) => a.index - b.index).filter((p) => { const i = p.imageinfo?.[0]; return i?.mime === 'image/jpeg' && i.width >= 1000 && i.width / i.height > 0.6 && i.width / i.height < 2.4; }).slice(0, 10), cr = [];
  for (const p of l) { const i = p.imageinfo[0]; for (let t = 0; t < 4; t++) { const r = await fetch(i.thumburl, { headers: UA }).catch(() => null); if (r?.ok) { writeFileSync(dir + '/' + cr.length + '.jpg', Buffer.from(await r.arrayBuffer())); cr.push({ title: p.title, page: i.descriptionurl, licence: i.extmetadata?.LicenseShortName?.value }); break; } await wait(3000 * (t + 1)); } await wait(400); }
  if (cr.length) writeFileSync(dir + '/credits.json', JSON.stringify(cr, null, 1)); console.log(name, cr.length); await wait(700);
}
