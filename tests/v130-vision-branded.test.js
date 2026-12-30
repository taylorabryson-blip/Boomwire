// v0.13.0: snap-a-meal picking (V3) and the USDA Branded database helpers (N19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickFoods } from '../src/services/vision/food-vision.js';
import { fromBrandedRow, words } from '../src/services/nutrition/branded-db.js';

const L = [
  { n: 'green beans', q: 'green beans', h: 'green_beans', nb: [1] },
  { n: 'Green beans (Southern style)', q: 'Green beans (Southern style)', h: 'green_beans', nb: [0] },
  { n: 'Fried chicken thigh', q: 'Fried chicken thigh', h: 'fried_chicken_thigh', nb: [3] },
  { n: 'chicken thigh', q: 'chicken thigh', nb: [2] },
  { n: 'Cornbread', q: 'Cornbread', h: 'cornbread' },
  { n: 'an empty plate', q: '', x: 1 },
];
const boxes = [{ x: 0, y: 0, w: 1, h: 1 }, ...Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * 0.25, y: Math.floor(i / 3) * 0.25, w: 0.5, h: 0.5 }))];
const p = (...v) => Float32Array.from(v);

test('look-alike names pool their score and are listed once', () => {
  const P = [p(0.2, 0.2, 0.1, 0.1, 0.3, 0.1), ...Array(9).fill(p(0.3, 0.3, 0.1, 0.1, 0.1, 0.1))];
  const r = pickFoods(P, L, boxes);
  assert.equal(r.items[0].label.h, 'green_beans');
  assert.equal([...r.items, ...r.maybe].filter((x) => x.label.h === 'green_beans').length, 1);
});

test('a food found in one part of the photo gets a box there', () => {
  const crops = Array(9).fill(p(0, 0, 0, 0, 0.1, 0.9));
  crops[0] = p(0, 0, 0.5, 0.4, 0.05, 0.05);
  const r = pickFoods([p(0, 0, 0.45, 0.35, 0.1, 0.1), ...crops], L, boxes);
  assert.equal(r.items[0].label.n, 'Fried chicken thigh');
  assert.deepEqual(r.items[0].box, { x: 0, y: 0, w: 0.5, h: 0.5 });
});

test('the generic look-alike shows the home-cooking name', () => {
  const r = pickFoods([p(0, 0, 0.1, 0.8, 0.05, 0.05), ...Array(9).fill(p(0, 0, 0, 0, 0, 1))], L, boxes);
  assert.equal(r.items[0].label.n, 'Fried chicken thigh');
});

test('only the best is listed; others are offered, not logged', () => {
  const P = [p(0.05, 0.05, 0.45, 0.05, 0.35, 0.05), ...Array(9).fill(p(0, 0, 0, 0, 0, 1))];
  const r = pickFoods(P, L, boxes);
  assert.equal(r.items.length, 1);
  assert.equal(r.maybe[0].label.n, 'Cornbread');
});

test('no food in the photo → nothing to log', () => {
  const P = Array(10).fill(p(0.02, 0.02, 0.02, 0.02, 0.02, 0.9));
  const r = pickFoods(P, L, boxes);
  assert.equal(r.notFood, true);
  assert.equal(r.items.length, 0);
});

test('the shipped labels and embeddings line up', () => {
  const labels = JSON.parse(readFileSync(new URL('../assets/vision/labels.json', import.meta.url)));
  const bin = readFileSync(new URL('../assets/vision/text-emb.bin', import.meta.url));
  assert.equal(bin.length, labels.length * 512);
  assert.ok(labels.length > 500);
  assert.ok(labels.filter((l) => l.h).length >= 60, 'home cooking dishes are recognisable');
  for (const l of labels) for (const j of l.nb ?? []) assert.ok(labels[j] && !labels[j].x);
});

test('branded rows become foods per 100 g with a serving', () => {
  const f = fromBrandedRow([1, 'Doritos, Flamas, Tortilla Chips', 'Doritos', 500, 7.1, 60.7, 25, 3.6, 3.6, 714, 3.6, 28, '1 ONZ', '0028400090858', 0]);
  assert.equal(f.name, 'Flamas, Tortilla Chips');
  assert.equal(f.basisGrams, 100);
  assert.deepEqual(f.portions[0], ['1 serving (1 oz)', 28]);
  assert.equal(f.sourceId, 'b:1');
  assert.equal(f.source, 'usda');
  const d = fromBrandedRow([2, 'Lemonade', 'Calypso', 51, 0, 12.7, 0, null, 12, 4, 0, 237, '8 OZA', '', 1]);
  assert.equal(d.basisLabel, '100 ml');
  assert.equal(d.drinkMl, 100);
});

test('search words skip filler and numbers', () => {
  assert.deepEqual(words("Kroger 2% Milk, Inc."), ['kroger', 'milk']);
  assert.deepEqual(words("Andy Capp's hot fries"), ['andy', 'capps', 'hot', 'fries']);
});

test('branded index files exist for common words', () => {
  for (const f of ['i/che.json', 'i/mil.json', 'b/858.json', 'meta.json']) readFileSync(new URL(`../assets/foods-db/v1/${f}`, import.meta.url));
});
