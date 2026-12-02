// v0.12.6: weight trend vs goal pace (W1–W4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trendSeries, weeklyRate, weightProgress, goalPace } from '../src/engines/body/weight-trend.js';

const day = (n) => { const d = new Date(Date.UTC(2026, 10, 1) + n * 864e5); return d.toISOString().slice(0, 10); };
const series = (perWeekKg, days = 35, start = 80, noise = 0) =>
  Array.from({ length: days }, (_, i) => ({ date: day(i), weightKg: start + (perWeekKg / 7) * i + (noise ? Math.sin(i * 1.9) * noise : 0) }));
const today = day(34);

test('trend smooths scale noise', () => {
  const s = trendSeries(series(0, 35, 80, 1));
  const swings = s.map((p) => p.kg), trend = s.map((p) => p.trend);
  const range = (a) => Math.max(...a.slice(10)) - Math.min(...a.slice(10));
  assert.ok(range(trend) < range(swings) / 2);
});

test('one reading per day (last wins) and gaps still work', () => {
  const s = trendSeries([{ date: day(0), weightKg: 80 }, { date: day(0), weightKg: 81 }, { date: day(10), weightKg: 82 }]);
  assert.equal(s.length, 2);
  assert.equal(s[0].kg, 81);
  assert.ok(s[1].trend > 81 && s[1].trend < 82);
});

test('weekly rate tracks a steady gain', () => {
  const r = weeklyRate(trendSeries(series(0.3)), today);
  assert.ok(Math.abs(r - 0.3) < 0.08, `rate ${r}`);
});

test('needs a week of data before giving a rate', () => {
  assert.equal(weeklyRate(trendSeries(series(0.3, 4)), day(3)), null);
  assert.equal(weightProgress(series(0.3, 4), 'muscle', day(3)).status, 'early');
});

test('bulk statuses: on pace, too slow, too fast, wrong way', () => {
  assert.equal(weightProgress(series(0.3), 'muscle', today).status, 'on_track');
  assert.equal(weightProgress(series(0.05), 'muscle', today).status, 'too_slow');
  assert.equal(weightProgress(series(1.0), 'muscle', today).status, 'too_fast');
  assert.equal(weightProgress(series(-0.4), 'muscle', today).status, 'wrong_way');
  assert.equal(weightProgress(series(0.6), 'dirty_bulk', today).status, 'on_track');
});

test('cut and maintain statuses', () => {
  assert.equal(weightProgress(series(-0.6), 'fat_loss', today).status, 'on_track');
  assert.equal(weightProgress(series(-1.5), 'fat_loss', today).status, 'too_fast');
  assert.equal(weightProgress(series(0.4), 'fat_loss', today).status, 'wrong_way');
  assert.equal(weightProgress(series(0.4), 'maintain', today).status, 'gaining');
  assert.equal(weightProgress(series(0), 'maintain', today).status, 'on_track');
});

test('calorie nudge points the right way and is capped', () => {
  const slow = weightProgress(series(0), 'muscle', today);
  assert.ok(slow.calorieNudge > 0 && slow.calorieNudge <= 500 && slow.calorieNudge % 50 === 0);
  assert.ok(weightProgress(series(-0.8), 'muscle', today).calorieNudge === 500);
  assert.ok(weightProgress(series(1.2), 'muscle', today).calorieNudge < 0);
  assert.equal(weightProgress(series(0.3), 'muscle', today).calorieNudge, null);
});

test('projection follows the current rate', () => {
  const wp = weightProgress(series(0.3), 'muscle', today);
  assert.ok(Math.abs(wp.projectKg(4) - (wp.trend + wp.rateKg * 4)) < 1e-9);
  assert.ok(goalPace('unknown').kind === 'hold');
});
