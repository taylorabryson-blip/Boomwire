/** Drinks as normalized foods (one container per serving) + your own drinks. */
import * as repo from '../storage/repository.js';
import { loadUSDA, fromUSDARow } from './food-db.js';
import { DRINKS } from '../../data/foods/drinks.js';
import { NUTRIENT_KEYS } from '../../data/models.js';

let cache = null;
const full = (n) => Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, n[k] ?? (['kcal', 'protein', 'carbs', 'fat'].includes(k) ? 0 : null)]));

/** Built-in drinks with nutrients for the whole container. */
export async function drinkCatalog() {
  if (cache) return cache;
  const db = DRINKS.some((d) => d.src === 'usda') ? await loadUSDA() : null;
  const byId = db ? new Map(db.foods.map((r) => [r[0], r])) : new Map();
  cache = DRINKS.flatMap((d) => {
    let n = d.n;
    if (d.src === 'usda') {
      const r = byId.get(d.usda); if (!r) return [];
      const f = fromUSDARow(r, db.categories);
      const g = d.ml * (d.density ?? 1);
      n = Object.fromEntries(Object.entries(f.nutrients).map(([k, v]) => [k, v == null ? null : Math.round((v * g) / 100 * 10) / 10]));
      n = { ...n, ...(d.add ?? {}) };
    }
    return [{ key: d.key, cat: d.cat, name: d.name, brand: d.brand, source: d.src === 'usda' ? 'usda' : 'label', sourceId: `drink:${d.key}`,
      verification: d.src === 'usda' ? 'verified' : 'label', basisLabel: d.container, basisGrams: null, drinkMl: d.ml, nutrients: full(n), portions: [] }];
  });
  return cache;
}

/** Your own drinks (custom foods with a container size). */
export async function myDrinks() {
  return (await repo.list('foods')).filter((f) => f.drinkMl && !f.deletedAt);
}

export async function saveCustomDrink({ name, brand, ml, nutrients }) {
  return repo.create('foods', { name, brand: brand || null, source: 'custom', sourceId: null, verification: 'user', basisLabel: `1 bottle (${Math.round(ml / 29.5735 * 10) / 10} fl oz)`,
    basisGrams: null, drinkMl: ml, nutrients: full(nutrients), portions: [], saved: true });
}

/** Short summary line for a list row: what matters most for that drink. */
export function drinkSummary(f, units = 'imperial') {
  const n = f.nutrients; const parts = [];
  parts.push(`${Math.round(n.kcal)} kcal`);
  if (n.protein >= 10) parts.push(`${Math.round(n.protein)} g protein`);
  if (n.caffeine) parts.push(`${Math.round(n.caffeine)} mg caffeine`);
  if (n.sodium >= 150 || n.potassium >= 150) parts.push([n.sodium != null && `${Math.round(n.sodium)} mg Na`, n.potassium != null && `${Math.round(n.potassium)} mg K`].filter(Boolean).join(' · '));
  else if (n.sugars != null) parts.push(`${Math.round(n.sugars)} g sugar`);
  return parts.join(' · ');
}
