/* LangForge core: no DOM here, so it can be tested with Node. */
(function (root) {
'use strict';
const SECTION = /^\s*#\s*-{3,}\s*(.*?)\s*-{3,}\s*$/;

/* Every line is kept as it was. Only edited lines are ever rewritten. */
function parseLang(text) {
  const bom = text.charCodeAt(0) === 0xFEFF;
  if (bom) text = text.slice(1);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text === '' ? [] : text.split(/\r?\n/).map(raw => {
    const m = /^(\s*)([^#=\s][^=]*?)(\s*=)(.*)$/.exec(raw);
    return m ? { key: m[2], pre: m[1] + m[2] + m[3], value: m[4] } : { raw };
  });
  return { bom, eol, lines };
}
const lineText = l => l.key === undefined ? l.raw : l.pre + l.value;
const serialize = d => (d.bom ? '\uFEFF' : '') + d.lines.map(lineText).join(d.eol);

const isComment = l => l && l.key === undefined && /^\s*#/.test(l.raw) && !SECTION.test(l.raw);

/* key -> {i, value, section, comment, count}. The last duplicate wins. */
function index(doc) {
  const map = new Map();
  let section = '', comment = [];
  doc.lines.forEach((l, i) => {
    if (l.key !== undefined) {
      const prev = map.get(l.key);
      map.set(l.key, { i, value: l.value, section, comment: comment.join('\n'), count: prev ? prev.count + 1 : 1 });
      comment = [];
    } else if (isComment(l)) comment.push(l.raw.replace(/^\s*#\s?/, ''));
    else { const s = SECTION.exec(l.raw); if (s) section = s[1]; comment = []; }
  });
  return map;
}

function findKey(doc, key) {
  for (let i = doc.lines.length - 1; i >= 0; i--) if (doc.lines[i].key === key) return i;
  return -1;
}

/* Set a value. A missing key is placed next to its neighbour from the reference file. */
function setValue(doc, key, value, ref) {
  value = String(value).replace(/\r?\n/g, '\\n');
  const at = findKey(doc, key);
  if (at >= 0) { doc.lines[at].value = value; return; }
  const line = { key, pre: key + '=', value };
  if (ref) {
    const r = findKey(ref, key);
    for (let i = r - 1; i >= 0; i--) {
      const k = ref.lines[i].key;
      const j = k === undefined ? -1 : findKey(doc, k);
      if (j >= 0) { doc.lines.splice(j + 1, 0, line); return; }
    }
  }
  let end = doc.lines.length;
  while (end && doc.lines[end - 1].key === undefined && doc.lines[end - 1].raw.trim() === '') end--;
  doc.lines.splice(end, 0, line);
  if (end === doc.lines.length - 1) doc.lines.push({ raw: '' });
}

function setComment(doc, key, text) {
  let at = findKey(doc, key);
  if (at < 0) return;
  let start = at;
  while (start && isComment(doc.lines[start - 1])) start--;
  const add = text.trim() ? text.trim().split(/\r?\n/).map(t => ({ raw: '# ' + t })) : [];
  doc.lines.splice(start, at - start, ...add);
}

function removeKey(doc, key) {
  let at;
  while ((at = findKey(doc, key)) >= 0) { setComment(doc, key, ''); doc.lines.splice(findKey(doc, key), 1); }
}
function renameKey(doc, from, to) {
  for (const l of doc.lines) if (l.key === from) { l.pre = l.pre.replace(from, () => to); l.key = to; }
}

/* Decide what a set of paths means.
   'folders': English/lang/gui.lang + Portuguese/lang/gui.lang
   'files':   English.lang + Portuguese.lang
   'single':  one language split into gui.lang, item.lang, ... */
function detectLayout(files) {
  const parts = files.map(f => f.path.split('/'));
  let depth = 0;
  while (parts.every(p => p.length > depth + 1 && p[depth] === parts[0][depth])) depth++;
  const rest = parts.map(p => p.slice(depth));
  if (rest.every(p => p.length > 1)) {
    const langs = new Set(rest.map(p => p[0])), tails = rest.map(p => p.slice(1).join('/'));
    if (langs.size > 1 && new Set(tails).size < tails.length) return { mode: 'folders', depth };
  }
  if (files.length === 1) return { mode: 'files', depth };
  const sets = files.map(f => new Set(parseLang(f.text).lines.filter(l => l.key !== undefined).map(l => l.key)));
  const base = sets.reduce((a, b) => a.size > b.size ? a : b);
  const shared = sets.filter(s => s !== base).map(s => [...s].filter(k => base.has(k)).length / (s.size || 1));
  const avg = shared.reduce((a, b) => a + b, 0) / shared.length;
  return { mode: avg > 0.3 ? 'files' : 'single', depth };
}

/* -> { langs: {name: {category: {path, doc}}} } */
function buildProject(files, mode, depth) {
  const langs = Object.create(null);
  /* A category is the file name, wherever the file sits (lang/gui.lang, lang/done/gui.lang). */
  const base = p => p[p.length - 1].replace(/\.lang$/i, ''), times = new Map();
  for (const f of files) { const p = f.path.split('/').slice(depth), k = p[0] + '/' + base(p); times.set(k, (times.get(k) || 0) + 1); }
  for (const f of files) {
    const p = f.path.split('/').slice(depth), file = p[p.length - 1].replace(/\.lang$/i, '');
    let lang, cat;
    if (mode === 'folders' && p.length > 1) { lang = p[0]; cat = times.get(lang + '/' + base(p)) === 1 ? base(p) : p.slice(1).join('/').replace(/\.lang$/i, ''); }
    else if (mode === 'single') { lang = 'Strings'; cat = p.join('/').replace(/\.lang$/i, ''); }
    else { lang = langs[file] ? p.join('/').replace(/\.lang$/i, '') : file; cat = ''; }
    (langs[lang] = langs[lang] || Object.create(null))[cat] = { path: f.path, doc: parseLang(f.text) };
  }
  return { mode, depth, langs };
}

const PLACEHOLDER = /%(?:\d+\$)?[-+0# ]*\d*(?:\.\d+)?[sdif%]|\{[\w.]*\}|§.|\\n|\[\/?[a-z_]+(?:=[^\]]*)?\]/g;
const tokens = s => (s.match(PLACEHOLDER) || []).sort().join(' ');
function checks(ref, value) {
  if (value === undefined || (value === '' && ref)) return ['missing'];
  const out = [];
  if (ref !== undefined && ref !== null) {
    if (tokens(ref) !== tokens(value)) out.push('placeholders differ');
    if (ref && (/^\s/.test(ref) !== /^\s/.test(value) || /\s$/.test(ref) !== /\s$/.test(value))) out.push('edge spaces differ');
    if (ref === value && /\p{L}{3}/u.test(value)) out.push('same as reference');
  }
  return out;
}

function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const sep = /^sep=(.)\r?\n/i.exec(text);
  if (sep) text = text.slice(sep[0].length);
  const head = text.split('\n')[0];
  const d = sep ? sep[1] : [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x !== ''));
}
const toCSV = (rows, d = ',', bom = true) => (bom ? '\uFEFF' : '') + rows.map(r => r.map(c => /[",;\t\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c).join(d)).join('\r\n');

/* ---- categories (# ---- headers) and ordering ---- */
const sectionName = l => { if (l.key !== undefined) return null; const m = SECTION.exec(l.raw); return m ? m[1] : null; };
const sections = doc => [...new Set(doc.lines.map(sectionName).filter(n => n !== null))];
const headerAt = (doc, name) => doc.lines.findIndex(l => sectionName(l) === name);
const blank = l => l && l.key === undefined && l.raw.trim() === '';
function addSection(doc, name) {
  if (headerAt(doc, name) >= 0) return;
  while (doc.lines.length && blank(doc.lines[doc.lines.length - 1])) doc.lines.pop();
  if (doc.lines.length) doc.lines.push({ raw: '' }, { raw: '' });
  doc.lines.push({ raw: '# --------   ' + name + '   ---------' }, { raw: '' });
}
function renameSection(doc, from, to) { for (const l of doc.lines) if (sectionName(l) === from) l.raw = '# --------   ' + to + '   ---------'; }
/* A category note is the comment lines directly above its header. */
const noteStart = (doc, i) => { while (i > 0 && isComment(doc.lines[i - 1])) i--; return i; };
function sectionComment(doc, name) { const i = headerAt(doc, name); return i < 0 ? '' : doc.lines.slice(noteStart(doc, i), i).map(l => l.raw.replace(/^\s*#\s?/, '')).join('\n'); }
function setSectionComment(doc, name, text) {
  const i = headerAt(doc, name); if (i < 0) return;
  const start = noteStart(doc, i), add = text.trim() ? text.trim().split(/\r?\n/).map(t => ({ raw: '# ' + t })) : [];
  doc.lines.splice(start, i - start, ...add);
}
function removeSectionHeader(doc, name) { const i = headerAt(doc, name); if (i >= 0) { const start = noteStart(doc, i); doc.lines.splice(start, i - start + 1); } }
/* Cut the lines of these keys, each with its comment, keeping their order. */
function takeKeys(doc, keys) {
  const taken = [], kept = []; let pending = [];
  for (const l of doc.lines) {
    if (isComment(l)) { pending.push(l); continue; }
    if (l.key !== undefined && keys.has(l.key)) taken.push(...pending, l); else kept.push(...pending, l);
    pending = [];
  }
  doc.lines = kept.concat(pending);
  return taken;
}
/* Move `keys` in front of the first of `anchors`. */
function moveBefore(doc, keys, anchors) {
  const set = new Set(keys), goal = new Set(anchors);
  if (!doc.lines.some(l => set.has(l.key)) || !doc.lines.some(l => goal.has(l.key))) return;
  const block = takeKeys(doc, set);
  let at = doc.lines.findIndex(l => goal.has(l.key));
  while (at > 0 && isComment(doc.lines[at - 1])) at--;
  doc.lines.splice(at, 0, ...block);
}
/* Move `keys` to the end of a category ('' = above the first header). */
function moveToSection(doc, keys, name) {
  const set = new Set(keys);
  if (!doc.lines.some(l => set.has(l.key))) return;
  const block = takeKeys(doc, set);
  if (name) addSection(doc, name);
  const start = name ? headerAt(doc, name) + 1 : 0;
  let end = start;
  while (end < doc.lines.length && sectionName(doc.lines[end]) === null) end++;
  if (end < doc.lines.length) end = noteStart(doc, end);
  while (end > start && blank(doc.lines[end - 1])) end--;
  doc.lines.splice(end, 0, ...block);
}
/* Move a whole category (header and contents) in front of another. */
function moveSection(doc, name, before) {
  const header = headerAt(doc, name);
  if (header < 0 || headerAt(doc, before) < 0 || name === before) return;
  const newline = doc.lines.length && blank(doc.lines[doc.lines.length - 1]);
  const from = noteStart(doc, header);
  let end = header + 1;
  while (end < doc.lines.length && sectionName(doc.lines[end]) === null) end++;
  if (end < doc.lines.length) end = noteStart(doc, end);
  const block = doc.lines.splice(from, end - from);
  while (block.length && blank(block[block.length - 1])) block.pop();
  block.push({ raw: '' }, { raw: '' });
  doc.lines.splice(noteStart(doc, headerAt(doc, before)), 0, ...block);
  while (doc.lines.length && blank(doc.lines[doc.lines.length - 1])) doc.lines.pop();
  if (newline) doc.lines.push({ raw: '' });
}

/* ---- Excel ---- */
const xmlEsc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
const xmlDec = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]);
const column = i => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
function toXLSX(rows) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const cols = rows[0].map((h, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (i < 2 ? 28 : 48) + '" customWidth="1"/>').join('');
  const data = rows.map((r, y) => '<row r="' + (y + 1) + '">' + r.map((c, x) => '<c r="' + column(x) + (y + 1) + '" t="inlineStr" s="' + (y ? 1 : 2) + '"><is><t xml:space="preserve">' + xmlEsc(c) + '</t></is></c>').join('') + '</row>').join('');
  const files = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + type + 'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + type + 'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' + type + 'styles+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook ' + main + ' xmlns:r="' + rel + '"><sheets><sheet name="Localization" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<styleSheet ' + main + '><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" numFmtId="49" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf xfId="0" fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet ' + main + '><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + cols + '</cols><sheetData>' + data + '</sheetData></worksheet>'
  };
  return zip(Object.entries(files).map(([name, text]) => ({ name, data: new TextEncoder().encode(head + text) })));
}
async function parseXLSX(buf) {
  const files = new Map((await unzip(buf)).map(f => [f.name, new TextDecoder().decode(f.data)]));
  const text = xml => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => xmlDec(m[1])).join('');
  const shared = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => text(m[1]));
  const name = [...files.keys()].filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!name) throw new Error('No worksheet found');
  const rows = [];
  for (const r of files.get(name).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row = [];
    for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)/.exec(c[1]), t = /\bt="(\w+)"/.exec(c[1])?.[1], body = c[2] || '';
      const x = ref ? [...ref[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
      const v = xmlDec(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] || '');
      row[x] = t === 's' ? shared[+v] || '' : t === 'inlineStr' ? text(body) : v;
    }
    rows.push(Array.from(row, v => v || ''));
  }
  return rows.filter(r => r.some(Boolean));
}

/* ---- gettext PO ---- */
const poQuote = s => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r') + '"';
const toPO = (entries, language) => 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n' + poQuote('X-Language-Name: ' + language + '\n') + '\n\n' +
  entries.map(e => (e.comment ? e.comment.split('\n').map(c => '#. ' + c + '\n').join('') : '') + 'msgctxt ' + poQuote(e.context) + '\nmsgid ' + poQuote(e.source) + '\nmsgstr ' + poQuote(e.text) + '\n').join('\n');
function parsePO(text) {
  const out = []; let e = {}, field = null, language = '';
  const unquote = s => s.slice(1, -1).replace(/\\(.)/g, (m, c) => ({ n: '\n', t: '\t', r: '\r' })[c] || c);
  const flush = () => {
    if (e.msgctxt !== undefined && !e.fuzzy) out.push({ context: e.msgctxt, text: e.msgstr || '' });
    else if (e.msgid === '') language = /X-Language-Name: (.*)/.exec(e.msgstr || '')?.[1] || '';
    e = {}; field = null;
  };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^(msgctxt|msgid|msgstr)\s+(".*")\s*$/.exec(line);
    if (m) { e[field = m[1]] = unquote(m[2]); }
    else if (field && /^".*"\s*$/.test(line)) e[field] += unquote(line.trim());
    else if (line.startsWith('#,') && line.includes('fuzzy')) e.fuzzy = true;
    else if (line.trim() === '') flush();
  }
  flush();
  return { language, entries: out };
}

/* ---- zip (no libraries) ---- */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(b) { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }

async function unzip(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let e = u.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a zip file');
  let p = v.getUint32(e + 16, true); const out = [];
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const off = v.getUint32(p + 42, true), name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/')) continue;
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    let data = u.slice(start, start + size);
    if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else if (method !== 0) throw new Error('Unsupported zip compression: ' + name);
    out.push({ name, data });
  }
  return out;
}
function zip(entries) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const rec = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); for (const [o, n, val] of fields) n === 2 ? v.setUint16(o, val, true) : v.setUint32(o, val, true); return new Uint8Array(v.buffer); };
  for (const { name, data } of entries) {
    const nm = enc.encode(name), crc = crc32(data), len = data.length;
    const lh = rec(30, [[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,33],[14,4,crc],[18,4,len],[22,4,len],[26,2,nm.length]]);
    central.push(rec(46, [[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,33],[16,4,crc],[20,4,len],[24,4,len],[28,2,nm.length],[42,4,off]]), nm);
    parts.push(lh, nm, data); off += 30 + nm.length + len;
  }
  const cs = central.reduce((a, b) => a + b.length, 0);
  const end = rec(22, [[0,4,0x06054b50],[8,2,entries.length],[10,2,entries.length],[12,4,cs],[16,4,off]]);
  return new Blob([...parts, ...central, end]);
}

const api = { parseLang, serialize, index, findKey, setValue, setComment, removeKey, renameKey, detectLayout, buildProject, checks, parseCSV, toCSV, unzip, zip, sections, addSection, renameSection, removeSectionHeader, moveBefore, moveToSection, moveSection, sectionComment, setSectionComment, toXLSX, parseXLSX, toPO, parsePO };
if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
