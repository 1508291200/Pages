// Only emit markup from fixed templates. Never process generated HTML as Markdown.
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = s => s.replace(/[&<>"']/g, c => entities[c]);
const normalize = text => String(text ?? '').replace(/\r\n?/g, '\n');

function externalLink(label, target) {
  if (!/^https:\/\/[^/]/i.test(target) || /[\s\x00-\x1f\\<>"']/u.test(target)) return label;
  try {
    const url = new URL(target);
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
  } catch { /* Malformed destinations are rendered as plain labels. */ }
  return label;
}

function inline(text, depth = 0, links = true) {
  if (depth > 4) return escape(text);
  const tokens = /\\[\\`*_~[\]|!]|`([^`]+)`|(!?)\[([^\[\]]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)|(\*\*|__|~~|\*)(.+?)\5/g;
  let html = '', pos = 0;
  for (const match of text.matchAll(tokens)) {
    const [raw, code, image, label, target, mark, content] = match;
    html += escape(text.slice(pos, match.index));
    if (code !== undefined) html += `<code>${escape(code)}</code>`;
    else if (label !== undefined) {
      const name = inline(label, depth + 1, false);
      html += image || !links ? name : externalLink(name, target);
    } else if (mark) {
      const tag = mark === '~~' ? 's' : mark === '*' ? 'em' : 'strong';
      html += `<${tag}>${inline(content, depth + 1, links)}</${tag}>`;
    } else html += escape(raw.slice(1));
    pos = match.index + raw.length;
  }
  return html + escape(text.slice(pos));
}

function cells(line) {
  const text = line.trim();
  const result = [];
  let start = text.startsWith('|') ? 1 : 0;
  for (const m of text.matchAll(/\\.|`[^`]+`|\|/g)) {
    if (m[0] !== '|' || m.index < start) continue;
    result.push(text.slice(start, m.index).trim());
    start = m.index + 1;
  }
  if (start < text.length) result.push(text.slice(start).trim());
  return result;
}

function tableAlignment(line, next) {
  if (!line.includes('|') || !next?.includes('|') || !/^[\s|:-]+$/.test(next)) return;
  const rules = cells(next);
  if (!rules.length || !rules.every(rule => /^:?-+:?$/.test(rule)) || rules.length !== cells(line).length) return;
  return rules.map(rule => rule.endsWith(':') ? (rule.startsWith(':') ? 'center' : 'right') : rule.startsWith(':') ? 'left' : '');
}

const listItem = /^(\s*)(?:[-+*]|(\d{1,9})[.)、])\s+(.+)$/;
const divider = /^ {0,3}(?:-(?:\s*-){2,}|\*(?:\s*\*){2,}|_(?:\s*_){2,})\s*$/;
const title = /^ {0,3}(#{1,6})(?:\s+|$)(.*)/;

export function renderMarkdown(text) {
  let section = 0;
  function blocks(lines, depth = 0) {
    const out = [], paragraph = [];
    function flush() {
      if (paragraph.length) out.push(`<p>${paragraph.map(line => inline(line)).join('<br>')}</p>`);
      paragraph.length = 0;
    }
    for (let i = 0; i < lines.length;) {
      const line = lines[i++];
      const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      const heading = title.exec(line);
      const item = listItem.exec(line);
      const align = tableAlignment(line, lines[i]);
      if (!line.trim()) flush();
      else if (fence) {
        flush();
        const end = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`);
        const start = i;
        while (i < lines.length && !end.test(lines[i])) i++;
        out.push(`<pre><code>${escape(lines.slice(start, i).join('\n'))}</code></pre>`);
        i++;
      } else if (heading) {
        flush();
        const level = heading[1].length;
        const id = level <= 4 ? ` id="sec-${section++}"` : '';
        const label = heading[2].trimEnd().replace(/\s#+$/, '').trimEnd();
        out.push(`<h${level}${id}>${inline(label)}</h${level}>`);
      } else if (divider.test(line)) {
        flush();
        out.push('<hr>');
      } else if (depth < 12 && /^\s*>/.test(line)) {
        flush();
        const quote = [];
        i--;
        while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*> ?/, ''));
        out.push(`<blockquote>${blocks(quote, depth + 1)}</blockquote>`);
      } else if (depth < 12 && item) {
        flush();
        const tag = item[2] ? 'ol' : 'ul';
        const start = item[2] && Number(item[2]) !== 1 ? ` start="${Number(item[2])}"` : '';
        out.push(`<${tag}${start}>`);
        let current = item;
        while (current) {
          const nested = [];
          while (i < lines.length && lines[i].trim() && lines[i].search(/\S/) > item[1].length) {
            nested.push(lines[i++].slice(item[1].length + 1));
          }
          out.push(`<li>${inline(current[3])}${nested.length ? blocks(nested, depth + 1) : ''}</li>`);
          current = listItem.exec(lines[i] || '');
          if (!current || current[1] !== item[1] || !!current[2] !== !!item[2] || divider.test(lines[i])) break;
          i++;
        }
        out.push(`</${tag}>`);
      } else if (align) {
        flush();
        i++;
        const row = (source, tag) => '<tr>' + cells(source).map((value, col) => {
          const cls = align[col] ? ` class="align-${align[col]}"` : '';
          return `<${tag}${cls}>${inline(value)}</${tag}>`;
        }).join('') + '</tr>';
        out.push('<div class="md-table" tabindex="0"><table><thead>', row(line, 'th'), '</thead><tbody>');
        while (i < lines.length && lines[i].includes('|') && !title.test(lines[i])) out.push(row(lines[i++], 'td'));
        out.push('</tbody></table></div>');
      } else paragraph.push(line);
    }
    flush();
    return out.join('');
  }
  return blocks(normalize(text).replace(/^\uFEFF/, '').split('\n'));
}

// Exact LCS for small gaps. For larger gaps, align on unique lines in order
// (patience diff), so replacing an entire draft never allocates an N × M matrix.
function anchors(a, b) {
  const unique = lines => {
    const positions = new Map();
    lines.forEach((line, i) => positions.set(line, positions.has(line) ? -1 : i));
    return positions;
  };
  const old = unique(a), fresh = unique(b);
  const tails = [], result = [];
  for (const [line, i] of old) {
    const j = fresh.get(line);
    if (i < 0 || !(j >= 0)) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tails[mid].j < j) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = { i, j, previous: tails[lo - 1] };
  }
  for (let node = tails[tails.length - 1]; node; node = node.previous) result.push(node);
  return result.reverse();
}

export function diffLines(before, after) {
  const split = text => text ? normalize(text).split('\n') : [];
  const a = split(before), b = split(after), out = [];
  let unchanged = 0, budget = 4_000_000;
  function context(end, last = false) {
    const start = end - unchanged;
    const head = out.length ? Math.min(2, unchanged) : 0;
    const tail = last ? 0 : Math.min(2, unchanged - head);
    for (let i = start; i < start + head; i++) out.push('  ' + escape(a[i]));
    if (unchanged > head + tail) out.push(`… ${unchanged - head - tail} 行未变 …`);
    for (let i = end - tail; i < end; i++) out.push('  ' + escape(a[i]));
    unchanged = 0;
  }
  function gap(i, j, endA, endB) {
    while (i < endA && j < endB && a[i] === b[j]) { unchanged++; i++; j++; }
    let suffix = 0;
    while (i < endA && j < endB && a[endA - 1] === b[endB - 1]) { suffix++; endA--; endB--; }
    const width = endB - j + 1, size = (endA - i + 1) * width;
    let lcs, p = 0;
    if (i < endA && j < endB && size <= Math.min(1_000_000, budget)) {
      budget -= size;
      lcs = new Uint16Array(size);
      for (let x = endA - 1; x >= i; x--) {
        for (let y = endB - 1; y >= j; y--) {
          const k = (x - i) * width + y - j;
          lcs[k] = a[x] === b[y] ? 1 + lcs[k + width + 1] : Math.max(lcs[k + width], lcs[k + 1]);
        }
      }
    }
    while (i < endA || j < endB) {
      if (i < endA && j < endB && a[i] === b[j]) {
        unchanged++; i++; j++; p += width + 1;
      } else {
        context(i);
        if (j === endB || (i < endA && (!lcs || lcs[p + width] >= lcs[p + 1]))) {
          out.push(`<del>- ${escape(a[i++])}</del>`);
          p += width;
        } else {
          out.push(`<ins>+ ${escape(b[j++])}</ins>`);
          p++;
        }
      }
    }
    unchanged += suffix;
  }
  let i = 0, j = 0;
  if ((a.length + 1) * (b.length + 1) > 1_000_000) {
    for (const match of anchors(a, b)) {
      gap(i, j, match.i, match.j);
      unchanged++;
      i = match.i + 1;
      j = match.j + 1;
    }
  }
  gap(i, j, a.length, b.length);
  context(a.length, true);
  return `<pre class="md-diff">${out.join('\n') || '无差异'}</pre>`;
}
