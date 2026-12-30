'use strict';
const C = Core, $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('lf.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('lf.' + k, JSON.stringify(v)); } catch {} } };
let P = null;                      // the open project
let handles = new Map();           // path -> {handle, modified} for saving in place
let undoStack = [], redoStack = [], dirty = new Set(), edited = new Set();
let view = { cat: null, prefix: '', sel: null, limit: 200, open: new Set() };
let settings = store.get('settings', { colors: [], glossary: [] });
const saveSettings = () => store.set('settings', settings);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'style' ? e.style.cssText = v : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(k => k !== null && k !== undefined));
  return e;
}
const say = m => $('status').textContent = m;
const uid = (cat, key) => cat + '\u0000' + key;
const file = (lang, cat) => P.langs[lang][cat];

/* ---------- model ---------- */
let cache = null;
function indexes() {
  if (!cache) cache = Object.fromEntries(Object.entries(P.langs).map(([l, cats]) => [l, Object.fromEntries(Object.entries(cats).map(([c, f]) => [c, C.index(f.doc)]))]));
  return cache;
}
const get = (lang, cat, key) => indexes()[lang]?.[cat]?.get(key);
/* All strings, in reference order first, then anything only other languages have. */
function strings() {
  const out = [], seen = new Set(), ix = indexes(), ref = $('refLang').value;
  for (const l of [ref, ...Object.keys(ix).filter(l => l !== ref)])
    for (const [cat, map] of Object.entries(ix[l] || {}))
      for (const [key, e] of map) if (!seen.has(uid(cat, key))) {
        seen.add(uid(cat, key));
        out.push({ cat, key, group: cat || e.section || '(no section)' });
      }
  return out;
}
const isHeader = key => ['language', 'locale', 'translator'].includes(key) || (P.headerKeys || []).includes(key);
function problems(s) {
  const r = get($('refLang').value, s.cat, s.key), t = get($('tgtLang').value, s.cat, s.key);
  if (isHeader(s.key)) return [];
  const out = C.checks($('refLang').value === $('tgtLang').value ? undefined : r?.value, t?.value);
  if (t?.count > 1) out.push('defined ' + t.count + ' times');
  if (t && t.value.includes('=') && get($('tgtLang').value, s.cat, 'locale')) out.push('"=" breaks the Godot loader');
  return out;
}
const colorOf = s => settings.colors.find(c => c.match && (uid(s.group, s.key).split('\u0000')[0] === c.match || s.key === c.match || s.key.startsWith(c.match + '.')))?.color;

/* ---------- history: one snapshot per changed file ---------- */
function change(label, targets, fn, tag) {
  const before = targets.map(([l, c]) => ({ l, c, text: file(l, c) ? C.serialize(file(l, c).doc) : null, path: file(l, c)?.path }));
  fn();
  const items = before.map(b => ({ ...b, after: C.serialize(file(b.l, b.c).doc), path: file(b.l, b.c).path })).filter(i => i.after !== i.text);
  if (!items.length) return;
  const last = undoStack[undoStack.length - 1];
  if (tag && last?.tag === tag && items.length === 1) last.items[0].after = items[0].after;
  else undoStack.push({ label, tag, items });
  if (undoStack.length > 500) undoStack.shift();
  redoStack = [];
  items.forEach(i => dirty.add(i.path));
  touched();
}
function restore(from, to, side) {
  const step = from.pop(); if (!step || !P) return;
  for (const i of step.items) {
    if (i.asset) setAsset(i.asset, i[side]);
    else if (i[side] === null) { delete P.langs[i.l][i.c]; dirty.delete(i.path); }
    else { P.langs[i.l] ||= {}; P.langs[i.l][i.c] = { path: i.path, doc: C.parseLang(i[side]) }; dirty.add(i.path); }
  }
  to.push(step); touched(); render(); say((side === 'text' ? 'Undid: ' : 'Redid: ') + step.label);
}
const undo = () => restore(undoStack, redoStack, 'text'), redo = () => restore(redoStack, undoStack, 'after');
function touched() { cache = null; buttons(); scheduleRecovery(); }
function buttons() {
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
  for (const id of ['save', 'export', 'add', 'addLang', 'info']) $(id).disabled = !P;
  $('save').textContent = dirty.size ? `Save (${dirty.size})` : 'Save';
}
function ensureFile(lang, cat) {
  if (file(lang, cat)) return file(lang, cat);
  const sample = Object.keys(P.langs).find(l => P.langs[l][cat]);
  const path = P.mode === 'folders' ? file(sample, cat).path.split('/').map((p, i) => i === P.depth ? lang : p).join('/')
    : Object.values(Object.values(P.langs)[0])[0].path.replace(/[^/]*$/, (P.mode === 'single' ? cat : lang) + '.lang');
  return P.langs[lang][cat] = { path, doc: { bom: false, eol: '\n', lines: [] } };
}
function write(cat, key, lang, value, tag) {
  change('edit ' + key, [[lang, cat]], () => C.setValue(ensureFile(lang, cat).doc, key, value, file($('refLang').value, cat)?.doc), tag);
}
const allFiles = () => Object.entries(P.langs).flatMap(([l, cats]) => Object.keys(cats).map(c => [l, c]));
const filesWith = (cat, key) => Object.keys(P.langs).filter(l => get(l, cat, key)).map(l => [l, cat]);

