/**
 * Move / skip / add sessions. Cratos plans, you decide (K10: your edits are
 * kept when Cratos re-plans, and "this week" edits expire after Sunday).
 */
import { h } from '../../components/dom.js';
import { Button, SegmentedControl, TimeField } from '../../components/primitives.js';
import { openSheet, toast } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';
import { DAY_SHORT, DAY_NAMES, fmt12, toMin, toHHMM } from '../../engines/coach/parser.js';
import { conflicts } from '../../engines/coach/reschedule.js';
import { suggestTimes, weekChanges } from '../../engines/coach/week.js';
import { rescheduleSession, skipSessionThisWeek, restorePlan, addSessionThisWeek, resetWeek, weekKey, nextWeekKey, weekView, weekLabel, weeksFromNow } from '../../services/coach.js';

const done = (sheet, prev, title, subtitle) => {
  haptic('success'); sheet.close();
  toast(title, { iconName: 'calendar', subtitle, actionLabel: 'Undo', onAction: () => restorePlan(prev) });
};

/** Quick start-time chips for a day + the exact time field. */
function timeChooser(av, getDay, length, usual, get, set) {
  const wrap = h('div', { class: 'stack stack--tight' });
  const draw = () => {
    const opts = suggestTimes(av, getDay(), length, usual);
    if (!opts.includes(get())) opts.push(get());
    opts.sort();
    wrap.replaceChildren(
      h('div', { class: 'chips' }, opts.map((t) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === get()), onClick: () => { set(t); haptic(); draw(); } }, fmt12(toMin(t))))),
      h('div', { class: 'row row--between' }, h('span', { class: 't-body' }, 'Exact time'), TimeField({ value: get(), onChange: (v) => { set(v); draw(); } })));
  };
  draw();
  return { el: wrap, redraw: draw };
}

/** "this week" / "next week" / "the week of Dec 14 – 20" for sentences. */
const inWeek = (wk) => { const l = weekLabel(wk); return weeksFromNow(wk) <= 1 ? l.toLowerCase() : `the week of ${l}`; };

export function openMoveSheet({ session, plan, availability, nextWeek = false, wk: wkIn = null }) {
  let day = session.day, start = session.start, scope = 'week';
  const wk = wkIn ?? (nextWeek ? nextWeekKey() : weekKey());
  const thisWeek = wk === weekKey();
  const view = weekView(plan, wk, availability);
  const dow = (new Date().getDay() + 6) % 7;
  const gone = (i) => scope === 'week' && thisWeek && i < dow; // can't move into a day that's passed
  const length = toMin(session.end) - toMin(session.start);
  const others = new Map(view.sessions.filter((x) => x.uid !== session.uid).map((x) => [x.day, x]));
  const change = plan.base ? weekChanges({ sessions: plan.base.sessions }, view).get(session.uid) : null;
  const short = weekLabel(wk);

  const days = h('div', { class: 'day-picker' });
  const note = h('div', { class: 'move-note' });
  let times;
  const paintDays = () => days.replaceChildren(...DAY_SHORT.map((d, i) => h('button', {
    type: 'button', class: `day-picker__d${i === day ? ' is-on' : ''}`, 'aria-pressed': String(i === day), 'aria-label': DAY_NAMES[i], disabled: gone(i) && i !== day,
    onClick: () => { day = i; haptic(); paintDays(); times.redraw(); paintNote(); },
  }, h('span', {}, d.slice(0, 1)), others.has(i) ? h('i', {}) : null)));
  const paintNote = () => {
    const end = toHHMM(Math.min(toMin(start) + length, 1439));
    const clash = conflicts(availability, day, start, end);
    const swap = others.get(day);
    note.replaceChildren(...[
      swap && h('div', {}, `Swaps with ${swap.focus}: it moves to ${DAY_NAMES[session.day]}.`),
      clash.length && h('div', { class: 'move-note__warn' }, `Overlaps ${clash.map((c) => `${c.label ?? 'a commitment'} (${fmt12(toMin(c.start))}–${fmt12(toMin(c.end))})`).join(', ')}. You can still do it.`),
      !swap && !clash.length && h('div', {}, `${DAY_NAMES[day]} · ${fmt12(toMin(start))} – ${fmt12(toMin(end))}`),
    ].filter(Boolean));
  };
  times = timeChooser(availability, () => day, length, session.start, () => start, (v) => { start = v; paintNote(); });
  paintDays(); paintNote();

  const sheet = openSheet({ title: `Move ${session.focus} · ${short}`, content: h('div', { class: 'stack' },
    change?.kind === 'moved' && h('div', { class: 'moved-from' },
      h('span', {}, `Moved ${inWeek(wk)} from ${DAY_NAMES[change.fromDay]} ${fmt12(toMin(change.fromStart))}`),
      h('button', { type: 'button', class: 'link', onClick: async () => {
        const prev = await rescheduleSession(session.day, { day: change.fromDay, start: change.fromStart }, 'week', wk);
        if (prev) done(sheet, prev, `${session.focus} is back`, `${DAY_NAMES[change.fromDay]} ${fmt12(toMin(change.fromStart))}`);
      } }, 'Put It Back')),
    days, times.el,
    SegmentedControl({ label: 'Apply to', value: scope, options: [{ value: 'week', label: weeksFromNow(wk) <= 1 ? short : 'That Week' }, { value: 'always', label: 'Every Week' }], onChange: (v) => { scope = v; if (gone(day)) day = session.day; paintDays(); paintNote(); } }),
    note,
    Button({ label: 'Move Session', variant: 'primary', block: true, onClick: async () => {
      const prev = await rescheduleSession(session.day, { day, start }, scope, wk);
      if (prev) done(sheet, prev, `${session.focus} moved`, `${DAY_NAMES[day]} ${fmt12(toMin(start))} · ${scope === 'always' ? 'every week' : inWeek(wk)}`);
    } }),
    Button({ label: weeksFromNow(wk) <= 1 ? `Skip ${session.focus} ${short}` : `Skip ${session.focus} That Week`, variant: 'danger', block: true, onClick: async () => {
      const prev = await skipSessionThisWeek(session.day, wk);
      if (prev) done(sheet, prev, `${session.focus} skipped`, `Only ${inWeek(wk)}. Back on the plan after`);
    } })) });
  return sheet;
}

