/**
 * Cratos's brain: a free AI model with no key, plus live web facts.
 *  1. Our server (hercules-coach) looks things up (Wikipedia, DuckDuckGo) and
 *     writes the coach instructions with this person's data.
 *  2. The phone asks the free model (Pollinations) directly, so each person
 *     uses their own free quota.
 *  3. If that's busy, the server asks instead. If everything is down, the
 *     built-in rules answer (the caller handles that), so Cratos never breaks.
 * What's sent: the recent chat and a short summary of your plan, goal and today's
 * numbers. Nothing is stored on the server.
 */
import * as repo from './storage/repository.js';
import { activeTargets, waterGoal } from './nutrition/log.js';
import { totals } from '../engines/nutrition/nutrition.js';
import { approxAge, isDeveloping } from '../data/models.js';
import { GOAL_INFO } from '../data/goals.js';
import { localDateKey, addDays } from '../utils/dates.js';
import { DAY_NAMES, fmt12, toMin } from '../engines/coach/parser.js';

export const COACH_ENDPOINT = 'https://pwsrrxtugjvnvstzbnps.supabase.co/functions/v1/hercules-coach';
const MODEL_URL = 'https://text.pollinations.ai/openai';

function withTimeout(ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; }

/** A compact, plain-text picture of this person for the model. */
export async function buildContext(now = new Date()) {
  const today = localDateKey(now);
  const [profile, settings, targets, food, metrics, plan, workouts, water] = await Promise.all([
    repo.getProfile(), repo.getSettings(), activeTargets().catch(() => null), repo.listByDate('foodLogs', today),
    repo.list('bodyMetrics'), repo.get('coach', 'plan').catch(() => null), repo.list('workouts').catch(() => []),
    repo.listByDate('hydrationLogs', today).catch(() => []),
  ]);
  const L = [];
  const age = approxAge(profile, now);
  const w = metrics.filter((m) => m.weightKg != null).sort((a, b) => b.date.localeCompare(a.date));
  const metric = settings.units === 'metric';
  const kg = (v) => (metric ? `${Math.round(v * 10) / 10} kg` : `${Math.round(v * 2.20462)} lb`);
  L.push(`Now: ${now.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}. Units: ${metric ? 'metric' : 'US'}.`);
  if (profile.displayName) L.push(`Name: ${profile.displayName}`);
  L.push(`Profile: ${[age && `${age} years old`, profile.sex, profile.heightCm && `${Math.round(profile.heightCm)} cm`, w[0] && kg(w[0].weightKg), profile.experience && `${profile.experience} lifter`].filter(Boolean).join(', ') || 'not filled in'}`);
  if (isDeveloping(profile, now)) L.push('Still growing (under 19): never suggest cutting calories, dieting or fat-loss tricks; focus on eating enough, sleep and good technique.');
  if (w.length >= 2) {
    const old = w.find((x) => x.date <= addDays(today, -28)) ?? w[w.length - 1];
    if (old !== w[0]) L.push(`Weight trend: ${kg(old.weightKg)} on ${old.date} → ${kg(w[0].weightKg)} now`);
  }
  const g = targets?.goalApplied ?? profile.goal;
  if (g) L.push(`Goal: ${GOAL_INFO[g]?.label ?? g} (${GOAL_INFO[g]?.blurb ?? ''})`);
  if (targets && !targets.missing) {
    const t = totals(food);
    L.push(`Today's food so far: ${Math.round(t.kcal)} of ${targets.kcal} kcal, ${Math.round(t.protein)} of ${targets.protein} g protein, ${Math.round(t.carbs)} g carbs, ${Math.round(t.fat)} g fat`);
    if (food.length) L.push(`Ate today: ${food.slice(-8).map((e) => e.name.split(',')[0]).join(', ')}`);
    // How often they hit calories this past week.
    const days = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => repo.listByDate('foodLogs', addDays(today, -n))));
    const logged = days.filter((d) => d.length);
    if (logged.length) {
      const hit = logged.filter((d) => totals(d).kcal >= targets.kcal * 0.9).length;
      L.push(`Last 7 days: logged ${logged.length} days, hit calories on ${hit}`);
    }
  }
  const wg = await waterGoal(settings).catch(() => null);
  if (wg?.ml) L.push(`Water today: ${Math.round(water.reduce((s, x) => s + (x.amountMl ?? 0), 0))} of ${Math.round(wg.ml)} mL`);
  if (plan?.sessions?.length) {
    L.push(`This week's training: ${plan.sessions.map((s) => `${DAY_NAMES[s.day].slice(0, 3)} ${s.focus}${s.start ? ` ${fmt12(toMin(s.start))}` : ''}`).join('; ')}`);
  }
  const recent = workouts.filter((x) => x.endTime || x.startTime).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 4);
  if (recent.length) L.push(`Recent workouts: ${recent.map((x) => `${x.date} ${x.name ?? x.focus ?? 'workout'}`).join('; ')}`);
  return L.join('\n');
}

async function prepare(messages, context) {
  const t = withTimeout(9000);
  try {
    const r = await fetch(COACH_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: t.signal,
      body: JSON.stringify({ messages, context, today: localDateKey(), prepare: true }) });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { t.done(); }
}

async function direct(system, messages) {
  const t = withTimeout(30000);
  try {
    const r = await fetch(MODEL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: t.signal,
      body: JSON.stringify({ model: 'openai', messages: [{ role: 'system', content: system }, ...messages], private: true, referrer: 'hercules' }) });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; } finally { t.done(); }
}

async function viaServer(messages, context) {
  const t = withTimeout(35000);
  try {
    const r = await fetch(COACH_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: t.signal,
      body: JSON.stringify({ messages, context, today: localDateKey() }) });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { t.done(); }
}

/** Clean model text for a chat bubble: no markdown symbols. */
const SECRET = [/\bsk-[A-Za-z0-9_-]{16,}/g, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:service_role|SUPABASE_[A-Z_]+|VAPID[_ ]?PRIVATE[A-Z_]*|cron_secret)\b[^\n]*/gi, /\bAKIA[0-9A-Z]{16}\b/g, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, /\bAIza[0-9A-Za-z_-]{30,}\b/g];
/** Hide anything that looks like a key or token, whatever the model said. */
export const redact = (t) => SECRET.reduce((s, re) => s.replace(re, '[hidden]'), String(t));

export function tidy(text) {
  return redact(text).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^\s*[*•]\s+/gm, '- ').replace(/\n{3,}/g, '\n\n').trim();
}

/** Only show sources the answer actually used (a title word appears in it). */
export function usedSources(sources, text) {
  const t = String(text).toLowerCase();
  return (sources ?? []).filter((x) => String(x.title).toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length > 3 && !/^(list|from|with|that|this|what)$/.test(w) && t.includes(w)));
}

/**
 * Ask the brain. history: [{role:'user'|'kratos', text}] (oldest first, last is the question).
 * Returns { text, sources } or null when offline/unavailable.
 */
export async function askBrain(history) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const messages = history.slice(-12).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.text).slice(0, 2000) }));
  const context = (await buildContext()).replace(/[<>]/g, '');
  const prep = await prepare(messages, context);
  if (prep?.system) {
    const text = await direct(prep.system, messages);
    if (text) return { text: tidy(text), sources: usedSources(prep.sources, text) };
  }
  const s = await viaServer(messages, context);
  return s?.reply ? { text: tidy(s.reply), sources: usedSources(s.sources, s.reply) } : null;
}
