/**
 * Cratos persistence: availability + plan singletons in the `coach` store,
 * chat history in `coachMessages`.
 */
import * as repo from './storage/repository.js';
import { respond, GREETING } from '../engines/coach/kratos.js';
import { planWeek, dietPlan, DEFAULT_AVAILABILITY } from '../engines/coach/planner.js';
import { moveSession } from '../engines/coach/reschedule.js';
import { withUids, applyOps, applyPinsByUid, parseScheduleCommand } from '../engines/coach/week.js';
import { DAY_NAMES, fmt12, toMin } from '../engines/coach/parser.js';
import { localDateKey } from '../utils/dates.js';
import { activeTargets } from './nutrition/log.js';
import { askBrain } from './brain.js';
import { registerCustomGear } from '../data/exercises/gear.js';

const serializePlan = (plan) => ({
  ...plan,
  nutrition: { ...plan.nutrition, startDate: !plan.nutrition.startDate ? null : typeof plan.nutrition.startDate === 'string' ? plan.nutrition.startDate : localDateKey(plan.nutrition.startDate) },
});

export const getAvailability = () => repo.get('coach', 'availability');
export async function saveAvailability(av) {
  return repo.upsertSingleton('coach', 'availability', { ...av, kind: 'availability' });
}

/*
 * Stored plan record (K10):
 *   sessions/restDays/nutrition — the week you see
 *   base   — Cratos' plan with your "every week" pins applied (no this-week edits)
 *   pins   — every-week moves; week — { until: Sunday, ops: [...] }
 */