/* ---------- opening ---------- */
const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
async function ingest(sources) {          // [{path, data: Uint8Array, handle?, modified?}]
  const langFiles = [], extras = [], bad = [];
  let fromZip = false;
  const zips = sources.filter(s => /\.zip$/i.test(s.path)).length;
  for (const s of sources) {
    try {
      if (/\.zip$/i.test(s.path)) {
        fromZip = true;
        let entries = await C.unzip(s.data.buffer);
        if (zips > 1) {             // several packs: each zip becomes its own language folder
          const top = entries[0]?.name.split('/')[0] + '/';
          const strip = !/^(lang|title|font)\/$/i.test(top) && entries.every(z => z.name.startsWith(top)) ? top.length : 0;
          const pack = s.path.split('/').pop().replace(/\.zip$/i, '');
          entries = entries.map(z => ({ name: pack + '/' + z.name.slice(strip), data: z.data }));
        }
        for (const z of entries) /\.lang$/i.test(z.name) ? langFiles.push({ path: z.name, text: decode(z.data) }) : extras.push({ name: z.name, data: z.data });
      } else if (/\.lang$/i.test(s.path)) langFiles.push({ path: s.path, text: decode(s.data), handle: s.handle, modified: s.modified });
      else if (/\.csv$/i.test(s.path) && !s.path.includes('/')) { importCSV(decode(s.data), s.path); if (sources.length === 1) return; }
      else if (/langforge\.json$/i.test(s.path)) { Object.assign(settings, JSON.parse(decode(s.data))); saveSettings(); if (P) render(); }
      else extras.push({ name: s.path, data: s.data, handle: s.handle, modified: s.modified });
    } catch (e) { bad.push(s.path + ' (' + (e instanceof TypeError ? 'not UTF-8' : e.message) + ')'); }
  }
  if (bad.length) alert('These were skipped and left untouched:\n' + bad.join('\n'));
  if (!langFiles.length) return;
  if (dirty.size && !confirm('Discard unsaved changes and open these files?')) return;
  const det = C.detectLayout(langFiles);
  if (langFiles.length > 1) {
    const sel = el('select', {}, el('option', { value: 'files', textContent: 'Each file is a language (English.lang, French.lang)' }),
      el('option', { value: 'folders', textContent: 'Each folder is a language (English/…, Portuguese/…)' }),
      el('option', { value: 'single', textContent: 'One language split into categories (gui.lang, item.lang)' }));
    sel.value = det.mode;
    if (!await dialog('How are these ' + langFiles.length + ' files organised?', sel)) return;
    det.mode = sel.value;
  }
  load(C.buildProject(langFiles, det.mode, det.depth), { fromZip, extras });
  handles = new Map(langFiles.filter(f => f.handle).map(f => [f.path, { handle: f.handle, modified: f.modified }]));
  say(`Opened ${langFiles.length} file(s). Nothing is written until you save.`);
}
function load(project, extra = {}) {
  P = Object.assign(project, extra);
  cache = null; undoStack = []; redoStack = []; dirty = new Set(); edited = new Set();
  view = { cat: null, prefix: '', sel: null, limit: 200, open: new Set() };
  const names = Object.keys(P.langs).sort();
  const ref = names.find(n => /^(english|en([_-].*)?)$/i.test(n)) || names[0];
  for (const [id, v] of [['refLang', ref], ['tgtLang', names.find(n => n !== ref) || ref]]) {
    $(id).replaceChildren(...names.map(n => el('option', { value: n, textContent: n }))); $(id).value = v;
  }
  buttons(); render();
}
async function fromFile(f, path, handle) { return { path, data: new Uint8Array(await f.arrayBuffer()), handle, modified: f.lastModified }; }
async function walk(dir, prefix, out) {
  for await (const h of dir.values()) {
    if (h.name.startsWith('.')) continue;
    if (h.kind === 'directory') await walk(h, prefix + h.name + '/', out);
    else if (!h.name.startsWith('.')) out.push(await fromFile(await h.getFile(), prefix + h.name, h));
  }
}
$('open').onclick = async () => {
  if (!window.showOpenFilePicker) return $('pick').click();
  try { const hs = await showOpenFilePicker({ multiple: true }); await ingest(await Promise.all(hs.map(async h => fromFile(await h.getFile(), h.name, h)))); } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
};
$('openDir').onclick = async () => {
  if (!window.showDirectoryPicker) return $('pickDir').click();
  try { const d = await showDirectoryPicker(), out = []; await walk(d, d.name + '/', out); await ingest(out); } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
};
for (const id of ['pick', 'pickDir']) $(id).onchange = async e => {
  const list = [...e.target.files];
  await ingest(await Promise.all(list.map(f => fromFile(f, f.webkitRelativePath || f.name))));
  e.target.value = '';
};
document.ondragover = e => e.preventDefault();
document.ondrop = async e => { e.preventDefault(); await ingest(await Promise.all([...e.dataTransfer.files].map(f => fromFile(f, f.name)))); };

