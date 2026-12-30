'use strict';
const C = Core, $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('lf.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('lf.' + k, JSON.stringify(v)); } catch {} } };
let P = null;                      // the open project
let handles = new Map();           // path -> {handle, modified} for saving in place
let undoStack = [], redoStack = [], dirty = new Set(), edited = new Set();
let view, clip = null, nodes = new Map(), focusList = null, focusAt = 0;
const freshView = () => ({ node: '', sel: null, limit: 200, open: new Set(), assets: false });
view = freshView();
const defaults = () => ({ colors: [], glossary: [], theme: 'dark', size: 15, csv: 'auto' });
let settings = Object.assign(defaults(), store.get('settings', {}));
function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty('--fs', settings.size + 'px');
}
const saveSettings = () => { store.set('settings', settings); applySettings(); };

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'style' ? e.style.cssText = v : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(k => k !== null && k !== undefined));
  return e;
}
const ICONS = {
  import: 'M12 3v11M7.5 9.5 12 14l4.5-4.5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  export: 'M12 14V3M7.5 7.5 12 3l4.5 4.5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  save: 'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v6h8V3M7 21v-7h10v7',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-2', redo: 'm15 5 5 5-5 5M20 10H10a6 6 0 0 0 0 12h2',
  swap: 'M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4',
  addString: 'M3 6h14M3 12h8M3 18h8M17 13v8M13 17h8',
  addCategory: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v7M8.5 13.5h7',
  addLang: 'M10 21a9 9 0 1 1 9-10M2 12h17M10 3c-5 5-5 13 0 18M10 3c3 3 4 6 3.700 9M18 14v8M14 18h8',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  expand: 'm7 9 5-5 5 5M7 15l5 5 5-5', collapse: 'm7 4 5 5 5-5M7 20l5-5 5 5',
  file: 'M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M8 13h8M8 17h5',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 12h10M7 16h6',
  pack: 'm12 3 9 4.500v9L12 21l-9-4.500v-9zM3 7.500l9 4.500 9-4.500M12 12v9',
  folders: 'M7 7V5a2 2 0 0 1 2-2h3l2 2h5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1M3 10a2 2 0 0 1 2-2h3l2 2h5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  table: 'M4 4h16v16H4zM4 9h16M4 14.500h16M10 9v11', close: 'M6 6l12 12M18 6 6 18'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
}
function iconButton(id, name, tip, run) {
  return el('button', { type: 'button', id, className: 'icon', 'data-tip': tip, 'aria-label': tip, onclick: run }, icon(name));
}
const say = m => $('status').textContent = m;
const uid = (cat, key) => cat + '\u0000' + key;
const file = (lang, cat) => P.langs[lang][cat];
const ref = () => $('refLang').value, tgt = () => $('tgtLang').value;

/* ---------- model ---------- */
let cache = null;
function indexes() {
  if (!cache) cache = Object.fromEntries(Object.entries(P.langs).map(([l, cats]) => [l, Object.fromEntries(Object.entries(cats).map(([c, f]) => [c, C.index(f.doc)]))]));
  return cache;
}
const get = (lang, cat, key) => indexes()[lang]?.[cat]?.get(key);
const langOrder = () => [ref(), ...Object.keys(P.langs).filter(l => l !== ref())];
const catNames = () => [...new Set(langOrder().flatMap(l => Object.keys(P.langs[l] || {})))].sort((a, b) => a.localeCompare(b));
/* All strings, in reference order first, then anything only other languages have. */
function strings() {
  const out = [], seen = new Set(), ix = indexes();
  for (const l of langOrder())
    for (const [cat, map] of Object.entries(ix[l] || {}))
      for (const [key, e] of map) if (!seen.has(uid(cat, key))) {
        seen.add(uid(cat, key));
        out.push({ cat, key, section: e.section, id: uid(cat, key) });
      }
  return out;
}
const HEADER = ['language', 'locale', 'translator'];
const isHeader = key => HEADER.includes(key) || (settings.headerKeys || []).includes(key);
function problems(s) {
  const r = get(ref(), s.cat, s.key), t = get(tgt(), s.cat, s.key);
  if (isHeader(s.key)) return [];
  const out = C.checks(ref() === tgt() ? undefined : r?.value, t?.value);
  if (t?.count > 1) out.push('defined ' + t.count + ' times');
  if (t && t.value.includes('=') && get(tgt(), s.cat, 'locale')) out.push('"=" breaks the Godot loader');
  return out;
}
const isMissing = s => !isHeader(s.key) && !get(tgt(), s.cat, s.key)?.value;
function colorFor(...names) { return settings.colors.find(c => c.match && names.includes(c.match))?.color; }
function colorOf(s) {
  const parts = s.key.split('.');
  return colorFor(...parts.map((p, i) => parts.slice(0, parts.length - i).join('.')), s.section, s.cat);
}

/* ---------- history: one snapshot per changed file ---------- */
function change(label, targets, fn, tag) {
  const before = targets.map(([l, c]) => ({ l, c, text: file(l, c) ? C.serialize(file(l, c).doc) : null }));
  fn();
  const items = before.filter(b => file(b.l, b.c)).map(b => ({ ...b, after: C.serialize(file(b.l, b.c).doc), path: file(b.l, b.c).path })).filter(i => i.after !== i.text);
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
    else { P.langs[i.l] ||= Object.create(null); P.langs[i.l][i.c] = { path: i.path, doc: C.parseLang(i[side]) }; dirty.add(i.path); }
  }
  to.push(step); touched(); render(); say((side === 'text' ? 'Undid: ' : 'Redid: ') + step.label);
}
const undo = () => restore(undoStack, redoStack, 'text'), redo = () => restore(redoStack, undoStack, 'after');
function touched() { cache = null; buttons(); scheduleRecovery(); }
function buttons() {
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
  for (const id of ['save', 'export', 'add', 'addCat', 'addLang', 'swap', 'up', 'down', 'expand', 'collapse', 'addCat2']) $(id).disabled = !P;
  $('save').querySelector('.badge')?.remove();
  if (dirty.size) $('save').append(el('span', { className: 'badge', textContent: dirty.size }));
  document.title = (dirty.size ? '● ' : '') + 'LangForge';
}
function ensureFile(lang, cat) {
  if (file(lang, cat)) return file(lang, cat);
  const sample = Object.keys(P.langs).find(l => P.langs[l][cat]);
  const path = P.mode === 'folders' ? file(sample, cat).path.split('/').map((p, i) => i === P.depth ? lang : p).join('/')
    : Object.values(Object.values(P.langs).find(c => Object.keys(c).length))[0].path.replace(/[^/]*$/, lang + '.lang');
  return P.langs[lang][cat] = { path, doc: { bom: false, eol: '\n', lines: [] } };
}
/* Set a value; a newly added key also gets the category it has in the reference. */
function put(lang, cat, key, value) {
  const doc = ensureFile(lang, cat).doc, isNew = C.findKey(doc, key) < 0, source = file(ref(), cat)?.doc;
  C.setValue(doc, key, value, source);
  const section = source && C.index(source).get(key)?.section;
  if (isNew && section && C.index(doc).get(key).section !== section) C.moveToSection(doc, [key], section);
}
function write(cat, key, lang, value, tag) { change('edit ' + key, [[lang, cat]], () => put(lang, cat, key, value), tag); }
const allFiles = () => Object.entries(P.langs).flatMap(([l, cats]) => Object.keys(cats).map(c => [l, c]));
const filesOfCat = cat => Object.keys(P.langs).filter(l => P.langs[l][cat]).map(l => [l, cat]);
const filesWith = (cat, key) => Object.keys(P.langs).filter(l => get(l, cat, key)).map(l => [l, cat]);

/* ---------- opening ---------- */
const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const PACK_DIRS = /^(lang|title|font)$/i;
const TABLES = /\.(csv|tsv|xlsx|json|po)$/i;
const extOf = p => p.split('.').pop().toLowerCase();
const topOf = items => { const t = items[0]?.path.split('/'); return t?.length > 1 && items.every(i => i.path.startsWith(t[0] + '/')) ? t[0] : ''; };

