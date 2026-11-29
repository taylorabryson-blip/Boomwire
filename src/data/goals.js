/**
 * Body goals (N1). One list for every screen. Muscle gets built in all of them
 * when you train; the goal decides what your body weight does.
 *   adj — calories vs maintenance (TDEE); ppk — protein g per kg body weight.
 * Conventions from sports-nutrition practice, not guarantees.
 */
export const GOAL_INFO = {
  muscle: { label: 'Bulk', blurb: 'Build muscle, gain weight slowly', adj: 0.10, ppk: 1.8, kind: 'gain' },
  dirty_bulk: { label: 'Dirty Bulk', blurb: 'Gain fast. Every calorie counts; some fat comes with it', adj: 0.20, ppk: 1.8, kind: 'gain' },
  recomp: { label: 'Recomp', blurb: 'Lose fat and build muscle at the same time', adj: -0.05, ppk: 2.2, kind: 'recomp' },
  fat_loss: { label: 'Cut', blurb: 'Lose fat, keep your muscle', adj: -0.15, ppk: 2.0, kind: 'lose' },
  maintain: { label: 'Maintain', blurb: 'Hold your weight', adj: 0, ppk: 1.4, kind: 'hold' },
  performance: { label: 'Performance', blurb: 'Fuel hard training', adj: 0.05, ppk: 1.6, kind: 'gain' },
  consistency: { label: 'Consistency', blurb: 'Build the habit first', adj: 0, ppk: 1.4, kind: 'hold' },
};
/** The body goals people pick (in order). */
export const BODY_GOALS = ['muscle', 'dirty_bulk', 'recomp', 'fat_loss', 'maintain'];
export const goalLabel = (g) => GOAL_INFO[g]?.label ?? 'Not set';
export const isGaining = (g) => GOAL_INFO[g]?.kind === 'gain';
export const pct = (g) => { const a = GOAL_INFO[g]?.adj ?? 0; return a === 0 ? 'at maintenance' : `${a > 0 ? '+' : '−'}${Math.round(Math.abs(a) * 100)}%`; };
