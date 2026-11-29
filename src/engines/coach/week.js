/**
 * K10 — Your week = Cratos' plan + your edits.
 *
 * Every session has a stable id (`uid`, e.g. "Upper#2" = the second Upper day).
 * Changes are stored as edits, not as a rewritten plan:
 *   pins  — "every week" moves:        [{ uid, focus, day, start }]
 *   ops   — "this week only" edits:    [{ t: 'move'|'skip'|'add', uid, day, start, focus }]
 * The week you see = applyOps(applyPins(base plan)). When Cratos re-plans (you
 * change your schedule, profile, gear…), the new plan gets the same uids and
 * your edits are replayed on top, so a move can't silently snap back.
 * "This week" edits expire after Sunday.
 */
import { moveSession, skipSession } from './reschedule.js';
import { toMin, toHHMM } from './parser.js';

/** Give each session a stable id: focus + its occurrence in day order. */
export function withUids(plan) {
  const seen = {};
  const sessions = [...(plan.sessions ?? [])].sort((a, b) => a.day - b.day).map((s) => {
    if (s.uid) return s;
    seen[s.focus] = (seen[s.focus] ?? 0) + 1;
    return { ...s, uid: `${s.focus}#${seen[s.focus]}` };
  });
  return { ...plan, sessions };
}

const byUid = (plan, uid) => plan.sessions.find((s) => s.uid === uid);

function moveUid(plan, uid, to, av, today) {
  const s = byUid(plan, uid);
  return s ? moveSession(plan, s.day, { day: to.day, start: to.start ?? s.start }, av, today) : plan;
}

/** "Every week" moves. Old pins (focus + fromDay) still work. */
export function applyPinsByUid(plan, pins = [], av, today = new Date()) {
  let p = withUids(plan);
  for (const pin of pins ?? []) {
    const uid = pin.uid ?? p.sessions.find((s) => s.focus === pin.focus && s.day === pin.fromDay)?.uid ?? p.sessions.find((s) => s.focus === pin.focus)?.uid;
    if (uid) p = moveUid(p, uid, pin, av, today);
  }
  return p;
}

/** Replay "this week" edits in order. Edits whose session no longer exists are dropped. */
export function applyOps(plan, ops = [], av, today = new Date()) {
  let p = withUids(plan);
  for (const op of ops ?? []) {
    if (op.t === 'move') p = moveUid(p, op.uid, op, av, today);
    else if (op.t === 'skip') { const s = byUid(p, op.uid); if (s) p = skipSession(p, s.day, av, today); }
    else if (op.t === 'add' && !p.sessions.some((s) => s.day === op.day)) {
      const len = op.minutes ?? 60;
      p = moveSession({ ...p, sessions: [...p.sessions, { uid: op.uid, focus: op.focus, day: op.day, start: op.start, end: toHHMM(Math.min(toMin(op.start) + len, 1439)), exercises: op.exercises ?? [], extra: true }] },
        op.day, { day: op.day, start: op.start }, av, today);
    }
  }
  return p;
}

/** Which sessions differ from the base plan this week (for "moved" badges). */
export function weekChanges(base, current) {
  const b = new Map((base?.sessions ?? []).map((s) => [s.uid, s]));
  const out = new Map();
  for (const s of current?.sessions ?? []) {
    const o = b.get(s.uid);
    if (!o) out.set(s.uid, { kind: 'added' });
    else if (o.day !== s.day || o.start !== s.start) out.set(s.uid, { kind: 'moved', fromDay: o.day, fromStart: o.start });
  }
  for (const [uid, o] of b) if (!current?.sessions?.some((s) => s.uid === uid)) out.set(uid, { kind: 'skipped', fromDay: o.day });
  return out;
}

/**
 * Good start times for a day: your usual time first, then morning / midday /
 * evening, skipping anything that overlaps your commitments or sleep.
 */
export function suggestTimes(av, day, minutes, usual) {
  const wake = toMin(av?.wakeTime ?? '07:00'), sleep = toMin(av?.sleepTime ?? '23:00');
  const lastStart = (sleep > wake ? sleep : sleep + 1440) - 90 - minutes;
  const cands = [usual && toMin(usual), wake + 60, 12 * 60, 17 * 60, 18 * 60 + 30, 7 * 60].filter((x) => x != null);
  const busy = (av?.busy ?? []).filter((b) => b.day === day).map((b) => [toMin(b.start) - 15, toMin(b.end) + 15]);
  const ok = (t) => t >= wake + 30 && t <= lastStart && !busy.some(([a, b]) => t < b && t + minutes > a);
  const out = [];
  for (const t of cands) { const s = Math.round(t / 15) * 15; if (ok(s) && !out.includes(s)) out.push(s); }
  // If the day is packed, find the first free slot.
  if (!out.length) for (let t = wake + 30; t <= lastStart; t += 15) if (ok(t)) { out.push(t); break; }
  return out.slice(0, 4).map(toHHMM);
}

