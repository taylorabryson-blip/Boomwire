// v0.11: drinks library (whole-container servings) and the extended nutrient model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRINKS, DRINK_CATEGORIES } from '../src/data/foods/drinks.js';
import { NUTRIENT_KEYS, EXTRA_NUTRIENTS, validateNutrients } from '../src/data/models.js';
import { drinkSummary } from '../src/services/nutrition/drinks.js';

const usda = new Map(JSON.parse(readFileSync(new URL('../src/data/foods/usda-sr-legacy.json', import.meta.url))).foods.map((r) => [r[0], r]));
const cats = new Set(DRINK_CATEGORIES.map(([c]) => c));

test('drinks: unique keys, real categories, sensible container sizes', () => {
  const keys = new Set();
  for (const d of DRINKS) {
    assert.ok(!keys.has(d.key), d.key); keys.add(d.key);
    assert.ok(cats.has(d.cat), `${d.key} cat`);
    assert.ok(d.ml >= 200 && d.ml <= 1000, `${d.key} ml ${d.ml}`);
    assert.ok(d.container, `${d.key} container`);
  }
  assert.ok(DRINKS.length >= 30);
});

test('drinks: label values pass validation; USDA ids exist', () => {
  for (const d of DRINKS) {
    if (d.src === 'usda') { assert.ok(usda.has(d.usda), `${d.key} usda ${d.usda}`); continue; }
    for (const n of d.variants ? d.variants.map((v) => v.n) : [d.n]) {
      assert.deepEqual(validateNutrients(n), [], d.key);
      for (const k of Object.keys(n)) assert.ok(NUTRIENT_KEYS.includes(k), `${d.key}: ${k}`);
    }
  }
});

test('drinks: electrolyte drinks list sodium or potassium; energy drinks list caffeine', () => {
  for (const d of DRINKS.filter((x) => x.cat === 'electrolyte' && x.n)) assert.ok(d.n.sodium != null || d.n.potassium != null, d.key);
  for (const d of DRINKS.filter((x) => x.cat === 'energy')) assert.ok((d.n?.caffeine ?? d.add?.caffeine) > 0, d.key);
});

test('extra nutrients: every optional key has a label and unit', () => {
  for (const k of Object.keys(EXTRA_NUTRIENTS)) assert.ok(NUTRIENT_KEYS.includes(k));
  assert.deepEqual(validateNutrients({ kcal: 10, protein: 0, carbs: 0, fat: 0, caffeine: -1 }).length, 1);
});

test('drinkSummary leads with what matters', () => {
  const f = { drinkMl: 473, nutrients: { kcal: 0, protein: 0, caffeine: 300, sodium: 40, potassium: 65, sugars: 0 } };
  assert.match(drinkSummary(f), /300 mg caffeine/);
  const p = { drinkMl: 414, nutrients: { kcal: 230, protein: 42, sodium: 260, potassium: 700 } };
  assert.match(drinkSummary(p), /42 g protein/);
});
