/**
 * Reminder schedule — pure. Turns the user's notification preferences plus
 * the Cratos plan into a flat list of weekly reminders:
 *   { id, kind, title, body, days: number[] (0=Mon…6=Sun), time: 'HH:MM', url }
 * The same list drives in-app reminders and the push server.
 */
import { toMin, toHHMM, fmt12 } from '../coach/parser.js';
import { applyOps, withUids } from '../coach/week.js';

export const DEFAULT_REMINDERS = Object.freeze({
  workout: { enabled: true, leadMin: 30 },
  water: { enabled: false, times: ['10:00', '13:00', '16:00', '19:00'] },
  meals: { enabled: false },
  rest: { enabled: false, time: '09:00' },
  checkin: { enabled: false, day: 6, time: '18:00' },
  fuel: { enabled: true },
});

const ALL = [0, 1, 2, 3, 4, 5, 6];

function weeklyReminders(prefs, plan) {
  const p = { ...DEFAULT_REMINDERS, ...(prefs ?? {}) };
  const out = [];
  const sessions = plan?.sessions ?? [];
  if (p.workout?.enabled) {
    for (const s of sessions) {
      const t = toMin(s.start) - (p.workout.leadMin ?? 30);
      out.push({ id: `workout-${s.day}`, kind: 'workout', days: [s.day], time: toHHMM(t < 0 ? 0 : t),
        title: `${s.focus} at ${fmt12(toMin(s.start))}`, body: 'Cratos: shoes on. Your session is coming up.', url: '#/train' });
    }
  }
  if (p.water?.enabled) {
    (p.water.times ?? []).forEach((time, i) => out.push({ id: `water-${i}`, kind: 'water', days: ALL, time,
      title: 'Water check', body: 'Grab a cup. Tap to log it.', url: '#/nutrition' }));
  }
  if (p.meals?.enabled) {
    for (const m of plan?.nutrition?.meals ?? []) {
      out.push({ id: `meal-pre-${m.day}`, kind: 'meal', days: [m.day], time: m.pre.time,
        title: m.pre.kind === 'snack' ? 'Pre-workout snack' : 'Pre-workout meal', body: 'Fuel up before you train.', url: '#/kratos' });
      out.push({ id: `meal-post-${m.day}`, kind: 'meal', days: [m.day], time: m.post.time,
        title: 'Post-workout meal', body: 'Protein-rich meal now. Recovery starts here.', url: '#/kratos' });
    }
  }
  if (p.rest?.enabled && plan?.restDays?.length) {
    out.push({ id: 'rest', kind: 'rest', days: plan.restDays, time: p.rest.time ?? '09:00',
      title: 'Rest day', body: 'Recover hard: walk, stretch, eat, sleep.', url: '#/home' });
  }
  if (p.checkin?.enabled) {
    out.push({ id: 'checkin', kind: 'checkin', days: [p.checkin.day ?? 6], time: p.checkin.time ?? '18:00',
      title: 'Weekly check-in', body: 'Log your weight and measurements.', url: '#/measurements' });
  }
  return out;
}

const dkey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sig = (r) => `${r.time}|${r.title}|${r.body}`;

/**
 * Reminders for the plan (K10-aware). Your regular week (plan.base) becomes
 * weekly reminders. Where this week differs (a moved, skipped or extra session),
 * the weekly reminder gets `except: [date]` for that day and a one-off
 * reminder with `dates: [date]` is added, so this-week changes never repeat.
 * Covers this week and next week (edits can target either).
 */
export function buildReminders(prefs, plan, today = new Date()) {
  const ops = plan?.week?.ops ?? [];
  if (!plan?.base || !ops.length) return weeklyReminders(prefs, plan);
  const baseView = withUids({ ...plan, ...plan.base });
  const base = weeklyReminders(prefs, baseView);
  const dow = (today.getDay() + 6) % 7;
  const monday = new Date(today); monday.setDate(monday.getDate() - dow);
  const out = base.map((r) => ({ ...r }));
  // Every week that has its own edits (this week from today, and any week ahead).
  const thisWk = dkey(monday);
  const weeks = [...new Set(ops.map((o) => o.wk ?? thisWk))].filter((k) => k >= thisWk).sort().slice(0, 26);
  for (const wk of weeks) {
    const wkStart = new Date(`${wk}T12:00:00`);
    const w = Math.round((wkStart - new Date(`${thisWk}T12:00:00`)) / (7 * 86400000));
    const wkOps = ops.filter((o) => (o.wk ?? dkey(monday)) === wk);
    if (!wkOps.length) continue;
    const cur = weeklyReminders(prefs, w === 0 ? plan : applyOps(baseView, wkOps));
    for (let d = w === 0 ? dow : 0; d <= 6; d++) {
      const x = new Date(wkStart); x.setDate(x.getDate() + d);
      const date = dkey(x);
      const b = base.filter((r) => r.days.includes(d)), c = cur.filter((r) => r.days.includes(d));
      for (const r of b) if (!c.some((y) => y.kind === r.kind && sig(y) === sig(r))) { const o = out.find((y) => y.id === r.id); o.except = [...(o.except ?? []), date]; }
      for (const r of c) if (!b.some((y) => y.kind === r.kind && sig(y) === sig(r))) out.push({ ...r, id: `${r.id}@${date}`.slice(0, 40), days: [d], dates: [date] });
    }
  }
  return out;
}

/** Reminders due at a local moment (exact minute match), honoring one-off dates and exceptions. */
export function dueAt(reminders, date) {
  const day = (date.getDay() + 6) % 7, key = dkey(date);
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return reminders.filter((r) => r.days.includes(day) && r.time === hhmm && !(r.except ?? []).includes(key) && (!r.dates || r.dates.includes(key)));
}