/* ── Chat scheduling commands (K10) ─────────────────────────────────────────
 * "move upper to saturday at 10am", "do legs sunday instead", "skip today",
 * "can't train tomorrow", "push today's workout to 7pm", "an hour later".
 * Returns { kind: 'move'|'skip', fromDay, to?, reply } or null (not a schedule command).
 */
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_RE = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|today|tomorrow|tonight)';
const dayOf = (w, dow) => w === 'today' || w === 'tonight' ? dow : w === 'tomorrow' ? (dow + 1) % 7 : DAYS.findIndex((d) => d.startsWith(w.slice(0, 3)));
function timeOf(text) {
  const m = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\b(?!\s*(?:min|hour|hr|day|x|sets|reps|lb|kg|%))/i);
  if (!m || (!m[3] && !m[2] && !/\bat\s+\d/i.test(text))) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const ap = m[3]?.[0]?.toLowerCase();
  if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0;
  if (!ap && h >= 1 && h <= 6) h += 12; // "at 6" means 6 PM for a workout
  return toHHMM(h * 60 + min);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUM = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
export const MAX_WEEKS_AHEAD = 12;

/**
 * Pull "next week", "in 3 weeks", "the week after next", "Dec 15" or "12/15" out
 * of a message. Dates become their weekday name, so the rest of the parser works
 * unchanged. Returns { text, weeks } (weeks null when none was said).
 */
