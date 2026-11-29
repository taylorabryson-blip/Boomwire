/**
 * N14 — Fuel nudges & encouragement.
 *
 * Checkpoints through the day compare what's eaten with how much of the day's
 * target "should" be in by then (an even spread from breakfast to dinner).
 * A nudge fires only when you're clearly behind, with a concrete idea sized to
 * the gap. People who often miss their calories (hit on ≤ 3 of their last 7
 * logged days) get two extra checkpoints and the "comeback" tone.
 *
 * Goal-aware:
 *  - gaining (bulk, dirty bulk, performance): calorie AND protein nudges.
 *  - cut / recomp: protein nudges, plus one "don't under-eat" nudge if the day
 *    is far below target late (very low intake costs muscle). Never "eat less".
 *  - maintain / consistency: gentle calorie + protein nudges.
 * Hitting the target cancels every remaining nudge.
 */
import { GOAL_INFO } from '../../data/goals.js';

// [hh:mm, share of target expected by then]
const BASE = [['12:30', 0.30], ['16:30', 0.55], ['19:30', 0.80]];
const EXTRA = [['10:30', 0.15], ['14:30', 0.45]];
const PROTEIN_AT = ['18:00', 0.65];

const pickLine = (list, seed) => list[Math.abs(seed) % list.length];

export function nudgeCheckpoints(struggling) {
  return [...(struggling ? EXTRA : []), ...BASE].sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * @returns [{ key, time:'HH:MM', title, body }] for checkpoints still ahead today
 * where the person will be behind *if nothing else gets logged*.
 */
export function planNudges({ targets, eaten, now = new Date(), hitDays = null, loggedDays = null, idea = null, name = null }) {
  if (!targets || targets.missing || !targets.kcal) return [];
  const goal = targets.goalApplied ?? 'maintain';
  const kind = GOAL_INFO[goal]?.kind ?? 'hold';
  const struggling = loggedDays >= 3 && hitDays != null && hitDays <= 3;
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const kLeft = Math.round(targets.kcal - eaten.kcal);
  const pLeft = Math.round(targets.protein - eaten.protein);
  if (kLeft <= targets.kcal * 0.05 && pLeft <= 10) return [];
  const hey = name ? `${name}, ` : '';
  const seed = now.getDate();
  const out = [];
  const ideaText = idea ? ` Try: ${idea}.` : '';

  if (kind === 'gain' || kind === 'hold') {
    for (const [t, share] of nudgeCheckpoints(struggling)) {
      if (t <= hhmm) continue;
      const due = Math.round(targets.kcal * share);
      if (eaten.kcal >= due * 0.85) continue; // on pace for that checkpoint
      const behind = due - Math.round(eaten.kcal);
      const late = t >= '19:00';
      const title = late
        ? pickLine(kind === 'gain' ? ['Close the day strong 💪', 'One more meal, champ', 'Finish the bulk today'] : ['Still room to eat', 'Finish your fuel'], seed)
        : struggling
          ? pickLine(['Comeback day starts now', 'You’ve got this today', 'Let’s fix the pattern'], seed)
          : pickLine(['Fuel check', 'Time to eat', 'Keep the tank full'], seed);
      const body = late
        ? `${hey}${kLeft} kcal and ${Math.max(0, pLeft)} g protein to go.${ideaText}`
        : `${hey}you’re about ${behind} kcal behind pace.${ideaText} ${kind === 'gain' ? 'Muscle is built in the kitchen too.' : ''}`.trim();
      out.push({ key: `nudge-${t.replace(':', '')}`, time: t, title, body });
    }
  } else {
    // Cut / recomp: don't push calories, guard against under-eating late.
    if ('20:00' > hhmm && eaten.kcal < targets.kcal * 0.6) {
      out.push({ key: 'nudge-2000', time: '20:00', title: 'Don’t under-eat today',
        body: `${hey}you’re ${kLeft} kcal under. Eating too little costs muscle on a cut. A real meal with protein helps.${ideaText}` });
    }
  }
  // Protein for everyone (but never for minors' cut — they never cut).
  const [pt, pShare] = PROTEIN_AT;
  if (pt > hhmm && eaten.protein < targets.protein * pShare * 0.9 && pLeft >= 20) {
    out.push({ key: 'nudge-protein', time: pt, title: pickLine(['Protein check', 'Feed the muscle', 'Protein gap'], seed),
      body: `${hey}${pLeft} g protein left today. Chicken, Greek yogurt, eggs or a shake close it fast.` });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Encouragement when a target is hit (shown in-app right away). */
export function hitMessage({ targets, eaten, streak = 0 }) {
  if (!targets?.kcal) return null;
  const kind = GOAL_INFO[targets.goalApplied]?.kind;
  const calHit = eaten.kcal >= targets.kcal * 0.95 && (kind !== 'lose' || eaten.kcal <= targets.kcal * 1.1);
  const proHit = eaten.protein >= targets.protein * 0.95;
  if (calHit && proHit) return { title: 'Targets hit 🎯', body: streak > 1 ? `${streak} days in a row. That’s how bodies change.` : 'Calories and protein done. That’s a win.' };
  if (proHit) return { title: 'Protein done 💪', body: 'Every gram counted today.' };
  if (calHit && kind === 'gain') return { title: 'Calories hit', body: 'The bulk is working because you are.' };
  return null;
}