/* Does this folder hold several language packs (English/, Portuguese/, Russian.zip)? */
function holdsPacks(files) {
  const packs = new Map();
  for (const f of files) {
    const p = f.path.split('/');
    if (p.length < 3 || PACK_DIRS.test(p[1]) || !/\.lang$/i.test(f.path)) continue;
    if (!packs.has(p[1])) packs.set(p[1], new Set());
    packs.get(p[1]).add(p[p.length - 1].toLowerCase());
  }
  const list = [...packs.values()];
  return list.some((a, i) => list.some((b, j) => i < j && [...a].some(n => b.has(n))));
}
/* way: auto | files | langs (folder, one file per language) | pack (one language) | multi (folder per language) */
async function ingest(sources, way = 'auto') {   // [{path, data, handle?, modified?}]
  const items = [], bad = [], zips = [];
  const picked = sources.filter(s => /\.zip$/i.test(s.path) && !s.path.includes('/')).length;
  const folders = new Set(sources.map(s => s.path.split('/').slice(0, 2).join('/')));
  for (const s of sources) {
    try {
      const parts = s.path.split('/'), isZip = /\.zip$/i.test(s.path) && parts.length <= 2;
      if (isZip) {                             // a zipped language pack, picked or inside the chosen folder
        let entries = (await C.unzip(s.data.buffer)).map(z => ({ path: z.name, data: z.data }));
        if (!entries.some(z => /\.lang$/i.test(z.path))) { items.push(s); continue; }
        const zip = { name: parts[parts.length - 1], path: s.path, handle: s.handle, modified: s.modified, top: '', root: null };
        const inner = entries.map(z => z.path);
        if (parts.length === 2 || picked > 1) {  // becomes one language folder
          const top = topOf(entries);
          if (top && !PACK_DIRS.test(top)) zip.top = top + '/';
          let pack = zip.name.replace(/\.zip$/i, '');
          const at = parts.length === 2 ? parts[0] + '/' : '';
          if (folders.has(at + pack)) pack += ' (zip)';
          zip.root = at + pack + '/';
          entries = entries.map(z => ({ path: zip.root + z.path.slice(zip.top.length), data: z.data }));
        }
        entries.forEach((z, i) => Object.assign(z, { zip, inner: inner[i] }));
        zips.push(zip); items.push(...entries);
      } else if (/langforge\.json$/i.test(s.path)) { Object.assign(settings, JSON.parse(decode(s.data))); saveSettings(); }
      else if (TABLES.test(s.path) && !s.path.includes('/') && way === 'auto') { await importTable(s); if (sources.length === 1) return; }
      else items.push(s);
    } catch (e) { bad.push(s.path + ' (' + e.message + ')'); }
  }
  if (way === 'auto' && picked > 1) way = 'multi';
  else if (way !== 'auto' && way !== 'multi' && holdsPacks(items)) way = 'multi';
  let langFiles = [], extras = [];
  for (const s of items) {
    if (!/\.lang$/i.test(s.path)) { extras.push(s); continue; }
    try { langFiles.push({ path: s.path, text: decode(s.data), handle: s.handle, modified: s.modified, zip: s.zip, inner: s.inner }); }
    catch { bad.push(s.path + ' (not UTF-8)'); extras.push(s); }
  }
  if (bad.length) alert('These were skipped and left untouched:\n' + bad.join('\n'));
  if (!langFiles.length) { if (items.length) alert('No .lang files found there.'); return; }
  if (dirty.size && !confirm('Discard unsaved changes and open these files?')) return;

  let mode, depth = 0, prefix = '';
  if (way === 'auto') {
    const det = C.detectLayout(langFiles);
    depth = det.depth;
    way = det.mode === 'folders' ? 'multi' : det.mode === 'single' ? 'pack' : 'files';
  } else if (way === 'multi') depth = picked ? 0 : 1;
  if (way === 'langs') {                       // only the files directly inside the folder
    const level = Math.min(...langFiles.map(f => f.path.split('/').length));
    langFiles = langFiles.filter(f => f.path.split('/').length === level);
    extras = extras.filter(f => f.path.split('/').length === level);
    mode = 'files'; depth = level - 1;
  } else if (way === 'files') mode = 'files';
  else if (way === 'pack') {
    mode = 'folders'; depth = 0;
    const top = topOf([...langFiles, ...extras]);
    if (!top || PACK_DIRS.test(top)) {
      prefix = (zips[0]?.name.replace(/\.zip$/i, '') || 'Strings') + '/';
      for (const f of [...langFiles, ...extras]) f.path = prefix + f.path;
    }
  } else {
    mode = 'folders';
    const loose = langFiles.filter(f => f.path.split('/').length <= depth + 1);
    langFiles = langFiles.filter(f => !loose.includes(f));
    extras.push(...loose.map(f => ({ path: f.path, data: new TextEncoder().encode(f.text), zip: f.zip, inner: f.inner })));
    if (!langFiles.length) return alert('That folder has no language folders inside it.');
  }
  for (const zip of zips) if (zip.root === null) {   // where did its files end up?
    const f = [...langFiles, ...extras].find(x => x.zip === zip);
    zip.root = f.path.slice(0, f.path.length - f.inner.length);
  }
  load(C.buildProject(langFiles, mode, depth), { zips, prefix, extras: extras.map(x => ({ name: x.path, data: x.data, handle: x.handle, modified: x.modified })) });
  handles = new Map(langFiles.filter(f => f.handle).map(f => [f.path, { handle: f.handle, modified: f.modified }]));
  say(`Opened ${langFiles.length} .lang file(s), ${Object.keys(P.langs).length} language(s). Nothing is written until you save.`);
}
function fillLanguages(keep = []) {
  const names = Object.keys(P.langs).sort();
  const first = names.find(n => /^(english|en([_-].*)?)$/i.test(n)) || names[0];
  const wanted = [names.includes(keep[0]) ? keep[0] : first];
  wanted.push(names.includes(keep[1]) ? keep[1] : names.find(n => n !== wanted[0]) || wanted[0]);
  [$('refLang'), $('tgtLang')].forEach((s, i) => { s.replaceChildren(...names.map(n => el('option', { value: n, textContent: n }))); s.value = wanted[i]; });
}
function load(project, extra = {}) {
  P = Object.assign({ prefix: '', extras: [], zips: [] }, project, extra);
  cache = null; undoStack = []; redoStack = []; dirty = new Set(); edited = new Set(); clip = null; handles = new Map();
  view = freshView(); closeFocus(); $('search').value = ''; $('filter').value = '';
  fillLanguages(); buttons(); render();
}
function closeProject() {
  if (dirty.size && !confirm('Close without saving?')) return;
  P = null; cache = null; dirty = new Set(); undoStack = []; redoStack = []; view = freshView(); handles = new Map();
  $('refLang').replaceChildren(); $('tgtLang').replaceChildren(); closeFocus(); db('readwrite', s => s.delete('recovery')).catch(() => {});
  buttons(); render(); say('Ready');
}
async function reload() {
  if (!P) return;
  if (!handles.size) return say('This project cannot be re-read automatically. Import it again.');
  if (dirty.size && !confirm('Reload from disk and lose unsaved changes?')) return;
  try {
    for (const [l, c] of allFiles()) {
      const f = file(l, c), h = handles.get(f.path); if (!h) continue;
      const data = await h.handle.getFile();
      f.doc = C.parseLang(decode(new Uint8Array(await data.arrayBuffer()))); h.modified = data.lastModified; dirty.delete(f.path);
    }
    undoStack = []; redoStack = []; touched(); render(); say('Reloaded from disk.');
  } catch (e) { alert('Could not reload: ' + e.message); }
}
async function fromFile(f, path, handle) { return { path, data: new Uint8Array(await f.arrayBuffer()), handle, modified: f.lastModified }; }
async function walk(dir, prefix, out) {
  for await (const h of dir.values()) {
    if (h.name.startsWith('.')) continue;
    if (h.kind === 'directory') await walk(h, prefix + h.name + '/', out);
    else out.push(await fromFile(await h.getFile(), prefix + h.name, h));
  }
}
let pendingWay = 'auto';
async function pickFiles(way, accept = '') {
  if (!window.showOpenFilePicker) { pendingWay = way; $('pick').accept = accept; return $('pick').click(); }
  try {
    const opts = { multiple: true };
    if (accept) opts.types = [{ description: accept, accept: { 'application/octet-stream': accept.split(',') } }];
    const hs = await showOpenFilePicker(opts);
    await ingest(await Promise.all(hs.map(async h => fromFile(await h.getFile(), h.name, h))), way);
  } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
}
async function pickFolder(way) {
  if (!window.showDirectoryPicker) { pendingWay = way; return $('pickDir').click(); }
  try { const d = await showDirectoryPicker(), out = []; await walk(d, d.name + '/', out); await ingest(out, way); } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
}
for (const id of ['pick', 'pickDir']) $(id).onchange = async e => {
  const list = [...e.target.files];
  await ingest(await Promise.all(list.map(f => fromFile(f, f.webkitRelativePath || f.name))), pendingWay);
  e.target.value = '';
};
document.ondragover = e => e.preventDefault();
document.ondrop = async e => { e.preventDefault(); if (e.dataTransfer.files.length) await ingest(await Promise.all([...e.dataTransfer.files].map(f => fromFile(f, f.name)))); };