/* ---------- saving ---------- */
function download(name, blob) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const bytes = f => new TextEncoder().encode(C.serialize(f.doc));
const projectFiles = () => allFiles().map(([l, c]) => file(l, c));
const exportZip = () => download('localization.zip', C.zip([...projectFiles().map(f => ({ name: f.path, data: bytes(f) })), ...(P.extras || [])]));
async function save() {
  if (!P) return;
  document.activeElement?.blur();
  const changed = [...projectFiles().map(f => ({ path: f.path, data: bytes(f), handle: handles.get(f.path) })),
    ...(P.extras || []).map(x => ({ path: x.name, data: x.data, handle: x.handle && x }))].filter(f => dirty.has(f.path));
  if (!changed.length) return say('Nothing to save.');
  try {
    if (!P.fromZip && changed.every(f => f.handle)) {
      for (const f of changed) {
        const h = f.handle;
        if ((await h.handle.getFile()).lastModified !== h.modified && !confirm(f.path + ' changed on disk since you opened it. Overwrite?')) continue;
        const w = await h.handle.createWritable(); await w.write(f.data); await w.close();
        h.modified = (await h.handle.getFile()).lastModified; dirty.delete(f.path);
      }
      say('Saved in place.');
    } else {
      if (P.fromZip || changed.length > 1) { exportZip(); say('Downloaded a zip with the whole project.'); }
      else { download(changed[0].path.split('/').pop(), new Blob([changed[0].data])); say('Downloaded the edited file.'); }
      dirty.clear();
    }
    if (!dirty.size) edited.clear();
  } catch (e) { alert('Save failed, your edits are still here: ' + e.message); }
  buttons(); scheduleRecovery();
}

