/**
 * "How's the bulk going?" — weight trend vs the goal's healthy pace, with a
 * one-tap weigh-in. Used full-size on Progress › Body and compact on Home.
 */
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { Card, Button } from '../../components/primitives.js';
import { WeightChart } from '../../components/weight-chart.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import * as repo from '../../services/storage/repository.js';
import { navigate } from '../../navigation/nav.js';
import { weightProgress, STATUS_TEXT } from '../../engines/body/weight-trend.js';
import { goalLabel } from '../../data/goals.js';
import { localDateKey } from '../../utils/dates.js';
import { kgToLb, lbToKg } from '../../utils/units.js';

const convFor = (u) => (u === 'metric' ? (kg) => kg : kgToLb);
const unitFor = (u) => (u === 'metric' ? 'kg' : 'lb');
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const signed = (v) => { const r = Math.round(v * 10) / 10; return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${f1(Math.abs(r))}`; };

const paceText = (lo, hi) => {
  if (Math.abs(lo + hi) < 1e-6) return `±${f1(hi)}`;
  const a = Math.min(Math.abs(lo), Math.abs(hi)), b = Math.max(Math.abs(lo), Math.abs(hi));
  const sign = hi <= 0 ? '−' : lo >= 0 ? '+' : '';
  return `${sign}${f1(a)}–${f1(b)}`;
};

/** Plain-English read on the trend, in the goal's own words. */
export function weightAdvice(wp, goal, u) {
  const c = convFor(u), un = unitFor(u);
  const lo = c(Math.abs(wp.pace.loKg)), hi = c(Math.abs(wp.pace.hiKg));
  const range = `${f1(Math.min(lo, hi))}–${f1(Math.max(lo, hi))} ${un}`;
  const name = goalLabel(goal).toLowerCase();
  const rate = wp.rateKg == null ? null : `${signed(c(wp.rateKg))} ${un}/wk`;
  const kcal = wp.calorieNudge ? `${wp.calorieNudge > 0 ? 'Add' : 'Cut'} about ${Math.abs(wp.calorieNudge)} kcal a day.` : '';
  switch (wp.status) {
    case 'early': return `Weigh in a few mornings this week and I’ll show your pace. Goal: ${wp.pace.kind === 'gain' ? 'gain' : wp.pace.kind === 'lose' ? 'lose' : 'hold within'} ${range} a week.`;
    case 'on_track': return wp.pace.kind === 'hold' ? `Holding steady (${rate}). Right where you want it.` : `${rate} — right in the ${name} zone (${range}/wk). Keep doing what you’re doing.`;
    case 'too_slow': return wp.pace.kind === 'gain' ? `${rate} — slower than a ${name} should go (${range}/wk). ${kcal}` : `${rate} — slower than a ${name} (${range}/wk). ${kcal}`;
    case 'too_fast': return wp.pace.kind === 'gain' ? `${rate} — faster than ${range}/wk, so more of it is fat. ${kcal}` : `${rate} — faster than ${range}/wk; you’ll lose muscle too. ${kcal}`;
    case 'wrong_way': return `${rate} — going the wrong way for a ${name}. ${kcal}`;
    case 'gaining': case 'losing': return `${rate} — drifting. ${kcal}`;
    default: return '';
  }
}

export async function loadWeight() {
  const [settings, profile, metrics] = await Promise.all([repo.getSettings(), repo.getProfile(), repo.list('bodyMetrics')]);
  const today = localDateKey();
  return { settings, profile, metrics, today, wp: weightProgress(metrics, profile.goal, today) };
}

function StatusPill(wp) {
  const s = STATUS_TEXT[wp.status];
  return h('span', { class: 'status-pill', style: { '--pill': s.color } }, h('span', { class: 'status-pill__dot' }), s.label);
}

/** Full card for Progress › Body. */
export function WeightProgressCard({ settings, profile, metrics, today, wp }) {
  const u = settings.units, c = convFor(u), un = unitFor(u);
  const weigh = () => openWeighIn({ metrics, units: u });
  if (!wp) {
    return Card({ label: `Weight · ${goalLabel(profile.goal)}`, iconName: 'ruler' },
      h('div', { class: 't-subhead c-2', style: { margin: '4px 0 12px' } }, 'Weigh in to see how your body’s moving toward your goal: your trend, your pace, and where you’ll be in a month.'),
      Button({ label: 'Weigh In', iconName: 'plus', variant: 'primary', block: true, onClick: weigh }));
  }
  const tile = (value, label) => h('div', { class: 'wt-tile' }, h('div', { class: 'wt-tile__value num' }, value), h('div', { class: 'wt-tile__label' }, label));
  const lo = c(wp.pace.loKg), hi = c(wp.pace.hiKg);
  return Card({ label: `Weight · ${goalLabel(profile.goal)}`, iconName: 'ruler', badge: StatusPill(wp) },
    h('div', { class: 'row row--between', style: { alignItems: 'baseline', marginTop: '2px' } },
      h('div', { class: 'stat__value num' }, f1(c(wp.trend)), h('span', { class: 'stat__unit' }, `${un} trend`)),
      h('div', { class: 't-footnote c-2 num' }, wp.weighedToday ? `Today ${f1(c(wp.latest))}` : `Last ${f1(c(wp.latest))}`)),
    h('div', { class: 'wt-chart' }, WeightChart({ wp, today, conv: c, unit: un, height: 96 })),
    h('div', { class: 'wt-tiles' },
      tile(wp.rateKg == null ? '—' : signed(c(wp.rateKg)), `${un} / week`),
      tile(paceText(lo, hi), `goal ${un}/wk`),
      tile(f1(c(wp.projectKg(4))), 'in 4 weeks')),
    h('div', { class: 't-footnote c-2 wt-advice' }, weightAdvice(wp, profile.goal, u)),
    h('div', { class: 'btn-row' },
      Button({ label: wp.weighedToday ? 'Update Today' : 'Weigh In', iconName: 'plus', variant: 'primary', size: 'small', onClick: weigh }),
      Button({ label: 'History', iconName: 'list', size: 'small', onClick: () => navigate('#/measurements') })));
}

/** Compact row for Home: trend, pace, status, mini chart. Taps through. */
export function WeightMini({ settings, profile, metrics, today, wp }) {
  const u = settings.units, c = convFor(u), un = unitFor(u);
  if (!wp) {
    return h('button', { class: 'card wt-mini pressable', type: 'button', onClick: () => openWeighIn({ metrics, units: u }) },
      h('div', { class: 'grow' }, h('div', { class: 't-headline' }, 'Track your ' + goalLabel(profile.goal).toLowerCase()), h('div', { class: 't-footnote c-2' }, 'Weigh in to see your pace')),
      h('span', { class: 'wt-mini__cta' }, icon('plus', 16), 'Weigh In'));
  }
  const s = STATUS_TEXT[wp.status];
  return h('button', { class: 'card wt-mini pressable', type: 'button', onClick: () => { haptic(); navigate('#/progress?seg=body'); } },
    h('div', { class: 'wt-mini__text' },
      h('div', { class: 't-headline num' }, `${f1(c(wp.trend))} ${un}`, wp.rateKg != null && h('span', { class: 't-footnote num', style: { color: s.color, marginLeft: '6px' } }, `${signed(c(wp.rateKg))}/wk`)),
      h('div', { class: 't-caption c-2' }, `${goalLabel(profile.goal)} · `, h('span', { style: { color: s.color } }, s.label))),
    h('div', { class: 'wt-mini__chart' }, WeightChart({ wp, today, conv: c, unit: un, height: 40, weeksBack: 4, weeksAhead: 2, compact: true })),
    h('span', { class: 'wt-mini__plus', role: 'button', 'aria-label': 'Weigh in', onClick: (e) => { e.stopPropagation(); openWeighIn({ metrics, units: u }); } }, icon('plus', 18)));
}

/** Big-number weigh-in. Starts at your last weight; same-day re-weigh updates. */
export function openWeighIn({ metrics, units, onSaved }) {
  const metric = units === 'metric', step = metric ? 0.1 : 0.2;
  const sorted = metrics.filter((m) => m.weightKg != null).sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.at(-1);
  const today = localDateKey();
  const todays = sorted.filter((m) => m.date === today).at(-1);
  let val = last ? Math.round((metric ? last.weightKg : kgToLb(last.weightKg)) * 10) / 10 : (metric ? 80 : 180);
  const input = h('input', { class: 'weigh__num num', type: 'number', inputmode: 'decimal', step: 'any', value: f1(val), 'aria-label': `Weight in ${unitFor(units)}` });
  const diff = h('div', { class: 't-footnote c-2 weigh__diff' });
  const showDiff = () => { const v = Number(input.value); diff.textContent = last && Number.isFinite(v) ? `${signed(v - (metric ? last.weightKg : kgToLb(last.weightKg)))} ${unitFor(units)} since last weigh-in` : 'Weigh in the morning, after the bathroom, before eating.'; };
  const bump = (d) => { haptic(); val = Math.round(((Number(input.value) || val) + d) * 10) / 10; input.value = f1(val); showDiff(); };
  input.addEventListener('input', showDiff);
  const err = h('div', { class: 'field-error' });
  showDiff();
  const sheet = openSheet({ title: todays ? 'Update Today’s Weight' : 'Weigh In', content: h('div', { class: 'stack' },
    h('div', { class: 'weigh' },
      h('button', { class: 'weigh__btn', type: 'button', 'aria-label': `Minus ${step}`, onClick: () => bump(-step) }, '−'),
      h('label', { class: 'weigh__field' }, input, h('span', { class: 'weigh__unit' }, unitFor(units))),
      h('button', { class: 'weigh__btn', type: 'button', 'aria-label': `Plus ${step}`, onClick: () => bump(step) }, '+')),
    diff, err,
    Button({ label: 'Save', variant: 'primary', block: true, onClick: async () => {
      const n = Number(input.value), kg = metric ? n : lbToKg(n);
      if (!(kg >= 20 && kg <= 400)) { err.textContent = 'That weight doesn’t look right.'; return; }
      const rec = { date: today, weightKg: Math.round(kg * 100) / 100, provenance: 'recorded' };
      if (todays) await repo.update('bodyMetrics', todays.id, { ...todays, ...rec }); else await repo.create('bodyMetrics', rec);
      haptic('success'); sheet.close();
      toast('Weight saved', { subtitle: `${f1(n)} ${unitFor(units)}` });
      import('../../services/coach.js').then((m) => m.regeneratePlan()).catch(() => {});
      onSaved?.();
    } })) });
  setTimeout(() => input.select?.(), 350);
}