export function extractWhen(text, now = new Date()) {
  let t = text.toLowerCase();
  let weeks = null;
  const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const weeksTo = (d) => Math.round((mondayOf(d) - mondayOf(now)) / (7 * 86400000));
  const dateWord = (d) => DAYS[(d.getDay() + 6) % 7];
  const fixYear = (m, day) => { const d = new Date(now.getFullYear(), m, day); if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1); return d; };
  const md = t.match(new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  const sl = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (md || sl) {
    const d = md ? fixYear(MONTHS.indexOf(md[1]), Number(md[2])) : fixYear(Number(sl[1]) - 1, Number(sl[2]));
    if (!Number.isNaN(d.getTime())) { weeks = weeksTo(d); t = t.replace((md ?? sl)[0], dateWord(d)); }
  }
  const inN = t.match(/\bin\s+(a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+weeks?\b|\b(a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+weeks?\s+from\s+(?:now|today)\b/);
  if (inN) { weeks = NUM[inN[1] ?? inN[2]] ?? Number(inN[1] ?? inN[2]); t = t.replace(inN[0], ' '); }
  else if (/\b(the\s+)?week after next\b/.test(t)) { weeks = 2; t = t.replace(/\b(the\s+)?week after next\b/, ' '); }
  else if (/\bnext week\b/.test(t)) { weeks = 1; t = t.replace(/\bnext week\b/, ' '); }
  else if (/\bthis week\b/.test(t)) { weeks = 0; t = t.replace(/\bthis week\b/, ' '); }
  return { text: t.replace(/\s+/g, ' ').trim(), weeks };
}

export function parseScheduleCommand(text, plan, now = new Date()) {
  if (!plan?.sessions?.length) return null;
  const when = extractWhen(text, now);
  if (when.weeks != null && (when.weeks < 0 || when.weeks > MAX_WEEKS_AHEAD)) {
    if (!/\b(move|reschedule|switch|swap|skip|miss|can'?t|push|put|train)\b/.test(when.text)) return null;
    return { kind: 'none', reply: when.weeks < 0 ? 'That date already passed. Pick one ahead.' : `I can plan up to ${MAX_WEEKS_AHEAD} weeks ahead. Pick a date before then.` };
  }
  const r = parseInner(when.text, plan, now, when.weeks);
  if (r && (r.kind === 'move' || r.kind === 'skip')) r.weeksAhead = when.weeks ?? (r.nextWeek ? 1 : 0);
  if (r && when.weeks != null) r.nextWeek = when.weeks === 1;
  return r;
}

function parseInner(t, plan, now, explicitWeeks) {
  const future = explicitWeeks != null && explicitWeeks > 0;
  const dow = (now.getDay() + 6) % 7;
  const focuses = [...new Set(plan.sessions.map((s) => s.focus.toLowerCase()))];
  // The session the message is about, and whether that occurrence is next week (its day already passed).
  let nextWeek = false;
  const at = (day) => { nextWeek = explicitWeeks == null && day < dow; return plan.sessions.find((s) => s.day === day) ?? null; };
  const sessionFrom = () => {
    const f = focuses.find((x) => t.includes(x));
    const dm = t.match(new RegExp(`\\b${DAY_RE}(?:'s|s)?\\s+(?:workout|session|lift|training|${focuses.join('|')})`));
    if (dm) return at(dayOf(dm[1], dow));
    if (f) { // nearest upcoming session with that focus (today counts)
      if (future) return plan.sessions.find((x) => x.focus.toLowerCase() === f) ?? null;
      for (let k = 0; k < 7; k++) { const d = (dow + k) % 7; const s = plan.sessions.find((x) => x.day === d && x.focus.toLowerCase() === f); if (s) { nextWeek = dow + k > 6; return s; } }
    }
    if (/\b(it|today'?s|my workout|the workout|this session|today)\b/.test(t)) return at(dow);
    return null;
  };
  const passed = (day) => !future && !nextWeek && day < dow;

  // Can't make it / skip
  const cant = t.match(new RegExp(`\\b(?:can'?t|cannot|won'?t|not able to|unable to|skip|miss)\\b.*?\\b${DAY_RE}\\b`)) ?? (/\bskip\b/.test(t) ? [null, 'today'] : null);
  if (cant && !/\bmove|instead|push|reschedule|to (mon|tue|wed|thu|fri|sat|sun)/.test(t)) {
    const d = dayOf(cant[1], dow);
    const s = focuses.some((f) => t.includes(f)) ? sessionFrom() : plan.sessions.find((x) => x.day === d);
    if (!s) return { kind: 'none', reply: `Nothing planned ${cant[1] === 'today' ? 'today' : cant[1] === 'tomorrow' ? 'tomorrow' : `on ${DAYS[d][0].toUpperCase() + DAYS[d].slice(1)}`}. You’re clear.` };
    nextWeek = !future && explicitWeeks == null && s.day < dow;
    if (/\bskip\b/.test(t)) return { kind: 'skip', fromDay: s.day, session: s, nextWeek };
    // Find the next open day this week (not back-to-back with the same focus).
    for (let k = 1; k < 7; k++) {
      const nd = s.day + k; if (nd > 6) break;
      if (passed(nd)) continue;
      if (plan.sessions.some((x) => x.day === nd)) continue;
      return { kind: 'move', fromDay: s.day, to: { day: nd, start: s.start }, session: s, nextWeek };
    }
    return { kind: 'skip', fromDay: s.day, session: s, noRoom: true, nextWeek };
  }

  // Shift later/earlier
  const shift = t.match(/\b(an?|one|two|\d+)\s*(hour|hr|minute|min)s?\s+(later|earlier)\b/);
  if (shift || /\b(push|move|bump)\b.*\b(later|back)\b/.test(t)) {
    const s = sessionFrom() ?? plan.sessions.find((x) => x.day === dow);
    if (!s) return null;
    const time = timeOf(t);
    if (time) return { kind: 'move', fromDay: s.day, to: { day: s.day, start: time }, session: s, nextWeek };
    const n = shift ? (shift[1] === 'a' || shift[1] === 'an' || shift[1] === 'one' ? 1 : shift[1] === 'two' ? 2 : Number(shift[1])) : 1;
    const mins = (shift?.[2]?.startsWith('h') ?? true ? 60 : 1) * n * (shift?.[3] === 'earlier' ? -1 : 1);
    return { kind: 'move', fromDay: s.day, to: { day: s.day, start: toHHMM(toMin(s.start) + mins) }, session: s, nextWeek };
  }

  // Move / reschedule / instead
  if (/\b(move|reschedule|switch|swap|change|do|train|push|put)\b/.test(t)) {
    const target = t.match(new RegExp(`\\b(?:to|on|for|until|till)\\s+${DAY_RE}\\b`)) ?? t.match(new RegExp(`\\b${DAY_RE}\\s+instead\\b`)) ?? t.match(new RegExp(`\\b${DAY_RE}\\b(?=[^a-z]*(?:at\\b|\\d|$))`));
    const s = sessionFrom();
    const time = timeOf(t);
    if (!s || (!target && !time)) return null;
    const day = target ? dayOf(target[1], dow) : s.day;
    if (day === s.day && !time) return { kind: 'none', reply: `${s.focus} is already on ${DAYS[day][0].toUpperCase() + DAYS[day].slice(1)}.` };
    const always = /\b(every|each|always|from now on|permanently)\b/.test(t);
    if (!always && passed(day)) return { kind: 'none', reply: `${DAYS[day][0].toUpperCase() + DAYS[day].slice(1)} already passed this week. Pick a day ahead, or say “every week” to change your regular plan.` };
    if (!always && nextWeek && day < s.day && dow <= day) nextWeek = true;
    return { kind: 'move', fromDay: s.day, to: { day, start: time ?? s.start }, session: s, always, nextWeek };
  }
  return null;
}