/* ---------- CSV ---------- */
function exportCSV() {
  const names = Object.keys(P.langs);
  const rows = strings().map(s => [s.cat, s.key, get($('refLang').value, s.cat, s.key)?.comment || '', ...names.map(l => get(l, s.cat, s.key)?.value ?? '')]);
  download('localization.csv', new Blob([C.toCSV([['file', 'key', 'comment', ...names], ...rows])], { type: 'text/csv' }));
}
/* Columns: key, then one per language. "file" and "comment" are optional. Empty cells never erase text. */
function importCSV(text, path) {
  const [head, ...rows] = C.parseCSV(text);
  const low = (head || []).map(h => h.trim().toLowerCase()), k = low.indexOf('key'), fc = low.indexOf('file'), cc = low.indexOf('comment');
  if (k < 0) throw new Error('CSV needs a "key" column');
  const cols = head.map((n, i) => [n.trim(), i]).filter(([n, i]) => n && ![k, fc, cc].includes(i));
  const safe = n => { if (/[\\/]|\.\.|^__proto__$/.test(n)) throw new Error('Unsafe language name: ' + n); return n; };
  cols.forEach(([n]) => safe(n));
  if (!P) {
    const files = cols.map(([n]) => ({ path: n + '.lang', text: '' }));
    load(C.buildProject(files, 'files', 0));
  }
  cols.forEach(([n]) => P.langs[n] ||= Object.create(null));
  let skipped = 0;
  const targets = new Map(), jobs = [];
  for (const r of rows) {
    const key = r[k]?.trim(), cat = P.mode === 'files' ? '' : (r[fc] || '').trim();
    if (!key || /[=\r\n]/.test(key) || key.startsWith('#') || (P.mode !== 'files' && !allFiles().some(([, c]) => c === cat))) { skipped++; continue; }
    for (const [lang, i] of cols) if (r[i]) { jobs.push([lang, cat, key, r[i], r[cc]]); targets.set(uid(lang, cat), [lang, cat]); }
  }
  change('import ' + path, [...targets.values()], () => {
    for (const [lang, cat, key, value, note] of jobs) {
      const doc = ensureFile(lang, cat).doc, isNew = C.findKey(doc, key) < 0;
      C.setValue(doc, key, value); if (isNew && note) C.setComment(doc, key, note);
    }
  });
  const names = Object.keys(P.langs), keep = [$('refLang').value, $('tgtLang').value];
  [$('refLang'), $('tgtLang')].forEach((s, i) => { s.replaceChildren(...names.map(n => el('option', { value: n, textContent: n }))); s.value = keep[i] || names[Math.min(i, names.length - 1)]; });
  render(); say(`Imported ${jobs.length} values` + (skipped ? `, skipped ${skipped} rows` : '') + '. Undo reverts it.');
}

