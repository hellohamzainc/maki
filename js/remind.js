import * as store from './store.js';
import * as ui from './ui.js';

const LINE = /@remind[^\S\n]+([^\n@]*[^\s@])/i;
export const EVERY = /@every[^\S\n]+([^\n@]*[^\s@])/i;
const ABS = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/;
const lead = p => /^\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?(?=\s|$)/.exec(p.trim())?.[0] || p.trim();
const DATED = /@remind[^\S\n]+\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?/i;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_RE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MON})\\b|\\b(${MON}) (\\d{1,2})(?:st|nd|rd|th)?\\b`);
const UNITS = { m: 6e4, min: 6e4, mins: 6e4, minute: 6e4, minutes: 6e4, h: 36e5, hr: 36e5, hrs: 36e5, hour: 36e5, hours: 36e5, d: 864e5, day: 864e5, days: 864e5, w: 6048e5, week: 6048e5, weeks: 6048e5 };
const PARTS = { morning: [9, 0], noon: [12, 0], afternoon: [14, 0], evening: [18, 0], tonight: [20, 0], night: [20, 0], midnight: [23, 59] };
const FUZZ = ['today', 'tomorrow', 'tonight', 'morning', 'afternoon', 'evening', 'midnight', 'weekend', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'august', 'september', 'october', 'november', 'december', 'minute', 'minutes', 'hours', 'remind', 'reminder', 'every', 'daily', 'weekly', 'monthly', 'yearly', 'biweekly', 'fortnight', 'fortnightly', 'annually'];
const STOP = new Set(['sundae', 'sundaes', 'mourning', 'toady', 'toddy', 'dally', 'rewind', 'remand']);
const ALIAS = { tmr: 'tomorrow', tmrw: 'tomorrow', tmw: 'tomorrow', tmrow: 'tomorrow', tomo: 'tomorrow', tomoz: 'tomorrow', '2moro': 'tomorrow', '2morro': 'tomorrow', '2morow': 'tomorrow', '2morrow': 'tomorrow', '2mrw': 'tomorrow', '2mro': 'tomorrow', tonite: 'tonight', tnite: 'tonight', '2nite': 'tonight', '2night': 'tonight', nite: 'night', tdy: 'today', '2day': 'today', wknd: 'weekend', wkend: 'weekend', nxt: 'next', midday: 'noon', weds: 'wed', wk: 'week', wks: 'weeks', mth: 'month', mths: 'months', mnt: 'min', mnts: 'mins', eod: '5pm', cob: '5pm', eow: 'friday 5pm', remindme: 'remind me' };
const NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, ninety: 90 };
const UNIT_WORD = '(?:hours?|hrs?|minutes?|mins?|days?|weeks?|months?)';
const dist = (a, b) => {
  const d = [...Array(a.length + 1)].map((_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : 99);
  return d[a.length][b.length];
};
const near = w => {
  if (w.length < 4 || STOP.has(w) || FUZZ.includes(w)) return w;
  let best = w, bd = 9, tie = false;
  for (const v of FUZZ) {
    if (v[0] !== w[0] || Math.abs(v.length - w.length) > 2) continue;
    const k = dist(w, v);
    if (k > (v.length >= 8 ? 2 : 1) || k > bd) continue;
    if (k < bd) [best, bd, tie] = [v, k, false];
    else if (!v.startsWith(best) && !best.startsWith(v)) tie = true;
  }
  return tie ? w : best;
};
export function clean(raw) {
  return (' ' + raw.toLowerCase().replace(/[’'`]/g, '') + ' ')
    .replace(/\bo ?clock\b/g, 'oclock')
    .replace(/(\d|\s)([ap])\.m\b\.?/g, '$1$2m')
    .replace(/(\d{1,2})\.(\d{2}) ?(?=[ap]m\b)/g, '$1:$2')
    .replace(/(\d+) 1\/2\b/g, (m, n) => `${+n + 0.5}`)
    .replace(/\b(?:1\/2|half) (?:an? )?(?=hours?\b|hrs?\b|h\b)/g, (m, i, t) => /\band (?:a )?$/.test(t.slice(0, i)) ? m : '0.5 ')
    .replace(/\b(\d{4})[/.](\d{1,2})[/.](\d{1,2})\b/g, (m, y, mo, d) => `${y}-${pad(+mo)}-${pad(+d)}`)
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g, (m, a, b, y) => {
      const [mo, d] = +a > 12 && +b <= 12 ? [+b, +a] : [+a, +b];
      return mo >= 1 && mo <= 12 ? ` ${MONTHS[mo - 1]} ${d}${y ? ' ' + (y.length === 2 ? '20' + y : y) : ''} ` : ' ';
    })
    .replace(/[^a-z0-9\s.:-]/g, ' ')
    .replace(/[.:-]/g, (c, i, t) => /\d/.test(t[i - 1]) && /\d/.test(t[i + 1]) ? c : ' ')
    .replace(/\bend of (?:the )?day\b|\bclose of business\b/g, ' 5pm ')
    .replace(/\bend of (?:the )?week\b/g, ' friday 5pm ')
    .replace(/\bfirst thing\b/g, ' 9am ')
    .replace(/[a-z0-9]+/g, w => ALIAS[w] ?? w)
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z]+)/g, (m, d, l) => /^(?:st|nd|rd|th)$/.test(l) ? m : `${d} ${l}`)
    .replace(/[a-z]+/g, w => ALIAS[w] ?? near(w))
    .replace(/\b(twenty|thirty|forty|fourty|fifty) (one|two|three|four|five|six|seven|eight|nine)\b/g, (m, t, o) => NUMS[t] + NUMS[o])
    .replace(/[a-z]+/g, w => NUMS[w] ?? w)
    .replace(/\b(?:an? )?couple(?: of)?\b/g, '2').replace(/\b(?:an? )?few\b/g, '3')
    .replace(new RegExp(`\\ban? (?=${UNIT_WORD}\\b)`, 'g'), '1 ')
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?) and (?:a )?half (${UNIT_WORD})\\b`, 'g'), (m, n, u) => `${+n + 0.5} ${u}`)
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?) (${UNIT_WORD}) and (?:a )?half\\b`, 'g'), (m, n, u) => `${+n + 0.5} ${u}`)
    .replace(/(\d{1,2}) oclock\b/g, (m, h) => +h > 12 ? `${h}:00` : +h === 12 ? '12pm' : +h < 8 ? `${h}pm` : `${h}am`)
    .replace(/(\d(?:st|nd|rd|th)) of\b/g, '$1')
    .replace(/\b(?:from now|later|please|pls|plz|thanks|thx|ish|around|approx|approximately|roughly|or so|sometime|at|the)\b/g, ' ')
    .replace(/\b(?:up)?coming (?=sun|mon|tue|wed|thu|fri|sat)/g, 'this ')
    .replace(/([a-z]) and (?=\d)/g, '$1 ')
    .replace(/\s+/g, ' ').trim()
    .replace(/(\d+(?:\.\d+)?) (h|hrs?|hours?) (\d{1,2})$/, '$1 $2 $3 m')
    .replace(/^i[mn]n? (?=\d)/, 'in ')
    .replace(/^(?:remind|reminder)(?: |$)/, '')
    .replace(/^me(?: (?:to|about|that))?(?: |$)/, '')
    .replace(/^(?:on|by|due|until|till|til|before|after|for) /, '')
    .replace(/^in an? /, 'in 1 ');
}
export const corrections = p => [...new Set(p.toLowerCase().match(/[a-z0-9]+/g) || [])].map(w => [w, ALIAS[w] ?? near(w)]).filter(([a, b]) => a !== b);
const MEMO = 'npplus.remind-memo', FIRED = 'npplus.remind-fired';
const load = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const pad = n => String(n).padStart(2, '0');
export const stamp = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const nice = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function parse(raw, now = Date.now(), { past = false } = {}) {
  const s = clean(raw);
  let m = ABS.exec(s);
  if (m) {
    const d = new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0);
    return isNaN(d) || d.getDate() !== +m[3] || d.getMonth() !== m[2] - 1 || (m[4] ? +m[4] : 9) > 23 || (m[5] ? +m[5] : 0) > 59 ? null : +d;
  }
  if ((m = /^in (\d+)$/.exec(s))) return Math.round((now + m[1] * 6e4) / 6e4) * 6e4;
  if ((m = /^in (\d+(?:\.\d+)?) ?([a-z]+)$/.exec(s))) {
    if (UNITS[m[2]] >= 864e5 && Number.isInteger(+m[1])) { const d = new Date(now); d.setDate(d.getDate() + m[1] * UNITS[m[2]] / 864e5); return Math.round(+d / 6e4) * 6e4; }
    if (UNITS[m[2]]) return Math.round((now + m[1] * UNITS[m[2]]) / 6e4) * 6e4;
    if (/^(mo|mos|months?)$/.test(m[2]) && Number.isInteger(+m[1])) {
      const d = new Date(now), date = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + +m[1]);
      d.setDate(Math.min(date, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      return Math.round(+d / 6e4) * 6e4;
    }
  }
  if ((m = /^(?:in )?((?:\d+(?:\.\d+)? ?[a-z]+ ?)+)$/.exec(s))) {
    let ms = 0, days = 0, ok = true;
    for (const [, n, u] of m[1].matchAll(/(\d+(?:\.\d+)?) ?([a-z]+)/g)) { const k = UNITS[u]; if (!k) { ok = false; break; } k >= 864e5 ? days += n * k / 864e5 : ms += n * k; }
    if (ok && (ms || days)) { const d = new Date(now); d.setDate(d.getDate() + Math.round(days)); return Math.round((+d + ms) / 6e4) * 6e4; }
  }
  const base = new Date(now);
  let day = null, time = null, wd = false, rest = s;
  const take = re => { const x = re.exec(rest); if (x) rest = (rest.slice(0, x.index) + rest.slice(x.index + x[0].length)).trim(); return x; };
  const ahead = n => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
  let x, part = null;
  if ((x = take(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/))) time = +x[1] > 12 ? [99, 0] : [(+x[1] % 12) + (x[3] === 'pm' ? 12 : 0), +(x[2] || 0)];
  else if ((x = take(/\b(\d{1,2}):(\d{2})\b/))) time = [+x[1], +x[2]];
  else if ((x = take(/\b(?:this )?(morning|noon|afternoon|evening|tonight|night|midnight)\b/))) time = PARTS[part = x[1]];
  if (time && (time[0] > 23 || time[1] > 59)) return null;
  const year = take(/\b(20\d\d)\b/)?.[1];
  if ((x = take(/^in (\d{1,3}) ?(d|days?|w|wks?|weeks?)\b/))) day = ahead(x[1] * (x[2][0] === 'w' ? 7 : 1));
  else if ((x = take(DATE_RE))) {
    const mon = MONTHS.indexOf((x[2] || x[3]).slice(0, 3)), date = +(x[1] || x[4]);
    if (date < 1 || date > 31) return null;
    day = new Date(year ? +year : base.getFullYear(), mon, date);
    if (day.getMonth() !== mon) return null;
    if (!year && +day < +new Date(base.getFullYear(), base.getMonth(), base.getDate())) day.setFullYear(day.getFullYear() + 1);
    take(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/);
  }
  else if ((x = take(/\b(\d{1,2})(?:st|nd|rd|th)\b/))) {
    const today = +new Date(base.getFullYear(), base.getMonth(), base.getDate());
    for (let k = 0; k < 3 && !day; k++) { const d = new Date(base.getFullYear(), base.getMonth() + k, +x[1]); if (d.getDate() === +x[1] && +d >= today) day = d; }
    if (!day) return null;
  }
  else if ((x = take(/\btoday\b/))) day = new Date(base);
  else if ((x = take(/\btomorrow\b|\btmr\b/))) day = ahead(1);
  else if ((x = take(/\bnext week\b/))) day = ahead((8 - base.getDay()) % 7 || 7);
  else if ((x = take(/\bnext month\b/))) day = new Date(base.getFullYear(), base.getMonth() + 1, 1);
  else if ((x = take(/\b(?:this )?weekend\b/))) day = ahead((6 - base.getDay() + 7) % 7 || 7);
  else if ((x = take(/\b(next |this )?(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\b/))) {
    const want = DAYS.findIndex(d => d.startsWith(x[2]));
    wd = true;
    day = new Date(base);
    let add = (want - day.getDay() + 7) % 7;
    if (x[1] === 'next ' && add === 0) add = 7;
    day.setDate(day.getDate() + add);
  }
  if ((day && !time || part) && /^\d{1,2}$/.test(rest) && +rest >= 1 && +rest <= 12) { const h = +rest; time = [part === 'morning' ? h % 12 : !part && h >= 8 ? h : h % 12 + 12, 0]; rest = ''; }
  if (rest || (!day && !time) || (year && !day)) return null;
  const [h, mi] = time || [9, 0];
  const at = new Date(day || base);
  at.setHours(h, mi, 0, 0);
  if (+at <= now) {
    if (!day) at.setDate(at.getDate() + 1);
    else if (wd) at.setDate(at.getDate() + 7);
    else if (!past) return null;
  }
  return +at;
}

const ask = s => {
  const w = s.split(/\s+/).filter(Boolean);
  if (/^(?:please|pls|plz)$/i.test(w[0])) w.shift();
  if (w[0] && /^remind(?:er)?$/.test(near(w[0].toLowerCase().replace(/[^a-z]/g, '')))) {
    w.shift();
    if (/^me\W*$/i.test(w[0])) w.shift();
    if (/^(?:to|about|that|at|on|in)$/i.test(w[0])) w.shift();
  }
  return w.join(' ').replace(/^[:\-–—]\s*/, '');
};
export function find(text, now = Date.now(), opts) {
  const w = text.trim().split(/\s+/);
  for (let i = Math.max(0, w.length - 8); i < w.length; i++) {
    const tail = w.slice(i).join(' '), c = clean(tail);
    if (/^(?:\d+(?:\.\d+)? ?(?![ap]m\b)[a-z]+ ?)+$/.test(c) || /^in \d+$/.test(c) || /^me\b/i.test(tail)) continue;
    if (/^\d{1,2}[/.]\d{1,2}$/.test(tail) && !/^(?:on|by|due|until|till|before)$/i.test(w[i - 1] || '')) continue;
    const at = parse(tail, now, opts);
    const before = w.slice(0, i).join(' ').replace(/\s+(?:at|on|by|due|for|in|until|till|before)$/i, '');
    if (at) return { at, before, text: ask(before) };
  }
  return null;
}

export function phrase(p, now = Date.now(), opts) {
  const w = p.trim().split(/\s+/);
  for (let i = Math.min(w.length, 12); i > 0; i--) {
    const at = parse(w.slice(0, i).join(' '), now, opts);
    if (at) return { at, rest: w.slice(i).join(' ').replace(/^(?:(?:to|about|that)\b|[-–—:,])\s*/i, '').trim() };
  }
  const f = find(p, now, opts);
  return f && { at: f.at, rest: f.text };
}

const canonAt = w => { const c = near(w.toLowerCase()); return /^remind(?:er)?$/.test(c) || /^remindme$/i.test(w) ? 'remind' : c === 'every' ? 'every' : null; };
export const fixAt = l => l.split(/(`[^`\n]*`)/).map((p, i) => i % 2 ? p : p.replace(/(^|\s)@([a-z]{4,9})([:/\\-]+\s*|(?=\s|$))/gi, (m, pre, w, punct) => {
  const c = canonAt(w);
  return c && (c !== w.toLowerCase() || punct) ? `${pre}@${c}${punct ? ' ' : ''}` : m;
})).join('');
const LOOSE = /(?:^|\s)@[a-z]{4,9}(?=[\s:/\\-]|$)/i;
const BARE = /(?:^|\s)@ ?[a-z0-9]/i;
const AT = /(^|\s)@( ?)(?=[a-z0-9])/gi;
export function bareAt(l, now = Date.now()) {
  if (!l.includes('@') || /@remind\b/i.test(l)) return null;
  const s = l.replace(/`[^`\n]*`/g, c => ' '.repeat(c.length));
  for (const m of s.matchAll(AT)) {
    const from = m.index + m[1].length, start = from + 1 + m[2].length;
    const words = [...s.slice(start).split(/[@#\n]/)[0].matchAll(/\S+/g)].slice(0, 8);
    if (!words.length || /^(?:every|pin)$/i.test(words[0][0]) || canonAt(words[0][0].replace(/[^a-z]/gi, ''))) continue;
    for (let i = words.length; i > 0; i--) {
      const last = words[i - 1], at = parse(s.slice(start, start + last.index + last[0].length), now, { past: true });
      if (at) return { from, start, to: start + last.index + last[0].length, at };
    }
  }
  return null;
}
export const expand = (l, now) => { const b = bareAt(l, now); return b ? l.slice(0, b.from) + '@remind ' + l.slice(b.start) : l; };
const stamped = b => STAMPED.test(b) || BARE.test(b) || [...b.matchAll(/(?:^|\s)@([a-z]{4,9})(?=[\s:/\\-]|$)/gi)].some(m => canonAt(m[1]));

const EV_UNITS = { d: 'd', day: 'd', days: 'd', daily: 'd', w: 'w', wk: 'w', wks: 'w', week: 'w', weeks: 'w', weekly: 'w', biweekly: 'w2', fortnight: 'w2', fortnightly: 'w2', mo: 'mo', mos: 'mo', month: 'mo', months: 'mo', monthly: 'mo', y: 'y', yr: 'y', yrs: 'y', year: 'y', years: 'y', yearly: 'y', annually: 'y' };
export function every(raw) {
  const s = raw.trim().toLowerCase().replace(/[a-z]+/g, near).replace(/^other /, '2 ');
  const dm = s.replace(/^(?:on )?(?:the )?/, '').replace(/ (?:of )?(?:the |each |every )?month$/, '');
  if (/^\d{1,2}(?:st|nd|rd|th)?(?:(?:\s*[,&]\s*|\s+and\s+|\s+)\d{1,2}(?:st|nd|rd|th)?)*$/.test(dm)) {
    const days = [...new Set(dm.match(/\d+/g).map(Number))].sort((a, b) => a - b);
    if (days.some(d => d < 1 || d > 31)) return null;
    const th = d => d + (d % 100 > 10 && d % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
    return { days, label: 'on the ' + (days.length > 1 ? days.slice(0, -1).map(th).join(', ') + ' and ' + th(days.at(-1)) : th(days[0])) };
  }
  const wd = DAYS.findIndex(d => /^[a-z]{3,}$/.test(s) && d.startsWith(s));
  if (wd >= 0) return { n: 1, unit: 'w', wd, label: 'every ' + DAYS[wd][0].toUpperCase() + DAYS[wd].slice(1) };
  const m = /^(\d{1,3})? ?([a-z]+)$/.exec(s), u = m && EV_UNITS[m[2]];
  if (!u || m[1] === '0') return null;
  const [unit, n] = u === 'w2' ? ['w', 2 * (+m[1] || 1)] : [u, +m[1] || 1];
  const word = { d: 'day', w: 'week', mo: 'month', y: 'year' }[unit];
  return { n, unit, label: n === 1 ? 'every ' + word : `every ${n} ${word}s` };
}
const step = (t, r, k) => {
  const d = new Date(t);
  if (r.unit === 'd' || r.unit === 'w') d.setDate(d.getDate() + r.n * k * (r.unit === 'w' ? 7 : 1));
  else {
    const day = d.getDate();
    d.setDate(1);
    r.unit === 'mo' ? d.setMonth(d.getMonth() + r.n * k) : d.setFullYear(d.getFullYear() + r.n * k);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return +d;
};
const inMonth = (r, y, m) => [...new Set(r.days.map(d => Math.min(d, new Date(y, m + 1, 0).getDate())))];
function onDays(r, after, time) {
  const t = new Date(time), a = new Date(after);
  for (let i = 0; i < 25; i++) {
    const y = a.getFullYear(), m = a.getMonth() + i;
    for (const d of inMonth(r, new Date(y, m, 1).getFullYear(), new Date(y, m, 1).getMonth())) {
      const c = +new Date(y, m, d, t.getHours(), t.getMinutes());
      if (c > after) return c;
    }
  }
  return null;
}
const onRule = (at, r) => { const d = new Date(at); return r.days ? inMonth(r, d.getFullYear(), d.getMonth()).includes(d.getDate()) : r.wd == null || d.getDay() === r.wd; };
export function nextDue(at, r, now = Date.now()) {
  if (r.days) return onDays(r, Math.max(at, now), at);
  let k = 1;
  while (step(at, r, k) <= now && k < 1e4) k++;
  return step(at, r, k);
}
const firstDue = (r, now) => r.days ? onDays(r, now, new Date(now).setHours(9, 0, 0, 0)) : r.wd != null ? parse(DAYS[r.wd], now) : step(new Date(now).setHours(9, 0, 0, 0), r, 1);
export function roll(l, now = Date.now()) {
  const ev = EVERY.exec(l), rm = LINE.exec(l), r = ev && every(ev[1]), at = rm && ABS.test(lead(rm[1])) && parse(lead(rm[1]), now);
  if (!r || !at || !/^\s*[-*+]\s+\[[xX]\]/.test(l)) return null;
  const next = nextDue(at, r, now);
  return { line: l.replace(/\[[xX]\]/, '[ ]').replace(DATED, () => '@remind ' + stamp(next)), next };
}

const STAMPED = /@(?:remind|every)\b/i;
function prose(body, re = STAMPED) {
  const out = [];
  let fence = null;
  body.split('\n').forEach((l, i) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(l);
    if (f) { if (!fence) fence = f[1]; else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (!fence && re.test(l.replace(/`[^`\n]*`/g, ''))) out.push([l, i]);
  });
  return out;
}
const lines = body => prose(body).filter(([l]) => LINE.test(l) && !/^\s*[-*+]\s+\[[xX]\]/.test(l));
const label = (l, n) => l.replace(DATED, '').replace(LINE, '').replace(EVERY, '').replace(/^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|#{1,6}\s+|>\s*)/, '').replace(/\s+/g, ' ').trim() || n.title;

export function list(now = Date.now()) {
  const memo = load(MEMO), out = [];
  for (const n of store.live()) {
    if (!STAMPED.test(n.body) || ui.isTemplate(n)) continue;
    for (const [l, line] of lines(n.body)) {
      const p = lead(LINE.exec(l)[1]), abs = ABS.test(p), key = n.id + '|' + p;
      const at = abs ? parse(p, now) : memo[key];
      if (at) out.push({ id: n.id, line, phrase: p, at, abs, key: key + '|' + line, text: label(l, n), title: n.title });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

async function notify(r) {
  ui.toast(`Reminder: ${r.text}`, 20000, { label: 'Open', run: () => ui.openNote(r.id) });
  const T = window.__TAURI__;
  try {
    if (T?.notification) {
      if (await T.notification.isPermissionGranted() || (await T.notification.requestPermission()) === 'granted') T.notification.sendNotification({ title: r.text, body: r.text === r.title ? 'Natino reminder' : r.title });
      return;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body: r.text === r.title ? 'Natino reminder' : r.title, tag: r.key, data: { id: r.id } };
    if (reg) return reg.showNotification(r.text, opts);
    new Notification(r.text, opts).onclick = () => { focus(); ui.openNote(r.id); };
  } catch (e) { console.error(e); }
}

export const askPermission = () => window.__TAURI__?.notification?.requestPermission() ?? ('Notification' in window && Notification.permission === 'default' ? Notification.requestPermission() : null);

function scan() {
  if (!store.notes.size) return;
  const now = Date.now(), memo = load(MEMO), fired = load(FIRED);
  const seen = new Set();
  ui.commit();
  for (const n of store.live()) {
    const page = store.meta(n).todo;
    if ((!page && !stamped(n.body)) || ui.isTemplate(n)) continue;
    const ls = n.body.split('\n');
    let changed = false;
    const free = !ui.editing(n.id) && !store.meta(n).locked;
    const swap = (i, to) => { ls[i] = to; changed = true; };
    if (free) for (const [l, i] of prose(n.body, LOOSE)) { const f = fixAt(l); if (f !== l) swap(i, f); }
    const view = free ? ls : [...ls];
    for (const [l, i] of prose(view.join('\n'), BARE)) { const f = expand(l, now); if (f !== l) { view[i] = f; changed ||= free; } }
    const text = view.join('\n');
    if (page && free) ls.forEach((l, i) => {
      const m = /^(\s*[-*+]\s+\[ \]\s+)(.*\S)\s*$/.exec(l), f = m && !/@(?:remind|every)\b/i.test(l) && find(m[2], now);
      if (f) swap(i, `${m[1]}${f.before || 'Reminder'} @remind ${stamp(f.at)}`);
    });
    for (const [l, i] of prose(text)) {
      const ev = EVERY.exec(l), r = ev && every(ev[1]);
      if (!r) continue;
      if (/^\s*[-*+]\s+\[[xX]\]/.test(l)) {
        const o = free && roll(l, now);
        if (o) { swap(i, o.line); ui.toast(`Done · next due ${nice(o.next)}`, 5000); }
        continue;
      }
      const rm = LINE.exec(l), at = rm && ABS.test(lead(rm[1])) && parse(lead(rm[1]), now), rk = n.id + '|rule|' + label(l, n), was = memo[rk];
      seen.add(rk);
      if (free) memo[rk] = ev[1].trim();
      if (at && was && was !== ev[1].trim() && !onRule(at, r) && free) {
        const next = firstDue(r, now);
        swap(i, l.replace(DATED, () => '@remind ' + stamp(next)));
        ui.toast(`Repeats ${r.label} · next due ${nice(next)}`, 5000);
      }
      if (rm || /@remind\b/i.test(l)) continue;
      const key = n.id + '|@every|' + ev[1].trim();
      seen.add(key);
      if (!memo[key]) { memo[key] = firstDue(r, now); ui.toast(`Repeats ${r.label} · first due ${nice(memo[key])}`, 5000); }
      if (free) swap(i, l.replace(EVERY, m => m + ' @remind ' + stamp(memo[key])));
    }
    for (const [l, i] of lines(text)) {
      const p = LINE.exec(l)[1].trim(), key = n.id + '|' + p;
      if (ABS.test(lead(p))) continue;
      seen.add(key);
      const r = phrase(p, now, { past: true });
      if (!memo[key]) {
        if (!r) continue;
        memo[key] = r.at;
        const perm = 'Notification' in window && Notification.permission === 'default' && !window.__TAURI__;
        ui.toast(`Reminder set for ${nice(r.at)}`, 5000, perm ? { label: 'Allow notifications', run: askPermission } : undefined);
      }
      if (free) swap(i, l.replace(LINE, () => (r?.rest ? r.rest + ' ' : '') + '@remind ' + stamp(memo[key])));
    }
    const body = ls.join('\n');
    if (changed && body !== n.body) { store.update(n.id, { body }); ui.reloadNote(n.id); }
  }
  for (const k of Object.keys(memo)) if (!seen.has(k)) delete memo[k];
  save(MEMO, memo);
  for (const r of list(now)) {
    const k = r.id + '|' + r.at + '|' + r.text;
    if (r.at > now || fired[k] || fired[r.id + '|' + r.at] || now - r.at > 3 * 864e5) continue;
    fired[k] = now;
    notify(r);
  }
  for (const k of Object.keys(fired)) if (now - fired[k] > 14 * 864e5) delete fired[k];
  save(FIRED, fired);
}

let timer = 0, soon = 0;
export function start() {
  if (!timer) store.on((type, p) => { if (type === 'updated' || type === 'created' || type === 'adopted' || (type === 'flushed' && p?.batch?.length)) { clearTimeout(soon); soon = setTimeout(scan, 2500); } });
  clearInterval(timer);
  timer = setInterval(scan, 20000);
  setTimeout(scan, 4000);
}
