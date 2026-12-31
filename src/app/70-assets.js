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
function addAssets() {
  const input = el('input', { type: 'file', multiple: true });
  input.onchange = async () => {
    const some = Object.values(P.langs[tgt()])[0]?.path || Object.values(Object.values(P.langs)[0])[0].path;
    const base = P.mode === 'folders' ? [...some.split('/').slice(0, P.depth), tgt()].join('/') + '/' : some.replace(/[^/]*$/, '');
    for (const f of input.files) changeAsset(base + 'images/' + f.name, new Uint8Array(await f.arrayBuffer()));
    view.assets = true; keepPlace(render);
  };
  input.click();
}
function renderAssets() {
  urls.forEach(URL.revokeObjectURL); urls = [];
  const ref = $('refLang').value, tgt = $('tgtLang').value, pairs = new Map();
  for (const x of P.extras || []) {
    if (isShot(x.name)) continue;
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
  const head = el('div', { className: 'row head assets' }, el('div', { textContent: 'File' }), el('div', { textContent: P.mode === 'folders' && ref !== tgt ? ref : '' }), el('div', { textContent: tgt }));
  $('grid').classList.remove('one');
  const add = el('button', { className: 'addfile', onclick: addAssets }, icon('plus'), ' Add images or files to ' + tgt);
  $('grid').replaceChildren(head, add, ...[...folders].map(([dir, list]) => {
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