/* ---------- rendering ---------- */
function render() {
  if (!P) {
    $('grid').replaceChildren(el('div', { id: 'empty' }, el('h2', { textContent: 'Open something to translate' }),
      el('p', { textContent: 'Drop .lang files, a .zip or a .csv here, or use Open folder for a whole language pack.' }),
      el('p', { className: 'note', textContent: 'Your files stay on this computer.' })));
    return;
  }
  const all = strings();
  renderTree(all); view.assets ? renderAssets() : renderGrid(all); renderSide();
}
function renderTree(all) {
  const tree = { kids: new Map(), n: 0, miss: 0 };
  for (const s of all) {
    const miss = get($('tgtLang').value, s.cat, s.key)?.value ? 0 : 1;
    let node = tree; node.n++; node.miss += miss;
    for (const part of [s.group, ...s.key.split('.').slice(0, -1)]) {
      if (!node.kids.has(part)) node.kids.set(part, { kids: new Map(), n: 0, miss: 0 });
      node = node.kids.get(part); node.n++; node.miss += miss;
    }
  }
  const out = [];
  const draw = (name, node, group, prefix, depth) => {
    const id = depth ? uid(group, prefix) : 'all', open = !depth || view.open.has(id);
    const active = depth ? view.cat === group && view.prefix === prefix : view.cat === null;
    const color = depth ? settings.colors.find(c => c.match === (prefix || group))?.color : null;
    out.push(el('div', { className: 'node' + (active ? ' sel' : ''), style: `padding-left:${depth * 12}px` + (color ? `;color:${color}` : ''), onclick: () => {
      if (active && depth) view.open.has(id) ? view.open.delete(id) : view.open.add(id); else view.open.add(id);
      view.assets = false; view.cat = depth ? group : null; view.prefix = prefix; view.limit = 200; render();
    } }, el('i', { textContent: node.kids.size ? (open ? '▾' : '▸') : '' }), name,
    el('span', { className: 'n' + (node.miss ? ' bad' : ''), textContent: node.miss ? node.miss + ' missing' : node.n })));
    if (open) for (const [k, kid] of node.kids) draw(k, kid, depth ? group : k, depth > 1 ? prefix + '.' + k : depth ? k : '', depth + 1);
  };
  draw('All strings', tree, '', '', 0);
  if (P.extras?.length) out.push(el('div', { className: 'node' + (view.assets ? ' sel' : ''), onclick: () => { view.assets = true; view.sel = null; render(); } },
    el('i'), 'Images & text files', el('span', { className: 'n', textContent: P.extras.length })));
  $('tree').replaceChildren(...out);
}
function visible(all) {
  const q = $('search').value.toLowerCase(), f = $('filter').value;
  return all.filter(s => {
    if (view.cat !== null && !q && (s.group !== view.cat || (view.prefix && s.key !== view.prefix && !s.key.startsWith(view.prefix + '.')))) return false;
    if (q && !s.key.toLowerCase().includes(q) && !Object.keys(P.langs).some(l => get(l, s.cat, s.key)?.value.toLowerCase().includes(q))) return false;
    if (f === 'changed') return edited.has(uid(s.cat, s.key));
    if (f) { const p = problems(s); return f === 'missing' ? p.includes('missing') : p.length > 0; }
    return true;
  });
}
function tags(box, s) { box.replaceChildren(...problems(s).map(p => el('span', { className: 'tag ' + (p === 'missing' ? p : ''), textContent: p }))); }
function renderGrid(all) {
  const rows = visible(all), ref = $('refLang').value, tgt = $('tgtLang').value;
  const out = [el('div', { className: 'row head' }, el('div', { textContent: `Key (${rows.length})` }), el('div', { textContent: ref }), el('div', { textContent: tgt }))];
  for (const s of rows.slice(0, view.limit)) {
    const id = uid(s.cat, s.key), r = get(ref, s.cat, s.key), t = get(tgt, s.cat, s.key), color = colorOf(s);
    const warn = el('div'); tags(warn, s);
    let session = 0;
    const box = el('textarea', { rows: 1, value: t?.value ?? '', spellcheck: true, 'aria-label': s.key });
    const select = () => { if (view.sel?.id === id) return; view.sel = { ...s, id }; document.querySelectorAll('.row.sel').forEach(e => e.classList.remove('sel')); row.classList.add('sel'); renderSide(); };
    box.onfocus = () => { session = performance.now(); select(); };
    box.oninput = () => { edited.add(id); write(s.cat, s.key, tgt, box.value, `${tgt}|${id}|${session}`); tags(warn, s); };
    box.onblur = () => { box.value = get(tgt, s.cat, s.key)?.value ?? ''; renderTree(strings()); };
    box.onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (e.shiftKey) { box.setRangeText('\\n', box.selectionStart, box.selectionEnd, 'end'); box.oninput(); }
      else { const boxes = [...$('grid').querySelectorAll('textarea')]; boxes[boxes.indexOf(box) + 1]?.focus(); }
    };
    const row = el('div', { className: 'row' + (view.sel?.id === id ? ' sel' : ''), style: color ? `--c:${color}` : '', onclick: select },
      el('div', {}, el('div', { className: 'key', textContent: s.key }), r?.comment ? el('div', { className: 'note', textContent: r.comment }) : null, warn),
      el('div', { className: 'ref', textContent: r?.value ?? '—' }), box);
    out.push(row);
  }
  if (rows.length > view.limit) out.push(el('button', { textContent: `Show more (${rows.length - view.limit} left)`, onclick: () => { view.limit += 200; renderGrid(strings()); } }));
  $('grid').replaceChildren(...out);
}
function renderSide() {
  const s = view.sel;
  if (!s || !strings().some(x => uid(x.cat, x.key) === s.id)) return $('side').replaceChildren(el('p', { className: 'note', textContent: 'Select a string to see its comment, glossary matches and other languages.' }));
  const ref = $('refLang').value, r = get(ref, s.cat, s.key);
  const note = el('textarea', { value: r?.comment || '', placeholder: 'Context for translators, e.g. "shown when the player dies"', disabled: !r });
  note.onchange = () => { edited.add(s.id); change('comment ' + s.key, [[ref, s.cat]], () => C.setComment(file(ref, s.cat).doc, s.key, note.value)); renderGrid(strings()); };
  const tgt = $('tgtLang').value;
  const hits = settings.glossary.filter(g => g.term && (r?.value || '').toLowerCase().includes(g.term.toLowerCase()));
  $('side').replaceChildren(
    el('div', { className: 'key', textContent: s.key }),
    el('h3', { textContent: `Comment (saved in ${ref})` }), note,
    el('h3', { textContent: 'Glossary' }), ...(hits.length ? hits.map(g => el('p', {}, el('b', { textContent: g.term }), ' → ' + (g[tgt] || '(no ' + tgt + ' term yet)'), g.note ? el('div', { className: 'note', textContent: g.note }) : null)) : [el('p', { className: 'note', textContent: 'No terms in this string.' })]),
    el('h3', { textContent: 'All languages' }), ...Object.keys(P.langs).map(l => el('p', {}, el('b', { textContent: l + ': ' }), get(l, s.cat, s.key)?.value || '—')),
    el('h3', { textContent: 'Key' }),
    el('button', { textContent: 'Rename', onclick: () => renameString(s) }), ' ', el('button', { textContent: 'Delete', onclick: () => deleteString(s) }));
}

