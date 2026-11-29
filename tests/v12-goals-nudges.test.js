// v0.12: unified goals (bulk/dirty bulk/recomp/cut), snacks & dirty-bulk ideas, fuel nudges (N14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTargets } from '../src/engines/nutrition/nutrition.js';
import { GOAL_INFO, BODY_GOALS, goalLabel } from '../src/data/goals.js';
import { GOALS } from '../src/data/models.js';
import { planNudges, hitMessage } from '../src/engines/notifications/nudges.js';
import { suggestFoods } from '../src/engines/nutrition/suggest.js';
import { SUGGESTION_FOODS } from '../src/data/foods/suggestions.js';

const body = { weightKg: 80, heightCm: 180, age: 25, sex: 'male', activityLevel: 'moderate' };

test('every body goal is a valid stored goal with a label', () => {
  for (const g of BODY_GOALS) { assert.ok(GOALS.includes(g), g); assert.notEqual(goalLabel(g), 'Not set'); }
  assert.equal(goalLabel('muscle'), 'Bulk');
  assert.equal(goalLabel('fat_loss'), 'Cut');
});

test('calories order: dirty bulk > bulk > maintain > recomp > cut; recomp has the most protein', () => {
  const t = Object.fromEntries(BODY_GOALS.map((g) => [g, computeTargets({ ...body, goal: g })]));
  assert.ok(t.dirty_bulk.kcal > t.muscle.kcal && t.muscle.kcal > t.maintain.kcal && t.maintain.kcal > t.recomp.kcal && t.recomp.kcal > t.fat_loss.kcal);
  assert.equal(t.recomp.protein, Math.max(...BODY_GOALS.map((g) => t[g].protein)));
  assert.equal(Math.round(t.dirty_bulk.kcal / t.maintain.kcal * 100), 120);
});

test('still growing: no cut, no recomp deficit, no dirty bulk', () => {
  const teen = { ...body, age: 16 };
  assert.equal(computeTargets({ ...teen, goal: 'recomp' }).goalApplied, 'maintain');
  assert.equal(computeTargets({ ...teen, goal: 'fat_loss' }).goalApplied, 'maintain');
  assert.equal(computeTargets({ ...teen, goal: 'dirty_bulk' }).goalApplied, 'muscle');
});

// Minimal catalog for the suggestion engine.
const food = (kcal, protein, extra = {}) => ({ name: 'x', nutrients: { kcal, protein, carbs: 10, fat: 5, fiber: 1, sugars: 2, ...extra }, basisGrams: 100, basisLabel: '100 g' });
const cat = [
  { key: 'drive_thru', food: food(1300, 42), grams: null, label: 'meal', step: 1, roles: ['dirty', 'combo'] },
  { key: 'pizza', food: food(250, 10), grams: 100, label: '2 slices', step: 1, roles: ['dirty'] },
  { key: 'chips', food: food(536, 7), grams: 28, label: '1 oz', step: 1, roles: ['snack', 'dense'] },
  { key: 'cookies', food: food(450, 5), grams: 30, label: '2', step: 1, roles: ['snack', 'treat'] },
  { key: 'rice_cakes', food: food(390, 8), grams: 18, label: '2', step: 1, roles: ['snack', 'light'] },
];

test('dirty bulk gets "Dirty Bulk Ideas" first, combos on top', () => {
  const g = suggestFoods({ targets: { kcal: 3400, protein: 160, carbs: 400, fat: 100, fiber: 35, goalApplied: 'dirty_bulk' }, eaten: { kcal: 800, protein: 60, carbs: 100, fat: 20, fiber: 5 }, weightKg: 80, catalog: cat, hour: 18 });
  assert.equal(g[0].id, 'dirty');
  assert.equal(g[0].items[0].key, 'drive_thru');
});

test('cut snacks never include treats', () => {
  const g = suggestFoods({ targets: { kcal: 2000, protein: 160, carbs: 200, fat: 60, fiber: 30, goalApplied: 'fat_loss' }, eaten: { kcal: 1500, protein: 150, carbs: 150, fat: 40, fiber: 30 }, weightKg: 80, catalog: cat, hour: 16 });
  const snacks = g.find((x) => x.id === 'snacks');
  assert.ok(snacks);
  assert.ok(snacks.items.every((it) => it.key !== 'cookies'));
});

test('every snack/dirty catalog entry points at USDA data or a recipe', () => {
  for (const s of SUGGESTION_FOODS.filter((x) => x.roles.includes('snack') || x.roles.includes('dirty'))) assert.ok(s.id || s.parts, s.key);
});

const T = { kcal: 3000, protein: 160, goalApplied: 'muscle' };
const at = (h, m = 0) => new Date(2026, 10, 28, h, m);

test('behind on a bulk → nudges at the coming checkpoints, with the idea', () => {
  const n = planNudges({ targets: T, eaten: { kcal: 200, protein: 10 }, now: at(9), idea: 'a PB&J (1 sandwich)' });
  assert.deepEqual(n.map((x) => x.time), ['12:30', '16:30', '18:00', '19:30']);
  assert.match(n[0].body, /PB&J/);
});

test('on pace → nothing; past checkpoints are skipped', () => {
  assert.equal(planNudges({ targets: T, eaten: { kcal: 2950, protein: 158 }, now: at(9) }).length, 0);
  const n = planNudges({ targets: T, eaten: { kcal: 300, protein: 20 }, now: at(17) });
  assert.ok(n.every((x) => x.time > '17:00'));
});

test('often missing → two extra checkpoints and comeback tone', () => {
  const n = planNudges({ targets: T, eaten: { kcal: 0, protein: 0 }, now: at(8), loggedDays: 6, hitDays: 1 });
  assert.ok(n.some((x) => x.time === '10:30') && n.some((x) => x.time === '14:30'));
  assert.match(n.find((x) => x.time === '10:30').title, /Comeback|got this|fix/);
});

test('cut: never pushes calories by pace; guards against under-eating late', () => {
  const cut = { kcal: 2000, protein: 170, goalApplied: 'fat_loss' };
  const n = planNudges({ targets: cut, eaten: { kcal: 600, protein: 40 }, now: at(9) });
  assert.ok(!n.some((x) => /behind pace/.test(x.body)));
  assert.ok(n.some((x) => x.key === 'nudge-2000'));
  assert.ok(n.some((x) => x.key === 'nudge-protein'));
});

test('hit message when both targets are done', () => {
  assert.match(hitMessage({ targets: T, eaten: { kcal: 3000, protein: 160 } }).title, /Targets hit/);
  assert.equal(hitMessage({ targets: T, eaten: { kcal: 1000, protein: 50 } }), null);
});
