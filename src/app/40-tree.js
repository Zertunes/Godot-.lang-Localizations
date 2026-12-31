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
  const groups = new Set(), shared = new Map(), parts = new Map(all.map(s => [s, keyParts(s.key)]));
  const path = (s, i) => [s.cat, s.section, ...parts.get(s).slice(0, i).map(p => p.name)].join('\u0000');
  for (const s of all) for (let i = 1; i < parts.get(s).length; i++) groups.add(path(s, i));
  for (const s of all) for (let i = 1; i <= parts.get(s).length; i++) shared.set(path(s, i), (shared.get(path(s, i)) || 0) + 1);
  for (const s of all) {
    let n = base.get(s.cat);
    if (s.section) n = child(n, 'section', s.section, { section: s.section });
    const p = parts.get(s);
    let depth = 0;   // how many parts became branches
    for (let i = 1; i <= p.length; i++) {
      if (i === p.length && !groups.has(path(s, i))) break;
      /* "." and "§" always make a branch; "_" and the like only when at least two keys share it. */
      if (i < p.length && !'.§'.includes(s.key[p[i - 1].end]) && shared.get(path(s, i)) < 2) break;
      n = child(n, 'prefix', p[i - 1].name, { prefix: p[i - 1].prefix, clean: p[i - 1].clean, level: i - 1, next: p[i] ? s.key.slice(0, p[i].start) : p[i - 1].prefix + (separators()[0] || '') });
      depth = i;
    }
    const at = Math.min(depth, p.length - 1), name = depth === p.length ? p[at].name : s.key.slice(p[at].start);
    const leaf = child(n, 'key', name, { key: s.key, string: s });
    for (let x = leaf; x; x = x.parent) x.items.push(s);
  }
  /* Smart groups: a second way in to keys that match a pattern. Files are not touched. */
  for (const g of P.config.groups) {
    if (!g.pattern) continue;
    const pattern = g.pattern.includes('*') ? '^' + g.pattern.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$' : g.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(pattern, 'i'), items = all.filter(s => re.test(s.key));
    const n = child(root, 'group', g.name, { cat: undefined, section: undefined });
    n.items = items;
    for (const s of items) child(n, 'key', s.cat + ' ' + s.key, { name: s.key, key: s.key, cat: s.cat, section: s.section, string: s }).items = [s];
  }
  return root;
}
const nodeColor = n => n.type === 'key' ? colorFor(n.key) : n.type === 'prefix' ? colorFor(n.prefix, n.clean) : n.type === 'root' ? null : colorFor(n.name);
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
    if (noteOf(n)) row.append(el('span', { className: 'hasnote', title: noteOf(n) }, icon('note')));
    counts(row, n);
    const out = [row];
    if (open && n.kids.size) {
      const kids = [...n.kids.values()].flatMap(draw);
      if (n.type === 'root') out.push(...kids); else out.push(el('div', { className: 'kids' + (onPath.has(n.id) ? ' on' : '') }, ...kids));
    }
    return out;
  };
  const out = draw(root);
  const files = P.extras.filter(x => !isShot(x.name)).length;
  if (files) out.push(el('div', { className: 'node file' + (view.assets ? ' sel' : ''), onclick: () => { view.assets = true; view.sel = null; render(); } },
    el('span', { className: 'twist' }), el('span', { className: 'name', textContent: 'Images & text files' }), el('span', { className: 'total', textContent: files })));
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
  if (n.type === 'group' || n.parent.type === 'group') return say('Smart groups only gather keys. Move them in their own category.');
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
  if (e.altKey) return;
  if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); jumpCategory(e.key === 'ArrowUp' ? -1 : 1); }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowUp' ? -1 : 1; ctrl ? moveNode(d) : treeStep(d); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); if (n.kids.size && !view.open.has(n.id) && n.type !== 'root') { view.open.add(n.id); renderTree(); } else if (n.kids.size) treeStep(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); if (view.open.has(n.id)) { view.open.delete(n.id); renderTree(); } else if (n.parent) selectNode(n.parent.id); }
  else if (e.key === 'Enter') { e.preventDefault(); $('grid').querySelector(view.sel ? '.row.sel textarea' : 'textarea')?.focus(); }
  else if (e.key === 'Delete') { e.preventDefault(); deleteNode(n); }
  else if (e.key === 'F2') { e.preventDefault(); renameNode(n); }
  else if (ctrl && 'xcv'.includes(e.key.toLowerCase())) { e.preventDefault(); ({ x: () => copyNode(n, true), c: () => copyNode(n), v: () => pasteInto(n) })[e.key.toLowerCase()](); }
};
/* Shift+Up / Shift+Down: previous or next category (or file). */
function jumpCategory(d) {
  if (!P) return;
  const rows = [...$('tree').querySelectorAll('[data-id]')], at = rows.findIndex(r => r.dataset.id === view.node);
  for (let i = at + d; i >= 0 && i < rows.length; i += d) if (rows[i].matches('.section,.file')) return selectNode(rows[i].dataset.id);
}
const noteOf = n => !n ? '' : n.type === 'file' ? P.config.notes[n.cat] || '' : n.type === 'section' ? filesOfCat(n.cat).map(([l, c]) => C.sectionComment(file(l, c).doc, n.name)).find(Boolean) || '' : '';
function setNote(n, text) {
  if (n.type === 'file') changeConfig('note on ' + n.name, c => { if (text.trim()) c.notes[n.cat] = text.trim(); else delete c.notes[n.cat]; });
  else { const l = P.langs[ref()][n.cat] ? ref() : filesOfCat(n.cat)[0][0]; change('note on ' + n.name, [[l, n.cat]], () => C.setSectionComment(file(l, n.cat).doc, n.name, text)); }
}
async function editNote(n) {
  if (!n || !['section', 'file'].includes(n.type)) return say('Notes go on categories and files.');
  const input = el('textarea', { value: noteOf(n), rows: 4, cols: 46, placeholder: 'What should translators know about this group?' });
  if (!await dialog('Note for ' + n.name, input, 'Save')) return;
  setNote(n, input.value); keepPlace(render);
}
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
  const key = el('input', { value: at.type === 'prefix' ? at.next : '', placeholder: 'ui.pause.buttons.continue' });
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
  if (!n || ['root', 'file', 'group'].includes(n.type)) return say('Only categories and keys can be renamed.');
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
    const pairs = n.items.map(s => [s.key, n.type === 'key' ? to : to + s.key.slice(keyParts(s.key)[n.level].end)]);
    if (!goodKey(to) || pairs.some(([a, b]) => a !== b && filesWith(n.cat, b).length)) return alert('Invalid name, or that key already exists.');
    const targets = filesOfCat(n.cat);
    group('rename ' + old, () => {
      change('rename ' + old, targets, () => targets.forEach(([l, c]) => pairs.forEach(([a, b]) => C.renameKey(file(l, c).doc, a, b))));
      moveMeta(pairs.map(([a, b]) => [n.cat, a, n.cat, b]));
    });
    pairs.forEach(([, b]) => edited.add(uid(n.cat, b)));
  }
  view.node = ''; view.sel = null; render();
}
async function deleteNode(n) {
  if (!n || ['root', 'file', 'group'].includes(n.type)) return say('Only categories and keys can be deleted.');
  if (!await dialog(`Delete "${n.key || n.prefix || n.name}" (${n.items.length} strings) from every language?`, el('p', { textContent: 'You can undo this.' }), 'Delete')) return;
  const targets = filesOfCat(n.cat), keys = n.items.map(s => s.key);
  change('delete ' + n.name, targets, () => targets.forEach(([l, c]) => { keys.forEach(k => C.removeKey(file(l, c).doc, k)); if (n.type === 'section') C.removeSectionHeader(file(l, c).doc, n.name); }));
  view.node = n.parent.id; view.sel = null; render();
}
function copyNode(n, cut) {
  if (!n || ['root', 'file', 'group'].includes(n.type) || !n.items.length) return say('Pick strings or a category to copy.');
  clip = { cat: n.cat, keys: n.items.map(s => s.key), cut: !!cut };
  say((cut ? 'Cut ' : 'Copied ') + clip.keys.length + ' string(s). Pick a place in the tree and paste.');
}
function transfer(keys, from, to, section, cut, label) {
  const langs = Object.keys(P.langs).filter(l => keys.some(k => get(l, from, k)));
  const data = new Map(langs.map(l => [l, keys.map(k => get(l, from, k)).map((e, i) => e && { key: keys[i], value: e.value, comment: e.comment }).filter(Boolean)]));
  const targets = [...filesOfCat(from), ...(from === to ? [] : langs.map(l => [l, to]))];
  const moved = [];
  group(label, () => { change(label, targets, () => {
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
    names.forEach((b, a) => { edited.add(uid(to, b)); if (cut) moved.push([from, a, to, b]); });
  }); moveMeta(moved); });
  view.sel = null; render();
}
function pasteInto(n) {
  if (!clip) return say('Nothing to paste.');
  if (!n || n.type === 'group' || (n.type === 'root' && n.cat === undefined)) return say('Pick a file or category to paste into.');
  transfer(clip.keys, clip.cat, n.cat, n.section || '', clip.cut, clip.cut ? 'move strings' : 'paste strings');
  if (clip.cut) clip = null;
}
async function moveToCategory(n) {
  const cat = catSelect(n.cat), section = el('select'); fillSections(section, n.cat, n.section);
  cat.onchange = () => fillSections(section, cat.value);
  if (!await dialog('Move to…', el('table', {}, cat.hidden ? null : field('File', cat), field('Category', section)), 'Move')) return;
  transfer(n.items.map(s => s.key), n.cat, cat.value, section.value, true, 'move ' + n.name);
}
async function colorNode(n) {
  const match = n.key || n.clean || n.name, color = el('input', { type: 'color', value: colorFor(match) || '#e06c75' }), off = el('input', { type: 'checkbox' });
  if (!await dialog('Color for ' + match, el('div', {}, color, ' ', el('label', {}, off, ' no color')), 'Apply')) return;
  changeConfig('color of ' + match, c => { c.colors = c.colors.filter(x => x.match !== match); if (!off.checked) c.colors.push({ match, color: color.value }); });
  if (settings.colors.some(c => c.match === match)) say('An app-wide color for "' + match + '" takes priority.');
  keepPlace(render);
}
function nodeMenu(n) {
  const editable = !!n && !['root', 'file', 'group'].includes(n.type);
  return [
    { icon: 'cut', label: 'Cut', key: 'Ctrl+X', run: () => copyNode(n, true), disabled: !editable },
    { icon: 'copy', label: 'Copy', key: 'Ctrl+C', run: () => copyNode(n), disabled: !editable },
    { icon: 'paste', label: 'Paste here', key: 'Ctrl+V', run: () => pasteInto(n), disabled: !clip }, '-',
    { icon: 'rename', label: 'Rename…', key: 'F2', run: () => renameNode(n), disabled: !editable },
    { icon: 'up', label: 'Move up', key: 'Ctrl+↑', run: () => moveNode(-1), disabled: !editable },
    { icon: 'down', label: 'Move down', key: 'Ctrl+↓', run: () => moveNode(1), disabled: !editable },
    { icon: 'move', label: 'Move to…', run: () => moveToCategory(n), disabled: !editable || n.type === 'section' }, '-',
    { icon: 'note', label: 'Category note…', run: () => editNote(n), disabled: !n || !['section', 'file'].includes(n.type) },
    { icon: 'palette', label: 'Color…', run: () => colorNode(n), disabled: !n || n.type === 'root' || n.type === 'group' },
    { icon: 'trash', label: 'Delete', key: 'Del', run: () => deleteNode(n), disabled: !editable }
  ];
}