const WAYS = [
  { icon: 'file', title: 'One .lang file', text: 'Edit a single language file.', run: [['Choose file', () => pickFiles('files', '.lang')]] },
  { icon: 'folder', title: 'Folder of .lang files', text: 'Each file is a language: English.lang, French.lang…', run: [['Choose folder', () => pickFolder('langs')]] },
  { icon: 'pack', title: 'One language pack', text: 'A folder or zip split into gui.lang, item.lang, images…', run: [['Folder', () => pickFolder('pack')], ['Zip', () => pickFiles('pack', '.zip')]] },
  { icon: 'folders', title: 'Several language packs', text: 'A folder containing English, Portuguese, Russian folders…', run: [['Choose folder', () => pickFolder('multi')]] }
];
const TABLE_IMPORT = () => pickFiles('auto', '.csv,.tsv,.xlsx,.json,.po');
const importItems = () => [...WAYS.flatMap(w => w.run.map(([label, run]) => ({ label: w.title + (w.run.length > 1 ? ` (${label.toLowerCase()})` : '') + '…', run }))), '-', { label: 'Table: Excel, CSV, TSV, JSON, PO…', run: TABLE_IMPORT }];
function startScreen() {
  return el('div', { id: 'start' }, el('h2', { textContent: 'What do you want to translate?' }),
    el('div', { className: 'cards' }, ...WAYS.map(w => el('div', { className: 'card-btn' }, icon(w.icon), el('b', { textContent: w.title }), el('span', { textContent: w.text }),
      el('div', { className: 'choices' }, ...w.run.map(([label, run]) => el('button', { textContent: label, onclick: run, 'aria-label': w.title + ': ' + label })))))),
    el('button', { onclick: TABLE_IMPORT }, icon('table'), ' Import a table (Excel, CSV, TSV, JSON, PO)'),
    el('p', { className: 'note', textContent: 'You can also drop files here. Everything stays on this computer.' }));
}

/* ---------- saving and exporting ---------- */
function download(name, blob) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const bytes = f => new TextEncoder().encode(C.serialize(f.doc));
const projectFiles = () => allFiles().map(([l, c]) => file(l, c));
function exportZip() {
  const strip = P.prefix && Object.keys(P.langs).length === 1 ? P.prefix.length : 0;
  download('localization.zip', C.zip([...projectFiles().map(f => ({ name: f.path, data: bytes(f) })), ...P.extras].map(e => ({ name: e.name.slice(e.name.startsWith(P.prefix) ? strip : 0), data: e.data }))));
}
async function writeTo(h, data, name) {
  if ((await h.handle.getFile()).lastModified !== h.modified && !confirm(name + ' changed on disk since you opened it. Overwrite?')) return false;
  const w = await h.handle.createWritable(); await w.write(data); await w.close();
  h.modified = (await h.handle.getFile()).lastModified;
  return true;
}
async function save() {
  if (!P) return;
  document.activeElement?.blur();
  const all = [...projectFiles().map(f => ({ path: f.path, data: bytes(f), handle: handles.get(f.path) })),
    ...P.extras.map(x => ({ path: x.name, data: x.data, handle: x.handle && x }))];
  const changed = all.filter(f => dirty.has(f.path));
  if (!changed.length) return say('Nothing to save.');
  const done = [], saved = list => list.forEach(f => dirty.delete(f.path));
  try {
    for (const zip of P.zips) {
      const mine = changed.filter(f => f.path.startsWith(zip.root));
      if (!mine.length) continue;
      const blob = C.zip(all.filter(f => f.path.startsWith(zip.root)).map(f => ({ name: zip.top + f.path.slice(zip.root.length), data: f.data })));
      if (zip.handle) { if (!await writeTo(zip, blob, zip.name)) continue; done.push('saved ' + zip.name); }
      else { download(zip.name, blob); done.push('downloaded ' + zip.name); }
      saved(mine);
    }
    const loose = changed.filter(f => dirty.has(f.path) && !P.zips.some(z => f.path.startsWith(z.root)));
    if (loose.length && loose.every(f => f.handle)) {
      for (const f of loose) if (await writeTo(f.handle, f.data, f.path)) saved([f]);
      done.push('saved in place');
    } else if (loose.length === 1) { download(loose[0].path.split('/').pop(), new Blob([loose[0].data])); saved(loose); done.push('downloaded the edited file'); }
    else if (loose.length) { exportZip(); saved(loose); done.push('downloaded a zip with the whole project'); }
    if (done.length) say(done.join(', ').replace(/^./, c => c.toUpperCase()) + '.');
    if (!dirty.size) edited.clear();
  } catch (e) { alert('Save failed, your edits are still here: ' + e.message); }
  buttons(); scheduleRecovery();
}
const csvSeparator = () => settings.csv === 'auto' ? ((1.5).toLocaleString().includes(',') ? ';' : ',') : settings.csv;
function tableRows() {
  const names = Object.keys(P.langs);
  return [['file', 'key', 'comment', ...names], ...strings().map(s => [s.cat, s.key, get(ref(), s.cat, s.key)?.comment || '', ...names.map(l => get(l, s.cat, s.key)?.value ?? '')])];
}
function exportTable(kind) {
  if (!P) return;
  const names = Object.keys(P.langs), text = (name, t) => download(name, new Blob([t], { type: 'text/plain;charset=utf-8' }));
  if (kind === 'xlsx') download('localization.xlsx', C.toXLSX(tableRows()));
  else if (kind === 'csv') text('localization.csv', C.toCSV(tableRows(), csvSeparator()));
  else if (kind === 'tsv') text('localization.tsv', C.toCSV(tableRows(), '\t'));
  else if (kind === 'godot') {
    const locale = l => Object.keys(P.langs[l]).map(c => get(l, c, 'locale')?.value).find(Boolean) || l;
    const rows = strings().filter(s => !isHeader(s.key)).map(s => [s.key, ...names.map(l => get(l, s.cat, s.key)?.value ?? '')]);
    text('translations.csv', C.toCSV([['keys', ...names.map(locale)], ...rows], ',', false));
  } else if (kind === 'json') {
    const obj = Object.fromEntries(names.map(l => {
      const flat = c => Object.fromEntries([...indexes()[l][c]].map(([k, e]) => [k, e.value]));
      return [l, P.mode === 'files' ? (indexes()[l][''] ? flat('') : {}) : Object.fromEntries(Object.keys(P.langs[l]).map(c => [c, flat(c)]))];
    }));
    text('localization.json', JSON.stringify(obj, null, 2));
  } else if (kind === 'po') {
    const entries = strings().filter(s => !isHeader(s.key)).map(s => ({ context: (s.cat ? s.cat + '|' : '') + s.key, source: get(ref(), s.cat, s.key)?.value ?? '', text: get(tgt(), s.cat, s.key)?.value ?? '', comment: get(ref(), s.cat, s.key)?.comment }));
    text(tgt() + '.po', C.toPO(entries, tgt()));
  }
}
const exportItems = () => [
  { label: '.lang files (zip)', run: exportZip }, '-',
  { label: 'Excel (.xlsx)', run: () => exportTable('xlsx') },
  { label: 'CSV', run: () => exportTable('csv') },
  { label: 'TSV', run: () => exportTable('tsv') },
  { label: 'Godot translation CSV', run: () => exportTable('godot') },
  { label: 'JSON', run: () => exportTable('json') },
  { label: `PO / gettext (${P ? tgt() : 'one language'})`, run: () => exportTable('po') }
].map(i => i === '-' ? i : { ...i, disabled: !P });

