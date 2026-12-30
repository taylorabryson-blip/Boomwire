import { FoodArt } from '../../components/food-art.js';
/** Add Food: search USDA + brands, recent, saved, saved meals, my foods, barcode, custom. */
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { NavHeader, Search, SegmentedControl, List, ListRow, Card, EmptyState, Button } from '../../components/primitives.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import * as repo from '../../services/storage/repository.js';
import { navigate } from '../../navigation/nav.js';
import { localDateKey } from '../../utils/dates.js';
import { searchUSDA, searchOFF, lookupBarcode, myFoods, recentFoods, loadUSDA } from '../../services/nutrition/food-db.js';
import { logSavedMeal, logFood, activeTargets, removeFoodEntry } from '../../services/nutrition/log.js';
import { lastMeal, copyEntries, suggestions } from '../../services/nutrition/quick-log.js';
import { openQuickLog } from './quick-log-sheet.js';
import { parseDateKey } from '../../utils/dates.js';
import { totals } from '../../engines/nutrition/nutrition.js';
import { MEAL_LABELS } from './nutrition.js';
import { openFoodSheet, SourceBadge } from './food-sheet.js';
import { openScanner } from './scanner.js';

let tab = 'foryou';

export async function mount(root, { params }) {
  const meal = params.get('meal') ?? 'snacks';
  const date = params.get('date') ?? localDateKey();
  if (params.get('tab')) tab = params.get('tab');
  let query = '';
  const results = h('div', { class: 'stack' });
  const done = () => navigate(`#/meal?meal=${meal}&date=${date}`, { replace: true });

  const foodRow = (f) => ListRow({
    iconNode: FoodArt(f), title: f.name, subtitle: h('span', {}, `${f.brand ? `${f.brand} · ` : ''}${String(f.sourceId ?? '').startsWith('home:') && f.portions?.[0] && f.basisGrams
      ? `${f.portions[0][0]} · ${Math.round((f.nutrients.kcal * f.portions[0][1]) / f.basisGrams)} kcal`
      : `${Math.round(f.nutrients.kcal)} kcal / ${f.basisLabel}`} · `, SourceBadge(f.verification)),
    chevron: false, trailing: h('span', { class: 'add-btn' }, icon('plus', 16)),
    onClick: () => openFoodSheet(f, { date, meal, onDone: done }),
  });

  let searchToken = 0;
  async function render() {
    const my = ++searchToken;
    if (tab === 'search') {
      if (!query.trim()) {
        results.replaceChildren(Card({}, EmptyState({ iconName: 'search', title: 'Search foods', body: '12,000+ foods and home-cooked dishes, 450,000+ packaged and store brands from USDA label data, plus Open Food Facts.' })));
        loadUSDA().catch(() => {});
        return;
      }
      results.replaceChildren(h('div', { class: 't-footnote c-2', style: { padding: '8px 4px' } }, 'Searching…'));
      const [usda, drinks, home] = await Promise.all([searchUSDA(query, 30), import('../../services/nutrition/drinks.js').then(async (m) => [...await m.myDrinks(), ...await m.drinkCatalog()]),
        import('../../services/nutrition/home-cooking.js').then((m) => m.searchHome(query)).catch(() => [])]);
      if (my !== searchToken) return;
      // Bottled drinks match by name or brand and come first (one tap = the whole bottle).
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const drinkHits = drinks.filter((d) => words.every((w) => `${d.name} ${d.brand ?? ''}`.toLowerCase().includes(w))).slice(0, 5);
      // Home-cooking names first ("fried potatoes", "greens", "catfish"), then bottles, then USDA.
      const list = [...home, ...drinkHits, ...usda.filter((u) => !home.some((x) => x.usdaName === u.name))];
      // Packaged & store brands (USDA label data) load right after; above the rest when you named a brand.
      const brandBox = h('div', {}, list.length ? null : h('div', { class: 't-footnote c-2', style: { padding: '8px 4px' } }, 'Searching brands…'));
      import('../../services/nutrition/branded-db.js').then((m) => m.searchBranded(query, 20)).then((b) => {
        if (my !== searchToken) return;
        if (!b.length) { if (!list.length) brandBox.replaceChildren(Card({}, EmptyState({ inline: true, title: 'No match', body: 'Try a simpler word, search Open Food Facts below, or create the food.' }))); return; }
        const named = b.some((f) => f.brand && words.some((w) => f.brand.toLowerCase().split(/\W+/).includes(w)));
        brandBox.replaceChildren(h('div', { class: 'section__header t-footnote c-2' }, `Brands · ${b.length >= 20 ? '20+' : b.length} from USDA label data`), List(...b.map(foodRow)));
        if (named || !list.length) results.prepend(brandBox);
      }).catch(() => {});
      results.replaceChildren(
        ...(list.length ? [List(...list.map(foodRow)), brandBox] : [brandBox]),
        h('div', { class: 'btn-row' },
          Button({ label: 'More Brands', iconName: 'search', size: 'small', onClick: () => brandSearch(query) }),
          Button({ label: 'Create Food', iconName: 'plus', size: 'small', onClick: () => navigate(`#/custom-food?meal=${meal}&date=${date}&name=${encodeURIComponent(query)}`) })));
    } else if (tab === 'foryou') {
      const [prev, recents, targets, today] = await Promise.all([lastMeal(meal, date), recentFoods(12), activeTargets(), repo.listByDate('foodLogs', date)]);
      if (my !== searchToken) return;
      const eaten = totals(today);
      const remaining = targets && !targets.missing ? { kcal: targets.kcal - eaten.kcal, protein: targets.protein - eaten.protein } : null;
      const sugg = remaining ? await suggestions({ remaining }) : [];
      const quick = (f, portion) => async () => {
        const rec = await logFood(f, { date, meal, portionLabel: portion.label, portionGrams: portion.grams ?? null, quantity: portion.quantity ?? 1 });
        haptic('success'); toast(`Added ${f.name.split(',')[0]}`, { subtitle: `to ${MEAL_LABELS[meal]}`, actionLabel: 'Undo', onAction: () => removeFoodEntry(rec.id) });
      };
      const oneTap = (title, subtitle, onAdd, food) => ListRow({ iconNode: food ? FoodArt(food) : null, title, subtitle, chevron: false, trailing: h('span', { class: 'add-btn' }, icon('plus', 16)), onClick: onAdd });
      const blocks = [];
      // Make it yourself: drinks by the bottle, and a sandwich you build.
      blocks.push(h('div', { class: 'row', style: { gap: '8px' } },
        Button({ label: 'Drinks', iconName: 'drop', size: 'small', onClick: async () => (await import('./drinks-sheet.js')).openDrinks({ date, meal }) }),
        Button({ label: 'Build a Sandwich', iconName: 'plus', size: 'small', onClick: async () => (await import('./sandwich-sheet.js')).openSandwichBuilder({ date, meal, onDone: done }) })));
      // Home cooking: one-tap dishes for this meal in the way you cook.
      const profile = await repo.getProfile();
      if (my !== searchToken) return;
      const { homePicks } = await import('../../services/nutrition/home-cooking.js');
      const { FOOD_STYLES } = await import('../../data/foods/home-cooking.js');
      const picks = await homePicks(profile.foodStyles, meal, 12);
      if (picks.length) {
        blocks.push(h('div', {}, h('div', { class: 'section__header t-footnote c-2 row', style: { justifyContent: 'space-between' } }, h('span', {}, 'Home cooking · tap to add'), h('button', { class: 'link', type: 'button', onClick: async () => { await repo.updateProfile({ foodStyles: null }); render(); } }, 'Edit')),
          h('div', { class: 'home-cards', 'data-no-swipe': '' }, picks.map((d) => {
            const p = d.food.portions[0];
            const kcal = Math.round(p && d.food.basisGrams ? (d.food.nutrients.kcal * p[1]) / d.food.basisGrams : d.food.nutrients.kcal);
            return h('button', { class: 'home-card', type: 'button', 'aria-label': `Add ${d.name}, ${p ? p[0] : d.food.basisLabel}, ${kcal} calories`, onClick: quick(d.food, p ? { label: p[0], grams: p[1] } : { label: d.food.basisLabel, quantity: 1 }) },
              FoodArt(d.food, { size: 104 }), h('span', { class: 'home-card__plus' }, icon('plus', 14)),
              h('span', { class: 'home-card__name' }, d.name.replace(/ \(.*\)$/, '')), h('span', { class: 'home-card__meta' }, `${p ? p[0].replace(/^1 /, '') : d.food.basisLabel} · ${kcal} kcal`));
          }))));
      } else if (!profile.foodStyles) {
        const pickStyles = new Set();
        const save = h('button', { class: 'link', type: 'button', onClick: async () => { if (!pickStyles.size) return; await repo.updateProfile({ foodStyles: [...pickStyles] }); haptic('success'); render(); } }, 'Done');
        blocks.push(Card({}, h('div', { class: 'stack stack--tight' },
          h('div', { class: 't-headline' }, 'What do you cook at home?'),
          h('p', { class: 't-footnote c-2', style: { margin: 0 } }, 'I’ll put your everyday dishes one tap away.'),
          h('div', { class: 'chips' }, FOOD_STYLES.map((st) => h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onClick: (e) => { const on = !pickStyles.has(st.id); on ? pickStyles.add(st.id) : pickStyles.delete(st.id); e.currentTarget.setAttribute('aria-pressed', String(on)); haptic(); } }, st.label))),
          h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('button', { class: 'link c-2', type: 'button', onClick: async () => { await repo.updateProfile({ foodStyles: [] }); render(); } }, 'Not now'), save))));
      }
      if (prev) {
        const t = totals(prev.entries);
        const when = parseDateKey(prev.date).toLocaleDateString(undefined, { weekday: 'long' });
        blocks.push(List(oneTap(`Same as ${when}’s ${MEAL_LABELS[meal].toLowerCase()}`, `${prev.entries.map((e) => e.name.split(',')[0]).slice(0, 3).join(', ')}${prev.entries.length > 3 ? '…' : ''} · ${Math.round(t.kcal)} kcal`,
          async () => { await copyEntries(prev.entries, { date, meal }); haptic('success'); toast(`Copied ${prev.entries.length} items`, { subtitle: `${Math.round(t.kcal)} kcal` }); done(); })));
      }
      if (sugg.length) blocks.push(h('div', {}, h('div', { class: 'section__header t-footnote c-2' }, remaining.protein > 10 ? `Fill your macros · ${Math.round(remaining.protein)} g protein left` : `${Math.round(remaining.kcal)} kcal left`),
        List(...sugg.slice(0, 2).map((x) => oneTap(x.food.name.split(',').slice(0, 2).join(','), `${x.portion.label} · ${x.kcal} kcal · ${x.protein} g protein`, quick(x.food, x.portion), x.food)))));
      const usual = recents.filter((f) => f.lastPortion).slice(0, 8);
      if (usual.length) blocks.push(h('div', {}, h('div', { class: 'section__header t-footnote c-2' }, 'Your usuals · tap to add'),
        h('div', { class: 'chips chips--scroll' }, usual.map((f) => h('button', { class: 'chip chip--add', type: 'button', onClick: quick(f, f.lastPortion) }, icon('plus', 14), f.name.split(',')[0])))));
      if (!blocks.length) blocks.push(Card({}, EmptyState({ iconName: 'camera', title: 'Snap it or say it', body: 'Take a picture of your plate, or tap the mic and say “two eggs and a banana”. Your usual foods and one-tap repeats appear here as you log.',
        action: h('div', { class: 'btn-row' }, Button({ label: 'Snap a Photo', iconName: 'camera', variant: 'primary', onClick: () => openQuickLog({ meal, date, snap: true }) }), Button({ label: 'Say It', iconName: 'mic', onClick: () => openQuickLog({ meal, date }) })) })));
      results.replaceChildren(...blocks);
    } else if (tab === 'mine') {
      const list = await myFoods();
      results.replaceChildren(
        list.length ? List(...list.map((f) => foodRow(f))) : Card({}, EmptyState({ iconName: 'star', title: 'No saved foods', body: 'Tap the star on any food, or create your own.' })),
        Button({ label: 'Create Custom Food', iconName: 'plus', block: true, onClick: () => navigate(`#/custom-food?meal=${meal}&date=${date}`) }));
    } else if (tab === 'meals') {
      const list = await repo.list('savedMeals');
      results.replaceChildren(list.length ? List(...list.map((m) => {
        const t = totals(m.items.map((i) => ({ ...i, deletedAt: null })));
        return ListRow({ title: m.name, subtitle: `${m.items.length} items · ${Math.round(t.kcal)} kcal · P ${Math.round(t.protein)} g`, chevron: false,
          trailing: h('span', { class: 'add-btn' }, icon('plus', 16)),
          onClick: async () => { await logSavedMeal(m, { date, meal }); haptic('success'); toast(`Logged ${m.name}`, { subtitle: `to ${MEAL_LABELS[meal]}` }); done(); } });
      })) : Card({}, EmptyState({ iconName: 'list', title: 'No saved meals', body: 'Open any meal and tap “Save as Meal” to reuse it.' })));
    }
  }

  async function brandSearch(q) {
    results.replaceChildren(h('div', { class: 't-footnote c-2', style: { padding: '8px 4px' } }, `Searching brands for “${q}”…`));
    try {
      const list = await searchOFF(q);
      results.replaceChildren(
        h('div', { class: 't-footnote c-2', style: { padding: '0 4px' } }, 'Open Food Facts is community-edited. Check values against the label.'),
        list.length ? List(...list.map(foodRow)) : Card({}, EmptyState({ inline: true, title: 'No brand matches' })),
        Button({ label: 'Back to USDA results', size: 'small', onClick: render }));
    } catch (e) {
      results.replaceChildren(Card({}, EmptyState({ inline: true, title: 'Brand search unavailable', body: 'You may be offline. USDA foods still work.' })), Button({ label: 'Back', size: 'small', onClick: render }));
    }
  }

  // Barcode: camera opens straight away (iPhone included); typing is the backup.
  const lookupAndOpen = async (code, onMiss) => {
    toast('Looking up…', { iconName: 'barcode' });
    const f = await lookupBarcode(code).catch(() => null);
    if (f) { openFoodSheet(f, { date, meal, onDone: done }); return; }
    onMiss?.(code);
  };
  const notFound = (code) => {
    const sheet = openSheet({ title: 'Not in the database yet', content: h('div', { class: 'stack' },
      h('p', { class: 't-body c-2', style: { margin: 0 } }, `Barcode ${code} isn’t in Open Food Facts. Add it once from the label and it’ll scan instantly from now on.`),
      Button({ label: 'Add From the Label', variant: 'primary', block: true, onClick: () => { sheet.close(); navigate(`#/custom-food?meal=${meal}${date ? `&date=${date}` : ''}&barcode=${code}`); } }),
      Button({ label: 'Search by Name', block: true, onClick: () => { sheet.close(); search.querySelector('input')?.focus(); } })) });
  };
  function typeBarcode() {
    const input = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'e.g. 012345678905', style: { fontSize: '20px' }, 'aria-label': 'Barcode number' });
    const msg = h('div', { class: 'field-error' });
    const sheet = openSheet({ title: 'Type Barcode', content: h('div', { class: 'stack' },
      h('label', { class: 'field' }, input), msg,
      Button({ label: 'Look Up', variant: 'primary', block: true, onClick: () => { const c = input.value.replace(/\D/g, ''); if (c.length < 8) { msg.textContent = 'Enter the full barcode number.'; return; } sheet.close(); lookupAndOpen(c, notFound); } })) });
    setTimeout(() => input.focus(), 300);
  }
  const barcodeSheet = () => openScanner({ onCode: (c) => lookupAndOpen(c, notFound), onManual: typeBarcode });

  const seg = SegmentedControl({ label: 'Source', value: tab === 'recent' ? 'foryou' : tab, onChange: (v) => { tab = v; render(); },
    options: [{ value: 'foryou', label: 'For You' }, { value: 'search', label: 'Search' }, { value: 'mine', label: 'My Foods' }, { value: 'meals', label: 'Meals' }] });
  const search = Search({ placeholder: 'Search foods, dishes & brands', onInput: (v) => { query = v; if (v.trim() && tab !== 'search') { tab = 'search'; seg.querySelectorAll('.segmented__item')[1]?.click(); } clearTimeout(search._t); search._t = setTimeout(render, 180); } });
  root.append(
    NavHeader({ title: `Add to ${MEAL_LABELS[meal]}`, back: { href: '#/nutrition', label: 'Nutrition' },
      trailing: h('div', { class: 'row', style: { gap: '8px' } },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Scan barcode', onClick: barcodeSheet }, icon('barcode', 20)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Take a picture of your food', onClick: () => openQuickLog({ meal, date, snap: true }) }, icon('camera', 20)),
        h('button', { class: 'icon-btn icon-btn--primary', type: 'button', 'aria-label': 'Say what you ate', onClick: () => openQuickLog({ meal, date }) }, icon('mic', 18))) }),
    search,
    seg,
    results);
  await render();
  if (tab === 'recent') tab = 'foryou';
}
