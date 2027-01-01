const RICH = 'table, b, strong, em, i, s, del, strike, a[href], ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre, code, span[style*="font-weight"], span[style*="italic"]';
const esc = s => s.replace(/([\\`*_[\]])/g, '\\$1');
const cellText = s => s.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');

export function tsvToMd(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (lines.length < 2 || !lines.every(l => l.includes('\t'))) return null;
  const rows = lines.map(l => l.split('\t').map(cellText));
  const w = rows[0].length;
  return w > 1 && rows.every(r => r.length === w) && rows.some(r => r[0]) ? table(rows) : null;
}

const table = rows => {
  const w = Math.max(...rows.map(r => r.length));
  const line = r => '| ' + Array.from({ length: w }, (_, i) => r[i] || ' ').join(' | ') + ' |';
  return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
};

function inline(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += esc(n.data.replace(/[\s ]+/g, ' ')); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.localName, st = n.getAttribute('style') || '';
    if (tag === 'br') { out += '\n'; continue; }
    if (tag === 'img') { const src = n.getAttribute('src') || ''; if (/^https:\/\//i.test(src)) out += `![${esc(n.getAttribute('alt') || '')}](${src})`; continue; }
    const inner = inline(n);
    const wrap = m => { const t = inner.trim(); return t ? inner.replace(t, () => m + t + m) : inner; };
    if (tag === 'b' || tag === 'strong' || /font-weight:\s*(bold|[6-9]00)/.test(st)) out += /font-weight:\s*normal/.test(st) ? inner : wrap('**');
    else if (tag === 'i' || tag === 'em' || /font-style:\s*italic/.test(st)) out += wrap('*');
    else if (tag === 's' || tag === 'del' || tag === 'strike') out += wrap('~~');
    else if (tag === 'code') out += inner.trim() ? '`' + n.textContent.replace(/`/g, '') + '`' : '';
    else if (tag === 'a') {
      const href = n.getAttribute('href') || '';
      out += /^(https?:|mailto:)/i.test(href) && inner.trim() ? `[${inner.trim()}](${href.replace(/[()\s]/g, c => encodeURIComponent(c))})` : inner;
    } else if (/^(p|div|li|h[1-6]|tr|table|ul|ol|blockquote|pre)$/.test(tag)) out += '\n' + inner + '\n';
    else out += inner;
  }
  return out;
}

function blocks(node, out) {
  let para = '';
  const flush = () => { const t = para.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim(); if (t) out.push(t); para = ''; };
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { para += esc(n.data.replace(/[\s ]+/g, ' ')); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.localName;
    if (/^(style|script|meta|title|head|colgroup)$/.test(tag)) continue;
    if (/^h[1-6]$/.test(tag)) { flush(); const t = inline(n).replace(/\s+/g, ' ').trim(); if (t) out.push('#'.repeat(+tag[1]) + ' ' + t); }
    else if (tag === 'p') { flush(); para = inline(n); flush(); }
    else if (tag === 'ul' || tag === 'ol') { flush(); out.push(list(n).join('\n')); }
    else if (tag === 'blockquote') { flush(); const sub = []; blocks(n, sub); if (sub.length) out.push(sub.join('\n\n').replace(/^/gm, '> ')); }
    else if (tag === 'pre') { flush(); out.push('```\n' + n.textContent.replace(/\n$/, '') + '\n```'); }
    else if (tag === 'hr') { flush(); out.push('---'); }
    else if (tag === 'table') { flush(); const rows = [...n.querySelectorAll('tr')].map(tr => [...tr.children].map(c => cellText(inline(c)))).filter(r => r.some(Boolean)); if (rows.length) out.push(table(rows)); }
    else if (/^(div|section|article|main|body|header|footer|google-sheets-html-origin)$/.test(tag) && n.querySelector('p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, pre, hr')) { flush(); blocks(n, out); }
    else if (tag === 'div') { flush(); para = inline(n); flush(); }
    else if (n.querySelector(':scope > :is(p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, pre, hr)')) { flush(); blocks(n, out); }
    else para += inline({ childNodes: [n] });
  }
  flush();
}

function list(node, depth = 0, out = []) {
  let i = +node.getAttribute('start') || 1;
  for (const li of node.children) {
    if (li.localName !== 'li') continue;
    const box = li.querySelector(':scope > input[type="checkbox"]');
    const nested = [...li.children].filter(c => c.localName === 'ul' || c.localName === 'ol');
    nested.forEach(c => c.remove());
    const text = inline(li).replace(/\s+/g, ' ').trim();
    const mark = node.localName === 'ol' ? `${i++}.` : '-';
    out.push('  '.repeat(depth) + mark + ' ' + (box ? `[${box.checked ? 'x' : ' '}] ` : '') + text);
    nested.forEach(c => list(c, depth + 1, out));
  }
  return out;
}

export function htmlToMd(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (!doc.body.querySelector(RICH)) return null;
  const out = [];
  blocks(doc.body, out);
  return out.join('\n\n').trim() || null;
}