/* ---------- table import: everything becomes rows ---------- */
/* Columns: key, then one per language. "file" and "comment" are optional. Empty cells never erase text. */
async function importTable(s) {
  const kind = extOf(s.path);
  let rows;
  if (kind === 'xlsx') rows = await C.parseXLSX(s.data.buffer);
  else if (kind === 'csv' || kind === 'tsv') rows = C.parseCSV(decode(s.data));
  else if (kind === 'po') {
    const po = C.parsePO(decode(s.data).replace(/^\uFEFF/, '')), lang = po.language || (P ? tgt() : s.path.replace(/\.po$/i, ''));
    rows = [['file', 'key', lang], ...po.entries.map(e => { const at = e.context.lastIndexOf('|'); return [e.context.slice(0, Math.max(at, 0)), e.context.slice(at + 1), e.text]; })];
  } else {
    const data = JSON.parse(decode(s.data).replace(/^\uFEFF/, '')), found = new Map();
    for (const [lang, body] of Object.entries(data)) for (const [a, b] of Object.entries(body)) {
      for (const [cat, key, value] of typeof b === 'object' ? Object.entries(b).map(([k, v]) => [a, k, v]) : [['', a, b]]) {
        if (!found.has(uid(cat, key))) found.set(uid(cat, key), { cat, key, values: {} });
        found.get(uid(cat, key)).values[lang] = String(value);
      }
    }
    const names = Object.keys(data);
    rows = [['file', 'key', ...names], ...[...found.values()].map(f => [f.cat, f.key, ...names.map(n => f.values[n] ?? '')])];
  }
  importRows(rows, s.path);
}
function importRows(table, label) {
  const [head, ...rows] = table;
  const low = (head || []).map(h => h.trim().toLowerCase()), k = low.findIndex(h => h === 'key' || h === 'keys'), fc = low.indexOf('file'), cc = low.indexOf('comment');
  if (k < 0) throw new Error('the table needs a "key" column');
  /* "pt" matches the language whose header says locale=pt */
  const match = n => P && !P.langs[n] && Object.keys(P.langs).find(l => Object.keys(P.langs[l]).some(c => get(l, c, 'locale')?.value === n)) || n;
  const cols = head.map((n, i) => [match(n.trim()), i]).filter(([n, i]) => n && ![k, fc, cc].includes(i));
  if (cols.some(([n]) => /[\\/]|\.\.|^__proto__$/.test(n))) throw new Error('unsafe language name');
  const fileOf = r => (r[fc] || '').trim();
  if (!P) {
    const cats = [...new Set(rows.map(fileOf))];
    if (cats.some(c => /\.\.|^[\\/]|^__proto__$/.test(c))) throw new Error('unsafe file name');
    const split = cats.some(Boolean);
    const project = C.buildProject(split ? cols.flatMap(([n]) => cats.filter(Boolean).map(c => ({ path: `${n}/${c}.lang`, text: '' }))) : cols.map(([n]) => ({ path: n + '.lang', text: '' })), split ? 'folders' : 'files', 0);
    load(project);
  }
  cols.forEach(([n]) => P.langs[n] ||= Object.create(null));
  cache = null;
  let skipped = 0;
  const targets = new Map(), jobs = [], known = new Set(allFiles().map(([, c]) => c));
  for (const r of rows) {
    const key = r[k]?.trim(), cat = P.mode === 'files' ? '' : fileOf(r);
    if (!goodKey(key) || (P.mode !== 'files' && !known.has(cat))) { skipped++; continue; }
    for (const [lang, i] of cols) if (r[i]) { jobs.push([lang, cat, key, r[i], r[cc]]); targets.set(uid(lang, cat), [lang, cat]); }
  }
  change('import ' + label, [...targets.values()], () => {
    for (const [lang, cat, key, value, note] of jobs) {
      const doc = ensureFile(lang, cat).doc, isNew = C.findKey(doc, key) < 0;
      C.setValue(doc, key, value); if (isNew && note) C.setComment(doc, key, note);
    }
  });
  fillLanguages([ref(), tgt()]); render(); say(`Imported ${jobs.length} values` + (skipped ? `, skipped ${skipped} rows` : '') + '. Undo reverts it.');
}

/* ---------- tree: file > category (# ----) > key parts ---------- */
function buildTree(all) {
  const root = { id: '', type: 'root', name: 'All strings', kids: new Map(), items: [] };
  nodes = new Map([['', root]]);
  const child = (parent, type, name, info) => {
    const id = parent.id + '\u0001' + type[0] + name;
    let n = parent.kids.get(id);
    if (!n) { n = { id, type, name, parent, cat: parent.cat, section: parent.section, kids: new Map(), items: [], ...info }; parent.kids.set(id, n); nodes.set(id, n); }
    return n;
  };
  const cats = catNames(), many = cats.length > 1 || cats[0] !== '';
  const base = new Map(cats.map(cat => [cat, many ? child(root, 'file', cat, { cat }) : Object.assign(root, { cat })]));
  for (const cat of cats) for (const l of langOrder()) if (P.langs[l]?.[cat])
    for (const name of C.sections(P.langs[l][cat].doc)) child(base.get(cat), 'section', name, { section: name });
  const groups = new Set();
  for (const s of all) { const p = s.key.split('.'); for (let i = 1; i < p.length; i++) groups.add([s.cat, s.section, p.slice(0, i).join('.')].join('\u0000')); }
  for (const s of all) {
    let n = base.get(s.cat);
    if (s.section) n = child(n, 'section', s.section, { section: s.section });
    const p = s.key.split('.');
    for (let i = 1; i <= p.length; i++) {
      const prefix = p.slice(0, i).join('.');
      if (i < p.length || groups.has([s.cat, s.section, prefix].join('\u0000'))) n = child(n, 'prefix', p[i - 1], { prefix });
    }
    const leaf = child(n, 'key', p[p.length - 1], { key: s.key, string: s });
    for (let x = leaf; x; x = x.parent) x.items.push(s);
  }
  return root;
}
const nodeColor = n => n.type === 'key' ? colorFor(n.key) : n.type === 'prefix' ? colorFor(n.prefix) : n.type === 'root' ? null : colorFor(n.name);
function counts(row, n) {
  const miss = n.items.filter(isMissing).length;
  row.querySelectorAll('.total,.miss').forEach(e => e.remove());
  if (n.type !== 'key') row.append(el('span', { className: 'total', textContent: n.items.length, title: n.items.length + ' strings' }));
  if (miss) row.append(el('span', { className: 'miss', textContent: n.type === 'key' ? '!' : miss, title: n.type === 'key' ? 'Missing' : miss + ' missing' }));
}
function renderTree() {
  if (!P) return $('tree').replaceChildren();
  const root = buildTree(strings()), scroll = $('tree').scrollTop;
  if (!nodes.has(view.node)) view.node = '';
  const onPath = new Set(); for (let n = nodes.get(view.node); n; n = n.parent) onPath.add(n.id);
  const draw = n => {
    const open = n.type === 'root' || view.open.has(n.id), color = nodeColor(n);
    const twist = el('span', { className: 'twist', textContent: n.kids.size && n.type !== 'root' ? (open ? '▼' : '▶') : '' });
    twist.onclick = e => { e.stopPropagation(); view.open.has(n.id) ? view.open.delete(n.id) : view.open.add(n.id); renderTree(); };
    const row = el('div', { className: `node ${n.type}` + (view.node === n.id && !view.assets ? ' sel' : ''), 'data-id': n.id, style: color ? '--c:' + color : '', role: 'treeitem' },
      twist, el('span', { className: 'name', textContent: n.name, title: n.key || n.prefix || n.name }));
    row.onclick = () => { if (n.kids.size) view.open.add(n.id); selectNode(n.id); $('tree').focus({ preventScroll: true }); };
    row.ondblclick = () => { if (n.type === 'key') openFocus(); else if (n.type !== 'root') { view.open.has(n.id) && view.open.delete(n.id); renderTree(); } };
    row.oncontextmenu = e => { e.preventDefault(); selectNode(n.id); popup(e.clientX, e.clientY, nodeMenu(n)); };
    counts(row, n);
    const out = [row];
    if (open && n.kids.size) {
      const kids = [...n.kids.values()].flatMap(draw);
      if (n.type === 'root') out.push(...kids); else out.push(el('div', { className: 'kids' + (onPath.has(n.id) ? ' on' : '') }, ...kids));
    }
    return out;
  };
  const out = draw(root);
  if (P.extras.length) out.push(el('div', { className: 'node file' + (view.assets ? ' sel' : ''), onclick: () => { view.assets = true; view.sel = null; render(); } },
    el('span', { className: 'twist' }), el('span', { className: 'name', textContent: 'Images & text files' }), el('span', { className: 'total', textContent: P.extras.length })));
  $('tree').replaceChildren(...out);
  $('tree').scrollTop = scroll;
}
function updateCounts() {
  if (!P) return;
  buildTree(strings());
  for (const row of $('tree').querySelectorAll('[data-id]')) { const n = nodes.get(row.dataset.id); if (n) counts(row, n); }
}
function selectNode(id) {
  const n = nodes.get(id); if (!n) return;
  view.node = id; view.assets = false; view.limit = 200;
  view.sel = n.type === 'key' ? n.string : null;
  render();
  $('tree').querySelector('.node.sel')?.scrollIntoView({ block: 'nearest' });
  $('grid').querySelector('.row.sel')?.scrollIntoView({ block: 'center' });
}
function treeStep(delta) {
  const list = [...$('tree').querySelectorAll('[data-id]')].map(r => r.dataset.id);
  const next = list[Math.max(0, Math.min(list.length - 1, list.indexOf(view.node) + delta))];
  if (next !== undefined) selectNode(next);
}
/* Ctrl+Up / Ctrl+Down: reorder in every language. */
function moveNode(delta) {
  const n = nodes.get(view.node);
  if (!n || n.type === 'root') return say('Pick something in the tree to move.');
  if (n.type === 'file') return say('Files have no stored order, so they stay where they are.');
  const siblings = [...n.parent.kids.values()].filter(x => (x.type === 'section') === (n.type === 'section'));
  const other = siblings[siblings.indexOf(n) + delta];
  if (!other) return say('Already at the ' + (delta < 0 ? 'top' : 'bottom') + ' of this level.');
  const [mover, anchor] = delta < 0 ? [n, other] : [other, n];
  const targets = filesOfCat(n.cat);
  change('move ' + n.name, targets, () => targets.forEach(([l, c]) => {
    const doc = file(l, c).doc;
    n.type === 'section' ? C.moveSection(doc, mover.name, anchor.name) : C.moveBefore(doc, mover.items.map(s => s.key), anchor.items.map(s => s.key));
  }));
  render(); $('tree').querySelector('.node.sel')?.scrollIntoView({ block: 'nearest' }); say('Moved ' + n.name);
}
$('tree').onkeydown = e => {
  const n = nodes.get(view.node);
  if (!P || !n) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowUp' ? -1 : 1; ctrl ? moveNode(d) : treeStep(d); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); if (n.kids.size && !view.open.has(n.id) && n.type !== 'root') { view.open.add(n.id); renderTree(); } else if (n.kids.size) treeStep(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); if (view.open.has(n.id)) { view.open.delete(n.id); renderTree(); } else if (n.parent) selectNode(n.parent.id); }
  else if (e.key === 'Enter') { e.preventDefault(); $('grid').querySelector(view.sel ? '.row.sel textarea' : 'textarea')?.focus(); }
  else if (e.key === 'Delete') { e.preventDefault(); deleteNode(n); }
  else if (e.key === 'F2') { e.preventDefault(); renameNode(n); }
  else if (ctrl && 'xcv'.includes(e.key.toLowerCase())) { e.preventDefault(); ({ x: () => copyNode(n, true), c: () => copyNode(n), v: () => pasteInto(n) })[e.key.toLowerCase()](); }
};
function expandAll(open) { if (!P) return; view.open = new Set(open ? [...nodes.values()].filter(n => n.kids.size).map(n => n.id) : []); renderTree(); }

