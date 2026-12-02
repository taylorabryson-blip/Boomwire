/**
 * Weight trend (W1–W4). Pure functions; see docs/CALCULATIONS.md.
 *
 * W1 Trend weight — scale readings swing 1–2 kg with water and food, so we
 *    smooth them: trend += (1 − 0.9^days) × (reading − trend). (Hacker's Diet
 *    style, 10% per day, adjusted for gaps between weigh-ins.)
 * W2 Weekly rate — least-squares slope of the trend over the last 28 days
 *    (needs ≥ 3 weigh-ins spread over ≥ 7 days).
 * W3 Goal pace — healthy rate for the goal, as % of body weight per week.
 * W4 Calorie nudge — 1 kg of body weight ≈ 7,700 kcal, so a rate gap of
 *    g kg/week ≈ g × 7700 / 7 kcal/day. Rounded to 50, capped at ±500.
 */
const DAY = 864e5;
const toDays = (a, b) => (Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / DAY;

/** % of body weight per week [low, high]. kind drives the wording. */
export const GOAL_PACE = {
  muscle: { lo: 0.25, hi: 0.5, kind: 'gain' },
  dirty_bulk: { lo: 0.5, hi: 1.0, kind: 'gain' },
  performance: { lo: 0, hi: 0.25, kind: 'gain' },
  recomp: { lo: -0.25, hi: 0.1, kind: 'hold' },
  fat_loss: { lo: -1.0, hi: -0.5, kind: 'lose' },
  maintain: { lo: -0.15, hi: 0.15, kind: 'hold' },
  consistency: { lo: -0.15, hi: 0.15, kind: 'hold' },
};
export const goalPace = (goal) => GOAL_PACE[goal] ?? GOAL_PACE.maintain;

/** W1: [{date, kg}] sorted → same with .trend. One reading per day (last wins). */
export function trendSeries(entries) {
  const byDay = new Map();
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) if (e.weightKg != null) byDay.set(e.date, e.weightKg);
  const out = [];
  let t = null, prev = null;
  for (const [date, kg] of byDay) {
    if (t == null) t = kg;
    else { const d = Math.max(1, toDays(prev, date)); t += (1 - 0.9 ** d) * (kg - t); }
    out.push({ date, kg, trend: t });
    prev = date;
  }
  return out;
}

/** W2: kg per week from the trend over the last `window` days, or null. */
export function weeklyRate(series, today, window = 28) {
  const pts = series.filter((p) => toDays(p.date, today) <= window && toDays(p.date, today) >= 0);
  if (pts.length < 3 || toDays(pts[0].date, pts.at(-1).date) < 7) return null;
  const xs = pts.map((p) => toDays(pts[0].date, p.date)), ys = pts.map((p) => p.trend);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? (num / den) * 7 : null;
}

/**
 * Everything the screens need. bodyMetrics: raw store rows.
 * @returns {null | {series, latest, trend, rateKg, ratePct, pace:{loKg,hiKg,kind}, status, calorieNudge, projectKg(weeks), startDate}}
 */
export function weightProgress(bodyMetrics, goal, today) {
  const series = trendSeries(bodyMetrics);
  if (!series.length) return null;
  const last = series.at(-1);
  const p = goalPace(goal);
  const base = last.trend;
  const loKg = (p.lo / 100) * base, hiKg = (p.hi / 100) * base;
  const rateKg = weeklyRate(series, today);
  let status = 'early';
  if (rateKg != null) {
    const slack = 0.02 * base / 100; // ignore noise under 0.02%/wk
    const below = rateKg < loKg - slack, above = rateKg > hiKg + slack;
    if (!below && !above) status = 'on_track';
    else if (p.kind === 'hold') status = above ? 'gaining' : 'losing';
    else if (p.kind === 'gain') status = below ? (rateKg < -slack ? 'wrong_way' : 'too_slow') : 'too_fast';
    else status = above ? (rateKg > slack ? 'wrong_way' : 'too_slow') : 'too_fast';
  }
  const mid = (loKg + hiKg) / 2;
  let calorieNudge = null;
  if (rateKg != null && status !== 'on_track') {
    const raw = ((mid - rateKg) * 7700) / 7;
    calorieNudge = Math.max(-500, Math.min(500, Math.round(raw / 50) * 50));
    if (Math.abs(calorieNudge) < 100) calorieNudge = null;
  }
  return {
    series, latest: last.kg, latestDate: last.date, trend: last.trend, rateKg,
    ratePct: rateKg == null ? null : (rateKg / base) * 100,
    pace: { loKg, hiKg, kind: p.kind, lo: p.lo, hi: p.hi },
    status, calorieNudge,
    projectKg: (weeks) => base + (rateKg ?? mid) * weeks,
    startDate: series[0].date,
    weighedToday: last.date === today,
  };
}

export const STATUS_TEXT = {
  on_track: { label: 'On pace', color: '#30d158' },
  too_slow: { label: 'Too slow', color: '#ff9f0a' },
  too_fast: { label: 'Too fast', color: '#ffd60a' },
  wrong_way: { label: 'Wrong way', color: '#ff453a' },
  gaining: { label: 'Creeping up', color: '#ff9f0a' },
  losing: { label: 'Dropping', color: '#ff9f0a' },
  early: { label: 'Building trend', color: '#8e8e93' },
};
