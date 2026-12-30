/**
 * Finds a real photo for any food or drink, free and keyless:
 *  1. Built-in foods/drinks: hand-picked photos (data/foods/photos.js).
 *  2. Scanned / packaged products (Open Food Facts): the product's own front photo.
 *  3. Everything else: the Wikipedia photo for the food's name.
 * Answers are cached on the phone (including "no photo"), so each food is looked
 * up once. Returns null offline or when nothing fits; the drawing stays then.
 */
import { DRINK_PHOTOS, FOOD_PHOTOS, HOME_PHOTOS } from '../data/foods/photos.js';
import { SUGGESTION_FOODS } from '../data/foods/suggestions.js';

const BY_USDA = new Map(SUGGESTION_FOODS.filter((s) => s.id && FOOD_PHOTOS[s.key]).map((s) => [String(s.id), FOOD_PHOTOS[s.key]]));
const KEY = 'hercules:photos:v1';
let cache = null;
const load = () => { if (cache) return cache; try { cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { cache = {}; } return cache; };
let saveT = null;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ } }, 400); };

/** Photo we already know without the network (or null). */
export function knownPhoto(food) {
  if (!food) return null;
  if (food.photo) return food.photo;
  const id = String(food.sourceId ?? '');
  if (id.startsWith('drink:')) return DRINK_PHOTOS[id.slice(6)] ?? DRINK_PHOTOS[id.slice(6).split(':')[0]] ?? null;
  if (id.startsWith('recipe:')) return FOOD_PHOTOS[id.slice(7)] ?? null;
  if (id.startsWith('home:') && HOME_PHOTOS[id.slice(5)]) return HOME_PHOTOS[id.slice(5)];
  if (id.startsWith('sandwich:')) return /^PB&J/.test(food.name) ? FOOD_PHOTOS.pbj ?? FOOD_PHOTOS.sandwich : FOOD_PHOTOS.sandwich;
  if (food.source === 'usda' && BY_USDA.has(id)) return BY_USDA.get(id);
  const c = load()[cacheKey(food)];
  return c || null;
}

const cacheKey = (f) => (f.source === 'off' && f.sourceId ? `off:${f.sourceId}` : f.branded && f.barcode ? `off:${f.barcode}` : `n:${searchName(f)}`);

/** "Bananas, raw" → "Banana"; "Cheese, cheddar" → "Cheddar cheese"-ish; brand foods keep the name. */
export function searchName(f) {
  if (String(f.sourceId ?? '').startsWith('home:')) return f.name.replace(/\s*\(.*?\)/g, '').replace('&', 'and').toLowerCase();
  let n = String(f.usdaName ?? f.name ?? '').replace(/\(.*?\)/g, '').trim();
  const parts = n.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && /^(snacks|candies|beverages|fast foods|cereals ready-to-eat|restaurant)$/i.test(parts[0])) n = parts[1];
  else if (parts.length > 1 && /^(cheese|yogurt|nuts)$/i.test(parts[0])) n = `${parts[1]} ${parts[0]}`;
  else n = parts[0] ?? n;
  n = n.replace(/\b(raw|cooked|roasted|boiled|plain|regular|commercially prepared|fast foods?)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (/ies$/.test(n)) n = n.replace(/ies$/, 'y'); else if (/(?<!s)s$/.test(n) && n.length > 4 && !/(hummus|couscous|asparagus|citrus|molasses|lentils)$/i.test(n)) n = n.replace(/s$/, '');
  return n.toLowerCase();
}

// At most 2 lookups at a time, so long lists don't trip the free services' limits.
let active = 0; const waiting = [];
const slot = () => new Promise((ok) => { if (active < 2) { active++; ok(); } else waiting.push(ok); });
const release = () => { const next = waiting.shift(); if (next) next(); else active--; };
class Busy extends Error {}
async function getJSON(url, ms = 6000) {
  await slot();
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (r.status === 429 || r.status >= 500) throw new Busy();
    return r.ok ? await r.json() : null;
  } catch (e) { if (e instanceof Busy) throw e; return null; } finally { clearTimeout(t); release(); }
}

async function fromOFF(code) {
  const d = await getJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=image_front_small_url,image_front_url`);
  return d?.product?.image_front_small_url || d?.product?.image_front_url || null;
}

async function fromWikipedia(name) {
  if (!name || name.length < 3) return null;
  const s = await getJSON(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(name)}&limit=1`);
  const key = s?.pages?.[0]?.key;
  if (!key) return null;
  const d = await getJSON(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(key)}`);
  // Only food-ish pages (avoid towns, bands, people named after foods).
  const text = `${d?.description ?? ''} ${d?.extract ?? ''}`.toLowerCase();
  if (!d?.thumbnail?.source || !/(food|dish|fruit|vegetable|drink|beverage|snack|cheese|meat|bread|nut|seed|grain|cereal|candy|confection|dessert|sauce|legume|bean|fish|plant|cultivar|milk|juice|sandwich|pastry|cake|cookie|soup|eaten|cuisine|cooking|edible)/.test(text)) return null;
  return d.thumbnail.source;
}

const inflight = new Map();
/** Resolve a photo (network if needed). */
export async function photoFor(food) {
  const k0 = knownPhoto(food); if (k0) return k0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const c = load(); const key = cacheKey(food);
  if (key in c) return c[key] || null;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    let url = null;
    try {
      if (food.source === 'off' && food.sourceId) url = await fromOFF(food.sourceId);
      else if (food.branded && food.barcode) url = await fromOFF(food.barcode); // the real package
      if (!url && !food.branded && !['custom', 'off', 'label'].includes(food.source)) url = await fromWikipedia(searchName(food));
    } catch { return null; } // busy: try again another time, don't remember "no photo"
    c[key] = url ?? ''; save();
    return url;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
