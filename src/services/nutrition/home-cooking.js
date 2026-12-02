/**
 * Home cooking dishes (data/foods/home-cooking.js) as ready-to-log foods, with
 * the names people say, real portions, and search that puts them first.
 */
import { HOME_DISHES } from '../../data/foods/home-cooking.js';
import { loadUSDA, fromUSDARow } from './food-db.js';

let built = null;
export async function homeDishes() {
  if (built) return built;
  const db = await loadUSDA();
  const byName = new Map(db.foods.map((r) => [r[1], r]));
  built = HOME_DISHES.flatMap((d) => {
    let food;
    if (d.parts) {
      const rows = d.parts.map(([n, g, l]) => [byName.get(n), g, l]);
      if (rows.some(([r]) => !r)) return [];
      const n = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugars: 0, sodium: 0, satfat: 0 };
      for (const [r, g] of rows) { const f = fromUSDARow(r, db.categories); for (const k of Object.keys(n)) n[k] += ((f.nutrients[k] ?? 0) * g) / 100; }
      for (const k of Object.keys(n)) n[k] = Math.round(n[k] * 10) / 10;
      food = { name: d.name, brand: null, source: 'usda', sourceId: `home:${d.key}`, verification: 'verified', basisLabel: d.portionLabel, basisGrams: null, nutrients: n, portions: [], recipe: rows.map(([, , l]) => l) };
    } else {
      const r = byName.get(d.usda); if (!r) return [];
      const base = fromUSDARow(r, db.categories);
      let portions = base.portions;
      if (d.grams) portions = [d.grams, ...portions];
      else if (d.drinkOz) portions = [[`${d.drinkOz} fl oz glass`, Math.round(d.drinkOz * 29.57)], ...portions.filter(([l]) => !/fl oz/.test(l))];
      else if (d.portion) { const i = portions.findIndex(([l]) => l.startsWith(d.portion)); if (i > 0) portions = [portions[i], ...portions.filter((_, j) => j !== i)]; }
      food = { ...base, name: d.name, usdaName: base.name, sourceId: `home:${d.key}`, portions, ...(d.drinkOz ? { drinkMl: 100 } : {}) };
    }
    return [{ ...d, food }];
  });
  return built;
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Dishes whose name or any "say" phrase contains every word typed (or the other way round). */
export async function searchHome(query, limit = 6) {
  const q = norm(query); if (!q) return [];
  const words = q.split(' ').map((w) => w.replace(/s$/, ''));
  const scored = [];
  for (const d of await homeDishes()) {
    const names = [d.name, ...(d.say ?? [])].map(norm);
    let best = 0;
    for (const n of names) {
      if (n === q) best = Math.max(best, 100);
      else if (words.every((w) => n.includes(w))) best = Math.max(best, 60 - n.length * 0.2);
      else if (n.length > 3 && q.includes(n)) best = Math.max(best, 40);
    }
    if (best) scored.push([best, d]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, d]) => d.food);
}

/** One-tap picks for a meal, for the person's food styles. */
export async function homePicks(styles, meal, limit = 10) {
  if (!styles?.length) return [];
  return (await homeDishes()).filter((d) => styles.includes(d.style) && (!d.meal || d.meal.includes(meal))).slice(0, limit);
}
