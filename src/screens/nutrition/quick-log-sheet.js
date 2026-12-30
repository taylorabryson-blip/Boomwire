/**
 * Quick Log — say, type or snap what you ate, check the matches, log everything in one tap.
 * Snap: the photo is looked at on the phone (services/vision), never uploaded.
 */
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { Button, SegmentedControl } from '../../components/primitives.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import { listen, canListen, listenErrorText } from '../../services/voice.js';
import { resolveMeal, resolveNames, logResolved, entryKcal, entryNutrient, shortName, mealForNow } from '../../services/nutrition/quick-log.js';
import { matchPortion } from '../../engines/nutrition/meal-parser.js';
import { localDateKey } from '../../utils/dates.js';
import { MEAL_LABELS } from './nutrition.js';

const EXAMPLES = ['2 eggs and toast', 'chicken breast with a cup of rice', 'protein shake and a banana', 'greek yogurt with blueberries'];

export function openQuickLog({ meal = mealForNow(), date = localDateKey(), autoListen = true, snap = false } = {}) {
  let rows = [], rec = null, chosenMeal = meal, photo = null, maybe = [];
  const transcript = h('div', { class: 'ql__transcript' });
  const status = h('div', { class: 'ql__status' });
  const micBtn = h('button', { class: 'ql__mic', type: 'button', 'aria-label': 'Speak' }, icon('mic', 30));
  // Snap: <input capture> opens the camera straight away on iPhone (and offers the library).
  const fileIn = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onChange: () => { const f = fileIn.files?.[0]; fileIn.value = ''; if (f) snapRun(f); } });
  const camBtn = h('button', { class: 'ql__mic ql__cam', type: 'button', 'aria-label': 'Take a picture of your food', onClick: () => { stop(); haptic(); fileIn.click(); } }, icon('camera', 30));
  const shot = h('div', { class: 'ql__photo', hidden: true });
  const maybeEl = h('div', { class: 'ql__maybe' });
  const input = h('input', { class: 'ql__input', type: 'text', placeholder: 'Or type: 2 eggs and a banana', enterkeyhint: 'done', autocomplete: 'off',
    onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); run(input.value); input.blur(); } } });
  const list = h('div', { class: 'ql__list' });
  const footer = h('div', { class: 'ql__footer' });

  const stop = () => { rec?.stop(); rec = null; micBtn.classList.remove('is-listening'); };
  function startListening() {
    if (rec) { stop(); return; }
    haptic();
    rec = listen({
      onPartial: (t) => { transcript.textContent = t; status.textContent = 'Listening…'; },
      onFinal: (t) => { stop(); run(t); },
      onError: (code) => { stop(); const m = listenErrorText(code); status.textContent = m ? `${m.title}. ${m.subtitle}` : 'Didn’t catch that. Tap the mic and try again, or type it.'; },
      onEnd: () => { if (rec) { stop(); if (!transcript.textContent) status.textContent = 'Didn’t hear anything. Tap the mic and talk.'; } },
    });
    if (!rec) { status.textContent = 'Tap the field and use your keyboard’s 🎤 key.'; input.focus(); return; }
    micBtn.classList.add('is-listening'); status.textContent = 'Listening…'; transcript.textContent = '';
  }
  micBtn.addEventListener('click', startListening);

  async function run(text) {
    text = String(text ?? '').trim();
    if (!text) return;
    transcript.textContent = `“${text}”`; status.textContent = 'Finding foods…';
    const found = await resolveMeal(text);
    rows = found.map((r) => ({ ...r, mult: 1 }));
    status.textContent = rows.length ? '' : 'Couldn’t find foods in that. Try “2 eggs and a banana”.';
    paint();
  }

  async function snapRun(file) {
    const { detectFoods, visionReady } = await import('../../services/vision/food-vision.js');
    const url = URL.createObjectURL(file);
    if (photo) URL.revokeObjectURL(photo);
    photo = url; rows = []; maybe = []; paint();
    const img = h('img', { src: url, alt: 'Your meal' });
    const scan = h('div', { class: 'ql__scan' });
    shot.replaceChildren(img, scan, h('button', { class: 'ql__retake', type: 'button', onClick: () => { haptic(); fileIn.click(); } }, icon('camera', 14), 'Retake'));
    shot.hidden = false;
    wrap.classList.add('has-photo');
    transcript.textContent = '';
    const first = !(await visionReady());
    status.textContent = first ? 'Getting food vision ready (one-time 68 MB download)…' : 'Looking at your plate…';
    try {
      const res = await detectFoods(file, {
        onProgress: (p) => { status.textContent = `Getting food vision ready · ${Math.round(p * 100)}% (one time)`; },
        onStep: (d, t) => { status.textContent = `Looking at your plate… ${Math.round((d / t) * 100)}%`; },
      });
      scan.remove();
      if (res.notFood) { status.textContent = 'I don’t see food in this one. Try closer, from above, with good light.'; paint(); return; }
      status.textContent = 'Finding nutrition…';
      const found = await resolveNames(res.items.map((it) => ({ name: it.label.q || it.label.n, home: it.label.h })));
      rows = found.map((r, i) => ({ ...r, mult: 1, seen: res.items[i] }));
      // Outline each food where it was found (skipped when it fills the whole photo).
      rows.forEach((r, i) => { const b = res.items[i]?.box; if (b && r.food && !(b.w > 0.95 && b.h > 0.95)) shot.append(h('div', { class: 'ql__box', style: { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` } }, h('span', {}, shortName(r.food.name).replace(/\s*\(.*$/, '')))); });
      maybe = res.maybe;
      status.textContent = rows.some((r) => r.food) ? 'Check portions, then log. Tap a name if it guessed wrong.' : 'Couldn’t match that. Try again or type it.';
      haptic('success');
    } catch (err) {
      scan.remove();
      status.textContent = navigator.onLine === false && first ? 'Connect to the internet once to set up food vision, then it works offline.' : 'Couldn’t read that photo. Try again, or type what you ate.';
      console.warn('[vision]', err);
    }
    paint();
  }

  async function useLabel(i, label) {
    const [r] = await resolveNames([{ name: label.q || label.n, home: label.h }]);
    if (!r?.food) { toast('No nutrition for that one'); return; }
    if (i == null) rows.push({ ...r, mult: 1 }); else rows[i] = { ...r, mult: rows[i].mult, seen: rows[i].seen };
    haptic(); paint();
  }

  function swap(i) {
    const r = rows[i];
    const opts = [r.food, ...r.alternatives].filter(Boolean);
    const seenAlts = r.seen?.alts ?? [];
    const looks = seenAlts.length ? [h('div', { class: 't-footnote c-2', style: { padding: '0 4px 6px' } }, 'Or it might be'), h('div', { class: 'chips', style: { padding: '0 4px 8px' } }, seenAlts.map((l) => h('button', { class: 'chip', type: 'button', onClick: () => { close(); useLabel(i, l); } }, shortName(l.n))))] : [];
    const { close } = openSheet({ title: 'Choose food', content: h('div', {}, ...looks, h('div', { class: 'list' }, opts.map((f) => h('button', { class: 'list-row', type: 'button', onClick: () => {
      const portions = f.portions ?? [];
      rows[i] = { ...r, food: f, portion: f.basisGrams ? matchPortion(r.item, portions) : { grams: null, label: f.basisLabel, servings: r.item.qty }, mult: r.mult };
      close(); paint();
    } }, h('div', { class: 'list-row__main' }, h('div', { class: 'list-row__title' }, shortName(f.name)), h('div', { class: 'list-row__subtitle' }, f.name)),
      f === r.food ? icon('check', 18) : null)))) });
  }

  function paint() {
    list.replaceChildren(...rows.map((r, i) => r.food
      ? h('div', { class: 'ql__row' },
        h('button', { class: 'ql__name', type: 'button', onClick: () => swap(i) },
          h('span', { class: 'ql__food' }, shortName(r.food.name), icon('chevronRight', 12)),
          h('span', { class: 'ql__portion' }, `${r.mult !== 1 ? `${r.mult} × ` : ''}${r.portion.label}${r.portion.estimated ? ' · est.' : ''}`)),
        h('span', { class: 'ql__kcal num' }, `${Math.round(entryKcal(r, r.mult))}`),
        h('div', { class: 'ql__step' },
          h('button', { type: 'button', 'aria-label': 'Less', onClick: () => { r.mult = Math.max(0.25, r.mult - (r.mult > 1 ? 0.5 : 0.25)); haptic(); paint(); } }, '−'),
          h('button', { type: 'button', 'aria-label': 'More', onClick: () => { r.mult = r.mult < 1 ? r.mult + 0.25 : r.mult + 0.5; haptic(); paint(); } }, '+')),
        h('button', { class: 'ql__remove', type: 'button', 'aria-label': 'Remove', onClick: () => { rows.splice(i, 1); paint(); } }, icon('close', 14)))
      : h('div', { class: 'ql__row ql__row--miss' }, h('span', {}, `No match for “${r.item.food}”`), h('button', { class: 'ql__remove', type: 'button', 'aria-label': 'Remove', onClick: () => { rows.splice(i, 1); paint(); } }, icon('close', 14)))));
    maybeEl.replaceChildren(...(maybe.length ? [h('span', { class: 't-footnote c-2' }, 'Also on the plate?'), ...maybe.map((m, k) => h('button', { class: 'chip chip--add', type: 'button', onClick: () => { maybe.splice(k, 1); useLabel(null, m.label); } }, icon('plus', 14), shortName(m.label.n)))] : []));
    const ok = rows.filter((r) => r.food);
    wrap.classList.toggle('has-rows', rows.length > 0);
    const kcal = ok.reduce((s, r) => s + entryKcal(r, r.mult), 0);
    const protein = ok.reduce((s, r) => s + entryNutrient(r, 'protein', r.mult), 0);
    footer.replaceChildren(...(ok.length ? [
      SegmentedControl({ label: 'Meal', value: chosenMeal, options: Object.entries(MEAL_LABELS).map(([value, label]) => ({ value, label })), onChange: (v) => { chosenMeal = v; } }),
      Button({ label: `Log ${ok.length} item${ok.length > 1 ? 's' : ''} · ${Math.round(kcal)} kcal · ${Math.round(protein)} g protein`, variant: 'primary', block: true, onClick: async () => {
        await logResolved(ok, { date, meal: chosenMeal });
        haptic('success'); sheet.close();
        toast(`Logged to ${MEAL_LABELS[chosenMeal]}`, { iconName: 'check', subtitle: `${Math.round(kcal)} kcal · ${Math.round(protein)} g protein` });
      } })] : [
      photo ? null : h('div', { class: 'chips', style: { justifyContent: 'center' } }, EXAMPLES.map((t) => h('button', { class: 'chip', type: 'button', onClick: () => run(t) }, t))),
      Button({ label: 'Search, Scan or Recent', iconName: 'search', block: true, onClick: () => { sheet.close(); location.hash = `#/add-food?meal=${chosenMeal}&date=${date}`; } })]).filter(Boolean));
  }

  const wrap = h('div', { class: 'ql' }, fileIn, shot,
    h('div', { class: 'ql__hero' }, h('div', { class: 'ql__btns' }, h('div', { class: 'ql__btn' }, micBtn, h('span', {}, 'Say it')), h('div', { class: 'ql__btn' }, camBtn, h('span', {}, 'Snap it'))), transcript, status),
    input, list, maybeEl, footer);
  paint();
  const sheet = openSheet({ title: 'What did you eat?', content: wrap, onClose: () => { stop(); if (photo) setTimeout(() => URL.revokeObjectURL(photo), 1000); } });
  // Start right away, inside the tap: iPhone only allows the mic / camera from a tap.
  if (snap) fileIn.click();
  else if (autoListen && canListen()) startListening();
  // Get the photo model downloading in the background once it's been used before or on Wi-Fi.
  if (snap) import('../../services/vision/food-vision.js').then((m) => m.warmUp()).catch(() => {});
  return sheet;
}