/* ---------- images and text files ---------- */
const asset = name => (P.extras || []).find(x => x.name === name);
function setAsset(name, data) {
  const x = asset(name);
  if (data === null) P.extras = P.extras.filter(y => y !== x);
  else if (x) x.data = data; else P.extras.push({ name, data });
  data === null ? dirty.delete(name) : dirty.add(name);
}
function changeAsset(name, data, tag) {
  const last = undoStack[undoStack.length - 1], before = asset(name)?.data ?? null;
  if (tag && last?.tag === tag) last.items[0].after = data;
  else undoStack.push({ label: 'edit ' + name, tag, items: [{ asset: name, text: before, after: data }] });
  redoStack = []; setAsset(name, data); touched();
}
let urls = [];
function preview(name, editable) {
  const x = asset(name);
  if (!x) return el('p', { className: 'note', textContent: 'Not translated yet' });
  if (/\.(png|jpe?g|gif|webp)$/i.test(name)) {
    const url = URL.createObjectURL(new Blob([x.data])); urls.push(url);
    const size = el('div', { className: 'note' });
    const img = el('img', { src: url, loading: 'lazy', alt: name, onload: () => size.textContent = `${img.naturalWidth} × ${img.naturalHeight}` });
    return el('div', {}, img, size);
  }
  let text;
  try { text = decode(x.data); if (text.includes('\0')) throw 0; } catch { return el('p', { className: 'note', textContent: 'Binary file, kept as it is' }); }
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '', crlf = text.includes('\r\n'), session = performance.now();
  const box = el('textarea', { value: text.slice(bom.length), rows: 8, readOnly: !editable, 'aria-label': name });
  box.oninput = () => changeAsset(name, new TextEncoder().encode(bom + (crlf ? box.value.replace(/\n/g, '\r\n') : box.value)), name + session);
  return box;
}
function replaceAsset(name) {
  const input = el('input', { type: 'file', accept: '.' + name.split('.').pop() });
  input.onchange = async () => { if (input.files[0]) { changeAsset(name, new Uint8Array(await input.files[0].arrayBuffer())); render(); } };
  input.click();
}
function renderAssets() {
  urls.forEach(URL.revokeObjectURL); urls = [];
  const ref = $('refLang').value, tgt = $('tgtLang').value, pairs = new Map();
  for (const x of P.extras || []) {
    const parts = x.name.split('/');
    if (P.mode === 'folders' && parts.length > P.depth + 1 && P.langs[parts[P.depth]]) {
      if (![ref, tgt].includes(parts[P.depth])) continue;
      const as = l => parts.map((p, i) => i === P.depth ? l : p).join('/');
      pairs.set(parts.slice(P.depth + 1).join('/'), [as(ref), as(tgt)]);
    } else pairs.set(x.name, [null, x.name]);
  }
  const folders = new Map();
  for (const [rel, pair] of [...pairs].sort()) {
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '(top level)';
    folders.set(dir, [...(folders.get(dir) || []), [rel, pair]]);
  }
  $('grid').replaceChildren(...[...folders].map(([dir, list]) => {
    const box = el('details', {}, el('summary', { textContent: `${dir} (${list.length})` }));
    const fill = () => {
      if (!box.open || box.children.length > 1) return;
      for (const [rel, [r, t]] of list) box.append(el('div', { className: 'row' },
        el('div', {}, el('div', { className: 'key', textContent: rel }), el('button', { textContent: asset(t) ? 'Replace…' : 'Add…', onclick: () => replaceAsset(t) })),
        el('div', {}, r && r !== t ? preview(r, false) : null), el('div', {}, preview(t, true))));
    };
    box.ontoggle = fill; box.open = list.length <= 20; fill();
    return box;
  }));
}

