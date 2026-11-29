/**
 * Drinks: pick a bottle, can or stick (one tap = the whole container), or add
 * your own from its label. Logging a drink adds its nutrition AND its fluid.
 */
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { List, ListRow, Button, EmptyState } from '../../components/primitives.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import * as repo from '../../services/storage/repository.js';
import { drinkCatalog, myDrinks, saveCustomDrink, drinkSummary } from '../../services/nutrition/drinks.js';
import { DRINK_CATEGORIES } from '../../data/foods/drinks.js';
import { openFoodSheet } from './food-sheet.js';
import { FoodArt } from '../../components/food-art.js';
import { mealForNow } from '../../services/nutrition/suggest.js';
import { localDateKey } from '../../utils/dates.js';

let lastCat = null;

export async function openDrinks({ date = localDateKey(), meal = mealForNow() } = {}) {
  const settings = await repo.getSettings();
  const [catalog, mine, logs] = await Promise.all([drinkCatalog(), myDrinks(), repo.list('foodLogs')]);
  // Recently logged drinks first: what you actually drink.
  const recentIds = [...new Set(logs.filter((l) => l.drinkMl && !l.deletedAt).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).map((l) => l.sourceId ?? l.name))].slice(0, 8);
  const all = [...mine, ...catalog];
  const recent = recentIds.map((id) => all.find((f) => (f.sourceId ?? f.name) === id)).filter(Boolean);
  const cats = [...(recent.length ? [['recent', 'Recent']] : []), ...(mine.length ? [['mine', 'Yours']] : []), ...DRINK_CATEGORIES];
  let cat = cats.some(([c]) => c === lastCat) ? lastCat : cats[0][0];
  let q = '';

  const list = h('div', {});
  const chips = h('div', { class: 'chips chips--scroll' });
  const search = h('input', { type: 'search', class: 'search__input', placeholder: 'Search drinks', 'aria-label': 'Search drinks', onInput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } });

  const pick = (f) => { sheet.close(); openFoodSheet(f, { date, meal }); };
  function draw() {
    chips.replaceChildren(...cats.map(([c, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!q && c === cat), onClick: () => { cat = lastCat = c; q = ''; search.value = ''; haptic(); draw(); } }, l)));
    const items = q
      ? all.filter((f) => `${f.name} ${f.brand ?? ''}`.toLowerCase().includes(q))
      : cat === 'recent' ? recent : cat === 'mine' ? mine : catalog.filter((f) => f.cat === cat);
    list.replaceChildren(items.length
      ? List(...items.map((f) => ListRow({ iconNode: FoodArt(f), title: f.name, subtitle: `${f.basisLabel} · ${drinkSummary(f, settings.units)}`, onClick: () => pick(f) })))
      : EmptyState({ inline: true, iconName: 'drop', title: q ? 'No match' : 'Nothing here yet', body: 'Add it from its label and it’s one tap next time.' }));
  }
  const sheet = openSheet({ title: 'Drinks', content: h('div', { class: 'stack' },
    h('label', { class: 'search' }, icon('search', 16), search),
    chips, list,
    Button({ label: 'Add Your Own Drink', iconName: 'plus', block: true, onClick: () => { sheet.close(); openCustomDrink({ date, meal }); } }),
    h('p', { class: 't-caption c-3', style: { margin: 0 } }, 'One tap logs the whole bottle: its calories, sugar, electrolytes and vitamins, and its fluid counts toward your water.')) });
  draw();
}

/** Add a drink from its Nutrition Facts label. Saved for one-tap logging. */
export function openCustomDrink({ date, meal } = {}) {
  let unit = 'oz';
  const num = (label, key, unitLabel, opts = {}) => {
    const input = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', placeholder: opts.placeholder ?? '0', 'aria-label': label, dataset: { key } });
    return h('label', { class: 'field field--row' }, h('span', { class: 'field__label' }, label), h('span', { class: 'row', style: { gap: '6px' } }, input, h('span', { class: 'c-3 t-footnote', style: { minWidth: '28px' } }, unitLabel)));
  };
  const name = h('input', { type: 'text', placeholder: 'Name (e.g. Bang Blue Razz)', maxlength: 80, 'aria-label': 'Drink name' });
  const size = h('input', { type: 'number', inputmode: 'decimal', min: '1', step: 'any', placeholder: '16.9', 'aria-label': 'Bottle size' });
  const unitBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', onClick: () => { unit = unit === 'oz' ? 'ml' : 'oz'; unitBtn.textContent = unit === 'oz' ? 'fl oz' : 'mL'; haptic(); } }, 'fl oz');
  const servings = h('input', { type: 'number', inputmode: 'decimal', min: '0.25', step: 'any', value: '1', 'aria-label': 'Servings per bottle', style: { width: '64px' } });
  const fields = [
    ['Calories', 'kcal', ''], ['Total carbs', 'carbs', 'g'], ['Total sugars', 'sugars', 'g'], ['Protein', 'protein', 'g'], ['Total fat', 'fat', 'g'],
    ['Sodium', 'sodium', 'mg'], ['Potassium', 'potassium', 'mg'], ['Magnesium', 'magnesium', 'mg'], ['Calcium', 'calcium', 'mg'], ['Caffeine', 'caffeine', 'mg'], ['Vitamin C', 'vitC', 'mg'],
  ].map(([l, k, u]) => num(l, k, u));
  const error = h('div', { class: 't-footnote', style: { color: 'var(--c-danger, #ff453a)' } });

  const sheet = openSheet({ title: 'Add Your Own Drink', content: h('div', { class: 'stack' },
    h('label', { class: 'field' }, name),
    h('div', { class: 'field field--row' }, h('span', { class: 'field__label' }, 'Bottle size'), h('span', { class: 'row', style: { gap: '8px' } }, size, unitBtn)),
    h('div', { class: 'field field--row' }, h('span', { class: 'field__label' }, 'Servings per bottle (on the label)'), servings),
    h('div', { class: 't-caption c-3' }, 'Type the numbers exactly as the label shows for one serving. Hercules multiplies them for the whole bottle.'),
    h('div', { class: 'stack stack--tight' }, ...fields),
    error,
    Button({ label: 'Save & Log', variant: 'primary', block: true, onClick: async () => {
      const nm = name.value.trim(); const sz = Number(size.value); const sv = Number(servings.value) || 1;
      if (!nm) { error.textContent = 'Give it a name.'; return; }
      if (!(sz > 0)) { error.textContent = 'Enter the bottle size.'; return; }
      const ml = unit === 'oz' ? sz * 29.5735 : sz;
      if (ml > 5000) { error.textContent = 'That bottle is bigger than 5 liters.'; return; }
      const nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
      for (const f of fields) { const inp = f.querySelector('input'); if (inp.value !== '') nutrients[inp.dataset.key] = Math.round(Number(inp.value) * sv * 10) / 10; }
      const food = await saveCustomDrink({ name: nm, ml: Math.round(ml), nutrients });
      haptic('success'); sheet.close();
      toast('Drink saved', { iconName: 'check', subtitle: 'One tap next time, under Drinks → Yours' });
      openFoodSheet(food, { date: date ?? localDateKey(), meal: meal ?? mealForNow() });
    } })) });
}
