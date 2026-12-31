/* ---------- context screenshots: a picture of where a string appears ---------- */
/* Folder projects keep them in lang-context/ beside the .lang files; other projects keep them in the browser. */
const SHOTS = 'lang-context/', OURS = /lang-context\/shot-[a-z0-9]+\.(webp|png|jpe?g|gif)$/;
const isShot = name => ('/' + name).includes('/' + SHOTS);
const shotKey = (cat, key) => JSON.stringify([cat, key]);
const shotsOf = s => P.config.shots[shotKey(s.cat, s.key)] || [];
const shotFile = ref => (P.extras || []).find(x => x.name === ref || x.name.endsWith('/' + ref));
const usedShots = () => new Set(Object.values(P.config.shots).flat());
let dropped = new Set(), shotUrls = new Map();

/* Screenshots are only for reading, so they can be small: at most 1280 px wide or tall, as WebP. */
async function shrink(blob) {
  if (!settings.shrinkShots) return blob;
  try {
    const image = await createImageBitmap(blob), k = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = el('canvas', { width: Math.round(image.width * k), height: Math.round(image.height * k) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const small = await new Promise(res => canvas.toBlob(res, 'image/webp', 0.75));
    return small && small.size < blob.size ? small : blob;
  } catch { return blob; }
}
async function addShots(s, blobs) {
  const project = P, made = [];
  for (const blob of blobs) {
    const small = await shrink(blob), type = (small.type.split('/')[1] || 'png').replace(/[^a-z]/g, '');
    made.push({ ref: SHOTS + 'shot-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + type, data: new Uint8Array(await small.arrayBuffer()), before: blob.size });
  }
  if (P !== project || !made.length) return;
  const prefix = P.dir ? P.dirPrefix : '';
  if (P.dir && !asset(prefix + SHOTS + '.gdignore')) { setAsset(prefix + SHOTS + '.gdignore', new TextEncoder().encode('')); }   // keeps Godot from importing them
  group('add screenshot to ' + s.key, () => {
    for (const m of made) changeAsset(prefix + m.ref, m.data);
    changeConfig('add screenshot', c => { c.shots[shotKey(s.cat, s.key)] = [...shotsOf(s), ...made.map(m => m.ref)]; });
  });
  const kb = n => Math.max(1, Math.round(n / 1024)) + ' KB';
  keepPlace(render);
  say(`Screenshot added: ${kb(made.reduce((n, m) => n + m.before, 0))} → ${kb(made.reduce((n, m) => n + m.data.length, 0))}.`);
}
function removeShot(s, ref) {
  dropped.add(ref);
  changeConfig('remove screenshot from ' + s.key, c => {
    const key = shotKey(s.cat, s.key);
    c.shots[key] = c.shots[key].filter(x => x !== ref);
    if (!c.shots[key].length) delete c.shots[key];
  });
  keepPlace(render);
}
function zoom(src) {
  const box = el('div', { id: 'zoom', tabIndex: 0, onclick: () => box.remove() }, el('img', { src, alt: 'Screenshot' }));
  box.onkeydown = e => { e.preventDefault(); e.stopPropagation(); box.remove(); };
  document.body.append(box); box.focus();
}
function shotUrl(x) {
  if (!shotUrls.has(x.data)) shotUrls.set(x.data, URL.createObjectURL(new Blob([x.data], { type: 'image/' + x.name.split('.').pop() })));
  return shotUrls.get(x.data);
}
function shotsBlock(s) {
  const input = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  input.onchange = () => addShots(s, [...input.files]);
  return el('div', { className: 'shots' }, ...shotsOf(s).map(ref => {
    const x = shotFile(ref);
    const remove = el('button', { type: 'button', title: 'Remove screenshot', 'aria-label': 'Remove screenshot', onclick: () => removeShot(s, ref) }, '✕');
    return el('div', { className: 'shot' }, x ? el('img', { src: shotUrl(x), alt: 'Screenshot of ' + s.key, onclick: () => zoom(shotUrl(x)) }) : el('span', { className: 'note', textContent: 'Missing file ' + ref }), remove);
  }), el('button', { type: 'button', title: 'Choose an image, or copy a screenshot and press Ctrl+V', onclick: () => input.click() }, icon('image'), ' Add screenshot'),
  el('span', { className: 'note', textContent: 'or Ctrl+V' }), input);
}
document.addEventListener('paste', e => {
  if (!P || !view.sel || view.assets || $('dlg').open) return;
  const images = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
  /* A copied spreadsheet cell or web text also carries a picture: the text wins inside a text box. */
  if (!images.length || (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.clipboardData.getData('text/plain'))) return;
  e.preventDefault(); addShots(view.sel, images);
});
/* Before saving: a removed screenshot also leaves the disk. Only ones removed here are ever deleted. */
async function tidyShots() {
  const used = usedShots();
  for (const x of [...P.extras]) {
    if (!OURS.test(x.name)) continue;
    const ref = x.name.slice(x.name.indexOf(SHOTS));
    if (used.has(ref)) { if (x.gone) { x.gone = false; dirty.add(x.name); } continue; }
    dirty.delete(x.name);
    if (dropped.has(ref) && x.handle && P.dir) {
      try {
        const folder = x.name.slice(P.dirPrefix.length).split('/');
        let dir = P.dir;
        for (const p of folder.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
        await dir.removeEntry(folder[folder.length - 1]);
        x.handle = null; x.gone = true;
      } catch {}
    }
  }
}
/* Projects with no folder: the pictures live in this browser. */
function keepShots() {
  if (!P || P.dir) return;
  const used = usedShots(), list = P.extras.filter(x => isShot(x.name) && used.has(x.name)).map(x => ({ name: x.name, data: x.data }));
  for (const x of list) dirty.delete(x.name);
  db('readwrite', s => list.length ? s.put(list, 'shots.' + P.name) : s.delete('shots.' + P.name)).catch(() => say('The browser could not keep the screenshots. Export as zip to save them.'));
}
async function restoreShots() {
  const project = P;
  if (P.dir || !usedShots().size) return;
  const list = await db('readonly', s => s.get('shots.' + project.name)).catch(() => null);
  if (P !== project || !list) return;
  for (const x of list) if (!shotFile(x.name)) P.extras.push(x);
  keepPlace(render);
}
