import { openQuickLog } from '../nutrition/quick-log-sheet.js';
/**
 * Cratos — button-driven coach dashboard (fits one screen).
 * Week at a glance · next session with Start · fuel for today · recovery call · actions.
 * Chat is a secondary tool ("Ask Cratos").
 */
import { openMoveSheet, openAddSheet, confirmResetWeek } from './move-sheet.js';
import { haptic } from '../../components/haptics.js';
import { weekChanges } from '../../engines/coach/week.js';
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { kratosAvatar } from '../../components/brand.js';
import { NavHeader, Card, Button, EmptyState, IconButton, List, ListRow } from '../../components/primitives.js';
import { toast, openSheet } from '../../components/overlays.js';
import * as repo from '../../services/storage/repository.js';
import { getPlan, getAvailability, weekView, weekKeyIn, weekLabel, WEEKS_AHEAD } from '../../services/coach.js';

const weekLabelDates = (wk) => { const a = new Date(`${wk}T12:00:00`); const b = new Date(a); b.setDate(b.getDate() + 6); const m = (x) => x.toLocaleDateString('en-US', { month: 'short' }); return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} – ${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`; };
import { startWorkout, activeWorkout } from '../../services/training.js';
import { activeTargets } from '../../services/nutrition/log.js';
import { downloadPlanICS } from '../../services/calendar/ics.js';
import { navigate } from '../../navigation/nav.js';
import { localDateKey, addDays } from '../../utils/dates.js';
import { DAY_SHORT, DAY_NAMES, fmt12, toMin } from '../../engines/coach/parser.js';
import { nextSession } from '../../engines/coach/kratos.js';
import { completedWorkouts } from '../../engines/training/metrics.js';
import { totals } from '../../engines/nutrition/nutrition.js';
import { readiness, readinessAdvice } from '../../engines/analytics/compare.js';
import { EXERCISE_BY_ID } from '../../data/exercises/exercises.js';
import { todaysCheckin, openCheckin } from '../shared/checkin.js';
import { liveScreen } from '../shared/live.js';

// Which week the strip shows (0 = this week … WEEKS_AHEAD). Kept while the app is open.
let weekOffset = null; // null = pick automatically on first open

export function mount(root) {
  return liveScreen(root, async (refresh) => {
    const today = localDateKey();
    const now = new Date();
    const dow = (now.getDay() + 6) % 7;
    const weekStart = addDays(today, -dow);
    const [plan, av, active, workouts, food, targets, check] = await Promise.all([
      getPlan(), getAvailability(), activeWorkout(), repo.listByDate('workouts', weekStart, addDays(weekStart, 6)),
      repo.listByDate('foodLogs', today), activeTargets(), todaysCheckin(today)]);
    const header = NavHeader({ title: 'Cratos', eyebrow: 'Your coach', trailing: kratosAvatar(40) });

    const diet = plan?.mode === 'nutrition';
    if (!plan || (!diet && !plan.sessions?.length)) {
      return [header,
        Card({ glass: true },
          EmptyState({ iconNode: kratosAvatar(56), title: 'Let’s build your week.', body: 'A few quick taps: your schedule, sleep, how often you can train, where, and what you want. I’ll pick your days, times and workouts.' }),
          Button({ label: av ? 'Finish Setup' : 'Start Setup', variant: 'primary', block: true, onClick: () => navigate('#/kratos-setup') })),
        Button({ label: 'Ask Cratos a Question', iconName: 'chat', block: true, onClick: () => navigate('#/kratos-chat') })];
    }

    const doneDays = new Set(completedWorkouts(workouts).map((w) => w.date));
    // Swipeable calendar: this week + WEEKS_AHEAD weeks, one page per week, snapping
    // like Apple's Calendar week strip. Tap a session to move it in THAT week, tap a
    // rest day to add one. Past days this week are shown but can't be edited.
    // On a day with nothing left this week (e.g. Sunday after the last session),
    // it opens on next week so there's something to plan.
    const leftThisWeek = plan.sessions.some((x) => x.day >= dow);
    if (weekOffset === null) weekOffset = leftThisWeek ? 0 : 1;
    weekOffset = Math.max(0, Math.min(WEEKS_AHEAD, weekOffset));
    const weekInfo = (o) => {
      const wk = o === 0 ? weekStart : weekKeyIn(o, now);
      const view = o === 0 ? plan : weekView(plan, wk, av);
      const has = plan.week?.ops?.some((x) => x.wk === weekKeyIn(o, now));
      const changes = has ? weekChanges({ sessions: plan.base?.sessions ?? plan.sessions }, view) : new Map();
      return { o, wk: weekKeyIn(o, now), start: wk, view, changes };
    };
    const pageFor = ({ o, wk, start, view, changes }) => {
      const skipped = new Set([...changes.values()].filter((c) => c.kind === 'skipped').map((c) => c.fromDay));
      return h('div', { class: 'week-strip week-page', 'data-o': String(o) }, DAY_SHORT.map((d, i) => {
        const s = view.sessions.find((x) => x.day === i);
        const ch = s ? changes.get(s.uid) : null;
        const date = addDays(start, i);
        const past = o === 0 && i < dow;
        const cls = ['week-day', s && 'week-day--train', doneDays.has(date) && 'week-day--done', o === 0 && i === dow && 'week-day--today', ch && 'week-day--edited', !s && skipped.has(i) && 'week-day--skipped', past && 'week-day--past'].filter(Boolean).join(' ');
        const label = `${DAY_NAMES[i]} ${Number(date.slice(8))}: ${s ? `${s.focus}${ch ? ` (${ch.kind})` : ''}. Tap to move` : past ? 'passed' : 'rest. Tap to add a session'}`;
        const tap = past
          ? () => toast('That day has passed', { iconName: 'calendar', subtitle: 'Swipe to an upcoming week to change it.' })
          : s ? () => openMoveSheet({ session: s, plan, availability: av, wk })
            : () => openAddSheet({ day: i, plan, availability: av, wk });
        return h('button', { class: cls, type: 'button', 'aria-label': label, onClick: tap },
          h('span', { class: 'week-day__dow' }, `${d[0]} ${Number(date.slice(8))}`), h('span', { class: 'week-day__dot' }),
          h('span', { class: 'week-day__time' }, s ? fmt12(toMin(s.start)).replace(' ', '').replace(':00', '').toLowerCase() : skipped.has(i) ? 'skip' : 'rest'));
      }));
    };
    const weeks = diet ? [] : Array.from({ length: WEEKS_AHEAD + 1 }, (_, o) => weekInfo(o));
    const label = h('button', { type: 'button', class: 'week-nav__label', onClick: () => scrollTo(0) });
    const edits = h('span', { class: 'week-nav__edits' });
    const prev = h('button', { type: 'button', class: 'week-nav__btn', 'aria-label': 'Previous week', onClick: () => scrollTo(weekOffset - 1) }, icon('chevronLeft', 18));
    const next = h('button', { type: 'button', class: 'week-nav__btn', 'aria-label': 'Next week', onClick: () => scrollTo(weekOffset + 1) }, icon('chevronRight', 18));
    const paintHeader = () => {
      const w = weeks[weekOffset]; if (!w) return;
      const name = weekLabel(w.wk, now);
      label.replaceChildren(name, weekOffset === 1 ? h('span', { class: 'c-2' }, ` · ${weekLabelDates(w.wk)}`) : '');
      label.setAttribute('aria-label', weekOffset ? `${name}. Back to this week` : 'This week');
      edits.replaceChildren(...(w.changes.size ? [`${w.changes.size} change${w.changes.size > 1 ? 's' : ''}`,
        h('button', { type: 'button', class: 'link', 'aria-label': `Reset ${name}`, onClick: () => confirmResetWeek(w.wk) }, 'Reset')] : []));
      prev.disabled = weekOffset === 0; next.disabled = weekOffset === WEEKS_AHEAD;
    };
    const scroller = diet ? null : h('div', { class: 'week-scroller', 'data-no-swipe': '' }, weeks.map(pageFor));
    function scrollTo(o) {
      o = Math.max(0, Math.min(WEEKS_AHEAD, o));
      if (o !== weekOffset) haptic();
      weekOffset = o; paintHeader();
      scroller.scrollTo({ left: o * scroller.clientWidth, behavior: 'smooth' });
    }
    if (scroller) {
      let t = null;
      scroller.addEventListener('scroll', () => {
        clearTimeout(t);
        t = setTimeout(() => { const o = Math.round(scroller.scrollLeft / Math.max(1, scroller.clientWidth)); if (o !== weekOffset) { weekOffset = o; haptic(); paintHeader(); } }, 60);
      }, { passive: true });
      // Land on the remembered week without animation (also after edits re-render).
      requestAnimationFrame(() => { scroller.scrollLeft = weekOffset * scroller.clientWidth; });
      paintHeader();
    }
    const weekNav = diet ? null : h('div', { class: 'week-nav' }, prev, h('div', { class: 'week-nav__mid' }, label, edits), next);
    const strip = scroller && h('div', { class: 'stack stack--tight' }, weekNav, scroller);

    const n = nextSession(plan, now);
    const s = n?.session;
    const when = !n ? '' : n.inDays === 0 ? 'Today' : n.inDays === 1 ? 'Tomorrow' : DAY_NAMES[s.day];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const mealsCard = diet ? Card({ glass: true },
      h('div', { class: 't-footnote c-2', style: { fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: '8px' } }, 'Today’s meals'),
      h('div', { class: 'meal-times' }, plan.nutrition.dailyMeals.map((m) => {
        const logged = food.some((f) => f.meal === m.label.toLowerCase() && !f.deletedAt);
        const past = toMin(m.time) + 90 < nowMin;
        return h('button', { class: `meal-time${logged ? ' is-done' : ''}${past && !logged ? ' is-missed' : ''}`, type: 'button',
          onClick: () => openQuickLog({ date: today, meal: m.label.toLowerCase() }) },
          h('span', { class: 'meal-time__label' }, m.label), h('span', { class: 'meal-time__time num' }, fmt12(toMin(m.time))),
          h('span', { class: 'meal-time__state' }, logged ? icon('check', 14) : icon('mic', 14)));
      }))) : null;
    const sessionCard = diet ? mealsCard : active
      ? Card({ glass: true }, h('div', { class: 't-footnote c-2' }, 'In progress'), h('div', { class: 't-title-2', style: { margin: '2px 0 12px' } }, active.name),
        Button({ label: 'Resume Workout', variant: 'primary', block: true, iconName: 'play', onClick: () => navigate(`#/workout?id=${active.id}`) }))
      : s ? Card({ glass: true },
        h('div', { class: 'row row--between', style: { alignItems: 'baseline' } },
          h('div', { class: 't-footnote c-2', style: { fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' } }, n.inDays === 0 ? 'Today' : 'Next session'),
          h('div', { class: 'rounded t-headline num' }, `${when} · ${fmt12(toMin(s.start))}`)),
        h('div', { class: 't-title-2', style: { margin: '2px 0 4px' } }, s.focus),
        h('div', { class: 't-footnote c-2', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '12px' } }, s.exercises.map((e) => EXERCISE_BY_ID[e.exerciseId]?.name).filter(Boolean).join(' · ')),
        h('div', { class: 'btn-row' },
          Button({ label: n.inDays === 0 ? `Start ${s.focus}` : 'Start Early', variant: n.inDays === 0 ? 'primary' : undefined, iconName: 'play',
            onClick: async () => { const w = await startWorkout({ name: s.focus, exercises: s.exercises, planFocus: s.focus }); navigate(`#/workout?id=${w.id}`); } }),
          Button({ label: 'Move', iconName: 'calendar', onClick: () => openMoveSheet({ session: s, plan, availability: av, nextWeek: s.day < dow }) })))
      : null;

    const t = totals(food);
    const hasT = targets && !targets.missing;
    const meal = plan.nutrition?.meals?.find((m) => m.day === dow);
    const fuel = Card({ onClick: () => navigate('#/nutrition') },
      h('div', { class: 'row' },
        h('span', { class: 'list-row__icon' }, icon('apple', 17)),
        h('div', { class: 'grow' },
          h('div', { class: 't-headline' }, hasT ? `${Math.max(0, Math.round(targets.kcal - t.kcal))} kcal · ${Math.max(0, Math.round(targets.protein - t.protein))} g protein left` : 'Set nutrition targets'),
          h('div', { class: 't-footnote c-2' }, diet ? ({ fat_loss: 'Cutting · keep protein high', recomp: 'Recomp · protein every meal, train hard', muscle: 'Bulking · hit your calories', dirty_bulk: 'Dirty bulk · eat, eat, eat' }[targets?.goalApplied] ?? 'Maintaining') : meal ? `Eat ~${fmt12(toMin(meal.pre.time))} · protein meal by ${fmt12(toMin(meal.post.time))}` : 'Rest day: keep protein high, eat normally.')),
        h('span', { class: 'list-row__chevron' }, icon('chevronRight', 16))));

    const r = readiness(check);
    const recovery = Card({ onClick: openCheckin },
      h('div', { class: 'row' },
        h('span', { class: 'list-row__icon' }, icon('heart', 17)),
        h('div', { class: 'grow' },
          h('div', { class: 't-headline' }, r != null ? `Readiness ${r}/100` : 'How did you sleep?'),
          h('div', { class: 't-footnote c-2' }, r != null ? readinessAdvice(r) : diet ? 'Sleep and energy affect hunger. Two taps.' : 'Check in so I can adjust today’s training.')),
        h('span', { class: 'list-row__chevron' }, icon('chevronRight', 16))));

    const planHeader = NavHeader({ title: 'Cratos', eyebrow: 'Your coach',
      trailing: h('div', { class: 'row', style: { gap: '8px' } },
        IconButton({ iconName: 'chat', label: 'Ask Cratos', href: '#/kratos-chat' }),
        IconButton({ iconName: 'alarm', label: 'Alarms and calendar', onClick: async () => {
          const { alarmsFor, alarmShortcutURL } = await import('../../services/widgets.js');
          const t = new Date(); t.setDate(t.getDate() + 1);
          const al = await alarmsFor(t);
          const { close } = openSheet({ title: 'Put It on Your Phone', content: List(
            ListRow({ iconName: 'alarm', title: 'Set Tomorrow’s Alarms', subtitle: al.map((x) => `${fmt12(toMin(x.time))} ${x.label}`).join(' · ') || 'Nothing planned', chevron: false, onClick: () => { close(); if (al.length) location.href = alarmShortcutURL(al); } }),
            ListRow({ iconName: 'calendar', title: 'Add Week to Calendar', chevron: false, onClick: async () => { close(); await downloadPlanICS(plan); toast('Calendar file ready', { iconName: 'calendar' }); } }),
            ListRow({ iconName: 'info', title: 'Alarm Setup', href: '#/alarms' })) });
        } }),
        IconButton({ iconName: 'edit', label: 'Edit plan', href: '#/kratos-setup' })) });
    return [planHeader, strip, sessionCard, fuel, recovery].filter(Boolean);
  });
}