/* ---------- editing keys and categories ---------- */
const goodKey = k => !!k && !/[=\r\n]/.test(k) && !k.startsWith('#') && k !== '__proto__';
const catSelect = value => { const cats = catNames(), s = el('select', {}, ...cats.map(c => el('option', { value: c, textContent: c || 'Language file' }))); if (cats.includes(value)) s.value = value; s.hidden = cats.length < 2; return s; };
const sectionsOf = cat => [...new Set(filesOfCat(cat).flatMap(([l, c]) => C.sections(file(l, c).doc)))];
function fillSections(select, cat, value) {
  select.replaceChildren(el('option', { value: '', textContent: '(no category)' }), ...sectionsOf(cat).map(n => el('option', { value: n, textContent: n })));
  select.value = value || '';
}
function field(label, input) { return el('tr', {}, el('td', { textContent: label }), el('td', {}, input)); }
async function addString() {
  if (!P) return;
  const at = nodes.get(view.node) || {};
  const cat = catSelect(at.cat), section = el('select');
  fillSections(section, cat.value, at.section); cat.onchange = () => fillSections(section, cat.value);
  const key = el('input', { value: at.type === 'prefix' ? at.prefix + '.' : '', placeholder: 'ui.pause.buttons.continue' });
  const val = el('input', { placeholder: 'Text in ' + ref() });
  const table = el('table', {}, cat.hidden ? null : field('File', cat), field('Category', section), field('Key', key), field('Text', val));
  if (!await dialog('New string', table, 'Add')) return;
  const c = cat.value, k = key.value.trim();
  if (!goodKey(k)) return alert('A key cannot be empty, contain "=" or start with "#".');
  if (filesWith(c, k).length) return alert('That key already exists.');
  edited.add(uid(c, k));
  change('add ' + k, [[ref(), c]], () => { const doc = ensureFile(ref(), c).doc; C.setValue(doc, k, val.value); C.moveToSection(doc, [k], section.value); });
  $('search').value = ''; view.sel = { cat: c, key: k, section: section.value, id: uid(c, k) };
  renderTree(); reveal(view.sel);
}
function reveal(s) {
  const n = [...nodes.values()].find(x => x.type === 'key' && x.cat === s.cat && x.key === s.key);
  if (!n) return;
  for (let p = n.parent; p; p = p.parent) view.open.add(p.id);
  selectNode(n.id);
}
async function addCategory() {
  if (!P) return;
  const cat = catSelect(nodes.get(view.node)?.cat), name = el('input', { placeholder: 'Items' });
  if (!await dialog('New category', el('div', {}, cat, ' ', name, el('p', { className: 'note', textContent: 'Saved as a "# -------- name ---------" line in every language.' })), 'Add')) return;
  const n = name.value.trim();
  if (!n || /[\r\n]/.test(n) || sectionsOf(cat.value).includes(n)) return alert('Choose a new, non-empty name.');
  const targets = filesOfCat(cat.value);
  change('add category ' + n, targets, () => targets.forEach(([l, c]) => C.addSection(file(l, c).doc, n)));
  view.assets = false; renderTree();
  const node = [...nodes.values()].find(x => x.type === 'section' && x.name === n && x.cat === cat.value);
  if (node) { for (let p = node.parent; p; p = p.parent) view.open.add(p.id); selectNode(node.id); }
}
async function renameNode(n) {
  if (!n || n.type === 'root' || n.type === 'file') return say('Only categories and keys can be renamed.');
  const old = n.type === 'section' ? n.name : n.key || n.prefix;
  const input = el('input', { value: old, size: 40 });
  if (!await dialog('Rename in every language', input, 'Rename')) return;
  const to = input.value.trim();
  if (to === old) return;
  if (n.type === 'section') {
    if (!to || sectionsOf(n.cat).includes(to)) return alert('Choose a new, non-empty name.');
    const targets = filesOfCat(n.cat);
    change('rename ' + old, targets, () => targets.forEach(([l, c]) => C.renameSection(file(l, c).doc, old, to)));
  } else {
    const pairs = n.items.map(s => [s.key, n.type === 'key' ? to : to + s.key.slice(old.length)]);
    if (!goodKey(to) || pairs.some(([a, b]) => a !== b && filesWith(n.cat, b).length)) return alert('Invalid name, or that key already exists.');
    const targets = filesOfCat(n.cat);
    change('rename ' + old, targets, () => targets.forEach(([l, c]) => pairs.forEach(([a, b]) => C.renameKey(file(l, c).doc, a, b))));
    pairs.forEach(([, b]) => edited.add(uid(n.cat, b)));
  }
  view.node = ''; view.sel = null; render();
}
async function deleteNode(n) {
  if (!n || n.type === 'root' || n.type === 'file') return say('Only categories and keys can be deleted.');
  if (!await dialog(`Delete "${n.key || n.prefix || n.name}" (${n.items.length} strings) from every language?`, el('p', { textContent: 'You can undo this.' }), 'Delete')) return;
  const targets = filesOfCat(n.cat), keys = n.items.map(s => s.key);
  change('delete ' + n.name, targets, () => targets.forEach(([l, c]) => { keys.forEach(k => C.removeKey(file(l, c).doc, k)); if (n.type === 'section') C.removeSectionHeader(file(l, c).doc, n.name); }));
  view.node = n.parent.id; view.sel = null; render();
}
function copyNode(n, cut) {
  if (!n || n.type === 'root' || n.type === 'file' || !n.items.length) return say('Pick strings or a category to copy.');
  clip = { cat: n.cat, keys: n.items.map(s => s.key), cut: !!cut };
  say((cut ? 'Cut ' : 'Copied ') + clip.keys.length + ' string(s). Pick a place in the tree and paste.');
}
function transfer(keys, from, to, section, cut, label) {
  const langs = Object.keys(P.langs).filter(l => keys.some(k => get(l, from, k)));
  const data = new Map(langs.map(l => [l, keys.map(k => get(l, from, k)).map((e, i) => e && { key: keys[i], value: e.value, comment: e.comment }).filter(Boolean)]));
  const targets = [...filesOfCat(from), ...(from === to ? [] : langs.map(l => [l, to]))];
  change(label, targets, () => {
    if (cut && from === to) return filesOfCat(to).forEach(([l, c]) => C.moveToSection(file(l, c).doc, keys, section));
    const names = new Map();
    for (const k of keys) {
      let name = k, i = 1;
      while (Object.keys(P.langs).some(l => P.langs[l][to] && C.findKey(P.langs[l][to].doc, name) >= 0)) name = k + '_copy' + (i++ > 1 ? i - 1 : '');
      names.set(k, name);
    }
    if (cut) filesOfCat(from).forEach(([l, c]) => keys.forEach(k => C.removeKey(file(l, c).doc, k)));
    for (const l of langs) {
      const doc = ensureFile(l, to).doc;
      for (const e of data.get(l)) { C.setValue(doc, names.get(e.key), e.value); C.setComment(doc, names.get(e.key), e.comment); }
      C.moveToSection(doc, data.get(l).map(e => names.get(e.key)), section);
    }
    names.forEach(n => edited.add(uid(to, n)));
  });
  view.sel = null; render();
}
function pasteInto(n) {
  if (!clip) return say('Nothing to paste.');
  if (!n || (n.type === 'root' && n.cat === undefined)) return say('Pick a file or category to paste into.');
  transfer(clip.keys, clip.cat, n.cat, n.section || '', clip.cut, clip.cut ? 'move strings' : 'paste strings');
  if (clip.cut) clip = null;
}
async function moveToCategory(n) {
  const section = el('select'); fillSections(section, n.cat, n.section);
  if (!await dialog('Move to category', section, 'Move')) return;
  transfer(n.items.map(s => s.key), n.cat, n.cat, section.value, true, 'move ' + n.name);
}
async function colorNode(n) {
  const match = n.key || n.prefix || n.name, color = el('input', { type: 'color', value: colorFor(match) || '#e06c75' }), off = el('input', { type: 'checkbox' });
  if (!await dialog('Color for ' + match, el('div', {}, color, ' ', el('label', {}, off, ' no color')), 'Apply')) return;
  settings.colors = settings.colors.filter(c => c.match !== match);
  if (!off.checked) settings.colors.push({ match, color: color.value });
  saveSettings(); render();
}
function nodeMenu(n) {
  const editable = n && !['root', 'file'].includes(n.type);
  return [
    { label: 'Move up', key: 'Ctrl+↑', run: () => moveNode(-1), disabled: !editable },
    { label: 'Move down', key: 'Ctrl+↓', run: () => moveNode(1), disabled: !editable },
    { label: 'Move to category…', run: () => moveToCategory(n), disabled: !editable || n.type === 'section' }, '-',
    { label: 'Cut', key: 'Ctrl+X', run: () => copyNode(n, true), disabled: !editable },
    { label: 'Copy', key: 'Ctrl+C', run: () => copyNode(n), disabled: !editable },
    { label: 'Paste here', key: 'Ctrl+V', run: () => pasteInto(n), disabled: !clip }, '-',
    { label: 'Rename…', key: 'F2', run: () => renameNode(n), disabled: !editable },
    { label: 'Color…', run: () => colorNode(n), disabled: !n || n.type === 'root' },
    { label: 'Delete', key: 'Del', run: () => deleteNode(n), disabled: !editable }
  ];
}