/* ---------- dialogs ---------- */
function dialog(title, body, ok = 'OK') {
  const d = $('dlg');
  d.replaceChildren(el('form', { method: 'dialog' }, el('h3', { textContent: title }), body,
    el('div', { className: 'actions' }, el('button', { value: '', textContent: 'Cancel', formNoValidate: true }), el('button', { value: 'ok', textContent: ok }))));
  d.returnValue = ''; d.showModal();
  d.querySelector('input,select')?.focus();
  return new Promise(res => d.onclose = () => res(d.returnValue === 'ok'));
}
const goodKey = k => k && !/[=\r\n]/.test(k) && !k.startsWith('#');
async function addString() {
  const cats = [...new Set(allFiles().map(([, c]) => c))];
  const sel = el('select', {}, ...cats.map(c => el('option', { value: c, textContent: c || 'Language file' })));
  if (view.cat && cats.includes(view.cat)) sel.value = view.cat;
  const key = el('input', { value: view.prefix ? view.prefix + '.' : '', placeholder: 'ui.pause.buttons.continue', size: 40 });
  const val = el('input', { placeholder: 'Reference text', size: 40 });
  if (!await dialog('New string', el('div', {}, sel, ' ', key, ' ', val), 'Add')) return;
  const cat = sel.value, k = key.value.trim(), ref = $('refLang').value;
  if (!goodKey(k)) return alert('A key cannot be empty, contain "=" or start with "#".');
  if (filesWith(cat, k).length) return alert('That key already exists.');
  edited.add(uid(cat, k)); write(cat, k, ref, val.value);
  view.sel = { cat, key: k, id: uid(cat, k) }; $('search').value = k; render();
}
async function renameString(s) {
  const input = el('input', { value: s.key, size: 40 });
  if (!await dialog('Rename in every language', input, 'Rename')) return;
  const to = input.value.trim();
  if (to === s.key) return;
  if (!goodKey(to) || filesWith(s.cat, to).length) return alert('Invalid name, or that key already exists.');
  change('rename ' + s.key, filesWith(s.cat, s.key), () => filesWith(s.cat, s.key).forEach(([l, c]) => C.renameKey(file(l, c).doc, s.key, to)));
  edited.add(uid(s.cat, to)); view.sel = null; render();
}
async function deleteString(s) {
  if (!await dialog(`Delete "${s.key}" from every language?`, el('p', { textContent: 'You can undo this.' }), 'Delete')) return;
  const targets = filesWith(s.cat, s.key);
  change('delete ' + s.key, targets, () => targets.forEach(([l, c]) => C.removeKey(file(l, c).doc, s.key)));
  view.sel = null; render();
}
async function addLanguage() {
  const input = el('input', { placeholder: 'Spanish' });
  if (P.mode === 'single') return alert('This project is one language split into categories. Open the language packs\' parent folder to manage several.');
  if (!await dialog('New language (starts empty, filled as you translate)', input, 'Add')) return;
  const name = input.value.trim();
  if (!name || /[\\/:*?"<>|]|\.\.|^__proto__$/.test(name) || P.langs[name]) return alert('Choose a new, valid name.');
  P.langs[name] = Object.create(null); cache = null;
  for (const id of ['refLang', 'tgtLang']) $(id).append(el('option', { value: name, textContent: name }));
  $('tgtLang').value = name; render();
}
async function editHeader() {
  const lang = $('tgtLang').value, cat = Object.keys(P.langs[lang])[0] ?? Object.keys(P.langs[$('refLang').value])[0];
  const fields = settings.headerKeys || ['language', 'locale', 'translator'];
  const names = el('input', { value: fields.join(', '), size: 40 });
  const inputs = fields.map(k => [k, el('input', { value: get(lang, cat, k)?.value || '' })]);
  if (!await dialog(`Header of ${lang}` + (cat ? ' / ' + cat : ''), el('div', {}, el('table', {}, ...inputs.map(([k, i]) => el('tr', {}, el('td', { textContent: k }), el('td', {}, i)))), el('p', { className: 'note', textContent: 'Header fields (applied next time you open this window):' }), names), 'Apply')) return;
  change('edit header', [[lang, cat]], () => {
    const doc = ensureFile(lang, cat).doc;
    const fresh = inputs.filter(([k, i]) => i.value && C.findKey(doc, k) < 0);
    inputs.filter(([k]) => C.findKey(doc, k) >= 0).forEach(([k, i]) => C.setValue(doc, k, i.value));
    if (fresh.length) doc.lines.unshift({ raw: '# --------   Translation   ---------' }, ...fresh.map(([k, i]) => ({ key: k, pre: k + '=', value: i.value })), { raw: '' });
  });
  settings.headerKeys = names.value.split(',').map(x => x.trim()).filter(goodKey); saveSettings(); render();
}
/* Editable list used by colours and glossary. */
async function table(title, items, cols) {
  const body = el('table');
  const rows = [];
  const add = item => {
    const inputs = cols.map(c => el('input', { type: c.type || 'text', value: item[c.id] || (c.type === 'color' ? '#e06c75' : ''), placeholder: c.label }));
    const tr = el('tr', {}, ...inputs.map(i => el('td', {}, i)), el('td', {}, el('button', { type: 'button', textContent: '✕', onclick: () => { tr.remove(); rows.splice(rows.indexOf(entry), 1); } })));
    const entry = { item, inputs }; rows.push(entry); body.append(tr);
  };
  items.forEach(add);
  const ok = await dialog(title, el('div', {}, body, el('button', { type: 'button', textContent: '+ Add', onclick: () => add({}) }), ' ',
    el('button', { type: 'button', textContent: 'Export settings file', onclick: () => download('langforge.json', new Blob([JSON.stringify(settings, null, 2)])) })), 'Apply');
  return ok ? rows.map(r => Object.assign({ ...r.item }, Object.fromEntries(cols.map((c, i) => [c.id, r.inputs[i].value.trim()])))).filter(x => x[cols[0].id]) : null;
}
$('colors').onclick = async () => {
  const r = await table('Colors: a section, file or key prefix (ui, Dialogue, todor)', settings.colors, [{ id: 'match', label: 'ui' }, { id: 'color', label: 'color', type: 'color' }]);
  if (r) { settings.colors = r; saveSettings(); render(); }
};
$('glossary').onclick = async () => {
  const langs = P ? Object.keys(P.langs).filter(l => l !== $('refLang').value) : [];
  const r = await table('Glossary: names that must stay consistent', settings.glossary, [{ id: 'term', label: 'Term' }, ...langs.map(l => ({ id: l, label: l })), { id: 'note', label: 'Note' }]);
  if (r) { settings.glossary = r; saveSettings(); render(); }
};
$('export').onclick = async () => {
  const sel = el('select', {}, el('option', { value: 'zip', textContent: 'All .lang files as a zip' }), el('option', { value: 'csv', textContent: 'CSV (all languages side by side)' }));
  if (await dialog('Export', sel, 'Download')) sel.value === 'zip' ? exportZip() : exportCSV();
};

/* ---------- crash recovery ---------- */
function db(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open('langforge', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('s');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('s', mode), r = fn(tx.objectStore('s')); tx.oncomplete = () => { open.result.close(); res(r.result); }; tx.onerror = () => rej(tx.error); };
  });
}
let timer;
function writeRecovery() {
  if (!P) return;
  const snap = dirty.size ? { when: Date.now(), mode: P.mode, depth: P.depth, fromZip: P.fromZip, extras: P.extras, dirty: [...dirty], files: allFiles().map(([l, c]) => ({ l, c, path: file(l, c).path, text: C.serialize(file(l, c).doc) })) } : null;
  db('readwrite', s => snap ? s.put(snap, 'recovery') : s.delete('recovery')).catch(() => say('Auto-recovery is not available in this browser. Save often.'));
}
function scheduleRecovery() { clearTimeout(timer); timer = setTimeout(writeRecovery, 600); }
async function recover() {
  const snap = await db('readonly', s => s.get('recovery')).catch(() => null);
  if (!snap || !await dialog('Recover unsaved work from ' + new Date(snap.when).toLocaleString() + '?', el('p', { textContent: snap.dirty.join(', ') }), 'Recover')) return;
  const langs = Object.create(null);
  for (const f of snap.files) (langs[f.l] ||= Object.create(null))[f.c] = { path: f.path, doc: C.parseLang(f.text) };
  load({ mode: snap.mode, depth: snap.depth, langs }, { fromZip: snap.fromZip, extras: snap.extras });
  dirty = new Set(snap.dirty); handles = new Map(); buttons(); say('Recovered. Save will download the files.');
}

/* ---------- wiring ---------- */
$('save').onclick = save; $('undo').onclick = undo; $('redo').onclick = redo; $('add').onclick = addString; $('addLang').onclick = addLanguage; $('info').onclick = editHeader;
$('refLang').onchange = $('tgtLang').onchange = () => { view.limit = 200; render(); };
$('search').oninput = $('filter').onchange = () => { view.limit = 200; view.assets = false; if (P) renderGrid(strings()); };
$('theme').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; store.set('theme', t); };
document.documentElement.dataset.theme = store.get('theme', 'dark');
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || $('dlg').open) return;
  const k = e.key.toLowerCase(), typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (k === 's') { e.preventDefault(); save(); }
  else if (k === 'f') { e.preventDefault(); $('search').focus(); }
  else if (!typing && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (!typing && k === 'y') { e.preventDefault(); redo(); }
});
window.addEventListener('beforeunload', e => { if (dirty.size) { writeRecovery(); e.preventDefault(); e.returnValue = ''; } });
buttons(); render(); recover();
