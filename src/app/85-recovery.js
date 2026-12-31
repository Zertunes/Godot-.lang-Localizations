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
  const snap = dirty.size ? { when: Date.now(), mode: P.mode, depth: P.depth, zips: P.zips.map(({ name, root, top }) => ({ name, root, top })), prefix: P.prefix, extras: P.extras.map(x => ({ name: x.name, data: x.data })), dirty: [...dirty], name: P.name, config: P.config, hasProjectFile: P.hasProjectFile, dirPrefix: P.dirPrefix, dir: P.dir, files: allFiles().map(([l, c]) => ({ l, c, path: file(l, c).path, text: C.serialize(file(l, c).doc) })) } : null;
  db('readwrite', s => snap ? s.put(snap, 'recovery') : s.delete('recovery')).catch(() => say('Auto-recovery is not available in this browser. Save often.'));
}
function scheduleRecovery() { clearTimeout(timer); timer = setTimeout(writeRecovery, 600); }
async function recover() {
  const snap = await db('readonly', s => s.get('recovery')).catch(() => null);
  if (!snap || !await dialog('Recover unsaved work from ' + new Date(snap.when).toLocaleString() + '?', el('p', { textContent: snap.dirty.join(', ') }), 'Recover')) return;
  const langs = Object.create(null);
  for (const f of snap.files) (langs[f.l] ||= Object.create(null))[f.c] = { path: f.path, doc: C.parseLang(f.text) };
  load({ mode: snap.mode, depth: snap.depth, langs }, { name: snap.name, config: snap.config, hasProjectFile: !!snap.hasProjectFile, dir: snap.dir, dirPrefix: snap.dirPrefix || '', zips: snap.zips || [], prefix: snap.prefix || '', extras: snap.extras || [] });
  dirty = new Set(snap.dirty); buttons(); say('Recovered. Save will download the files.');
}

