/**
 * Keeps today's fuel nudges (N14) in sync with what's been logged. Runs on app
 * open and after every food entry; the push server delivers them even when the
 * app is closed. Also celebrates in-app when a target is hit.
 */
import * as repo from '../storage/repository.js';
import { activeTargets } from '../nutrition/log.js';
import { totals } from '../../engines/nutrition/nutrition.js';
import { planNudges, hitMessage } from '../../engines/notifications/nudges.js';
import { DEFAULT_REMINDERS } from '../../engines/notifications/schedule.js';
import { schedulePush, cancelPush } from './push.js';
import { localDateKey, addDays } from '../../utils/dates.js';

const KEYS = ['nudge-1030', 'nudge-1230', 'nudge-1430', 'nudge-1630', 'nudge-1930', 'nudge-2000', 'nudge-protein'];
const SIG = 'hercules:nudges';
const HIT = 'hercules:hit';

/** How often calories were hit over the last 7 logged days. */
export async function recentHitRate(targets, today = localDateKey()) {
  const days = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => repo.listByDate('foodLogs', addDays(today, -n))));
  const logged = days.filter((d) => d.length);
  return { loggedDays: logged.length, hitDays: logged.filter((d) => totals(d).kcal >= targets.kcal * 0.9).length };
}

let timer = null;
export function refreshNudgesSoon(ms = 2500) { clearTimeout(timer); timer = setTimeout(() => refreshNudges().catch(() => {}), ms); }

export async function refreshNudges(now = new Date()) {
  const today = localDateKey(now);
  const [settings, profile, targets, food] = await Promise.all([repo.getSettings(), repo.getProfile(), activeTargets(), repo.listByDate('foodLogs', today)]);
  const prefs = { ...DEFAULT_REMINDERS, ...(settings.reminders ?? {}) };
  const eaten = totals(food);
  let list = [];
  if (prefs.fuel?.enabled !== false && targets && !targets.missing) {
    const rate = await recentHitRate(targets, today);
    let idea = null;
    try { const { suggestionsForToday } = await import('../nutrition/suggest.js'); const g = await suggestionsForToday(today); const it = g[0]?.items?.[0]; if (it) idea = `${it.food.name.split(',')[0].toLowerCase()} (${it.portionText})`; } catch { /* optional */ }
    list = planNudges({ targets, eaten, now, ...rate, idea, name: profile.displayName?.split(' ')[0] ?? null });
    if (list.length && rate.loggedDays >= 3 && rate.hitDays <= 3) import('./push.js').then((m) => m.offerPush('Let Cratos nudge you when you’re behind on calories')).catch(() => {});
  }
  // Only talk to the server when the plan changed.
  const sig = JSON.stringify([today, list.map((n) => [n.key, n.body])]);
  let prev = null; try { prev = localStorage.getItem(SIG); } catch { /* */ }
  if (sig !== prev) {
    const keep = new Set(list.map((n) => n.key));
    for (const k of KEYS) if (!keep.has(k)) cancelPush(k);
    for (const n of list) {
      const [h, m] = n.time.split(':').map(Number);
      const at = new Date(now); at.setHours(h, m, 0, 0);
      schedulePush(n.key, at, { title: n.title, body: n.body, url: '#/food-ideas' });
    }
    try { localStorage.setItem(SIG, sig); } catch { /* */ }
  }
  // In-app celebration, once per kind per day.
  const hit = hitMessage({ targets, eaten });
  if (hit) {
    let seen = ''; try { seen = localStorage.getItem(HIT) || ''; } catch { /* */ }
    const id = `${today}:${hit.title}`;
    if (!seen.includes(id)) {
      try { localStorage.setItem(HIT, `${seen.split('|').filter((x) => x.startsWith(today)).join('|')}|${id}`); } catch { /* */ }
      const { toast } = await import('../../components/overlays.js');
      toast(hit.title, { iconName: 'trophy', subtitle: hit.body });
    }
  }
  return list;
}

/** Start: on open and whenever food changes. */
export function startNudges() {
  refreshNudgesSoon(4000);
  repo.onChange(({ store }) => { if (store === 'foodLogs' || store === 'profile' || store === 'settings') refreshNudgesSoon(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshNudgesSoon(1500); });
}
