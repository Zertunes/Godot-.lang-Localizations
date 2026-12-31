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
async function ingest(sources, way = 'auto', opts = {}) {   // [{path, data, handle?, modified?}]
  const items = [], bad = [], zips = [];
  const picked = sources.filter(s => /\.zip$/i.test(s.path) && !s.path.includes('/')).length;
  const folders = new Set(sources.map(s => s.path.split('/').slice(0, 2).join('/')));
  for (const s of sources) {
    try {
      if (s.path.split('/').pop() === CONFIG) { opts.config = JSON.parse(decode(s.data)); continue; }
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
      }
      else if (TABLES.test(s.path) && !s.path.includes('/') && way === 'auto') { await importTable(s); if (sources.length === 1) return; }
      else items.push(s);
    } catch (e) { bad.push(s.path + ' (' + e.message + ')'); }
  }
  if (way === 'auto' && picked > 1) way = 'multi';
  else if (way !== 'auto' && way !== 'multi' && holdsPacks(items)) way = 'multi';
  let langFiles = [], extras = [];
  const pictures = [];
  for (const s of items) {
    if (isShot(s.path)) { pictures.push(s); continue; }
    if (s.path.split('/').pop() === CONFIG) { try { opts.config = JSON.parse(decode(s.data)); } catch { bad.push(s.path + ' (not valid JSON)'); } continue; }
    if (!/\.lang$/i.test(s.path)) { extras.push(s); continue; }
    try { langFiles.push({ path: s.path, text: decode(s.data), handle: s.handle, modified: s.modified, zip: s.zip, inner: s.inner }); }
    catch { bad.push(s.path + ' (not UTF-8)'); extras.push(s); }
  }
  if (bad.length) alert('These were skipped and left untouched:\n' + bad.join('\n'));
  if (!langFiles.length) {
    if (opts.config && P) { changeConfig('import project settings', c => Object.assign(c, freshConfig(), opts.config)); keepPlace(render); return true; }
    if (items.length) alert('No .lang files found there.');
    return;
  }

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
  const first = langFiles[0].path.split('/');
  const name = opts.name || zips[0]?.name.replace(/\.zip$/i, '') || (first.length > 1 ? first[0] : first[0].replace(/\.lang$/i, ''));
  const asExtra = x => ({ name: x.path, data: x.data, handle: x.handle, modified: x.modified });
  const built = C.buildProject(langFiles, mode, depth), others = extras.map(asExtra);
  if (P && !opts.fromRecent && !await arrive({ project: built, extras: others, config: opts.config }, name)) return;
  if (prefix) for (const x of pictures) x.path = prefix + x.path;
  load(built, { name, config: opts.config, hasProjectFile: !!opts.config, dir: opts.dir || null, dirPrefix: opts.dir ? prefix + opts.dir.name + '/' : '', zips, prefix, extras: [...others, ...pictures.map(asExtra)] });
  handles = new Map(langFiles.filter(f => f.handle).map(f => [f.path, { handle: f.handle, modified: f.modified }]));
  say(`Opened ${langFiles.length} .lang file(s), ${Object.keys(P.langs).length} language(s). Nothing is written until you save.`);
  return true;
}
function fillLanguages(keep = []) {
  const names = Object.keys(P.langs).sort();
  const first = names.find(n => /^(english|en([_-].*)?)$/i.test(n)) || names[0];
  const wanted = [names.includes(keep[0]) ? keep[0] : first];
  wanted.push(names.includes(keep[1]) ? keep[1] : names.find(n => n !== wanted[0]) || wanted[0]);
  $('tgtLang').dataset.was = wanted[1];
  [$('refLang'), $('tgtLang')].forEach((s, i) => { s.replaceChildren(...names.map(n => el('option', { value: n, textContent: n }))); s.value = wanted[i]; });
}
function load(project, extra = {}) {
  P = Object.assign({ prefix: '', extras: [], zips: [], dir: null, dirPrefix: '', name: 'Project', hasProjectFile: false }, project, extra);
  autoSep = null; dropped = new Set();
  P.config = Object.assign(freshConfig(), P.config || store.get('project.' + P.name, {}));
  cache = null; undoStack = []; redoStack = []; dirty = new Set(); edited = new Set(); clip = null; handles = new Map();
  view = freshView(); focusList = null; $('search').value = ''; $('filter').value = '';
  fillLanguages(); applyFont(); buttons(); render(); restoreShots();
}
async function closeProject() {
  if (!await leaveProject()) return;
  P = null; cache = null; dirty = new Set(); undoStack = []; redoStack = []; view = freshView(); handles = new Map();
  $('refLang').replaceChildren(); $('tgtLang').replaceChildren(); focusList = null; applyFont(); db('readwrite', s => s.delete('recovery')).catch(() => {});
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
/* Recently opened folders and files (Chrome and Edge can remember them). */
const recents = () => db('readonly', s => s.get('recent')).then(r => r || []).catch(() => []);
async function remember(entry) {
  const list = await recents(), same = async o => o.way === entry.way && o.handles.length === entry.handles.length && await o.handles[0].isSameEntry(entry.handles[0]);
  const keep = [];
  for (const o of list) if (!await same(o)) keep.push(o);
  await db('readwrite', s => s.put([entry, ...keep].slice(0, 8), 'recent')).catch(() => {});
  recentList = await recents(); if (!P) render();
}
let recentList = [];
async function openRecent(entry) {
  try {
    for (const h of entry.handles) if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return say('Permission was not given.');
    if (!await leaveProject()) return;
    await openHandles(entry.handles, entry.way, true);
  } catch (e) {
    if (e.name !== 'NotFoundError') return alert(e.message);
    alert(entry.name + ' was moved or deleted.');
    await db('readwrite', s => s.put(recentList.filter(r => r !== entry), 'recent')); recentList = await recents(); render();
  }
}
async function openHandles(list, way, fromRecent) {
  if (list[0].kind === 'directory') {
    const dir = list[0], out = [];
    await walk(dir, dir.name + '/', out);
    if (await ingest(out, way, { dir, name: dir.name, fromRecent })) await remember({ name: dir.name, way, handles: list, when: Date.now() });
  } else {
    const out = await Promise.all(list.map(async h => fromFile(await h.getFile(), h.name, h)));
    const name = list[0].name.replace(/\.(zip|lang)$/i, '') + (list.length > 1 ? ` +${list.length - 1}` : '');
    if (await ingest(out, way, { fromRecent }) && way !== 'auto') await remember({ name, way, handles: list, when: Date.now() });
  }
}
let pendingWay = 'auto';
async function pickFiles(way, accept = '') {
  if (!window.showOpenFilePicker) { pendingWay = way; $('pick').accept = accept; return $('pick').click(); }
  try {
    const opts = { multiple: true };
    if (accept) opts.types = [{ description: accept, accept: { 'application/octet-stream': accept.split(',') } }];
    await openHandles(await showOpenFilePicker(opts), way);
  } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
}
async function pickFolder(way) {
  if (!window.showDirectoryPicker) { pendingWay = way; return $('pickDir').click(); }
  try { await openHandles([await showDirectoryPicker()], way); } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
}
for (const id of ['pick', 'pickDir']) $(id).onchange = async e => {
  const list = [...e.target.files];
  await ingest(await Promise.all(list.map(f => fromFile(f, f.webkitRelativePath || f.name))), pendingWay);
  e.target.value = '';
};
document.ondragover = e => e.preventDefault();
document.ondrop = async e => {
  e.preventDefault();
  const files = [...e.dataTransfer.files];
  if (!files.length) return;
  if (P && view.sel && !view.assets && files.every(f => f.type.startsWith('image/'))) return addShots(view.sel, files);
  await ingest(await Promise.all(files.map(f => fromFile(f, f.name))));
};

const WAYS = [
  { icon: 'file', title: 'One .lang file', text: 'Edit a single language file.', run: [['Choose file', () => pickFiles('files', '.lang')]] },
  { icon: 'folder', title: 'Folder of .lang files', text: 'Each file is a language: English.lang, French.lang…', run: [['Choose folder', () => pickFolder('langs')]] },
  { icon: 'pack', title: 'One language pack', text: 'A folder or zip with several .lang files and images.', run: [['Folder', () => pickFolder('pack')], ['Zip', () => pickFiles('pack', '.zip')]] },
  { icon: 'folders', title: 'Several language packs', text: 'A folder holding English, Portuguese, Russian…', run: [['Choose folder', () => pickFolder('multi')]] }
];
const TABLE_IMPORT = () => pickFiles('auto', '.csv,.tsv,.xlsx,.json,.po');
const importItems = () => [...WAYS.flatMap(w => w.run.map(([label, run]) => ({ icon: w.icon, label: w.title + (w.run.length > 1 ? ` (${label.toLowerCase()})` : '') + '…', run }))), '-', { icon: 'table', label: 'Table: Excel, CSV, TSV, JSON, PO…', run: TABLE_IMPORT }];
const recentItems = () => recentList.length ? recentList.map(r => ({ icon: r.handles[0].kind === 'directory' ? 'folder' : 'file', label: r.name, run: () => openRecent(r) })) : [{ label: window.showDirectoryPicker ? 'Nothing opened yet' : 'Needs Chrome or Edge', disabled: true }];
function startScreen() {
  const card = (icn, title, text, ...rest) => el('div', { className: 'card-btn' }, icon(icn), el('b', { textContent: title }), el('span', { textContent: text }), ...rest);
  return el('div', { id: 'start' }, el('img', { src: LOGO, alt: '', className: 'logo' }), el('h2', { textContent: 'What do you want to translate?' }),
    el('div', { className: 'cards' }, ...WAYS.map(w => card(w.icon, w.title, w.text,
      el('div', { className: 'choices' }, ...w.run.map(([label, run]) => el('button', { textContent: label, onclick: run, 'aria-label': w.title + ': ' + label }))))),
      recentList.length ? card('recent', 'Open recent', '',
        el('div', { className: 'recent' }, ...recentList.slice(0, 4).map(r => el('button', { textContent: r.name, title: new Date(r.when).toLocaleString(), onclick: () => openRecent(r) })))) : null),
    el('button', { onclick: TABLE_IMPORT }, icon('table'), ' Import a table (Excel, CSV, TSV, JSON, PO)'),
    el('p', { className: 'note', textContent: 'You can also drop files here. Everything stays on this computer.' }));
}