/* ---------- table and side panel ---------- */
function render() {
  $('toolbar').hidden = !P;
  if (!P) {
    $('grid').replaceChildren(startScreen());
    document.querySelector('main').style.gridTemplateColumns = '1fr';
    for (const e of [$('left'), $('splitter'), $('side')]) e.hidden = true;
    return renderTree();
  }
  document.querySelector('main').style.gridTemplateColumns = '';
  for (const e of [$('left'), $('splitter'), $('side')]) e.hidden = false;
  renderTree(); view.assets ? renderAssets() : renderGrid(); renderSide();
  if (focusList) renderFocus();
}
function visible() {
  const q = $('search').value.toLowerCase(), f = $('filter').value;
  let node = nodes.get(view.node);
  if (node?.type === 'key') node = node.parent;
  const inside = !q && node && node.type !== 'root' ? new Set(node.items.map(s => s.id)) : null;
  return strings().filter(s => {
    if (inside && !inside.has(s.id)) return false;
    if (q && !s.key.toLowerCase().includes(q) && !Object.keys(P.langs).some(l => get(l, s.cat, s.key)?.value.toLowerCase().includes(q))) return false;
    if (f === 'changed') return edited.has(s.id);
    if (f) { const p = problems(s); return f === 'missing' ? p.includes('missing') : p.length > 0; }
    return true;
  });
}
function tags(box, s) { box.replaceChildren(...problems(s).map(p => el('span', { className: 'tag ' + (p === 'missing' ? p : ''), textContent: p }))); }
/* A text box bound to one string of the translation language. */
function editor(s, warn) {
  let session = 0;
  const lang = tgt(), box = el('textarea', { rows: 1, value: get(lang, s.cat, s.key)?.value ?? '', spellcheck: true, 'aria-label': s.key });
  box.onfocus = () => { session = performance.now(); };
  box.oninput = () => { edited.add(s.id); write(s.cat, s.key, lang, box.value, `${lang}|${s.id}|${session}`); tags(warn, s); updateCounts(); };
  box.onblur = () => { box.value = get(lang, s.cat, s.key)?.value ?? ''; };
  box.newline = () => { box.setRangeText('\\n', box.selectionStart, box.selectionEnd, 'end'); box.oninput(); };
  return box;
}
function renderGrid() {
  const rows = visible(), one = ref() === tgt();
  const at = view.sel ? rows.findIndex(s => s.id === view.sel.id) : -1;
  if (at >= view.limit) view.limit = at + 50;
  $('grid').classList.toggle('one', one);
  const out = [el('div', { className: 'row head' }, el('div', { textContent: `Key (${rows.length})` }), one ? null : el('div', { textContent: ref() }), el('div', { textContent: tgt() }))];
  for (const s of rows.slice(0, view.limit)) {
    const r = get(ref(), s.cat, s.key), color = colorOf(s), warn = el('div'); tags(warn, s);
    const box = editor(s, warn);
    const select = () => { if (view.sel?.id === s.id) return; view.sel = s; document.querySelectorAll('.row.sel').forEach(e => e.classList.remove('sel')); row.classList.add('sel'); renderSide(); };
    const focused = box.onfocus;
    box.onfocus = () => { focused(); select(); };
    box.onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (e.shiftKey) box.newline();
      else { const boxes = [...$('grid').querySelectorAll('textarea')]; boxes[boxes.indexOf(box) + 1]?.focus(); }
    };
    const row = el('div', { className: 'row' + (view.sel?.id === s.id ? ' sel' : ''), style: color ? '--c:' + color : '', onclick: select },
      el('div', {}, el('div', { className: 'key', textContent: s.key }), r?.comment ? el('div', { className: 'note', textContent: r.comment }) : null, warn),
      one ? null : el('div', { className: 'ref', textContent: r?.value ?? '—' }), box);
    out.push(row);
  }
  if (rows.length > view.limit) out.push(el('button', { textContent: `Show more (${rows.length - view.limit} left)`, onclick: () => { view.limit += 200; renderGrid(); } }));
  $('grid').replaceChildren(...out);
}
function glossaryHits(s) {
  const text = (get(ref(), s.cat, s.key)?.value || '').toLowerCase(), lang = tgt();
  return settings.glossary.filter(g => g.term && text.includes(g.term.toLowerCase())).map(g =>
    el('p', {}, el('b', { textContent: g.term }), ' → ' + (g[lang] || '(no ' + lang + ' term yet)'), g.note ? el('div', { className: 'note', textContent: g.note }) : null));
}
function renderSide() {
  const s = view.sel;
  if (!s || !filesWith(s.cat, s.key).length) return $('side').replaceChildren(el('p', { className: 'note', textContent: 'Select a string to see its comment, glossary matches and other languages. Press Tab to focus on it.' }));
  const r = get(ref(), s.cat, s.key);
  const note = el('textarea', { value: r?.comment || '', placeholder: 'Context for translators, e.g. "shown when the player dies"', disabled: !r });
  note.onchange = () => { edited.add(s.id); change('comment ' + s.key, [[ref(), s.cat]], () => C.setComment(file(ref(), s.cat).doc, s.key, note.value)); renderGrid(); };
  const hits = glossaryHits(s);
  $('side').replaceChildren(
    el('div', { className: 'key', textContent: s.key }),
    el('h3', { textContent: `Comment (saved in ${ref()})` }), note,
    el('h3', { textContent: 'Glossary' }), ...(hits.length ? hits : [el('p', { className: 'note', textContent: 'No terms in this string.' })]),
    el('h3', { textContent: 'All languages' }), ...Object.keys(P.langs).map(l => el('p', {}, el('b', { textContent: l + ': ' }), get(l, s.cat, s.key)?.value || '—')));
}

