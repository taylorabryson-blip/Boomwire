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
import { searchOFF } from '../../services/nutrition/food-db.js';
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
  const flavorFoods = catalog.flatMap((d) => d.flavors ?? []);
  const all = [...mine, ...catalog, ...flavorFoods];
  const recent = recentIds.map((id) => all.find((f) => (f.sourceId ?? f.name) === id)).filter(Boolean);
  const cats = [...(recent.length ? [['recent', 'Recent']] : []), ...(mine.length ? [['mine', 'Yours']] : []), ...DRINK_CATEGORIES];
  let cat = cats.some(([c]) => c === lastCat) ? lastCat : cats[0][0];
  let q = '';

  const list = h('div', {});
  const chips = h('div', { class: 'chips chips--scroll' });
  const search = h('input', { type: 'search', class: 'search__input', placeholder: 'Search any drink or flavor', 'aria-label': 'Search drinks', onInput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); } });

  const pick = (f) => { if (f.flavors?.length) { openFlavors(f); return; } sheet.close(); openFoodSheet(f, { date, meal }); };
  // Flavors: Apple-style second step, each flavor with its own numbers.
  const openFlavors = (line) => {
    const fs = openSheet({ title: line.name, content: h('div', { class: 'stack' },
      h('p', { class: 't-footnote c-2', style: { margin: 0 } }, `${line.basisLabel} · pick your flavor`),
      List(...line.flavors.map((f) => ListRow({ iconNode: FoodArt(f), title: f.flavor, subtitle: drinkSummary(f, settings.units), onClick: () => { fs.close(); sheet.close(); openFoodSheet(f, { date, meal }); } })))) });
  };
  // Anything not built in: live brand search (Open Food Facts) right under the matches.
  const online = h('div', {});
  let offTimer = null, offSeq = 0;
  const searchBrands = (query) => {
    clearTimeout(offTimer); online.replaceChildren();
    if (query.length < 3) return;
    offTimer = setTimeout(async () => {
      const seq = ++offSeq;
      online.replaceChildren(h('p', { class: 't-footnote c-3', style: { margin: '4px 0' } }, 'Searching every brand…'));
      const res = await searchOFF(query).catch(() => null);
      if (seq !== offSeq) return;
      const drinksOnly = (res ?? []).filter((f) => f.drinkMl || /drink|soda|tea|lemonade|juice|water|energy|coffee|shake|milk|smoothie|cola|sport|electrolyte/i.test(`${f.name}`)).slice(0, 12);
      online.replaceChildren(...(res == null ? [h('p', { class: 't-footnote c-3', style: { margin: '4px 0' } }, 'Brand search is offline right now. Try again in a moment.')]
        : drinksOnly.length ? [h('div', { class: 'section__header' }, 'All brands'), List(...drinksOnly.map((f) => ListRow({ iconNode: FoodArt(f), title: f.name, subtitle: [f.brand, f.portions[0]?.[0]].filter(Boolean).join(' · '), onClick: () => { sheet.close(); openFoodSheet(f, { date, meal }); } })))] : []));
    }, 350);
  };
  function draw() {
    chips.replaceChildren(...cats.map(([c, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!q && c === cat), onClick: () => { cat = lastCat = c; q = ''; search.value = ''; haptic(); draw(); } }, l)));
    const words = q.split(/\s+/).filter(Boolean);
    const hit = (f) => words.every((w) => `${f.name} ${f.brand ?? ''} ${f.flavor ?? ''}`.toLowerCase().includes(w));
    const items = q
      ? [...mine.filter(hit), ...catalog.filter((d) => hit(d) && !d.flavors), ...catalog.filter((d) => d.flavors && hit(d) && !d.flavors.some(hit)), ...flavorFoods.filter(hit)]
      : cat === 'recent' ? recent : cat === 'mine' ? mine : catalog.filter((f) => f.cat === cat);
    const sub = (f) => f.flavors?.length ? `${f.flavors.length} flavors · ${f.basisLabel} · ${drinkSummary(f, settings.units)}` : `${f.basisLabel} · ${drinkSummary(f, settings.units)}`;
    list.replaceChildren(items.length
      ? List(...items.map((f) => ListRow({ iconNode: FoodArt(f), title: f.name, subtitle: sub(f), chevron: !!f.flavors?.length, onClick: () => pick(f) })))
      : q ? h('div', {}) : EmptyState({ inline: true, iconName: 'drop', title: 'Nothing here yet', body: 'Add it from its label and it’s one tap next time.' }));
    searchBrands(q);
  }
  const sheet = openSheet({ title: 'Drinks', content: h('div', { class: 'stack' },
    h('label', { class: 'search' }, icon('search', 16), search),
    chips, list, online,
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
