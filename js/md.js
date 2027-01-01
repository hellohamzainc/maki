const cache = new Map();
const CACHE_MAX = 800;
export const forget = () => cache.clear();

export const esc = s =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const attr = s => esc(s).replace(/'/g, '&#39;').replace(/\n/g, '&#10;');
let remoteImages = false;
export const setRemoteImages = on => { remoteImages = !!on; cache.clear(); };
const HELD = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='232' height='40'><rect x='.5' y='.5' width='231' height='39' rx='8' fill='none' stroke='#9a968d' stroke-dasharray='4 3'/><text x='116' y='25' font-family='system-ui,sans-serif' font-size='12' fill='#8a867d' text-anchor='middle'>Remote image · click to load</text></svg>");

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export const safeUrl = h => (/^(https?:|mailto:|tel:|#|\/(?![/\\]))/i.test(h.trim()) ? h.trim() : '#');
const safeHref = h => attr(safeUrl(h));
const raw = (url, src) => url === src.trim() ? '' : ` data-raw="${attr(src)}"`;

const LOOK = 2048;
const ahead = (src, i) => src.slice(i, i + LOOK);

const count = (s, c) => s.split(c).length - 1;
export function bareUrl(raw) {
  let u = raw.replace(/[.,;:!?'"*_~]+$/, '');
  while (u.endsWith(')') && count(u, '(') < count(u, ')')) u = u.slice(0, -1).replace(/[.,;:!?'"*_~]+$/, '');
  return /^https?:\/\/(localhost|[^\s/.]+\.[^\s/]*[^\s/.])(?=[/:?#]|$)|^www\.[^\s/.]+\.[^\s/]*[^\s/.]/i.test(u) ? u : null;
}
export const urlLabel = u => {
  const s = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  return s.length <= 32 ? s : s.split(/[/?#]/)[0];
};
export const urlHref = u => safeUrl(/^www\./i.test(u) ? 'https://' + u : u);

export const PUNCT = /^[!-\/:-@[-`{-~]$/;

export const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
export const closes = (line, open) => { const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line); return !!m && m[1][0] === open[0] && m[1].length >= open.length; };

export function inline(src, noUrl = false) {
  let out = '';
  let i = 0;
  const n = src.length;
  const lastParen = src.lastIndexOf(')'), lastGt = src.lastIndexOf('>');
  while (i < n) {
    const c = src[i];
    if (c === '\\' && PUNCT.test(src[i + 1] || '')) { out += esc(src[i + 1]); i += 2; continue; }
    if (c === '\\' && /^\\\d{1,9}[.)](\s|$)/.test(src.slice(i, i + 13)) && /(^|\n)[ \t]{0,12}$/.test(src.slice(Math.max(0, i - 13), i))) { i++; continue; }
    if (c === '`') {
      let ticks = 0;
      while (src[i + ticks] === '`') ticks++;
      const fence = '`'.repeat(ticks);
      const end = src.indexOf(fence, i + ticks);
      if (end > -1) {
        const raw = src.slice(i + ticks, end), nl = raw.indexOf('\n');
        out += ticks >= 3 && nl > -1
          ? `<code data-fence="${attr(raw.slice(0, nl).trim())}">` + esc(raw.slice(nl + 1).replace(/\n[ \t]*$/, '')) + '</code>'
          : '<code>' + esc(raw.trim()) + '</code>';
        i = end + ticks;
        continue;
      }
      out += fence;
      i += ticks;
      continue;
    }
    if (c === '[' && src[i + 1] === '[') {
      const end = src.indexOf(']]', i + 2);
      if (end > -1 && src.lastIndexOf('[', end) < i + 2) {
        const raw = src.slice(i + 2, end);
        const [target, label] = raw.split(/\\?\|/);
        out += `<a class="wikilink" data-link="${attr(target.trim())}" href="#">${esc((label || target).trim())}</a>`;
        i = end + 2;
        continue;
      }
    }
    if (c === '!' && src[i + 1] === '[' && i < lastParen) {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(ahead(src, i));
      const att = m && /^att:([a-f0-9]{24}\.(png|jpg|gif|webp|avif|mp4|webm|mov))$/.exec(m[2]);
      if (att) {
        out += /^(mp4|webm|mov)$/.test(att[2])
          ? `<video class="att" data-att="${att[1]}" title="${attr(m[1])}" controls preload="metadata" playsinline contenteditable="false"></video>`
          : `<img class="att" data-att="${att[1]}" alt="${attr(m[1])}" src="${BLANK}">`;
        i += m[0].length;
        continue;
      }
      if (m) {
        const url = safeUrl(m[2]);
        out += /^https?:/i.test(url) && !remoteImages
          ? `<img class="held" alt="${attr(m[1])}" data-src="${attr(url)}" src="${HELD}" title="Remote image — click to load">`
          : `<img alt="${attr(m[1])}" src="${attr(url)}"${raw(url, m[2])} loading="lazy" referrerpolicy="no-referrer">`;
        i += m[0].length;
        continue;
      }
    }
    if (c === '[' && i < lastParen) {
      const m = /^\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(ahead(src, i));
      const file = m && /^att:([a-f0-9]{24}\.bin)$/.exec(m[2]);
      if (file) {
        out += `<a class="att-file" data-att="${file[1]}" href="#">${esc(m[1] || 'file')}</a>`;
        i += m[0].length;
        continue;
      }
      if (m) {
        out += `<a href="${safeHref(m[2])}"${raw(safeUrl(m[2]), m[2])} target="_blank" rel="noopener noreferrer">${inline(m[1], true)}</a>`;
        i += m[0].length;
        continue;
      }
    }
    if (c === '#' && (i === 0 || /[\s(]/.test(src[i - 1]) || src[i - 1] === '/' && (i === 1 || /[\s(]/.test(src[i - 2])))) {
      const m = /^#((?=[\p{L}\p{N}_/-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_/-]*)/u.exec(ahead(src, i));
      if (m) { out += `<a class="tag" data-tag="${attr(m[1])}" href="#">#${esc(m[1])}</a>`; i += m[0].length; continue; }
    }
    if (c === '<' && i < lastGt) {
      const m = /^<((?:https?:\/\/|mailto:)[^>\s]+)>/.exec(ahead(src, i));
      if (m) { out += `<a href="${safeHref(m[1])}" target="_blank" rel="noopener noreferrer">${esc(m[1])}</a>`; i += m[0].length; continue; }
    }
    if (!noUrl && (c === 'h' || c === 'H' || c === 'w' || c === 'W') && (i === 0 || /[\s(>"'*_~]/.test(src[i - 1]))) {
      const m = /^(?:https?:\/\/|www\.)[^\s<>"'`\]]+/i.exec(ahead(src, i));
      const u = m && bareUrl(m[0]);
      if (u) {
        out += `<a class="url" href="${attr(urlHref(u))}" data-url="${attr(u)}" target="_blank" rel="noopener noreferrer">${esc(urlLabel(u))}</a>`;
        i += u.length;
        continue;
      }
    }
    const closer = (marker, from) => {
      for (let j = src.indexOf(marker, from), k = 0; j > -1 && k < 64; j = src.indexOf(marker, j + 1), k++) {
        if (/\s/.test(src[j - 1])) continue;
        let b = 0;
        while (src[j - 1 - b] === '\\') b++;
        if (!(b % 2)) return j;
      }
      return -1;
    };
    const pair = (marker, open, close = open) => {
      if (!src.startsWith(marker, i) || /^\s|^$/.test(src[i + marker.length] || '')) return false;
      const end = closer(marker, i + marker.length);
      if (end < 0) return false;
      out += `<${open}>${inline(src.slice(i + marker.length, end), noUrl)}</${close}>`;
      i = end + marker.length;
      return true;
    };
    if (pair('***', 'strong><em', 'em></strong')) continue;
    if (pair('**', 'strong')) continue;
    if (pair('__', 'strong')) continue;
    if (pair('~~', 'del')) continue;
    const hl = c === '=' && /^==\{(red|orange|yellow|green|blue|purple|gray)\}/.exec(src.slice(i, i + 12));
    if (hl) {
      const end = src.indexOf('==', i + hl[0].length);
      if (end > 0) { out += `<mark class="hl-${hl[1]}">${inline(src.slice(i + hl[0].length, end), noUrl)}</mark>`; i = end + 2; continue; }
    }
    if (pair('==', 'mark')) continue;
    if ((c === '*' || (c === '_' && !/[\p{L}\p{N}]/u.test(src[i - 1] || ''))) && src[i + 1] !== c && pair(c, 'em')) continue;
    out += esc(c);
    i++;
  }
  return out;
}

const PLAIN = /^(|te?xt|md|markdown|plain)$/i;
// The string lengths are capped: unclosed quotes made each one scan to the end of the block.
const TOK = /(\/\/.*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|(?<=^|\s)#\s.*)|("(?:\\.|[^"\\\n]){0,1000}"|'(?:\\.|[^'\\\n]){0,1000}'|`(?:\\.|[^`\\]){0,1000}`)|\b(?:const|let|var|function|return|if|else|elif|for|while|do|of|in|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|switch|case|break|continue|def|lambda|None|True|False|true|false|null|undefined|this|self|fn|pub|impl|struct|enum|use|mut|type|interface)\b/gm;
const hl = code => {
  let out = '', last = 0;
  for (const m of code.matchAll(TOK)) {
    out += esc(code.slice(last, m.index)) + `<span class="${m[1] ? 'c' : m[2] ? 's' : 'k'}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(code.slice(last));
};

const listInfo = line => {
  const m = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/.exec(line);
  if (!m) return null;
  const indent = m[1].replace(/\t/g, '  ').length;
  const task = /^\[([ xX])\]\s+/.exec(m[3]);
  return {
    indent, ordered: /\d/.test(m[2]), num: parseInt(m[2]) || 1,
    checked: task ? task[1] !== ' ' : null,
    text: task ? m[3].slice(task[0].length) : m[3],
  };
};

function renderList(lines, start) {
  const base = listInfo(lines[start]).indent;
  const ordered = listInfo(lines[start]).ordered;
  let html = ordered ? `<ol start="${listInfo(lines[start]).num}">` : '<ul>';
  let i = start;
  while (i < lines.length) {
    const info = listInfo(lines[i]);
    if (!info) {
      if (lines[i].trim() === '' && listInfo(lines[i + 1] || '')) { i++; continue; }
      break;
    }
    if (info.indent < base) break;
    if (info.indent > base) {
      const [sub, next] = renderList(lines, i);
      html = html.slice(0, -5) + sub + '</li>';
      i = next;
      continue;
    }
    const box = info.checked === null ? ''
      : `<input type="checkbox" data-task="${i}"${info.checked ? ' checked' : ''}>`;
    html += `<li${info.checked !== null ? ` class="task${info.checked ? ' done' : ''}"` : ''}>${box}<span>${inline(info.text)}</span></li>`;
    i++;
  }
  return [html + (ordered ? '</ol>' : '</ul>'), i];
}

function renderTable(lines, start) {
  const rows = [];
  let i = start;
  while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(lines[i++]);
  if (rows.length < 2 || !/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(rows[1])) return null;
  const cells = r => r.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim());
  const align = cells(rows[1]).map(c =>
    c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : '');
  const th = cells(rows[0]).map((c, k) => `<th${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c)}</th>`).join('');
  const body = rows.slice(2).map(r =>
    '<tr>' + cells(r).map((c, k) => `<td${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c)}</td>`).join('') + '</tr>'
  ).join('');
  return [`<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`, i];
}

const QUOTE_DEPTH = 16;

export function render(src, depth = 0) {
  const hit = depth ? undefined : cache.get(src);
  if (hit !== undefined) return hit;
  const lines = src.replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n');
  let html = '';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      const lang = fence[2].trim().split(/\s+/)[0];
      const buf = [];
      i++;
      while (i < lines.length && !closes(lines[i], fence[1])) buf.push(lines[i++]);
      i++;
      html += `<pre data-lang="${attr(lang)}"><code>${PLAIN.test(lang) ? esc(buf.join('\n')) : hl(buf.join('\n'))}</code></pre>`;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/\s+#+\s*$/, '');
      html += `<h${level} id="h-${attr(text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-'))}">${inline(text)}</h${level}>`;
      i++;
      continue;
    }

    if (/^\s{0,3}(?:---+|\*\*\*+|___+)\s*$/.test(line)) { html += '<hr>'; i++; continue; }

    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      html += `<blockquote>${depth < QUOTE_DEPTH ? render(buf.join('\n'), depth + 1) : `<p>${inline(buf.join('\n')).replace(/\n/g, '<br>')}</p>`}</blockquote>`;
      continue;
    }

    if (listInfo(line)) { const [out, next] = renderList(lines, i); html += out; i = next; continue; }

    if (line.includes('|')) {
      const table = renderTable(lines, i);
      if (table) { html += table[0]; i = table[1]; continue; }
    }

    const buf = [lines[i++]];
    while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|>|```|~~~)/.test(lines[i]) && !listInfo(lines[i])) buf.push(lines[i++]);
    html += `<p>${inline(buf.join('\n')).replace(/\n/g, '<br>')}</p>`;
  }
  if (depth) return html;
  if (cache.size > CACHE_MAX) cache.clear();
  cache.set(src, html);
  return html;
}
