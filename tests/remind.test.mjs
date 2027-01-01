import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url, { data: { stub: ['ui'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.addEventListener = () => {};

const { parse, every } = await import('../js/remind.js');

const NOW = new Date(2026, 9, 11, 2, 50).getTime();
const at = (m, d, h = 9, mi = 0, y = 2026) => new Date(y, m - 1, d, h, mi).getTime();
const read = p => parse(p, NOW);

test('days, times and their combinations', () => {
  assert.equal(read('tomorrow 5pm'), at(10, 12, 17));
  assert.equal(read('friday 3pm'), at(10, 16, 15));
  assert.equal(read('tuesday at 3:30pm'), at(10, 13, 15, 30));
  assert.equal(read('oct 12 3pm'), at(10, 12, 15));
  assert.equal(read('12 oct'), at(10, 12));
  assert.equal(read('2026-10-20 14:00'), at(10, 20, 14));
  assert.equal(read('tonight'), at(10, 11, 20));
  assert.equal(read('9am tomorrow'), at(10, 12, 9));
});

test('weekday names and short forms, nothing else', () => {
  for (const p of ['monday', 'mon', 'next monday']) assert.equal(read(p), at(10, 12), p);
  for (const p of ['tue', 'tues', 'tuesday']) assert.equal(read(p), at(10, 13), p);
  for (const p of ['thu', 'thur', 'thurs', 'thursday']) assert.equal(read(p), at(10, 15), p);
  assert.equal(read('on friday'), at(10, 16));
  assert.equal(read('sat'), at(10, 17));
  assert.equal(read('in 2 mondays'), null);
});

test('next month is the 1st, not next Monday', () => {
  assert.equal(read('next month'), at(11, 1));
  assert.equal(read('next month 10am'), at(11, 1, 10));
});

test('next week and the weekend match the date chip presets', () => {
  assert.equal(read('next week'), at(10, 12));
  assert.equal(read('next week 3pm'), at(10, 12, 15));
  assert.equal(read('this weekend'), at(10, 17));
  assert.equal(read('weekend'), at(10, 17));
});

test('spans from now, with a time for days and weeks', () => {
  assert.equal(read('in 2 days'), at(10, 13, 2, 50));
  assert.equal(read('in 2 days 9am'), at(10, 13, 9));
  assert.equal(read('in 2 days at 9am'), at(10, 13, 9));
  assert.equal(read('in 2 weeks 10am'), at(10, 25, 10));
  assert.equal(read('in an hour'), at(10, 11, 3, 50));
  assert.equal(read('in a week'), at(10, 18, 2, 50));
  assert.equal(read('in 1 month'), at(11, 11, 2, 50));
  assert.equal(parse('in 1 month', new Date(2026, 0, 31, 8).getTime()), new Date(2026, 1, 28, 8).getTime());
});

test('nonsense stays unread', () => {
  for (const p of ['month', 'next', 'soon', 'at 5', '25:00', 'feb 30x']) assert.equal(read(p), null, p);
});

test('@every keeps month and Monday apart', () => {
  assert.equal(every('month').unit, 'mo');
  assert.equal(every('monday').wd, 1);
  assert.equal(every('mon').wd, 1);
});

test('the date the @ menu writes, with its weekday and year', () => {
  assert.equal(read('Tue, Oct 13, 2026'), at(10, 13));
  assert.equal(read('Tue, Oct 13, 2026 5pm'), at(10, 13, 17));
  assert.equal(read('Fri, Jan 8, 2027'), at(1, 8, 9, 0, 2027));
  assert.equal(read('Oct 13, 2025'), null, 'a past year is not rolled forward');
  assert.equal(read('2026'), null);
  assert.equal(read('feb 30'), null);
});

test('impossible dates and hours are refused, not rolled over', () => {
  assert.equal(read('2026-02-30'), null);
  assert.equal(read('2026-10-20 25:00'), null);
  assert.equal(read('13pm'), null);
  assert.equal(read('12pm'), at(10, 11, 12));
});

test('spans without "in", several units, parts of today and a bare hour', async () => {
  assert.equal(read('20m'), NOW + 20 * 6e4);
  assert.equal(read('in 6h'), NOW + 6 * 36e5);
  assert.equal(read('12h 20m'), NOW + 12 * 36e5 + 20 * 6e4);
  assert.equal(read('in 1 hour 30 minutes'), NOW + 90 * 6e4);
  assert.equal(read('2d 3h'), at(10, 13, 5, 50));
  assert.equal(read('this evening'), at(10, 11, 18));
  assert.equal(read('tomorrow at 5'), at(10, 12, 17));
  assert.equal(read('tomorrow at 10'), at(10, 12, 10));
  assert.equal(read('5 dec'), at(12, 5));
  assert.equal(read('3 apples'), null);
});

test('a date at the end of a typed to-do is found, a length is not', async () => {
  const { find } = await import('../js/remind.js');
  const f = s => { const r = find(s, NOW); return r && [r.text, r.at]; };
  assert.deepEqual(f('Remind me at oct 20 2027'), ['', at(10, 20, 9, 0, 2027)]);
  assert.deepEqual(f('remind me in 20m'), ['', NOW + 20 * 6e4]);
  assert.deepEqual(f('remind me to call mom tomorrow 5pm'), ['call mom', at(10, 12, 17)]);
  assert.deepEqual(f('pay rent on friday'), ['pay rent', at(10, 16)]);
  assert.equal(f('study 2h'), null);
  assert.equal(f('buy 3 apples'), null);
  assert.equal(f('read chapter 5'), null);
});

test('"me" after @remind is skipped, and a day already gone reads when asked to', () => {
  assert.equal(read('me in 20m'), NOW + 20 * 6e4);
  assert.equal(read('me to tomorrow 5pm'), at(10, 12, 17));
  assert.equal(read('Sat, Oct 10, 2026'), null);
  assert.equal(parse('Sat, Oct 10, 2026', NOW, { past: true }), at(10, 10));
  assert.equal(parse('Sun, Oct 11, 2026', NOW, { past: true }), at(10, 11));
});

test('typos in date words are read as the word', () => {
  for (const p of ['tomorow 5pm', 'tommorow 5pm', 'tommorrow 5pm', 'tmrw 5pm', 'tmw 5pm', '2moro at 5', 'tomorrow5pm', 'TOMORROW 5PM']) assert.equal(read(p), at(10, 12, 17), p);
  assert.equal(read('fridya 3pm'), at(10, 16, 15));
  assert.equal(read('fryday 3pm'), at(10, 16, 15));
  assert.equal(read('thrusday'), at(10, 15));
  assert.equal(read('wendesday'), at(10, 14));
  assert.equal(read('saturady'), at(10, 17));
  assert.equal(read('tomorrow mornign'), at(10, 12, 9));
  assert.equal(read('tomorrow evenign'), at(10, 12, 18));
  assert.equal(read('tonihgt'), at(10, 11, 20));
  assert.equal(read('febuary 3'), at(2, 3, 9, 0, 2027));
  assert.equal(read('septmber 3'), at(9, 3, 9, 0, 2027));
  assert.equal(read('tomorow pls'), at(10, 12));
  assert.equal(read('remidn me in 20m'), NOW + 20 * 6e4);
});

test('stray punctuation and glued words', () => {
  for (const p of ['in20m', 'in 20m/', '/in 20m', 'in 20m.', 'in 20m!!', '@in 20m', '(in 20m)', 'in 20 m', 'in 20mins', 'in 20 mintues', 'in 20 minuets', 'im 20 min', 'in 20', '20 mins from now', 'in twenty minutes']) assert.equal(read(p), NOW + 20 * 6e4, p);
  assert.equal(read('tomorrow/5pm'), at(10, 12, 17));
  assert.equal(read('tomorrow, 5 p.m.'), at(10, 12, 17));
  assert.equal(read('tomorrow - 5pm'), at(10, 12, 17));
  assert.equal(read('5.30pm'), at(10, 11, 17, 30));
  assert.equal(read('in 2 horus'), NOW + 2 * 36e5);
  assert.equal(read('in 2 wks'), at(10, 25, 2, 50));
});

test('spans said in words', () => {
  assert.equal(read('in twenty five minutes'), NOW + 25 * 6e4);
  assert.equal(read('in half an hour'), NOW + 30 * 6e4);
  assert.equal(read('in an hour and a half'), NOW + 90 * 6e4);
  assert.equal(read('in 2 and a half hours'), NOW + 150 * 6e4);
  assert.equal(read('in 1h30'), NOW + 90 * 6e4);
  assert.equal(read('in 1 hour and 30 minutes'), NOW + 90 * 6e4);
  assert.equal(read('in a couple of hours'), NOW + 2 * 36e5);
  assert.equal(read('in a few minutes'), NOW + 3 * 6e4);
  assert.equal(read('in three days'), at(10, 14, 2, 50));
});

test('more ways to say a day and a time', () => {
  assert.equal(read("tomorrow at 5 o'clock"), at(10, 12, 17));
  assert.equal(read('tomorrow 9 oclock'), at(10, 12, 9));
  assert.equal(read('next friday at 3'), at(10, 16, 15));
  assert.equal(read('this friday'), at(10, 16));
  assert.equal(read('coming friday'), at(10, 16));
  assert.equal(read('by friday'), at(10, 16));
  assert.equal(read('on the 20th'), at(10, 20));
  assert.equal(read('20th'), at(10, 20));
  assert.equal(read('10th'), at(11, 10));
  assert.equal(read('the 20th at 3pm'), at(10, 20, 15));
  assert.equal(read('oct 20th'), at(10, 20));
  assert.equal(read('20th of october'), at(10, 20));
  assert.equal(read('10/20'), at(10, 20));
  assert.equal(read('20/10'), at(10, 20));
  assert.equal(read('10/20/2027'), at(10, 20, 9, 0, 2027));
  assert.equal(read('2026/10/20'), at(10, 20));
  assert.equal(read('eod'), at(10, 11, 17));
  assert.equal(read('end of the day'), at(10, 11, 17));
  assert.equal(read('eow'), at(10, 16, 17));
  assert.equal(read('tonight at 9'), at(10, 11, 21));
  assert.equal(read('tomorrow morning at 7'), at(10, 12, 7));
  assert.equal(read('tomorrow evening at 7'), at(10, 12, 19));
  assert.equal(read('midnight'), at(10, 11, 23, 59));
  assert.equal(read('tomorrow 5ish'), at(10, 12, 17));
  assert.equal(read('around 5pm'), at(10, 11, 17));
  assert.equal(read('first thing tomorrow'), at(10, 12, 9));
});

test('real words near a date word are not dates', () => {
  for (const p of ['sundae', 'mourning', 'fire', 'light', 'house', 'mark 5', 'janitor 5', 'fridge', 'tune', 'ever', '13/20', 'in 2 mondays']) assert.equal(read(p), null, p);
});

test('a typed to-do with typos finds its date, and plain text stays plain', async () => {
  const { find } = await import('../js/remind.js');
  const f = s => { const r = find(s, NOW); return r && [r.text, r.at]; };
  assert.deepEqual(f('call mom tomorow 5pm'), ['call mom', at(10, 12, 17)]);
  assert.deepEqual(f('remidn me to call mom in 20 mins'), ['call mom', NOW + 20 * 6e4]);
  assert.deepEqual(f('Reminder: dentist friday'), ['dentist', at(10, 16)]);
  assert.deepEqual(f('pls remind me to stretch in 20m/'), ['stretch', NOW + 20 * 6e4]);
  assert.deepEqual(f('submit report by 10/20'), ['submit report', at(10, 20)]);
  assert.deepEqual(f('finish report eod'), ['finish report', at(10, 11, 17)]);
  for (const s of ['eat a sundae', 'turn off the light', 'page 3/4', 'nap an hour', 'study two hours', 'put it in 2', 'light the fire', 'clean the fridge', 'in mourning']) assert.equal(f(s), null, s);
});

test('a phrase with words after its date keeps them', async () => {
  const { phrase } = await import('../js/remind.js');
  assert.deepEqual(phrase('tomorrow 5pm call mom', NOW), { at: at(10, 12, 17), rest: 'call mom' });
  assert.deepEqual(phrase('in 20m to call mom', NOW), { at: NOW + 20 * 6e4, rest: 'call mom' });
  assert.deepEqual(phrase('call mom tomorrow', NOW), { at: at(10, 12), rest: 'call mom' });
  assert.deepEqual(phrase('friday', NOW), { at: at(10, 16), rest: '' });
  assert.equal(phrase('whenever', NOW), null);
});

test('a misspelt @remind or @every is put right, code and emails are not', async () => {
  const { fixAt } = await import('../js/remind.js');
  assert.equal(fixAt('call @remidn tomorrow'), 'call @remind tomorrow');
  assert.equal(fixAt('call @rmeind tomorrow'), 'call @remind tomorrow');
  assert.equal(fixAt('call @reminder tomorrow'), 'call @remind tomorrow');
  assert.equal(fixAt('call @remindme tomorrow'), 'call @remind tomorrow');
  assert.equal(fixAt('@remind:5pm'), '@remind 5pm');
  assert.equal(fixAt('@remind/ tomorrow'), '@remind tomorrow');
  assert.equal(fixAt('- [ ] water @evry week'), '- [ ] water @every week');
  for (const l of ['mail me@remidn.com', 'see `@remidn x`', 'ping @remy', 'ping @everett', '@Remind tomorrow']) assert.equal(fixAt(l), l, l);
});

test('@every reads typos too', () => {
  assert.equal(every('wekly').unit, 'w');
  assert.equal(every('fridya').wd, 5);
  assert.equal(every('montly').unit, 'mo');
});

test('a date straight after @ is a reminder, @remind left out', async () => {
  const { expand, bareAt } = await import('../js/remind.js');
  const x = l => expand(l, NOW);
  assert.equal(x('- [ ] call mom @tomorrow 5pm'), '- [ ] call mom @remind tomorrow 5pm');
  assert.equal(x('- [ ] call mom @tomrrow'), '- [ ] call mom @remind tomrrow');
  assert.equal(x('- [ ] standup @today 10 am'), '- [ ] standup @remind today 10 am');
  assert.equal(x('- [ ] standup @ 10 am'), '- [ ] standup @remind 10 am');
  assert.equal(x('pay rent @fri'), 'pay rent @remind fri');
  assert.equal(x('@next week review'), '@remind next week review');
  assert.equal(x('@in 2h stretch'), '@remind in 2h stretch');
  assert.equal(x('water @every week @mon 9am'), 'water @every week @remind mon 9am');
  assert.deepEqual(bareAt('x @today 10 am call', NOW), { from: 2, start: 3, to: 14, at: at(10, 11, 10) });
  assert.equal(parse('10 am', NOW), at(10, 11, 10));
  assert.equal(parse('1 am', NOW), at(10, 12, 1));
  for (const l of ['ping @sam', 'ask @sam tomorrow', 'mail me@today.com', 'see `@tomorrow`', '@home', 'meet @ the office', '@10',
    'call @remind tomorrow', 'water @every week', '@pin @tomorrow', 'fix @evry week', '#tomorrow', '@everyone tomorrow'])
    assert.equal(x(l), l === '@pin @tomorrow' ? '@pin @remind tomorrow' : l, l);
});
