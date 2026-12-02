// v0.12.1: injection hardening + scheduling up to 12 weeks ahead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, sanitizeRecord } from '../src/data/models.js';
import { safeUrl } from '../src/components/dom.js';
import { redact } from '../src/services/brain.js';
import { extractWhen, parseScheduleCommand, applyOps, withUids } from '../src/engines/coach/week.js';
import { buildReminders, DEFAULT_REMINDERS } from '../src/engines/notifications/schedule.js';
import { buildPlanICS } from '../src/services/calendar/ics.js';

test('stored text never keeps HTML brackets or control characters', () => {
  assert.equal(cleanText('<img src=x onerror=alert(1)>Chicken'), 'img src=x onerror=alert(1)Chicken');
  assert.equal(cleanText('Rice\u0000‮ bowl'), 'Rice bowl');
  const p = sanitizeRecord('profile', { displayName: '<script>alert(1)</script> Tay’lor-Jo 😀' });
  assert.equal(p.displayName, 'scriptalert1script Tay’lor-Jo');
  assert.equal(sanitizeRecord('profile', { displayName: '<><>' }).displayName, null);
});

test('links only allow safe schemes', () => {
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x']) assert.equal(safeUrl(bad), '#', bad);
  for (const ok of ['https://en.wikipedia.org/wiki/Banana', '#/kratos', 'assets/food/f-banana.webp', 'data:image/jpeg;base64,AAAA']) assert.equal(safeUrl(ok), ok);
});

test('AI replies can never leak anything that looks like a key', () => {
  const out = redact('here: sk-abcdefghijklmnop1234 and eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdefghij and SUPABASE_SERVICE_ROLE_KEY=xyz');
  assert.ok(!/sk-abc|eyJhbGci|xyz/.test(out), out);
});

const now = new Date(2026, 10, 29, 9); // Sunday Nov 29 2026
const plan = withUids({ sessions: [
  { focus: 'Upper', day: 0, start: '18:00', end: '19:00', exercises: [] },
  { focus: 'Legs', day: 2, start: '18:00', end: '19:00', exercises: [] },
  { focus: 'Upper', day: 4, start: '18:00', end: '19:00', exercises: [] }] });

test('dates and "in N weeks" are understood', () => {
  assert.deepEqual(extractWhen('move legs to friday in 3 weeks', now), { text: 'move legs to friday', weeks: 3 });
  assert.equal(extractWhen('move upper to dec 18 at 7pm', now).weeks, 3);
  assert.equal(extractWhen('move upper to 12/26', now).text, 'move upper to saturday');
  assert.equal(extractWhen('skip legs the week after next', now).weeks, 2);
});

test('chat can move or skip a session weeks ahead, capped at 12', () => {
  const m = parseScheduleCommand('move legs to friday at 7am in 3 weeks', plan, now);
  assert.equal(m.kind, 'move'); assert.equal(m.weeksAhead, 3); assert.deepEqual(m.to, { day: 4, start: '07:00' });
  const s = parseScheduleCommand('skip legs in 5 weeks', plan, now);
  assert.equal(s.kind, 'skip'); assert.equal(s.weeksAhead, 5);
  assert.match(parseScheduleCommand('move legs to friday in 20 weeks', plan, now).reply, /12 weeks/);
});

test('reminders and calendar follow changes many weeks out', () => {
  const ops = [{ t: 'skip', uid: plan.sessions[1].uid, wk: '2027-01-04' }, { t: 'move', uid: plan.sessions[0].uid, day: 5, start: '10:00', wk: '2027-02-15' }];
  const p = { ...applyOps(plan, []), base: { sessions: plan.sessions }, week: { ops } };
  const r = buildReminders({ ...DEFAULT_REMINDERS, workout: { enabled: true, lead: 30 } }, p, now);
  assert.ok(r.find((x) => x.id === 'workout-2').except.includes('2027-01-06'));
  assert.ok(r.some((x) => x.dates?.includes('2027-02-20') && x.time === '09:30'));
  const ics = buildPlanICS(p, now);
  assert.match(ics, /EXDATE:20270106T180000/);
  assert.match(ics, /DTSTART:20270220T100000/);
});

// v0.12.3: barcodes from QR codes, sandwich builder, drink flavors.
import { gtinFrom } from '../src/screens/nutrition/scanner.js';
import { sandwichName, SANDWICH_PARTS } from '../src/data/foods/sandwich.js';
import { sumParts } from '../src/screens/nutrition/sandwich-sheet.js';
import { DRINKS } from '../src/data/foods/drinks.js';

test('barcode/QR → product number', () => {
  assert.equal(gtinFrom('028400090858'), '028400090858');
  assert.equal(gtinFrom('https://id.gs1.org/01/00028400090858/10/ABC'), '0028400090858');
  assert.equal(gtinFrom('https://example.com/menu'), null);
});

test('sandwich names and totals', () => {
  const P = (group, key, count) => ({ ...SANDWICH_PARTS[group].items.find((i) => i.key === key), group, count });
  assert.equal(sandwichName([P('bread', 'sourdough', 1), P('protein', 'turkey', 3), P('cheese', 'swiss', 1)]), 'Turkey & Swiss on Sourdough');
  assert.equal(sandwichName([P('bread', 'white', 1), P('protein', 'pb', 2), P('spreads', 'jelly', 1)]), 'PB&J on White bread');
  const rows = new Map([[174924, { nutrients: { kcal: 266, protein: 7.6, carbs: 49, fat: 3.3 } }]]);
  assert.equal(sumParts([P('bread', 'white', 1)], rows).kcal, Math.round(266 * 58 / 100 * 10) / 10);
});

test('Calypso flavors each have their own label numbers', () => {
  const c = DRINKS.find((d) => d.key === 'calypso');
  assert.ok(c.variants.length >= 6);
  assert.notEqual(c.variants.find((v) => v.flavor === 'Strawberry').n.kcal, c.variants.find((v) => v.flavor === 'Ocean Blue').n.kcal);
});

// v0.12.5: home cooking (soul food & Southern).
import { readFileSync } from 'node:fs';
import { HOME_DISHES } from '../src/data/foods/home-cooking.js';
import { HOME_PHOTOS } from '../src/data/foods/photos.js';

test('every home dish points at a real USDA row and a real portion', () => {
  const rows = new Map([...JSON.parse(readFileSync('src/data/foods/usda-fndds.json')).foods, ...JSON.parse(readFileSync('src/data/foods/usda-sr-legacy.json')).foods].map((r) => [r[1], r]));
  assert.ok(HOME_DISHES.length >= 60);
  for (const d of HOME_DISHES) {
    for (const n of d.parts ? d.parts.map((p) => p[0]) : [d.usda]) assert.ok(rows.has(n), `${d.key}: ${n}`);
    if (d.portion && !d.parts) assert.ok(rows.get(d.usda)[11].some(([l]) => l.startsWith(d.portion)), `${d.key} portion ${d.portion}`);
  }
  assert.ok(HOME_DISHES.some((d) => d.say?.includes('stir fried potatoes')));
});

test('home dish photos exist on disk', () => {
  for (const [k, p] of Object.entries(HOME_PHOTOS)) assert.ok(readFileSync(p).length > 1000, k);
});
