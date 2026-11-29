// v0.12 K10: your week = Cratos' plan + your edits; reminders follow exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planWeek } from '../src/engines/coach/planner.js';
import { withUids, applyOps, applyPinsByUid, weekChanges, suggestTimes, parseScheduleCommand } from '../src/engines/coach/week.js';
import { buildReminders, dueAt } from '../src/engines/notifications/schedule.js';
import { ENVIRONMENTS } from '../src/data/exercises/gear.js';

const av = { wakeTime: '07:00', sleepTime: '23:00', daysPerWeek: 4, sessionMinutes: 60, busy: [{ day: 2, start: '09:00', end: '17:00', label: 'Work' }], free: [], preference: 'evening' };
const prof = { experience: 'intermediate', style: 'muscle', gear: ENVIRONMENTS[0].gear };
const MON = new Date(2026, 10, 30, 9);
const base = withUids(planWeek({ availability: av, profile: prof, today: MON }));
const day = (p, uid) => p.sessions.find((s) => s.uid === uid)?.day;

test('K10: sessions get stable ids by focus order', () => {
  assert.deepEqual(base.sessions.map((s) => s.uid), ['Upper#1', 'Lower#1', 'Upper#2', 'Lower#2']);
});

test('K10: this-week moves survive Cratos re-planning', () => {
  const ops = [{ t: 'move', uid: 'Upper#1', day: 6, start: '10:00' }];
  const replanned = withUids(planWeek({ availability: { ...av, sessionMinutes: 75 }, profile: prof, today: MON }));
  assert.equal(day(applyOps(replanned, ops, av, MON), 'Upper#1'), 6);
});

test('K10: skip and add on a rest day', () => {
  const p = applyOps(base, [{ t: 'skip', uid: 'Lower#2' }, { t: 'add', uid: 'extra-2', day: 2, start: '18:00', focus: 'Upper', minutes: 60 }], av, MON);
  assert.equal(day(p, 'Lower#2'), undefined);
  assert.equal(day(p, 'extra-2'), 2);
  const ch = weekChanges(base, p);
  assert.equal(ch.get('Lower#2').kind, 'skipped');
  assert.equal(ch.get('extra-2').kind, 'added');
});

test('K10: every-week pins move the base plan', () => {
  assert.equal(day(applyPinsByUid(base, [{ uid: 'Lower#1', day: 2, start: '19:00' }], av, MON), 'Lower#1'), 2);
});

test('K10: reminders — moved session fires once on the new day, never on the old one this week', () => {
  const ops = [{ t: 'move', uid: 'Upper#1', day: 6, start: '10:00', wk: '2026-11-30' }];
  const cur = applyOps(base, ops, av, MON);
  const plan = { ...cur, base: { sessions: base.sessions, restDays: base.restDays, nutrition: base.nutrition }, week: { ops } };
  const rem = buildReminders({ workout: { enabled: true, leadMin: 30 } }, plan, MON);
  assert.equal(dueAt(rem, new Date(2026, 10, 30, 17, 30)).length, 0, 'Monday this week: skipped');
  assert.equal(dueAt(rem, new Date(2026, 11, 7, 17, 30)).length, 1, 'Monday next week: back');
  assert.equal(dueAt(rem, new Date(2026, 11, 6, 9, 30)).length, 1, 'Sunday this week: moved session');
  assert.equal(dueAt(rem, new Date(2026, 11, 13, 9, 30)).length, 0, 'Sunday next week: not repeated');
});

test('K10: next-week edits get their own dated reminders', () => {
  const ops = [{ t: 'skip', uid: 'Upper#1', wk: '2026-12-07' }];
  const plan = { ...base, base: { sessions: base.sessions, restDays: base.restDays, nutrition: base.nutrition }, week: { ops } };
  const rem = buildReminders({ workout: { enabled: true, leadMin: 30 } }, plan, MON);
  assert.equal(dueAt(rem, new Date(2026, 10, 30, 17, 30)).length, 1, 'this Monday unaffected');
  assert.equal(dueAt(rem, new Date(2026, 11, 7, 17, 30)).length, 0, 'next Monday skipped');
});

test('K10: suggested times avoid commitments and sleep', () => {
  for (const t of suggestTimes(av, 2, 60, '18:00')) { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)); assert.ok(m >= 17 * 60 + 15 || m + 60 <= 9 * 60 - 15, t); }
});

test('K10: chat scheduling commands', () => {
  const p = { sessions: base.sessions };
  assert.deepEqual(parseScheduleCommand('move upper to saturday at 10am', p, MON).to, { day: 5, start: '10:00' });
  assert.equal(parseScheduleCommand('skip today', p, MON).kind, 'skip');
  assert.equal(parseScheduleCommand("can't train tomorrow", p, MON).to.day, 2);
  assert.equal(parseScheduleCommand('push my workout to 7pm', p, MON).to.start, '19:00');
  assert.equal(parseScheduleCommand('how much protein do I need', p, MON), null);
  assert.equal(parseScheduleCommand('I ate 3 eggs at 7am', p, MON), null);
  const fri = new Date(2026, 11, 4, 9);
  assert.equal(parseScheduleCommand('push my upper to 7pm', p, fri).nextWeek, true);
  assert.equal(parseScheduleCommand('move lower to tuesday', p, fri).kind, 'none');
});
