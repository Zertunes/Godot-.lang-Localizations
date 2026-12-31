'use strict';
const C = Core, $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('lf.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('lf.' + k, JSON.stringify(v)); } catch {} } };
let P = null;                      // the open project
let handles = new Map();           // path -> {handle, modified} for saving in place
let undoStack = [], redoStack = [], dirty = new Set(), edited = new Set();
let view, clip = null, nodes = new Map(), focusList = null, focusAt = 0;
const freshView = () => ({ node: '', sel: null, limit: 200, open: new Set(), assets: false });
const APP = 'LangForge', CONFIG = 'lang-project.json';
const freshConfig = () => ({ colors: [], glossary: [], placeholders: [], headerKeys: null, font: null, notes: {}, status: {}, separators: null, groups: [], shots: {} });
let lastEditor = null;
view = freshView();
const defaults = () => ({ colors: [], glossary: [], theme: 'dark', size: 15, csv: 'auto', typeFont: '', projectFontInBoxes: false, autoProjectFile: true, shrinkShots: true });
let settings = Object.assign(defaults(), store.get('settings', {}));
function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty('--fs', settings.size + 'px');
}
const saveSettings = () => { store.set('settings', settings); applySettings(); applyFont(); };

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'style' ? e.style.cssText = v : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.filter(k => k !== null && k !== undefined));
  return e;
}
const LOGO = document.querySelector('link[rel=icon]').href;
const ICONS = {
  recent: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2', cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 7.5 20 18M8.5 16.5 20 6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', paste: 'M9 4h6v3H9zM9 5H6v16h12V5h-3', rename: 'M4 20l4-1L19 8l-3-3L5 16zM13 7l3 3', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  note: 'M4 4h16v12H9l-5 4zM8 9h8M8 12h5', palette: 'M12 3a9 9 0 1 0 0 18c2 0 1-3 3-3h3c4 0 3-15-6-15zM7.5 11h.1M10 7.500h.1M15 7.500h.1',
  move: 'M3 12h13m-4-5 5 5-5 5M21 4v16', check: 'm4 12 5 5L20 6', plus: 'M12 5v14M5 12h14', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  braces: 'M8 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1M16 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1', focus: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 12h6',
  settings: 'M4 7h10M18 7h2M14 4v6M4 17h4M12 17h8M8 14v6', keyboard: 'M3 6h18v12H3zM7 10h.1M11 10h.1M15 10h.1M7 14h10', book: 'M4 5a3 3 0 0 1 3-2h13v16H7a3 3 0 0 0-3 2zM4 21V5',
  font: 'M5 20 12 4l7 16M8 14h8', image: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15.500 9h.1', reload: 'M20 12a8 8 0 1 1-2.3-5.700M20 3v5h-5',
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
const say = m => $('status').textContent = m;
const uid = (cat, key) => cat + '\u0000' + key;
const file = (lang, cat) => P.langs[lang]?.[cat];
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
const headerFields = () => P?.config.headerKeys || HEADER;
const isHeader = key => HEADER.includes(key) || headerFields().includes(key);
function problems(s) {
  const r = get(ref(), s.cat, s.key), t = get(tgt(), s.cat, s.key);
  if (isHeader(s.key)) return [];
  const out = C.checks(ref() === tgt() ? undefined : r?.value, t?.value);
  if (t?.count > 1) out.push('defined ' + t.count + ' times');
  if (t && t.value.includes('=') && get(tgt(), s.cat, 'locale')) out.push('"=" breaks the Godot loader');
  return out;
}
const isMissing = s => !isHeader(s.key) && !get(tgt(), s.cat, s.key)?.value;
/* App-wide colours and terms win over the project's. */
function colorFor(...names) {
  const map = new Map([...(P?.config.colors || []), ...settings.colors].map(c => [c.match, c.color]));
  return map.get(names.find(n => map.has(n)));
}
function glossary() {
  const map = new Map();
  for (const g of [...(P?.config.glossary || []), ...settings.glossary]) if (g.term) {
    const key = g.term.toLowerCase();
    map.set(key, { ...map.get(key), ...Object.fromEntries(Object.entries(g).filter(([, v]) => v)) });
  }
  return [...map.values()];
}
/* How keys are cut into tree levels: "ui.pause" or "§ui§options_menu". */
let autoSep = null;
function separators() {
  if (typeof P.config.separators === 'string') return P.config.separators;
  if (autoSep === null) {
    const all = strings();
    autoSep = '.' + (all.filter(s => s.key.includes('§')).length > all.length / 5 ? '§' : '');
  }
  return autoSep;
}
function keyParts(key) {
  const seps = separators(), parts = [];
  let from = -1;
  for (let i = 0; i <= key.length; i++) {
    const cut = i === key.length || seps.includes(key[i]);
    if (!cut && from < 0) from = i;
    if (cut && from >= 0) { parts.push({ name: key.slice(from, i), start: from, end: i }); from = -1; }
  }
  if (!parts.length) parts.push({ name: key, start: 0, end: key.length });
  parts.forEach((p, i) => { p.prefix = key.slice(0, p.end); p.clean = parts.slice(0, i + 1).map(x => x.name).join('.'); });
  return parts;
}
function colorOf(s) {
  return colorFor(s.key, ...keyParts(s.key).reverse().flatMap(p => [p.prefix, p.clean]), s.section, s.cat);
}

/* ---------- history: every change to the project is a step ---------- */
function push(step) {
  undoStack.push(step);
  if (undoStack.length > 500) undoStack.shift();
  redoStack = [];
}
function change(label, targets, fn, tag, focus) {
  const before = targets.map(([l, c]) => ({ l, c, text: P.langs[l]?.[c] ? C.serialize(file(l, c).doc) : null }));
  fn();
  const items = before.filter(b => P.langs[b.l]?.[b.c]).map(b => ({ ...b, after: C.serialize(file(b.l, b.c).doc), path: file(b.l, b.c).path })).filter(i => i.after !== i.text);
  if (!items.length) return;
  const last = undoStack[undoStack.length - 1];
  if (tag && last?.tag === tag && last.items.length === 1 && items.length === 1 && !redoStack.length) last.items[0].after = items[0].after;
  else push({ label, tag, items, focus });
  items.forEach(i => dirty.add(i.path));
  touched();
}
/* Same for the project settings (colours, glossary, notes, review marks...). */
function changeConfig(label, fn) {
  const before = JSON.stringify(P.config);
  fn(P.config);
  const after = JSON.stringify(P.config);
  if (before === after) return;
  push({ label, items: [{ config: true, text: before, after }] });
  configTouched(); touched();
}
function configTouched() { dirty.add(CONFIG); autoSep = null; store.set('project.' + P.name, P.config); applyFont(); keepShots(); }
/* Several changes that undo and redo as one. */
function group(label, fn) {
  const before = new Set(undoStack);
  fn();
  const fresh = undoStack.filter(s => !before.has(s));
  if (!fresh.length) return;
  undoStack = undoStack.filter(s => before.has(s));
  push({ label, items: fresh.flatMap(s => s.items) });
  buttons();
}
function restore(from, to, side) {
  const step = from.pop(); if (!step || !P) return;
  for (const i of side === 'text' ? [...step.items].reverse() : step.items) {
    if (i.config) { P.config = JSON.parse(i[side]); configTouched(); }
    else if (i.asset) setAsset(i.asset, i[side]);
    else if (i[side] === null) {
      delete P.langs[i.l][i.c]; dirty.delete(i.path);
      if (!Object.keys(P.langs[i.l]).length) delete P.langs[i.l];
    } else { P.langs[i.l] ||= Object.create(null); P.langs[i.l][i.c] = { path: i.path, doc: C.parseLang(i[side]) }; dirty.add(i.path); }
  }
  to.push(step); touched(); fillLanguages([ref(), tgt()]);
  if (step.focus) view.sel = step.focus;
  keepPlace(render);
  if (step.focus) editorFor(step.focus.id)?.focus({ preventScroll: true });
  say((side === 'text' ? 'Undid: ' : 'Redid: ') + step.label);
}
const undo = () => restore(undoStack, redoStack, 'text'), redo = () => restore(redoStack, undoStack, 'after');
function touched() { cache = null; autoSep = null; buttons(); scheduleRecovery(); }
function buttons() {
  for (const e of document.querySelectorAll('[data-needs]')) e.disabled = e.dataset.needs === 'undo' ? !undoStack.length : e.dataset.needs === 'redo' ? !redoStack.length : !P;
  $('save').querySelector('.badge')?.remove();
  if (dirty.size) $('save').append(el('span', { className: 'badge', textContent: dirty.size }));
  $('projectName').textContent = P ? P.name + (dirty.size ? '  •  unsaved' : '') : '';
  document.title = (dirty.size ? '● ' : '') + APP;
}
function ensureFile(lang, cat) {
  if (file(lang, cat)) return file(lang, cat);
  const sample = Object.keys(P.langs).find(l => P.langs[l][cat]);
  const any = Object.values(Object.values(P.langs).find(c => Object.keys(c).length))[0].path;
  const path = P.mode !== 'folders' ? any.replace(/[^/]*$/, lang + '.lang')
    : sample ? file(sample, cat).path.split('/').map((p, i) => i === P.depth ? lang : p).join('/')
    : [...any.split('/').slice(0, P.depth), lang, cat + '.lang'].join('/');
  P.langs[lang] ||= Object.create(null);
  return P.langs[lang][cat] = { path, doc: { bom: false, eol: '\n', lines: [] } };
}
/* Set a value; a newly added key also gets the category it has in the reference. */
function put(lang, cat, key, value) {
  const doc = ensureFile(lang, cat).doc, isNew = C.findKey(doc, key) < 0, source = file(ref(), cat)?.doc;
  C.setValue(doc, key, value, source);
  const section = source && C.index(source).get(key)?.section;
  if (isNew && section && C.index(doc).get(key).section !== section) C.moveToSection(doc, [key], section);
}
function write(s, lang, value, tag) { change('edit ' + s.key, [[lang, s.cat]], () => put(lang, s.cat, s.key, value), tag, s); }
const allFiles = () => Object.entries(P.langs).flatMap(([l, cats]) => Object.keys(cats).map(c => [l, c]));
const filesOfCat = cat => Object.keys(P.langs).filter(l => P.langs[l][cat]).map(l => [l, cat]);
const filesWith = (cat, key) => Object.keys(P.langs).filter(l => get(l, cat, key)).map(l => [l, cat]);

/* ---------- review marks: valid only while the text stays the same ---------- */
const statusKey = s => JSON.stringify([tgt(), s.cat, s.key]);
const isReviewed = s => { const v = get(tgt(), s.cat, s.key)?.value; return !!v && P.config.status[statusKey(s)] === v; };
function setReviewed(s, on) {
  const v = get(tgt(), s.cat, s.key)?.value;
  if (on && !v) return say('Translate it before marking it reviewed.');
  changeConfig((on ? 'review ' : 'unreview ') + s.key, c => { if (on) c.status[statusKey(s)] = v; else delete c.status[statusKey(s)]; });
}

