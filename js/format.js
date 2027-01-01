const WRAP = { bold: '**', italic: '*', strike: '~~', code: '`', mark: '==' };
const LINE = { h1: '# ', h2: '## ', h3: '### ', quote: '> ', ul: '- ', ol: '1. ', task: '- [ ] ' };
const PREFIX = /^(\s*)(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)?/;

export function apply(cmd, src, start, end) {
  if (WRAP[cmd] || cmd === 'link') {
    const [a, b] = cmd === 'link' ? ['[[', ']]'] : [WRAP[cmd], WRAP[cmd]];
    const sel = src.slice(start, end);
    if (sel.startsWith(a) && sel.endsWith(b) && sel.length >= a.length + b.length)
      return { src: src.slice(0, start) + sel.slice(a.length, sel.length - b.length) + src.slice(end),
               start, end: end - a.length - b.length };
    if (src.slice(start - a.length, start) === a && src.slice(end, end + b.length) === b)
      return { src: src.slice(0, start - a.length) + sel + src.slice(end + b.length),
               start: start - a.length, end: end - a.length };
    return { src: src.slice(0, start) + a + sel + b + src.slice(end), start: start + a.length, end: end + a.length };
  }
  const mark = LINE[cmd];
  if (!mark) return { src, start, end };
  const from = src.lastIndexOf('\n', start - 1) + 1;
  const to = src.indexOf('\n', end) < 0 ? src.length : src.indexOf('\n', end);
  const lines = src.slice(from, to).split('\n');
  const off = cmd === 'ol' ? 1 : 0;
  const has = lines.every(l => {
    const p = PREFIX.exec(l)[0];
    return cmd === 'ol' ? /\d/.test(p) : p.trimStart() === mark.trimStart() || p === mark;
  });
  const out = lines.map((l, i) => {
    const m = PREFIX.exec(l);
    const rest = l.slice(m[0].length);
    if (has) return m[1] + rest;
    return m[1] + (cmd === 'ol' ? i + 1 + '. ' : mark) + rest;
  }).join('\n');
  return { src: src.slice(0, from) + out + src.slice(to), start: from, end: from + out.length };
}
