/**
 * Build your own sandwich: pick bread, stack meats, cheese, veggies and
 * spreads (tap to add, +/- for slices). Totals update live from USDA data.
 * Logs as one entry ("Turkey & Swiss on Sourdough"); Save keeps it in My Foods
 * so the same sandwich is one tap next time.
 */
import { h } from '../../components/dom.js';
import { Button, Stepper } from '../../components/primitives.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import * as repo from '../../services/storage/repository.js';
import { loadUSDA, fromUSDARow } from '../../services/nutrition/food-db.js';
import { SANDWICH_PARTS, sandwichName } from '../../data/foods/sandwich.js';
import { NUTRIENT_KEYS } from '../../data/models.js';
import { openFoodSheet } from './food-sheet.js';
import { FoodArt } from '../../components/food-art.js';
import { localDateKey } from '../../utils/dates.js';
import { mealForNow } from '../../services/nutrition/suggest.js';

/** Sum parts → nutrients for one sandwich. Pure. */
export function sumParts(parts, rows) {
  const n = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
  const seen = new Set();
  for (const p of parts) {
    const per100 = rows.get(p.id)?.nutrients; if (!per100) continue;
    const g = p.g * p.count;
    for (const k of NUTRIENT_KEYS) if (per100[k] != null) { n[k] += (per100[k] * g) / 100; seen.add(k); }
  }
  for (const k of NUTRIENT_KEYS) n[k] = seen.has(k) || ['kcal', 'protein', 'carbs', 'fat'].includes(k) ? Math.round(n[k] * 10) / 10 : null;
  return n;
}

export async function openSandwichBuilder({ date = localDateKey(), meal = mealForNow(), onDone } = {}) {
  const db = await loadUSDA();
  const ids = new Set(Object.values(SANDWICH_PARTS).flatMap((g) => g.items.map((i) => i.id)));
  const rows = new Map(db.foods.filter((r) => ids.has(r[0])).map((r) => [r[0], fromUSDARow(r, db.categories)]));
  // Start with a classic so it's never empty: wheat, turkey, cheddar, lettuce, tomato, mayo.
  const chosen = new Map([['bread:wheat', 1], ['protein:turkey', 3], ['cheese:cheddar', 1], ['veggies:lettuce', 2], ['veggies:tomato', 2], ['spreads:mayo', 1]]);
  const find = (group, key) => SANDWICH_PARTS[group].items.find((i) => i.key === key);
  const parts = () => [...chosen.entries()].map(([gk, count]) => { const [group, key] = gk.split(':'); return { ...find(group, key), group, count }; });

  const totals = h('div', { class: 'sandwich__totals' });
  const title = h('div', { class: 't-headline' });
  const art = h('span', {});
  const sections = h('div', { class: 'stack' });
  const food = () => {
    const ps = parts();
    const name = sandwichName(ps);
    const sig = ps.map((p) => `${p.key}${p.count}`).sort().join('-');
    return { name, brand: null, source: 'custom', sourceId: `sandwich:${sig}`.slice(0, 200), verification: 'user', basisLabel: '1 sandwich', basisGrams: null,
      nutrients: sumParts(ps, rows), portions: [], recipe: ps.map((p) => `${p.count} ${p.unit} ${p.name}`).join(', ') };
  };
  const paint = () => {
    const f = food();
    title.textContent = f.name;
    art.replaceChildren(FoodArt(f, { size: 52 }));
    const n = f.nutrients;
    totals.replaceChildren(...[['kcal', 'kcal', Math.round(n.kcal)], ['protein', 'protein', `${Math.round(n.protein)} g`], ['carbs', 'carbs', `${Math.round(n.carbs)} g`], ['fat', 'fat', `${Math.round(n.fat)} g`]]
      .map(([, l, v]) => h('div', { class: 'sandwich__stat' }, h('b', { class: 'num' }, String(v)), h('span', {}, l))));
    sections.replaceChildren(...Object.entries(SANDWICH_PARTS).map(([group, g]) => {
      const chips = h('div', { class: 'chips' }, g.items.map((it) => {
        const id = `${group}:${it.key}`; const on = chosen.has(id);
        return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onClick: () => {
          haptic();
          if (g.pick === 'one') { for (const k of [...chosen.keys()]) if (k.startsWith(`${group}:`)) chosen.delete(k); if (!on) chosen.set(id, 1); }
          else if (on) chosen.delete(id); else chosen.set(id, it.start ?? 1);
          paint();
        } }, it.name);
      }));
      const picked = g.pick === 'many' ? g.items.filter((it) => chosen.has(`${group}:${it.key}`)) : [];
      return h('div', { class: 'stack stack--tight' },
        h('div', { class: 'section__header t-footnote c-2' }, g.label), chips,
        ...picked.map((it) => {
          const id = `${group}:${it.key}`;
          return h('div', { class: 'field field--row' }, h('span', { class: 'field__label' }, it.name),
            Stepper({ value: chosen.get(id), min: 1, max: 12, onChange: (v) => { chosen.set(id, v); paint(); }, format: (v) => `${v} ${it.unit}${v > 1 && /^(slice|strip|chip|leaf|egg|tbsp|tsp|oz|handful)$/.test(it.unit) ? (it.unit === 'leaf' ? '' : 's') : ''}`.replace('leafs', 'leaves').replace(/leaf$/, v > 1 ? 'leaves' : 'leaf') }));
        }));
    }));
  };
  const sheet = openSheet({ title: 'Build a Sandwich', content: h('div', { class: 'stack' },
    h('div', { class: 'row', style: { gap: '12px', alignItems: 'center' } }, art, h('div', { class: 'grow' }, title)),
    totals, sections,
    Button({ label: 'Add Sandwich', variant: 'primary', block: true, onClick: () => { const f = food(); if (!parts().length) return; sheet.close(); openFoodSheet(f, { date, meal, onDone }); } }),
    Button({ label: 'Save to My Foods', block: true, onClick: async () => {
      const f = food(); const { recipe, ...rest } = f;
      await repo.create('foods', { ...rest, saved: true });
      haptic('success'); toast('Sandwich saved', { iconName: 'check', subtitle: 'One tap next time in My Foods' });
    } }),
    h('p', { class: 't-caption c-3', style: { margin: 0 } }, 'Nutrition from USDA for each part, using typical slice and spread sizes.')) });
  paint();
}
