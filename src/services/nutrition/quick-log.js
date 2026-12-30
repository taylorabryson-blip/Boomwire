/**
 * Say-it-and-log: turns "two eggs and a cup of oatmeal" into ready-to-log entries.
 * Resolution order per item: your own history (so "my protein shake" finds your shake),
 * then your saved/custom foods, then USDA. Portions come from USDA household measures.
 */
import * as repo from '../storage/repository.js';
import { parseMeal, matchPortion } from '../../engines/nutrition/meal-parser.js';
import { searchUSDA, recentFoods, loadUSDA, fromUSDARow } from './food-db.js';
import { logFood } from './log.js';

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const singular = (w) => w.replace(/(ies)$/, 'y').replace(/(oes|ches|shes|sses)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, '$1');
const words = (s) => norm(s).split(' ').filter((w) => w.length > 1).map(singular);

/** Short display name: "Egg, whole, raw, fresh" → "Egg, whole". */
export function shortName(name) {
  const parts = String(name).split(',').map((x) => x.trim());
  return parts.length > 2 ? parts.slice(0, 2).join(', ') : String(name);
}

async function usdaPortions(food) {
  if (food.source !== 'usda' || !food.sourceId) return food.portions ?? [];
  const d = await loadUSDA();
  const row = d.foods.find((r) => String(r[0]) === String(food.sourceId));
  return row ? fromUSDARow(row, d.categories).portions : (food.portions ?? []);
}

function historyMatch(item, recents, custom) {
  const want = words(item.food);
  if (!want.length) return null;
  const score = (f) => { const have = new Set(words(f.name + ' ' + (f.brand ?? ''))); return want.filter((w) => have.has(w)).length / want.length; };
  const pool = [...custom.map((f) => ({ f, s: score(f) + 0.05 })), ...recents.map((f) => ({ f, s: score(f) + Math.min(0.1, (f.timesLogged ?? 1) * 0.02) }))];
  const best = pool.sort((a, b) => b.s - a.s)[0];
  return best && best.s >= 1 ? best.f : null;
}

/** Built-in foods people name directly (drinks + flavors, snacks, fast food, combos, PB&J). */
let builtins = null;
async function builtinFoods() {
  if (builtins) return builtins;
  const [{ allDrinkFoods }, { suggestionCatalog }] = await Promise.all([import('./drinks.js'), import('./suggest.js')]);
  const { homeDishes } = await import('./home-cooking.js');
  const [drinks, sugg, home] = await Promise.all([allDrinkFoods(), suggestionCatalog(), homeDishes().catch(() => [])]);
  builtins = [
    // Home dishes match on every name people use for them ("greens", "fried potatoes").
    ...home.flatMap((d) => [d.name, ...(d.say ?? [])].map((alias) => ({ f: d.food, alias: `${d.name} ${alias}`, portion: d.food.portions[0] ? { grams: d.food.portions[0][1], label: d.food.portions[0][0] } : null }))),
    ...drinks.map((f) => ({ f, portion: null })), ...sugg.map((x) => ({ f: x.food, portion: x.grams ? { grams: x.grams, label: x.label } : null }))];
  return builtins;
}
const STOP = new Set(['and', 'with', 'of', 'the', 'some', 'my', 'plate', 'side']);
function builtinMatch(item, list) {
  const want = words(item.food).filter((w) => !STOP.has(w));
  if (!want.length) return null;
  let best = null;
  for (const x of list) {
    const have = new Set(words(x.alias ?? `${x.f.name} ${x.f.brand ?? ''} ${x.f.flavor ?? ''}`));
    const hit = want.filter((w) => have.has(w)).length;
    if (hit < want.length) continue; // every word you said must be in the name
    // Exactly what they said ("greens" = the greens alias) beats a longer name that happens to contain it.
    const said = x.alias ? words(x.alias.slice(x.f.name.length)).filter((w) => !STOP.has(w)) : null;
    const exact = said && said.length === want.length && want.every((w) => said.includes(w)) ? 10 : 0;
    const s = exact + hit - have.size * 0.05 - (x.f.flavors ? 0.5 : 0); // tighter names win
    if (!best || s > best.s) best = { ...x, s };
  }
  return best;
}
/** Does the USDA hit actually contain every word they said? */
const usdaCovers = (item, f) => { if (!f) return false; const have = new Set(words(`${f.name}`)); return words(item.food).every((w) => have.has(w)); };

/**
 * Resolve text → [{ item, food, alternatives, portion: {grams,label,estimated} }].
 * Order per item: your history & foods → built-in foods (drinks by flavor,
 * snacks, fast food) → USDA → every brand (Open Food Facts) when USDA doesn't
 * really match ("doritos", "calypso", "chick-fil-a sandwich").
 * When online, a free AI first cleans up messy speech into separate items.
 */
