/* ---------- saving and exporting ---------- */
function download(name, blob) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const bytes = f => new TextEncoder().encode(C.serialize(f.doc));
const projectFiles = () => allFiles().map(([l, c]) => file(l, c));
const configBytes = () => new TextEncoder().encode(JSON.stringify(P.config, null, 2));
const hasConfig = () => JSON.stringify(P.config) !== JSON.stringify(freshConfig());
function exportZip() {
  const strip = P.prefix && Object.keys(P.langs).length === 1 ? P.prefix.length : 0;
  const entries = [...projectFiles().map(f => ({ name: f.path, data: bytes(f) })), ...P.extras].map(e => ({ name: e.name.slice(e.name.startsWith(P.prefix) ? strip : 0), data: e.data }));
  if (hasConfig()) entries.push({ name: CONFIG, data: configBytes() });
  download(P.name + '.zip', C.zip(entries));
}
async function writeTo(h, data, name) {
  if (h.modified && (await h.handle.getFile()).lastModified !== h.modified && !confirm(name + ' changed on disk since you opened it. Overwrite?')) return false;
  const w = await h.handle.createWritable(); await w.write(data); await w.close();
  h.modified = (await h.handle.getFile()).lastModified;
  return true;
}
/* A file that does not exist yet (new language, image...) is created inside the opened folder. */
async function createIn(path) {
  const parts = path.slice(P.dirPrefix.length).split('/');
  let dir = P.dir;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
  return { handle: await dir.getFileHandle(parts[parts.length - 1], { create: true }), modified: 0 };
}
async function save() {
  if (!P) return;
  await tidyShots();
  const used = usedShots();
  const all = [...projectFiles().map(f => ({ path: f.path, data: bytes(f), handle: handles.get(f.path) })),
    ...P.extras.filter(x => !OURS.test(x.name) || used.has(x.name.slice(x.name.indexOf(SHOTS)))).map(x => ({ path: x.name, data: x.data, handle: x.handle && x, asset: x }))];
  /* The project file: created on save unless turned off, and always kept up to date once it exists. */
  const changed = all.filter(f => dirty.has(f.path)), missing = !!P.dir && !P.hasProjectFile && (settings.autoProjectFile || used.size > 0);
  const config = dirty.has(CONFIG) || missing;
  if (!changed.length && !config) return say('Nothing to save.');
  const done = [], saved = list => list.forEach(f => dirty.delete(f.path));
  try {
    if (P.dir && await P.dir.requestPermission?.({ mode: 'readwrite' }) === 'denied') throw new Error('permission to write was not given');
    for (const zip of P.zips) {
      const mine = changed.filter(f => f.path.startsWith(zip.root));
      if (!mine.length) continue;
      const blob = C.zip(all.filter(f => f.path.startsWith(zip.root)).map(f => ({ name: zip.top + f.path.slice(zip.root.length), data: f.data })));
      if (zip.handle) { if (!await writeTo(zip, blob, zip.name)) continue; done.push('saved ' + zip.name); }
      else { download(zip.name, blob); done.push('downloaded ' + zip.name); }
      saved(mine);
    }
    const loose = changed.filter(f => dirty.has(f.path) && !P.zips.some(z => f.path.startsWith(z.root)));
    const inFolder = f => P.dir && f.path.startsWith(P.dirPrefix);
    if (loose.length && loose.every(f => f.handle || inFolder(f))) {
      for (const f of loose) {
        const h = f.handle || await createIn(f.path);
        if (!await writeTo(h, f.data, f.path)) continue;
        if (f.asset) Object.assign(f.asset, { handle: h.handle, modified: h.modified }); else handles.set(f.path, h);
        saved([f]);
      }
      done.push('saved your files');
    } else if (loose.length === 1) { download(loose[0].path.split('/').pop(), new Blob([loose[0].data])); saved(loose); done.push('downloaded the edited file'); }
    else if (loose.length) { exportZip(); saved(loose); done.push('downloaded a zip with the whole project'); }
    if (config) {
      store.set('project.' + P.name, P.config);
      if (P.dir && (P.hasProjectFile || missing)) { await writeTo(await createIn(P.dirPrefix + CONFIG), configBytes(), CONFIG); P.hasProjectFile = true; done.push('saved the project file'); }
      else done.push('kept project settings in this browser (Export can save them as a file)');
      dirty.delete(CONFIG);
    }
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
  { label: '.lang files (zip)', run: exportZip }, { label: 'Project settings file', run: () => download(CONFIG, new Blob([configBytes()])) }, '-',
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
  else if (kind === 'csv' || kind === 'tsv') {
    let text;
    try { text = decode(s.data); } catch { text = new TextDecoder('windows-1252').decode(s.data); }   // old Excel
    rows = C.parseCSV(text);
  }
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
  await importRows(rows, s.path);
}
async function importRows(table, label) {
  const [head, ...rows] = table;
  if (!head || head.length < 2) throw new Error('the table needs a key column and at least one language');
  const low = head.map(h => h.trim().toLowerCase()), k = Math.max(0, low.findIndex(h => /^(key|keys|id)$/.test(h))), fc = low.indexOf('file'), cc = low.indexOf('comment');
  const cols = head.map((n, i) => [n.trim(), i]).filter(([n, i]) => n && ![k, fc, cc].includes(i));
  if (cols.some(([n]) => /[\\/]|\.\.|^__proto__$/.test(n))) throw new Error('unsafe language name');
  const fileOf = r => (r[fc] || '').trim();
  const cats = [...new Set(rows.map(fileOf))];
  if (cats.some(c => /\.\.|^[\\/]|^__proto__$/.test(c))) throw new Error('unsafe file name');
  const split = cats.some(Boolean), base = label.replace(/\.[^.]+$/, '');
  const files = cols.flatMap(([n]) => split ? cats.map(c => ({ path: `${n}/${c || base}.lang`, text: '', n, c })) : [{ path: n + '.lang', text: '', n, c: '' }]);
  const project = C.buildProject(files, split ? 'folders' : 'files', 0);
  let skipped = 0, count = 0;
  for (const r of rows) {
    const key = r[k]?.trim();
    if (!goodKey(key)) { skipped++; continue; }
    for (const [lang, i] of cols) if (r[i]) {
      const doc = project.langs[lang][split ? fileOf(r) || base : ''].doc, isNew = C.findKey(doc, key) < 0;
      C.setValue(doc, key, r[i]); if (isNew && r[cc]) C.setComment(doc, key, r[cc]); count++;
    }
  }
  for (const [lang, set] of Object.entries(project.langs)) for (const [cat, f] of Object.entries(set)) if (!f.doc.lines.length) delete set[cat];
  if (P && !await arrive({ project }, label)) return;
  load(project, { name: base });
  dirty = new Set(projectFiles().map(f => f.path)); buttons();
  say(`Imported ${count} values` + (skipped ? `, skipped ${skipped} rows` : '') + '. Save to create the .lang files.');
}