/* ---------- focus mode (Tab) ---------- */
function openFocus() {
  if (!P || view.assets) return;
  document.activeElement?.blur();
  focusList = visible(); if (!focusList.length) { focusList = null; return say('No strings to focus on.'); }
  focusAt = Math.max(0, focusList.findIndex(s => s.id === view.sel?.id));
  $('focus').hidden = false; renderFocus();
}
function closeFocus() {
  if (!focusList) return;
  focusList = null; $('focus').hidden = true; $('focus').replaceChildren();
  if (P) { render(); const box = $('grid').querySelector('.row.sel textarea'); box?.scrollIntoView({ block: 'center' }); box?.focus(); }
}
function focusStep(d) { focusAt = Math.max(0, Math.min(focusList.length - 1, focusAt + d)); renderFocus(); }
function renderFocus() {
  const s = focusList[focusAt], r = get(ref(), s.cat, s.key), warn = el('div'); view.sel = s; tags(warn, s);
  const box = editor(s, warn);
  box.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.shiftKey ? box.newline() : focusStep(1); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); focusStep(e.key === 'PageUp' ? -1 : 1); }
  };
  const others = Object.keys(P.langs).filter(l => l !== tgt() && l !== ref());
  const color = colorOf(s);
  $('focus').replaceChildren(el('div', { className: 'card' },
    el('div', { className: 'bar' }, el('button', { textContent: '‹ Previous', onclick: () => focusStep(-1), disabled: focusAt === 0 }),
      el('span', { className: 'note', textContent: `${focusAt + 1} of ${focusList.length}` + (s.section ? ' · ' + s.section : '') }),
      el('button', { textContent: 'Next ›', onclick: () => focusStep(1), disabled: focusAt === focusList.length - 1 })),
    el('div', { className: 'key', textContent: s.key, style: color ? '--c:' + color : '' }),
    r?.comment ? el('div', { className: 'note', textContent: r.comment }) : null,
    ref() === tgt() ? null : el('div', { className: 'label', textContent: ref() }),
    ref() === tgt() ? null : el('div', { className: 'source big', textContent: r?.value ?? '—' }),
    el('div', { className: 'label', textContent: tgt() }), box, warn, ...glossaryHits(s),
    others.length ? el('div', { className: 'others' }, ...others.flatMap(l => [el('b', { textContent: l }), el('span', { textContent: get(l, s.cat, s.key)?.value || '—' })])) : null,
    el('div', { className: 'bar' }, el('span', { className: 'note', textContent: 'Enter: next · Shift+Enter: \\n · PgUp/PgDn · Tab or Esc: back' }), el('button', { textContent: 'Close', onclick: closeFocus }))));
  box.focus(); box.setSelectionRange(box.value.length, box.value.length);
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
  if (!x) return el('p', { className: 'note', textContent: 'No file here' });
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
  const head = el('div', { className: 'row head' }, el('div', { textContent: 'File' }), el('div', { textContent: P.mode === 'folders' && ref !== tgt ? ref : '' }), el('div', { textContent: tgt }));
  $('grid').classList.remove('one');
  $('grid').replaceChildren(head, ...[...folders].map(([dir, list]) => {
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
    el('div', { className: 'actions' }, el('button', { value: 'ok', textContent: ok }), el('button', { value: '', textContent: 'Cancel', formNoValidate: true }))));
  d.returnValue = ''; d.showModal();
  d.querySelector('input,select:not([hidden])')?.focus();
  return new Promise(res => d.onclose = () => res(d.returnValue === 'ok'));
}
async function addLanguage() {
  if (!P) return;
  const input = el('input', { placeholder: 'Spanish' });
  if (!await dialog('New language (starts empty, filled as you translate)', input, 'Add')) return;
  const name = input.value.trim();
  if (!name || /[\\/:*?"<>|]|\.\.|^__proto__$/.test(name) || P.langs[name]) return alert('Choose a new, valid name.');
  P.langs[name] = Object.create(null); cache = null;
  fillLanguages([ref(), tgt()]); $('tgtLang').value = name; view.node = ''; render();
}
async function editHeader() {
  if (!P) return;
  const lang = tgt(), cat = Object.keys(P.langs[lang])[0] ?? catNames()[0];
  const fields = settings.headerKeys || HEADER;
  const names = el('input', { value: fields.join(', '), size: 40 });
  const inputs = fields.map(k => [k, el('input', { value: get(lang, cat, k)?.value || '' })]);
  if (!await dialog(`Header of ${lang}` + (cat ? ' / ' + cat : ''), el('div', {}, el('table', {}, ...inputs.map(([k, i]) => field(k, i))), el('p', { className: 'note', textContent: 'Header fields (applied next time you open this window):' }), names), 'Apply')) return;
  change('edit header', [[lang, cat]], () => {
    const doc = ensureFile(lang, cat).doc;
    const fresh = inputs.filter(([k, i]) => i.value && C.findKey(doc, k) < 0);
    inputs.filter(([k]) => C.findKey(doc, k) >= 0).forEach(([k, i]) => C.setValue(doc, k, i.value));
    if (fresh.length) doc.lines.unshift({ raw: '# --------   Translation   ---------' }, ...fresh.map(([k, i]) => ({ key: k, pre: k + '=', value: i.value })), { raw: '' });
  });
  settings.headerKeys = names.value.split(',').map(x => x.trim()).filter(goodKey); saveSettings(); render();
}
/* Editable list used by colours and glossary. */
async function listEditor(title, items, cols) {
  const body = el('table'), rows = [];
  const add = item => {
    const inputs = cols.map(c => el('input', { type: c.type || 'text', value: item[c.id] || (c.type === 'color' ? '#e06c75' : ''), placeholder: c.label }));
    const tr = el('tr', {}, ...inputs.map(i => el('td', {}, i)), el('td', {}, el('button', { type: 'button', textContent: '✕', title: 'Remove', onclick: () => { tr.remove(); rows.splice(rows.indexOf(entry), 1); } })));
    const entry = { item, inputs }; rows.push(entry); body.append(tr);
  };
  items.forEach(add);
  const ok = await dialog(title, el('div', {}, body, el('button', { type: 'button', textContent: '+ Add', onclick: () => add({}) })), 'Apply');
  return ok ? rows.map(r => Object.assign({ ...r.item }, Object.fromEntries(cols.map((c, i) => [c.id, r.inputs[i].value.trim()])))).filter(x => x[cols[0].id]) : null;
}
async function editColors() {
  const r = await listEditor('Colors: a category, file or key prefix (ui, Dialogue, todor)', settings.colors, [{ id: 'match', label: 'ui' }, { id: 'color', label: 'color', type: 'color' }]);
  if (r) { settings.colors = r; saveSettings(); render(); }
}
async function editGlossary() {
  const langs = P ? Object.keys(P.langs).filter(l => l !== ref()) : [];
  const r = await listEditor('Glossary: names that must stay consistent', settings.glossary, [{ id: 'term', label: 'Term' }, ...langs.map(l => ({ id: l, label: l })), { id: 'note', label: 'Note' }]);
  if (r) { settings.glossary = r; saveSettings(); render(); }
}
async function preferences() {
  const pick = (value, options) => { const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = value; return s; };
  const theme = pick(settings.theme, [['dark', 'Dark'], ['light', 'Light']]);
  const size = pick(settings.size, [[13, 'Small'], [15, 'Normal'], [17, 'Large'], [19, 'Extra large']]);
  const csv = pick(settings.csv, [['auto', 'Automatic (follows your system)'], [';', 'Semicolon ;'], [',', 'Comma ,']]);
  if (!await dialog('Preferences', el('table', {}, field('Theme', theme), field('Text size', size), field('CSV separator', csv)), 'Apply')) return;
  Object.assign(settings, { theme: theme.value, size: +size.value, csv: csv.value }); saveSettings(); render();
}
async function resetSettings() {
  if (!await dialog('Reset settings?', el('p', { textContent: 'Removes your colors, glossary and preferences. Your files are not touched.' }), 'Reset')) return;
  settings = defaults(); saveSettings(); render();
}
function history_() {
  const d = el('div', {}, ...(undoStack.length ? undoStack.map((step, i) => el('button', { type: 'button', style: 'display:block;width:100%;text-align:left;margin:2px 0', textContent: step.label,
    onclick: () => { $('dlg').close(); while (undoStack.length > i + 1) undo(); } })).reverse() : [el('p', { className: 'note', textContent: 'No changes yet.' })]));
  dialog('Edit history (click to go back to that point)', d, 'Close');
}
function shortcuts() {
  const list = [['Tab', 'Focus on the current string'], ['Enter / Shift+Enter', 'Next string / insert \\n'], ['↑ ↓ ← →', 'Move around the tree'], ['Ctrl+↑ / Ctrl+↓', 'Reorder in the tree'],
    ['Ctrl+X, C, V', 'Cut, copy, paste in the tree'], ['F2 / Del', 'Rename / delete in the tree'], ['Ctrl+S', 'Save'], ['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['Ctrl+F', 'Search'], ['Ctrl+H', 'Edit history'], ['Ctrl+O', 'Open a .lang file'], ['Ctrl+R', 'Reload from disk']];
  dialog('Keyboard shortcuts', el('table', {}, ...list.map(([k, t]) => field(k, el('span', { textContent: t })))), 'Close');
}

/* ---------- menus and toolbar ---------- */
let openMenu = null;
function closePopup() { openMenu?.remove(); openMenu = null; document.querySelectorAll('#menubar .open').forEach(b => b.classList.remove('open')); }
function popup(x, y, items) {
  closePopup();
  openMenu = el('div', { className: 'popup', role: 'menu' }, ...items.map(i => i === '-' ? el('hr') : i.title ? el('div', { className: 'title', textContent: i.title })
    : el('button', { role: 'menuitem', disabled: !!i.disabled, onclick: () => { closePopup(); i.run(); } }, el('span', { textContent: i.label }), i.key ? el('kbd', { textContent: i.key }) : null)));
  document.body.append(openMenu);
  openMenu.style.left = Math.max(4, Math.min(x, innerWidth - openMenu.offsetWidth - 4)) + 'px';
  openMenu.style.top = Math.max(4, Math.min(y, innerHeight - openMenu.offsetHeight - 4)) + 'px';
}
const below = (button, items) => { const r = button.getBoundingClientRect(); popup(r.left, r.bottom + 2, items); };
const MENUS = {
  File: () => [{ title: 'Import' }, ...importItems(), '-', { title: 'Export' }, ...exportItems(), '-',
    { label: 'Save', key: 'Ctrl+S', run: save, disabled: !P }, { label: 'Reload from disk', key: 'Ctrl+R', run: reload, disabled: !P }, { label: 'Close project', run: closeProject, disabled: !P }],
  Edit: () => { const n = nodes.get(view.node); return [{ label: 'Undo', key: 'Ctrl+Z', run: undo, disabled: !undoStack.length }, { label: 'Redo', key: 'Ctrl+Y', run: redo, disabled: !redoStack.length }, { label: 'Edit history…', key: 'Ctrl+H', run: history_, disabled: !P }, '-',
    ...nodeMenu(P ? n : null), '-', { label: 'Find', key: 'Ctrl+F', run: () => $('search').focus(), disabled: !P }, { label: 'New string…', run: addString, disabled: !P }, { label: 'New category…', run: addCategory, disabled: !P }, { label: 'New language…', run: addLanguage, disabled: !P }]; },
  View: () => [{ label: 'Focus mode', key: 'Tab', run: openFocus, disabled: !P }, '-', { label: 'Expand all', run: () => expandAll(true), disabled: !P }, { label: 'Collapse all', run: () => expandAll(false), disabled: !P }, '-',
    { label: settings.theme === 'dark' ? 'Light theme' : 'Dark theme', run: () => { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; saveSettings(); } }],
  Settings: () => [{ label: 'Preferences…', run: preferences }, { label: 'Colors…', run: editColors }, { label: 'Glossary…', run: editGlossary }, { label: 'File header…', run: editHeader, disabled: !P }, '-',
    { label: 'Export settings file', run: () => download('langforge.json', new Blob([JSON.stringify(settings, null, 2)])) }, { label: 'Import settings file…', run: () => pickFiles('auto', '.json') }, { label: 'Reset settings…', run: resetSettings }],
  Help: () => [{ label: 'Keyboard shortcuts', run: shortcuts }]
};
for (const [name, items] of Object.entries(MENUS)) {
  const b = el('button', { textContent: name });
  const show = () => { below(b, items()); b.classList.add('open'); };
  b.onclick = () => b.classList.contains('open') ? closePopup() : show();
  b.onmouseenter = () => { if (document.querySelector('#menubar .open') && !b.classList.contains('open')) show(); };
  $('menubar').append(b);
}
document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target) && !e.target.closest('#menubar')) closePopup(); });
$('gFile').append(
  iconButton('import', 'import', 'Import…', e => below(e.currentTarget, importItems())),
  iconButton('save', 'save', 'Save (Ctrl+S)', save),
  iconButton('export', 'export', 'Export…', e => below(e.currentTarget, exportItems())));