export async function resolveMeal(text) {
  let items = null;
  try { const { parseFoodsAI } = await import('../brain.js'); items = await parseFoodsAI(text); } catch { items = null; }
  // Dishes with "and" in the name stay one item ("potatoes and onions", "red beans and rice").
  const { HOME_DISHES } = await import('../../data/foods/home-cooking.js');
  let t2 = String(text).toLowerCase();
  for (const d of HOME_DISHES) for (const a of [d.name.toLowerCase().replace('&', 'and'), ...(d.say ?? [])]) if (/ and /.test(a) && t2.includes(a)) t2 = t2.split(a).join(a.replace(/ and /g, ' n '));
  if (!items?.length) items = parseMeal(t2);
  return resolveItems(items);
}

/** Names the camera found → the same rows voice logging uses (no AI call). */
export async function resolveNames(names) {
  const items = names.map((x) => {
    const n = typeof x === 'string' ? x : x.name;
    const t = String(n).toLowerCase().replace(/&/g, 'n').replace(/ and /g, ' n ').replace(/[()/]/g, ' ').replace(/\s+/g, ' ').trim();
    const [first] = parseMeal(t);
    return { ...(first ?? {}), food: first?.food ?? t, qty: 1, explicit: false, home: typeof x === 'object' ? x.home : undefined };
  });
  return resolveItems(items);
}

export async function resolveItems(items) {
  if (!items?.length) return [];
  const [recents, custom, built] = await Promise.all([recentFoods(80), repo.list('foods'), builtinFoods().catch(() => [])]);
  return Promise.all(items.map(async (item) => {
    const hist = historyMatch(item, recents, custom.filter((f) => !f.deletedAt));
    const bi = item.home ? built.find((x) => x.f.sourceId === `home:${item.home}`) ?? builtinMatch(item, built) : hist ? null : builtinMatch(item, built);
    const usda = await searchUSDA(item.food, 6);
    let food = hist ?? bi?.f ?? null;
    let brandAlts = [];
    if (!food && !usdaCovers(item, usda[0])) {
      const q = `${item.brand ? `${item.brand} ` : ''}${item.food}`;
      const branded = await import('./branded-db.js').then((m) => m.searchBranded(q, 4)).catch(() => []);
      brandAlts = branded;
      if (!branded.length && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        const { searchOFF } = await import('./food-db.js');
        brandAlts = (await searchOFF(q).catch(() => [])).slice(0, 4);
      }
      food = brandAlts[0] ?? null;
    }
    food = food ?? usda[0] ?? null;
    if (!food) return { item, food: null, alternatives: [], portion: null };
    const portions = await usdaPortions(food);
    let portion;
    if (hist?.lastPortion && !item.explicit && !item.unit && !item.size) {
      portion = { grams: (hist.lastPortion.grams ?? 100) * item.qty * (hist.lastPortion.quantity ?? 1), label: `your usual · ${hist.lastPortion.label}`, estimated: false };
    } else if (food.basisGrams == null) {
      portion = { grams: null, label: `${item.qty} × ${food.basisLabel}`, servings: item.qty, estimated: false };
    } else if (bi?.portion && !item.unit && !item.size) {
      portion = { grams: bi.portion.grams * item.qty, label: `${item.qty > 1 ? `${item.qty} × ` : ''}${bi.portion.label}`, estimated: false };
    } else if (food.source === 'off' && (!item.unit || ['bag', 'bottle', 'can'].includes(item.unit)) && food.portions?.length) {
      const [l, g] = food.portions.find(([x]) => /bottle|package|can/.test(x)) ?? food.portions[0];
      portion = { grams: g * item.qty, label: `${item.qty > 1 ? `${item.qty} × ` : ''}${l}`, estimated: false };
    } else {
      portion = matchPortion(item, portions, { liquid: /milk|juice|water|coffee|tea|soda|shake|smoothie|beer|wine|lemonade|drink/.test(item.food) });
    }
    const alternatives = [...brandAlts, ...usda].filter((f) => f !== food && f.sourceId !== food.sourceId).slice(0, 4);
    return { item, food: { ...food, portions: food.portions?.length ? food.portions : portions }, alternatives, portion };
  }));
}

