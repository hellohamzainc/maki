import { test } from 'node:test';
import assert from 'node:assert/strict';
import { order, turns, when } from '../js/reminders.js';

const HOUR = 36e5, DAY = 864e5, now = Date.now(), at = ms => ({ at: now + ms }), days = list => list.map(t => Math.round((t.at - now) / DAY));

test('what just came due leads, then older overdue ones, then what is next', () => {
  assert.deepEqual(days(order([at(5 * DAY), at(-9 * DAY), at(DAY), at(-2 * DAY)], now)), [-2, -9, 1, 5]);
});

test('a pile of overdue ones never keeps the next upcoming one out of the turns', () => {
  const { show, more } = turns([...[1, 2, 3, 4, 5, 6, 7].map(d => at(-d * DAY)), at(DAY), at(2 * DAY - HOUR)], now);
  assert.deepEqual(days(show), [-1, -2, -3, -4, 1]);
  assert.equal(more, 4);
});

test('five overdue ones with nothing upcoming all take turns; one weeks off never does', () => {
  const { show, more } = turns([...[1, 2, 3, 4, 5].map(d => at(-d * DAY)), at(20 * DAY)], now);
  assert.deepEqual(days(show), [-1, -2, -3, -4, -5]);
  assert.equal(more, 0);
  assert.deepEqual(turns([at(20 * DAY)], now), { show: [], more: 0 });
});

test('how late reads in minutes, hours, then days', () => {
  assert.deepEqual([0, 5 * 6e4, 3 * HOUR, 26 * HOUR].map(ms => when(now - ms, now)), ['Now', '5m late', '3h late', '1d late']);
});