/** Tap a rest day: add a session there this week. */
export function openAddSheet({ day, plan, availability, wk = weekKey() }) {
  const focuses = [...new Set((plan.base?.sessions ?? plan.sessions).map((s) => s.focus))];
  let focus = focuses[0] ?? 'Full Body';
  const len = Math.max(30, toMin(plan.sessions[0]?.end ?? '19:00') - toMin(plan.sessions[0]?.start ?? '18:00'));
  let start = suggestTimes(availability, day, len, plan.sessions[0]?.start)[0] ?? '18:00';
  const times = timeChooser(availability, () => day, len, plan.sessions[0]?.start, () => start, (v) => { start = v; });
  const sheet = openSheet({ title: `Train ${DAY_NAMES[day]}${weeksFromNow(wk) ? `, ${weekLabel(wk)}` : ''}?`, content: h('div', { class: 'stack' },
    h('p', { class: 't-subhead c-2', style: { margin: 0 } }, `Add an extra session ${inWeek(wk)}. Rest still matters, so I’ll keep the rest of that week as planned.`),
    focuses.length > 1 && SegmentedControl({ label: 'Workout', value: focus, options: focuses.map((f) => ({ value: f, label: f })), onChange: (v) => { focus = v; } }),
    times.el,
    Button({ label: 'Add Session', variant: 'primary', block: true, onClick: async () => {
      const src = (plan.base?.sessions ?? plan.sessions).find((s) => s.focus === focus);
      const prev = await addSessionThisWeek({ day, start, focus, exercises: src?.exercises ?? [], minutes: len, wk });
      if (prev) done(sheet, prev, `${focus} added`, `${DAY_NAMES[day]} ${fmt12(toMin(start))} · ${inWeek(wk)}`);
    } })) });
  return sheet;
}

/** Undo every change you made this week. */
export async function confirmResetWeek(wk = weekKey()) {
  const prev = await resetWeek(wk);
  if (prev) { haptic('success'); toast(`${weekLabel(wk)} reset to your plan`, { iconName: 'calendar', actionLabel: 'Undo', onAction: () => restorePlan(prev) }); }
}