$('gHistory').append(iconButton('undo', 'undo', 'Undo (Ctrl+Z)', undo), iconButton('redo', 'redo', 'Redo (Ctrl+Y)', redo));
$('swapSlot').append(iconButton('swap', 'swap', 'Swap the two languages', () => { if (!P) return; const [a, b] = [ref(), tgt()]; $('refLang').value = b; $('tgtLang').value = a; view.node = ''; render(); }));
$('gAdd').append(iconButton('add', 'addString', 'New string', addString), iconButton('addCat', 'addCategory', 'New category', addCategory), iconButton('addLang', 'addLang', 'New language', addLanguage));
$('treeBar').append(iconButton('up', 'up', 'Move up (Ctrl+↑)', () => moveNode(-1)), iconButton('down', 'down', 'Move down (Ctrl+↓)', () => moveNode(1)),
  iconButton('addCat2', 'addCategory', 'New category', addCategory), iconButton('expand', 'expand', 'Expand all', () => expandAll(true)), iconButton('collapse', 'collapse', 'Collapse all', () => expandAll(false)));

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
  const snap = dirty.size ? { when: Date.now(), mode: P.mode, depth: P.depth, zips: P.zips.map(({ name, root, top }) => ({ name, root, top })), prefix: P.prefix, extras: P.extras.map(x => ({ name: x.name, data: x.data })), dirty: [...dirty], files: allFiles().map(([l, c]) => ({ l, c, path: file(l, c).path, text: C.serialize(file(l, c).doc) })) } : null;
  db('readwrite', s => snap ? s.put(snap, 'recovery') : s.delete('recovery')).catch(() => say('Auto-recovery is not available in this browser. Save often.'));
}
function scheduleRecovery() { clearTimeout(timer); timer = setTimeout(writeRecovery, 600); }
async function recover() {
  const snap = await db('readonly', s => s.get('recovery')).catch(() => null);
  if (!snap || !await dialog('Recover unsaved work from ' + new Date(snap.when).toLocaleString() + '?', el('p', { textContent: snap.dirty.join(', ') }), 'Recover')) return;
  const langs = Object.create(null);
  for (const f of snap.files) (langs[f.l] ||= Object.create(null))[f.c] = { path: f.path, doc: C.parseLang(f.text) };
  load({ mode: snap.mode, depth: snap.depth, langs }, { zips: snap.zips || [], prefix: snap.prefix || '', extras: snap.extras || [] });
  dirty = new Set(snap.dirty); buttons(); say('Recovered. Save will download the files.');
}

/* ---------- wiring ---------- */
$('refLang').onchange = $('tgtLang').onchange = () => { view.limit = 200; view.node = ''; render(); };
$('search').oninput = $('filter').onchange = () => { view.limit = 200; view.assets = false; if (P) renderGrid(); };
$('splitter').onpointerdown = e => {
  const move = ev => document.documentElement.style.setProperty('--tree', Math.max(200, Math.min(innerWidth * .5, ev.clientX)) + 'px');
  e.target.setPointerCapture(e.pointerId); e.target.onpointermove = move;
  e.target.onpointerup = () => { e.target.onpointermove = null; };
};
document.addEventListener('keydown', e => {
  if ($('dlg').open) return;
  if (openMenu) { if (e.key === 'Escape') closePopup(); return; }
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === 'Tab' && !ctrl && !e.shiftKey && !e.altKey && P) { e.preventDefault(); focusList ? closeFocus() : openFocus(); }
  else if (e.key === 'Escape' && focusList) closeFocus();
  else if (!ctrl) return;
  else if (k === 's') { e.preventDefault(); save(); }
  else if (k === 'o') { e.preventDefault(); pickFiles('files', '.lang'); }
  else if (k === 'f') { e.preventDefault(); closeFocus(); $('search').focus(); }
  else if (k === 'h') { e.preventDefault(); if (P) history_(); }
  else if (k === 'r' && P) { e.preventDefault(); reload(); }
  else if (!typing && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (!typing && k === 'y') { e.preventDefault(); redo(); }
});
window.addEventListener('beforeunload', e => { if (dirty.size) { writeRecovery(); e.preventDefault(); e.returnValue = ''; } });
applySettings(); buttons(); render(); recover();
