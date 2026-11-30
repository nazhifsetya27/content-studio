// Renderer markdown kecil untuk menu Riset/Naskah. Tanpa dependency; semua teks di-escape dulu, link hanya http(s).
import { createHash } from 'node:crypto';

// Struktur naskah draf untuk menu Naskah: judul `# `, pembuka (sebelum `## NN`), bagian bernomor berisi paragraf
// narasi/kutipan + teks lain (markdown), lalu lampiran mulai `## Catatan`/`---` setelah sebuah bagian.
// Paragraf = baris berawalan [LABEL] atau [QUOTE ..] di bawah heading `## NN —`; heading lain menutup bagian.
// ID = nomor bagian + urutan paragraf di bagian itu (mis. 05.2); hash = sidik teks untuk deteksi paragraf berubah.
export function scriptBlocks(source) {
  const doc = { title: '', preface: '', sections: [], appendix: '' };
  const preface = [], appendix = [];
  let section = null, index = 0, current = null, done = false;
  const md = line => {
    const last = current.items.at(-1);
    if (last?.type === 'md') last.text += `\n${line}`;
    else current.items.push({ type: 'md', text: line });
  };
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  // `---` yang langsung diikuti heading `## NN` hanyalah pemisah antarbagian (make_scenes.py sejak Ep007), bukan awal lampiran.
  const separatorBeforeSection = i => {
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    return j < lines.length && /^##\s+\d{2}\b/.test(lines[j]);
  };
  for (const [i, line] of lines.entries()) {
    if (done) { appendix.push(line); continue; }
    if (section && /^---+\s*$/.test(line) && separatorBeforeSection(i)) continue;
    const heading = line.match(/^##\s+(\d{2})\b\s*[—–-]?\s*(.*)$/);
    if (heading) {
      section = heading[1]; index = 0;
      current = { num: section, title: heading[2].trim(), items: [] };
      doc.sections.push(current);
      continue;
    }
    if (/^##\s+Catatan/i.test(line) || /^---+\s*$/.test(line)) {
      if (section) { done = true; if (!/^---/.test(line)) appendix.push(line); continue; }
      if (current) md(line); else preface.push(line);
      continue;
    }
    if (!current && !doc.title && /^#\s/.test(line)) { doc.title = line.replace(/^#\s+/, '').trim(); continue; }
    if (/^#/.test(line)) { section = null; if (current) md(line); else preface.push(line); continue; }
    if (section && /^\[(?:[A-Z]{3,10}|QUOTE[^\]]*)\]/.test(line)) {
      const text = line.trim();
      current.items.push({ type: 'para', id: `${section}.${++index}`, text, hash: createHash('sha256').update(text).digest('hex').slice(0, 16) });
      continue;
    }
    if (current) md(line); else preface.push(line);
  }
  doc.preface = preface.join('\n').trim();
  doc.appendix = appendix.join('\n').trim();
  return doc;
}

export function scriptParagraphs(source) {
  return scriptBlocks(source).sections.flatMap(section => section.items.filter(item => item.type === 'para').map(({ id, text, hash }) => ({ id, text, hash })));
}
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function inline(text) {
  const codes = [];
  let out = escape(text).replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`);
  out = out
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(·])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
const slug = text => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function renderMarkdown(source, options = {}) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const toc = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line)) {
      const body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      html.push(`<pre>${escape(body.join('\n'))}</pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length, text = inline(heading[2]), id = slug(heading[2]) || `h${i}`;
      if (level <= 3) toc.push({ level, id, text: heading[2] });
      html.push(`<h${level} id="${id}">${text}</h${level}>`);
      i++;
      continue;
    }
    if (/^---+$/.test(line.trim())) { html.push('<hr>'); i++; continue; }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(cells(lines[i]));
      html.push(`<div class="rs-table"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) body.push(lines[i].replace(/^\s*>\s?/, ''));
      html.push(`<blockquote>${renderMarkdown(body.join('\n')).html}</blockquote>`);
      continue;
    }
    const listItem = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
    if (listItem.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      for (; i < lines.length; i++) {
        const m = lines[i].match(listItem);
        if (m) { items.push(m[3]); continue; }
        if (/^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1] += `\n${lines[i].trim()}`; continue; }
        break;
      }
      html.push(`<${ordered ? 'ol' : 'ul'}>${items.map(item => `<li>${inline(item.replace(/\n/g, ' '))}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const para = [];
    for (; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*\||\s*>|\s*([-*]|\d+\.)\s|---+$)/.test(lines[i]); i++) para.push(lines[i]);
    if (!para.length) { para.push(lines[i]); i++; }
    const raw = para.join(' ');
    const hook = options.paragraph?.(raw.trim());
    html.push(`<p${hook?.attrs || ''}>${inline(raw)}</p>${hook?.after || ''}`);
  }
  return { html: html.join('\n'), toc };
}