export const entryKcal = (r, mult = 1) => {
  if (!r.food || !r.portion) return 0;
  const servings = r.portion.grams != null && r.food.basisGrams ? (r.portion.grams * mult) / r.food.basisGrams : (r.portion.servings ?? 1) * mult;
  return (r.food.nutrients.kcal ?? 0) * servings;
};
export const entryNutrient = (r, key, mult = 1) => {
  if (!r.food || !r.portion) return 0;
  const servings = r.portion.grams != null && r.food.basisGrams ? (r.portion.grams * mult) / r.food.basisGrams : (r.portion.servings ?? 1) * mult;
  return (r.food.nutrients[key] ?? 0) * servings;
};

export async function logResolved(rows, { date, meal }) {
  for (const r of rows) {
    if (!r.food || !r.portion) continue;
    const mult = r.mult ?? 1;
    if (r.portion.grams != null) await logFood(r.food, { date, meal, portionLabel: mult === 1 ? r.portion.label : `${mult} × ${r.portion.label}`, portionGrams: Math.round(r.portion.grams * mult * 10) / 10, quantity: 1 });
    else await logFood(r.food, { date, meal, portionLabel: r.portion.label, portionGrams: null, quantity: (r.portion.servings ?? 1) * mult });
  }
}

/** Meal slot by clock time. */
export function mealForNow(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 10 * 60 + 30 ? 'breakfast' : m < 15 * 60 ? 'lunch' : m < 21 * 60 ? 'dinner' : 'snacks';
}

/** Yesterday's (or last logged day's) entries for a meal — for one-tap "same as yesterday". */
export async function lastMeal(meal, beforeDate) {
  const logs = (await repo.list('foodLogs')).filter((e) => e.meal === meal && e.date < beforeDate && !e.deletedAt);
  if (!logs.length) return null;
  const date = logs.map((e) => e.date).sort().pop();
  return { date, entries: logs.filter((e) => e.date === date) };
}

export async function copyEntries(entries, { date, meal }) {
  for (const e of entries) {
    const { id, createdAt, updatedAt, deletedAt, rev, ...rest } = e; void id; void createdAt; void updatedAt; void deletedAt; void rev;
    await repo.create('foodLogs', { ...rest, date, meal, time: new Date().toTimeString().slice(0, 5) });
  }
}

/**
 * N12 — "Fill my macros": foods you already eat, ranked by protein per kcal, sized to cover
 * part of what's left without blowing the calorie budget. Returns up to 4 suggestions.
 */
export async function suggestions({ remaining }) {
  if (!remaining || remaining.kcal <= 50) return [];
  const recents = await recentFoods(60);
  const STAPLES = ['Chicken, broilers or fryers, breast, meat only, cooked, roasted', 'Yogurt, Greek, plain, nonfat', 'Egg, whole, cooked, hard-boiled', 'Fish, tuna, light, canned in water, drained solids', 'Cheese, cottage, lowfat, 2% milkfat', 'Bananas, raw', 'Oats'];
  const d = await loadUSDA();
  const staples = STAPLES.map((n) => d.foods.find((r) => r[1].startsWith(n))).filter(Boolean).map((r) => fromUSDARow(r, d.categories));
  const pool = [...recents, ...staples.filter((s) => !recents.some((r) => r.sourceId === s.sourceId))];
  const needProtein = remaining.protein > 10;
  const ranked = pool.filter((f) => f.basisGrams && f.nutrients.kcal > 0)
    .map((f) => ({ f, density: (f.nutrients.protein ?? 0) / f.nutrients.kcal }))
    .sort((a, b) => (needProtein ? b.density - a.density : (b.f.timesLogged ?? 0) - (a.f.timesLogged ?? 0)));
  const out = [];
  for (const { f } of ranked) {
    const portions = f.portions?.length ? f.portions : await usdaPortions(f);
    const typical = portions.find(([l]) => /medium|large|serving|cup|breast|each|piece/i.test(l)) ?? portions[0];
    let grams = f.lastPortion?.grams ?? (typical ? typical[1] : 100);
    const kcalPer = (f.nutrients.kcal * grams) / f.basisGrams;
    if (kcalPer > remaining.kcal) grams = Math.max(30, Math.floor((remaining.kcal * 0.9 * f.basisGrams) / f.nutrients.kcal / 10) * 10);
    const k = (f.nutrients.kcal * grams) / f.basisGrams;
    if (k < 40) continue;
    out.push({ food: { ...f, portions }, portion: { grams, label: f.lastPortion?.label && grams === f.lastPortion.grams ? f.lastPortion.label : (typical && grams === typical[1] ? typical[0] : `${grams} g`) }, kcal: Math.round(k), protein: Math.round(((f.nutrients.protein ?? 0) * grams) / f.basisGrams) });
    if (out.length >= 4) break;
  }
  return out;
}