const view = (p) => ({ sessions: p.sessions, restDays: p.restDays, nutrition: p.nutrition });
/** Monday of the week containing d (local date key). Edits belong to one week. */
export const weekKey = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return localDateKey(x); };
export const nextWeekKey = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + 7); return weekKey(x); };
/** How far ahead you can plan (weeks after this one). */
export const WEEKS_AHEAD = 12;
/** Week key n weeks after this one. */
export const weekKeyIn = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + 7 * n); return weekKey(x); };
/** Weeks between this week and wk (0 = this week). */
export const weeksFromNow = (wk, d = new Date()) => Math.round((new Date(`${wk}T12:00:00`) - new Date(`${weekKey(d)}T12:00:00`)) / (7 * 86400000));
/** "This Week", "Next Week", or "Dec 14 – 20". */
export function weekLabel(wk, d = new Date()) {
  const n = weeksFromNow(wk, d);
  if (n === 0) return 'This Week';
  if (n === 1) return 'Next Week';
  const a = new Date(`${wk}T12:00:00`); const b = new Date(a); b.setDate(b.getDate() + 6);
  const m = (x) => x.toLocaleDateString('en-US', { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} – ${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`;
}

function compose(base, ops, av) {
  const wk = weekKey();
  const keep = (ops ?? []).filter((o) => (o.wk ?? wk) >= wk).map((o) => ({ ...o, wk: o.wk ?? wk }));
  const cur = applyOps(base, keep.filter((o) => o.wk === wk), av, new Date());
  return { ...base, ...view(cur), base: view(base), week: keep.length ? { ops: keep } : null };
}

/** The plan, with past weeks' "this week only" edits dropped. */
export async function getPlan() {
  const plan = await repo.get('coach', 'plan');
  if (!plan) return plan;
  // Legacy (≤ v0.11): base + baseUntil without ops.
  if (plan.baseUntil && !plan.week) {
    if (localDateKey() > plan.baseUntil) { const fixed = withUids({ ...plan, ...plan.base, base: null, baseUntil: null }); await writePlan(fixed); return fixed; }
    return withUids(plan);
  }
  const wk = weekKey();
  if (plan.week?.ops?.some((o) => (o.wk ?? wk) < wk) || (plan.week && plan.week.until && !plan.week.ops?.[0]?.wk && localDateKey() > plan.week.until)) {
    const av = await getAvailability();
    const ops = plan.week.until && !plan.week.ops?.[0]?.wk && localDateKey() > plan.week.until ? [] : plan.week.ops;
    const fresh = { ...compose(withUids({ ...plan, ...(plan.base ?? {}) }), ops, av), pins: plan.pins ?? null };
    await writePlan(fresh);
    return fresh;
  }
  return plan.sessions?.some((x) => !x.uid) ? withUids(plan) : plan;
}

const writePlan = (rec) => repo.upsertSingleton('coach', 'plan', { base: null, baseUntil: null, pins: null, week: null, ...serializePlan(rec), kind: 'plan' });

/**
 * Save a freshly built plan from Cratos. Your edits (pins + this/next week's
 * ops) are replayed on top unless `{ reset: true }` (new setup).
 */
export async function savePlan(plan, { reset = false } = {}) {
  const old = reset ? null : await repo.get('coach', 'plan').catch(() => null);
  const av = await getAvailability();
  const pins = old?.pins ?? null;
  const base = applyPinsByUid(withUids(plan), pins ?? [], av, new Date());
  return writePlan({ ...compose(base, old?.week?.ops, av), pins });
}

/** Rebuild the plan from current availability + profile (e.g. after profile edits). */
export async function regeneratePlan() {
  const [av, profile] = await Promise.all([getAvailability(), repo.getProfile()]);
  if (!av && !(await getPlan())) return null; // nothing set up yet: the wizard builds the first plan
  registerCustomGear(profile.customGear?.items ?? []);
  const plan = profile.mode === 'nutrition' ? dietPlan(av ?? DEFAULT_AVAILABILITY) : planWeek({ availability: av ?? DEFAULT_AVAILABILITY, profile, today: new Date() });
  return savePlan(plan);
}

/** The week view for any week key (this week = plan.sessions). */
export function weekView(plan, wk, av) {
  if (wk === weekKey()) return plan;
  const base = withUids(plan.base ? { ...plan, ...plan.base } : plan);
  return applyOps(base, (plan.week?.ops ?? []).filter((o) => o.wk === wk), av, new Date());
}

async function edit(fn) {
  const [plan, av] = await Promise.all([getPlan(), getAvailability()]);
  if (!plan) return null;
  const base = withUids(plan.base ? { ...plan, ...plan.base } : plan);
  const ops = plan.week?.ops ?? [];
  const out = fn({ plan, base, ops, av });
  if (!out) return null;
  await writePlan({ ...compose(out.base ?? base, out.ops ?? ops, av), pins: out.pins ?? plan.pins ?? null });
  return plan;
}

/**
 * Move a session. scope 'week' → only that week (`wk`, default this week);
 * 'always' → every week, kept when Cratos re-plans.
 * Returns the previous plan so the UI can offer Undo.
 */
export function rescheduleSession(fromDay, to, scope = 'week', wk = weekKey()) {
  return edit(({ plan, base, ops, av }) => {
    const s = weekView(plan, wk, av).sessions.find((x) => x.day === fromDay);
    if (!s) return null;
    const start = to.start ?? s.start;
    if (scope === 'week' || s.extra) return { ops: [...ops, { t: 'move', uid: s.uid, day: to.day, start, wk }] };
    const pins = [...(plan.pins ?? []).filter((p) => p.uid !== s.uid), { uid: s.uid, focus: s.focus, day: to.day, start }];
    const b = base.sessions.find((x) => x.uid === s.uid);
    const nb = b ? moveSession(base, b.day, { day: to.day, start }, av, new Date()) : base;
    return { base: nb, pins, ops: ops.filter((o) => o.uid !== s.uid) };
  });
}

export function skipSessionThisWeek(day, wk = weekKey()) {
  return edit(({ plan, ops, av }) => {
    const s = weekView(plan, wk, av).sessions.find((x) => x.day === day);
    return s ? { ops: [...ops, { t: 'skip', uid: s.uid, wk }] } : null;
  });
}

/** Add an extra session this week (e.g. on a rest day). */
export function addSessionThisWeek({ day, start, focus, exercises, minutes, wk = weekKey() }) {
  return edit(({ ops }) => ({ ops: [...ops, { t: 'add', uid: `extra-${day}-${Date.now() % 100000}`, day, start, focus, exercises, minutes, wk }] }));
}

/** Throw away this week's edits (next week's stay). */
export function resetWeek(wk = weekKey()) {
  return edit(({ ops }) => ({ ops: ops.filter((o) => o.wk !== wk) }));
}

/** Undo: put a previous plan back exactly. */
export const restorePlan = (plan) => writePlan(plan);

export async function listMessages() {
  return (await repo.list('coachMessages')).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.seq ?? 0) - (b.seq ?? 0));
}

export async function addMessage(role, text, card = null, seq = 0) {
  return repo.create('coachMessages', { date: localDateKey(), role, text, card, seq });
}

export async function ensureGreeting() {
  const msgs = await listMessages();
  if (!msgs.length) await addMessage('kratos', GREETING);
}

/** Send a user message; persists the reply and any schedule/plan changes. */
export async function sendToKratos(text, { useBrain = true } = {}) {
  await addMessage('user', text);
  const [availability, plan, profile, workouts, targets] = await Promise.all([getAvailability(), getPlan(), repo.getProfile(), repo.list('workouts'), activeTargets()]);
  // Scheduling commands are handled exactly, through the same path as the Move sheet (K10).
  const cmd = parseScheduleCommand(text, plan, new Date());
  if (cmd) {
    let reply = cmd.reply;
    const ahead = cmd.weeksAhead ?? (cmd.nextWeek ? 1 : 0);
    const wk = weekKeyIn(ahead);
    const which = ahead === 0 ? 'this week' : ahead === 1 ? 'next week' : `the week of ${weekLabel(wk)}`;
    if (cmd.kind === 'move') {
      await rescheduleSession(cmd.fromDay, cmd.to, cmd.always ? 'always' : 'week', wk);
      const when = `${ahead === 1 ? 'next ' : ''}${DAY_NAMES[cmd.to.day]}${ahead > 1 ? ` (${weekLabel(wk)})` : ''} at ${fmt12(toMin(cmd.to.start))}`;
      reply = cmd.always ? `Done. ${cmd.session.focus} is on ${DAY_NAMES[cmd.to.day]}s at ${fmt12(toMin(cmd.to.start))} every week now.`
        : `Done. ${cmd.session.focus} moved to ${when}, just that week. Want it there every week? Say “every week”.`;
      if (cmd.to.day !== cmd.fromDay && plan.sessions.some((x) => x.day === cmd.to.day && x !== cmd.session)) reply += ' I swapped it with what was there.';
    } else if (cmd.kind === 'skip') {
      await skipSessionThisWeek(cmd.fromDay, wk);
      reply = cmd.noRoom ? `No open day left ${which} to move ${cmd.session.focus} to, so I skipped it. Rest up and hit the next one hard.`
        : `${cmd.session.focus} skipped ${which}. It’s back on the plan the week after.`;
    }
    await addMessage('kratos', reply, { type: 'plan' }, 1);
    return { replies: [{ text: reply }] };
  }
  const out = respond(text, { availability, plan, profile, workouts, targets, now: new Date() });
  if (out.availability) await saveAvailability(out.availability);
  if (out.plan) await savePlan(out.plan); // your moves are replayed on top
  // Anything that isn't an exact app action goes to the brain (real AI + web).
  // The built-in rules stay as the answer when offline or the free AI is down.
  if (!out.availability && !out.plan && useBrain) {
    const history = (await listMessages()).slice(-12);
    const ans = await askBrain(history);
    if (ans) {
      await addMessage('kratos', ans.text, ans.sources?.length ? { type: 'sources', items: ans.sources } : null, 1);
      return { replies: [{ text: ans.text, sources: ans.sources }], ai: true };
    }
  }
  let i = 0;
  for (const r of out.replies) await addMessage('kratos', r.text, r.card ?? null, ++i);
  return out;
}

/**
 * A progress photo + question. The photo stays on this phone; the brain gets the
 * body part, how many photos of it there are, and the question.
 */
export async function sendPhotoToKratos({ dataUrl, part, text }) {
  const photo = await repo.create('progressPhotos', { date: localDateKey(), part, dataUrl, note: text.slice(0, 500) });
  await addMessage('user', text, { type: 'photo', photoId: photo.id, part });
  const same = (await repo.list('progressPhotos')).filter((p) => p.part === part).sort((a, b) => a.date.localeCompare(b.date));
  const note = `[I attached a progress photo of my ${part === 'full' ? 'full body' : part}. You can't see pictures, so don't describe it or pretend to; coach me from my question and my data. ${same.length > 1 ? `I have ${same.length} photos of it since ${same[0].date}.` : 'It is my first photo of it.'}]`;
  const history = (await listMessages()).slice(-12).map((m) => (m.card?.type === 'photo' && m.card.photoId === photo.id ? { ...m, text: `${note}\n${m.text}` } : m));
  const ans = await askBrain(history);
  const reply = ans?.text ?? `Saved to Progress Photos. To grow your ${part === 'full' ? 'physique' : part}: train it twice a week with 10–20 hard sets total, add a rep or a little weight each week, eat enough protein (about 0.7–1 g per lb), and sleep 7–9 hours. Take a photo in the same light every 2–4 weeks so you can see the change.`;
  await addMessage('kratos', reply, ans?.sources?.length ? { type: 'sources', items: ans.sources } : null, 1);
  return { replies: [{ text: reply }] };
}

export async function clearChat() {
  for (const m of await repo.list('coachMessages')) await repo.remove('coachMessages', m.id);
}
