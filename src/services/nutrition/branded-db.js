/**
 * USDA Branded Foods (N19, docs/CALCULATIONS.md): 451,927 packaged and store-brand
 * products with manufacturer label nutrition and UPC barcodes. Public domain (CC0).
 *
 * Too big to load at once, so it lives in small pieces (tools/build-branded.py):
 * a word index split by the first three letters, data in shards of 2,000, and a
 * barcode index split by the last three digits. A search fetches 1–2 index pieces
 * and a few data shards (each ~60 KB compressed); the service worker keeps every
 * piece it has fetched, so repeat searches and scans work offline.
 */
const BASE = new URL('../../../assets/foods-db/v1/', import.meta.url).href;
const SHARD = 2000;
const SKIP = new Set(['inc', 'llc', 'co', 'corp', 'ltd', 'company', 'the', 'and', 'of', 'with', 'in', 'a', 'an', 'oz', 'fl', 'ct', 'lb', 'pk', 'usa', 'us']);
const cache = new Map();

function getJSON(path) {
  if (!cache.has(path)) {
    const p = fetch(BASE + path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    p.then((v) => { if (v == null) cache.delete(path); });
    cache.set(path, p);
  }
  return cache.get(path);
}

export const words = (q) => String(q).toLowerCase().replace(/'/g, '').match(/[a-z0-9]+/g)?.filter((w) => w.length >= 2 && !SKIP.has(w) && !/^\d+$/.test(w)) ?? [];

/** Row → the app's food shape (nutrients per 100 g / 100 ml). */
export function fromBrandedRow(r) {
  const [id, name, brand, kcal, protein, carbs, fat, fiber, sugars, sodium, satfat, sg, label, gtin, liquid] = r;
  const unit = liquid ? 'ml' : 'g';
  const nice = (label || '').replace(/\bONZ\b/gi, 'oz').replace(/\bOZA\b/gi, 'fl oz').replace(/\bGRM\b/gi, 'g').replace(/\bMLT\b/gi, 'ml').replace(/\b[A-Z]{3,}\b/g, (w) => w.toLowerCase());
  const portions = sg ? [[nice ? `1 serving (${nice})` : `1 serving (${sg} ${unit})`, sg]] : [];
  const b = (brand || '').toLowerCase();
  const clean = b && name.toLowerCase().startsWith(`${b}, `) ? name.slice(b.length + 2) : name;
  return {
    name: clean, brand: brand || null, source: 'usda', sourceId: `b:${id}`, verification: 'verified', branded: true,
    basisLabel: `100 ${unit}`, basisGrams: 100, barcode: gtin || null,
    nutrients: { kcal, protein, carbs, fat, fiber, sugars, sodium, satfat },
    portions, ...(liquid ? { drinkMl: 100 } : {}),
  };
}

async function postings(w, prefix) {
  const m = await getJSON(`i/${w.slice(0, 3)}.json`);
  if (!m) return null;
  if (!prefix || w.length < 3) {
    const out = new Set(m[w] ?? []);
    for (const v of [`${w}s`, w.endsWith('s') ? w.slice(0, -1) : null]) if (v && m[v]) for (const n of m[v]) out.add(n);
    return out;
  }
  const out = new Set();
  for (const [k, ns] of Object.entries(m)) if (k.startsWith(w)) for (const n of ns) out.add(n);
  return out;
}

async function rowsFor(ns) {
  const byShard = new Map();
  for (const n of ns) { const s = Math.floor(n / SHARD); if (!byShard.has(s)) byShard.set(s, []); byShard.get(s).push(n); }
  const out = new Map();
  await Promise.all([...byShard].map(async ([s, list]) => {
    const d = await getJSON(`d/${s}.json`);
    if (d) for (const n of list) out.set(n, d[n - s * SHARD]);
  }));
  return out;
}

/**
 * Search by name and brand. Every word must match (the last one as you type, as a prefix).
 * @returns {Promise<object[]>} foods, best first, duplicates (same name/brand/calories) collapsed
 */
export async function searchBranded(query, limit = 20) {
  const ws = words(query);
  if (!ws.length) return [];
  const sets = await Promise.all(ws.map((w, i) => postings(w, i === ws.length - 1)));
  if (sets.some((s) => s == null)) return [];
  sets.sort((a, b) => a.size - b.size);
  let hit = [...sets[0]].filter((n) => sets.every((s) => s.has(n)));
  if (!hit.length) return [];
  // Keep downloads small: read at most 5 data shards, the ones with the most matches.
  const per = new Map();
  for (const n of hit) { const s = Math.floor(n / SHARD); per.set(s, (per.get(s) ?? 0) + 1); }
  const keep = new Set([...per].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s]) => s));
  hit = hit.filter((n) => keep.has(Math.floor(n / SHARD))).slice(0, 400);
  const rows = await rowsFor(hit);
  const scored = [];
  const seen = new Set();
  for (const n of hit) {
    const r = rows.get(n);
    if (!r) continue;
    const key = `${r[1]}|${r[2]}|${r[3]}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const name = r[1].toLowerCase(), brand = (r[2] || '').toLowerCase();
    const extra = name.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^\d+$/.test(w) && !ws.includes(w) && !brand.includes(w)).length;
    let sc = -extra * 0.35;
    if (extra === 0) sc += 1; // nothing but what you asked for
    if (ws.some((w) => brand.split(/\W+/).includes(w))) sc += 2; // they named the brand
    // The main noun comes last in English: "reduced fat milk" is milk, "milk chocolate crackers" isn't.
    const head = name.split(',')[0].trim().split(/[^a-z0-9]+/).filter(Boolean).at(-1) ?? '';
    if (ws.some((w) => head === w || head === `${w}s` || `${head}s` === w)) sc += 1.5;
    if (r[11]) sc += 0.5; // has a serving size
    scored.push([sc, r]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, r]) => fromBrandedRow(r));
}

/** Barcode → food, or null. Works offline once that piece was fetched before. */
export async function lookupBranded(code) {
  const g = String(code).replace(/\D/g, '').replace(/^0+/, '');
  if (g.length < 6) return null;
  const m = await getJSON(`b/${g.slice(-3).padStart(3, '0')}.json`);
  const n = m?.[g];
  if (n == null) return null;
  const r = (await rowsFor([n])).get(n);
  return r ? fromBrandedRow(r) : null;
}
