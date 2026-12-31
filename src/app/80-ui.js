/* ---------- dialogs ---------- */
function dialog(title, body, ok = 'OK', wide = false) {
  const d = $('dlg');
  d.className = wide ? 'wide' : '';
  d.replaceChildren(el('form', { method: 'dialog' }, el('h3', { textContent: title }), body,
    el('div', { className: 'actions' }, ok ? el('button', { value: 'ok', className: 'primary', textContent: ok }) : null,
      el('button', { value: '', textContent: ok ? 'Cancel' : 'Close', formNoValidate: true }))));
  d.returnValue = '';
  /* In Settings and in Find and replace, Enter only applies the field; it never closes or replaces. */
  d.onkeydown = e => {
    const t = e.target;
    if (e.key !== 'Enter' || e.isComposing || (ok && ok !== 'Replace all') || t.tagName !== 'INPUT' || t.type === 'file') return;
    e.preventDefault(); t.blur(); if (t.isConnected) t.focus();
  };
  if (!d.open) d.showModal();
  d.querySelector('input,textarea,select:not([hidden])')?.focus();
  return new Promise(res => d.onclose = () => res(d.returnValue === 'ok'));
}
function newLanguage(name, locale) {
  const from = P.langs[ref()], targets = Object.keys(from).map(c => [name, c]);
  P.langs[name] = Object.create(null);
  change('add language ' + name, targets, () => {
    for (const [, c] of targets) {
      const doc = ensureFile(name, c).doc, src = file(ref(), c).doc;
      doc.eol = src.eol;
      for (const section of C.sections(src)) { C.addSection(doc, section); C.setSectionComment(doc, section, C.sectionComment(src, section)); }
      if (get(ref(), c, 'locale')) {
        for (const [k, v] of [['language', name], ['locale', locale], ['translator', '']]) C.setValue(doc, k, v);
        C.moveToSection(doc, ['language', 'locale', 'translator'], C.index(src).get('locale').section);
      }
      if (!doc.lines.length) doc.lines.push({ raw: '# ' + name }, { raw: '' });
    }
  });
}
async function addLanguage() {
  if (!P) return;
  const input = el('input', { placeholder: 'Spanish' }), locale = el('input', { placeholder: 'es' });
  if (!await dialog('New language', el('table', {}, field('Name', input), field('Locale code', locale)), 'Add')) return;
  const name = input.value.trim();
  if (!name || /[\\/:*?"<>|]|\.\.|^__proto__$/.test(name) || P.langs[name]) return alert('Choose a new, valid name.');
  newLanguage(name, locale.value.trim() || name.slice(0, 2).toLowerCase());
  fillLanguages([ref(), name]); keepPlace(render);
}
/* A second .lang file (items.lang, text.lang...) in every language folder. */
async function addFile() {
  if (!P) return;
  if (P.mode !== 'folders') return alert('This project has one file per language. Use "File > Convert to language folders" first.');
  const input = el('input', { placeholder: 'items' });
  if (!await dialog('New .lang file in every language', input, 'Add')) return;
  const name = input.value.trim().replace(/\.lang$/i, '');
  if (!name || /[\\/:*?"<>|]|\.\./.test(name) || catNames().includes(name)) return alert('Choose a new, valid name.');
  const targets = Object.keys(P.langs).map(l => [l, name]);
  change('add file ' + name + '.lang', targets, () => {
    for (const [l] of targets) {
      const sample = Object.values(P.langs[l])[0].path;
      P.langs[l][name] = { path: sample.replace(/[^/]*$/, name + '.lang'), doc: C.parseLang('# ' + name + '\n') };
      P.langs[l][name].doc.lines.push({ raw: '' });
    }
  });
  keepPlace(render);
}
/* English.lang, French.lang  ->  English/strings.lang, French/strings.lang */
async function convertToFolders() {
  if (!P) return;
  if (P.mode !== 'files') return alert('This project already uses language folders.');
  const input = el('input', { value: 'strings' });
  if (!await dialog('Convert to one folder per language', el('div', {}, el('p', { textContent: 'Each language gets its own folder, so it can hold several .lang files and images. Your current files stay on disk; delete them once you have checked the new ones.' }), el('table', {}, field('File name', input))), 'Convert')) return;
  const name = input.value.trim().replace(/\.lang$/i, '');
  if (!name || /[\\/:*?"<>|]|\.\./.test(name)) return alert('Choose a valid file name.');
  const sample = Object.values(P.langs[ref()])[0].path, base = sample.replace(/[^/]*$/, '');
  dirty.clear();
  for (const l of Object.keys(P.langs)) {
    const doc = P.langs[l][''].doc, path = `${base}${l}/${name}.lang`;
    P.langs[l] = Object.assign(Object.create(null), { [name]: { path, doc } });
    dirty.add(path);
  }
  P.mode = 'folders'; P.depth = base.split('/').length - 1; handles = new Map(); undoStack = []; redoStack = [];
  P.config.status = {}; view = freshView(); touched(); render(); say('Converted. Save to create the folders.');
}

/* ---------- find and replace ---------- */
async function findReplace() {
  if (!P) return;
  const find = el('input', { value: $('search').value }), repl = el('input'), exact = el('input', { type: 'checkbox' }), only = el('input', { type: 'checkbox' }), out = el('div', { className: 'matches' });
  const lang = tgt();
  const matches = () => {
    if (!find.value) return [];
    const re = new RegExp(find.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), exact.checked ? 'g' : 'gi');
    const scope = only.checked ? visible() : strings();
    return scope.filter(s => !isHeader(s.key)).map(s => { const v = get(lang, s.cat, s.key)?.value || ''; return { s, v, next: v.replace(re, () => repl.value) }; }).filter(m => m.next !== m.v);
  };
  const show = () => { const m = matches(); out.replaceChildren(el('b', { textContent: `${m.length} string(s) would change` }), ...m.slice(0, 6).map(x => el('p', {}, el('div', { className: 'key', textContent: x.s.key }), el('del', { textContent: x.v }), el('br'), el('ins', { textContent: x.next })))); };
  find.oninput = repl.oninput = exact.onchange = only.onchange = show; show();
  if (!await dialog('Find and replace in ' + lang, el('div', {}, el('table', {}, field('Find', find), field('Replace with', repl)), el('label', {}, exact, ' Match case'), '  ', el('label', {}, only, ' Only the strings shown now'), out), 'Replace all')) return;
  const list = matches();
  change(`replace "${find.value}" (${list.length})`, [...new Set(list.map(m => m.s.cat))].map(c => [lang, c]), () => list.forEach(m => { put(lang, m.s.cat, m.s.key, m.next); edited.add(m.s.id); }));
  keepPlace(render); say(`Replaced in ${list.length} string(s).`);
}
function showHistory() {
  if (!P) return;
  const item = (step, run, cls) => el('button', { type: 'button', className: 'step ' + cls, textContent: step.label, onclick: () => { run(); showHistory(); } });
  const list = [...redoStack.map((s, i) => item(s, () => { while (redoStack.length > i) redo(); }, 'undone')),
    ...undoStack.map((s, i) => item(s, () => { while (undoStack.length > i + 1) undo(); }, '')).reverse()];
  dialog('Edit history', el('div', { className: 'history' }, ...(list.length ? list : [el('p', { className: 'note', textContent: 'No changes yet.' })])), null);
}

/* ---------- settings window ---------- */
const SHORTCUTS = [['Tab', 'Focus on the current string'], ['Enter', 'Next string'], ['Shift+Enter', 'Insert \\n'], ['Ctrl+Enter', 'Mark reviewed and go next'], ['Ctrl+E', 'Insert a placeholder'],
  ['↑ ↓ ← →', 'Move around the tree'], ['Shift+↑ / ↓', 'Previous / next category'], ['Ctrl+↑ / ↓', 'Reorder in the tree'], ['Alt+Shift+↓ / ↑', 'Expand / collapse the whole tree'],
  ['Ctrl+X, C, V', 'Cut, copy, paste in the tree'], ['F2 / Del', 'Rename / delete in the tree'], ['Ctrl+S', 'Save'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'],
  ['Ctrl+F', 'Search'], ['Ctrl+Shift+F', 'Find and replace'], ['Ctrl+V', 'Attach a copied screenshot to the selected string'], ['Ctrl+H', 'Edit history'], ['Ctrl+O', 'Open a .lang file'], ['Ctrl+R', 'Reload from disk']];
/* Rows of inputs that save as soon as you leave a field. */
function listEditor(items, cols, commit) {
  const many = cols.length > 3, body = el(many ? 'div' : 'table'), rows = [];
  const read = () => commit(rows.map(r => Object.assign({ ...r.item }, Object.fromEntries(cols.map((c, i) => [c.id, r.inputs[i].value.trim()])))).filter(x => x[cols[0].id]));
  const add = item => {
    const inputs = cols.map(c => el('input', { type: c.type || 'text', value: item[c.id] || (c.type === 'color' ? '#e06c75' : ''), placeholder: c.label, 'aria-label': c.label, onchange: read }));
    const entry = { item, inputs };
    const remove = el('button', { type: 'button', textContent: many ? 'Remove' : '✕', title: 'Remove', onclick: () => { tr.remove(); rows.splice(rows.indexOf(entry), 1); read(); } });
    const tr = many ? el('div', { className: 'entry' }, ...inputs.map((i, n) => el('label', {}, el('span', { textContent: cols[n].label }), i)), remove)
      : el('tr', {}, ...inputs.map(i => el('td', {}, i)), el('td', {}, remove));
    rows.push(entry); body.append(tr);
  };
  items.forEach(add);
  return el('div', {}, body, el('button', { type: 'button', onclick: () => add({}) }, icon('plus'), ' Add'));
}
const pickOne = (value, options, onpick) => { const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = value; s.onchange = () => onpick(s.value); return s; };
const hint = t => el('p', { className: 'note', textContent: t });
const colorCols = [{ id: 'match', label: 'Category, file or key prefix (ui, Dialogue, todor)' }, { id: 'color', label: 'Color', type: 'color' }];
const glossaryCols = () => [{ id: 'term', label: 'Term' }, ...(P ? Object.keys(P.langs).filter(l => l !== ref()) : []).map(l => ({ id: l, label: l })), { id: 'note', label: 'Note' }];
const appSet = (k, v) => { settings[k] = v; saveSettings(); };
const projectSet = (k, label) => v => changeConfig(label, c => { c[k] = v; });
const toggle = (k, label) => el('label', { className: 'toggle' }, el('input', { type: 'checkbox', checked: settings[k], onchange: e => appSet(k, e.target.checked) }), ' ' + label);
const fontList = () => el('datalist', { id: 'fontList' }, ...['Segoe UI', 'Arial', 'Calibri', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Consolas', 'Comic Sans MS', 'Atkinson Hyperlegible', 'OpenDyslexic', 'Noto Sans'].filter(hasFont).map(v => el('option', { value: v })));
function hasFont(name) {
  const c = document.createElement('canvas').getContext('2d');
  return ['monospace', 'serif'].some(base => {
    const width = font => { c.font = '72px ' + font; return c.measureText('mmmwwwlliWQ0O@ Привет').width; };
    return width(JSON.stringify(name) + ',' + base) !== width(base);
  });
}
function treePage() {
  const current = separators();
  const boxes = [['.', 'dot'], ['_', 'underscore'], ['-', 'dash'], ['/', 'slash'], [':', 'colon'], ['§', 'section sign']].map(([ch, name]) => {
    const box = el('input', { type: 'checkbox', checked: current.includes(ch), value: ch });
    box.onchange = () => { projectSet('separators', 'change tree separators')(boxes.map(b => b.box).filter(b => b.checked).map(b => b.value).join('') + other.value.trim()); };
    return { box, label: el('label', { className: 'toggle' }, box, el('kbd', { textContent: ch }), ' ' + name) };
  });
  const other = el('input', { value: [...current].filter(c => !'._-/:§'.includes(c)).join(''), placeholder: 'e.g. |#', size: 8 });
  other.onchange = () => boxes[0].box.onchange();
  return [hint('Keys are split into tree levels at these characters. "§ui§options_menu" with § becomes ui → options_menu.'),
    el('div', { className: 'checks' }, ...boxes.map(b => b.label)), el('table', {}, field('Other characters', other)),
    el('button', { type: 'button', textContent: 'Back to automatic', onclick: () => { projectSet('separators', 'automatic tree separators')(null); openSettings('Tree'); } }),
    el('h4', { textContent: 'Smart groups' }),
    hint('Gather keys from anywhere without renaming them or touching your files. * stands for anything: *_volume, ui*, *button*.'),
    listEditor(P.config.groups, [{ id: 'name', label: 'Group name' }, { id: 'pattern', label: 'Keys like' }], projectSet('groups', 'edit smart groups'))];
}
const PAGES = [
  ['App', 'General', 'settings', () => [el('table', {}, field('CSV separator', pickOne(settings.csv, [['auto', 'Automatic (follows your system)'], [';', 'Semicolon ;'], [',', 'Comma ,']], v => appSet('csv', v)))),
    hint('Excel in Portuguese expects semicolons. Automatic already handles that.'),
    toggle('autoProjectFile', 'Create a project file (lang-project.json) when saving into a folder'),
    hint('It keeps colors, glossary, notes, review marks and tree settings beside your .lang files.'),
    toggle('shrinkShots', 'Make context screenshots small (resized and saved as WebP)'), el('button', { type: 'button', textContent: 'Reset app settings', onclick: () => { settings = defaults(); saveSettings(); openSettings('General'); } })]],
  ['App', 'Appearance', 'palette', () => [el('table', {}, field('Theme', pickOne(settings.theme, [['dark', 'Dark'], ['light', 'Light']], v => appSet('theme', v))),
    field('Text size', pickOne(settings.size, [[13, 'Small'], [15, 'Normal'], [17, 'Large'], [19, 'Extra large']], v => appSet('size', +v))),
    field('Typing font', el('input', { value: settings.typeFont, placeholder: 'Default', list: 'fontList', onchange: e => appSet('typeFont', e.target.value.trim()) }))),
    fontList(), hint('The font of the text boxes and reference text. Any font installed on this computer.'),
    toggle('projectFontInBoxes', 'Show the project font in the text boxes too')]],
  ['App', 'Shortcuts', 'keyboard', () => [el('table', {}, ...SHORTCUTS.map(([k, t]) => el('tr', {}, el('td', {}, el('kbd', { textContent: k })), el('td', { textContent: t }))))]],
  ['Every project', 'Colors', 'palette', () => [hint('These win over project colors with the same name.'), listEditor(settings.colors, colorCols, v => appSet('colors', v))]],
  ['Every project', 'Glossary', 'book', () => [hint('These win over project terms with the same name.'), listEditor(settings.glossary, glossaryCols(), v => appSet('glossary', v))]],
  ['This project', 'Colors (project)', 'palette', () => [listEditor(P.config.colors, colorCols, projectSet('colors', 'edit colors'))], true],
  ['This project', 'Glossary (project)', 'book', () => [hint('Names that must stay consistent: mobs, places, items.'), listEditor(P.config.glossary, glossaryCols(), projectSet('glossary', 'edit glossary'))], true],
  ['This project', 'Placeholders', 'braces', () => [hint('Write {player} in a string; in Godot: tr("key").format({"player": name}). Example values are used for previews.'),
    listEditor(P.config.placeholders, [{ id: 'name', label: 'name' }, { id: 'example', label: 'Example value' }], projectSet('placeholders', 'edit placeholders'))], true],
  ['This project', 'Font', 'font', () => {
    const file = el('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2' });
    file.onchange = () => { const f = file.files[0]; if (!f) return; if (f.size > 4e6) return alert('Pick a font under 4 MB.'); const r = new FileReader(); r.onload = () => { projectSet('font', 'set project font')({ name: f.name, data: r.result }); openSettings('Font'); }; r.readAsDataURL(f); };
    const name = el('input', { value: P.config.font && !P.config.font.data ? P.config.font.name : '', placeholder: 'e.g. Comic Sans MS', list: 'fontList' });
    const using = el('span'), sample = el('p', { className: 'sample', textContent: 'The quick brown fox · Olá, coração · Привет · 123' });
    const remove = el('button', { type: 'button', textContent: 'Remove', onclick: () => { projectSet('font', 'remove project font')(null); openSettings('Font'); } });
    /* Updated in place while you type, so a click on another button is never lost. */
    const show = (font, installed) => {
      const missing = installed && !hasFont(font);
      using.textContent = font ? 'Using ' + font + (missing ? ' (not found on this computer)' : '') + '  ' : 'No project font yet.';
      sample.style.fontFamily = installed && font ? JSON.stringify(font) + ', system-ui' : '';
      remove.hidden = !font;
    };
    name.oninput = () => show(name.value.trim(), true);
    name.onchange = () => { const v = name.value.trim(); projectSet('font', 'set project font')(v ? { name: v } : null); show(v, true); };
    show(P.config.font?.name || '', P.config.font && !P.config.font.data);
    return [hint('Used for the preview, so you can check how your game font looks. To type with it too, turn on the option in Appearance.'), el('table', {}, field('Font file', file), field('or installed font', name)),
      fontList(), el('p', {}, using, remove), sample];
  }, true],
  ['This project', 'Tree', 'folders', () => treePage(), true],
  ['This project', 'File header', 'file', () => {
    const lang = tgt(), cat = Object.keys(P.langs[lang])[0] ?? catNames()[0];
    const inputs = headerFields().map(k => [k, el('input', { value: get(lang, cat, k)?.value || '' })]);
    for (const [k, i] of inputs) i.onchange = () => change('header ' + k + ' of ' + lang, [[lang, cat]], () => {
      const doc = ensureFile(lang, cat).doc;
      if (C.findKey(doc, k) >= 0) C.setValue(doc, k, i.value);
      else doc.lines.unshift({ key: k, pre: k + '=', value: i.value });
    });
    const names = el('input', { value: headerFields().join(', ') });
    names.onchange = () => { projectSet('headerKeys', 'change header fields')(names.value.split(',').map(x => x.trim()).filter(goodKey)); openSettings('File header'); };
    return [hint('Header of ' + lang + (cat ? ' / ' + cat : '') + '. Change the language in the toolbar to edit another.'), el('table', {}, ...inputs.map(([k, i]) => field(k, i))), el('table', {}, field('Fields', names))];
  }, true]
];
function openSettings(page = 'General') {
  const pages = PAGES.filter(p => !p[4] || P), current = pages.find(p => p[1] === page) || pages[0];
  let group = '';
  const nav = el('nav', {}, ...pages.flatMap(p => {
    const head = p[0] !== group ? el('div', { className: 'title', textContent: group = p[0] }) : null;
    return [head, el('button', { type: 'button', className: p === current ? 'on' : '', onclick: () => openSettings(p[1]) }, icon(p[2]), ' ' + p[1].replace(' (project)', ''))];
  }));
  const done = dialog('Settings', el('div', { className: 'prefs' }, nav, el('section', {}, el('h4', { textContent: current[1] }), ...current[3]().filter(Boolean))), null, true);
  done.then(() => { if (P) keepPlace(render); });
}

/* ---------- menus (with submenus) and toolbar ---------- */
let openMenus = [];
function closePopup(depth = 0) {
  openMenus.splice(depth).forEach(m => m.remove());
  if (!openMenus.length) document.querySelectorAll('#menubar .open').forEach(b => b.classList.remove('open'));
}
function popup(x, y, items, depth = 0, leftEdge = null) {
  closePopup(depth);
  const menu = el('div', { className: 'popup', role: 'menu' }, ...items.map(i => {
    if (i === '-') return el('hr');
    if (i.title) return el('div', { className: 'title', textContent: i.title });
    const b = el('button', { type: 'button', role: 'menuitem', disabled: !!i.disabled }, i.icon ? icon(i.icon) : el('i'), el('span', { textContent: i.label }),
      i.sub ? el('kbd', { textContent: '▸' }) : i.key ? el('kbd', { textContent: i.key }) : null);
    const openSub = () => { const r = b.getBoundingClientRect(); popup(r.right + 2, r.top - 6, i.sub(), depth + 1, r.left); };
    b.onclick = () => { if (i.sub) return openSub(); closePopup(); i.run(); };
    b.onmouseenter = () => { if (i.sub && !i.disabled) openSub(); else closePopup(depth + 1); };
    return b;
  }));
  document.body.append(menu); openMenus.push(menu);
  if (x + menu.offsetWidth > innerWidth - 4 && leftEdge !== null) x = leftEdge - menu.offsetWidth - 2;
  menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4)) + 'px';
}
const below = (button, items) => { const r = button.getBoundingClientRect(); popup(r.left, r.bottom + 4, items); };
const needP = item => ({ ...item, disabled: item.disabled || !P });
const MENUS = {
  File: () => [{ icon: 'recent', label: 'Open recent', sub: recentItems }, { icon: 'import', label: 'Import', sub: importItems }, needP({ icon: 'export', label: 'Export', sub: exportItems }), '-',
    needP({ icon: 'save', label: 'Save', key: 'Ctrl+S', run: save }), needP({ icon: 'reload', label: 'Reload from disk', key: 'Ctrl+R', run: reload }), '-',
    needP({ icon: 'folders', label: 'Convert to language folders…', run: convertToFolders }), needP({ icon: 'close', label: 'Close project', run: closeProject })],
  Edit: () => [{ icon: 'undo', label: 'Undo', key: 'Ctrl+Z', run: undo, disabled: !undoStack.length }, { icon: 'redo', label: 'Redo', key: 'Ctrl+Y', run: redo, disabled: !redoStack.length },
    needP({ icon: 'recent', label: 'History…', key: 'Ctrl+H', run: showHistory }), '-', ...nodeMenu(P ? nodes.get(view.node) : null).slice(0, 4), '-',
    needP({ icon: 'search', label: 'Find and replace…', key: 'Ctrl+Shift+F', run: findReplace }),
    needP({ icon: 'plus', label: 'New', sub: () => [{ icon: 'addString', label: 'String…', run: addString }, { icon: 'addCategory', label: 'Category…', run: addCategory }, { icon: 'file', label: '.lang file…', run: addFile }, { icon: 'addLang', label: 'Language…', run: addLanguage }] })],
  View: () => [needP({ icon: 'focus', label: 'Focus mode', key: 'Tab', run: () => focusList ? closeFocus() : openFocus() }), '-',
    needP({ icon: 'expand', label: 'Expand all', key: 'Alt+Shift+↓', run: () => expandAll(true) }), needP({ icon: 'collapse', label: 'Collapse all', key: 'Alt+Shift+↑', run: () => expandAll(false) }), '-',
    needP({ icon: 'image', label: 'Images & files', run: () => { focusList = null; view.assets = true; view.sel = null; render(); } })]
};
for (const [name, items] of Object.entries(MENUS)) {
  const b = el('button', { type: 'button', textContent: name });
  const show = () => { below(b, items()); b.classList.add('open'); };
  b.onclick = () => b.classList.contains('open') ? closePopup() : show();
  b.onmouseenter = () => { if (document.querySelector('#menubar .open') && !b.classList.contains('open')) { closePopup(); show(); } };
  $('menus').append(b);
}
$('menus').append(el('button', { type: 'button', textContent: 'Settings', onclick: () => { closePopup(); openSettings(); } }));
document.addEventListener('pointerdown', e => { if (openMenus.length && !openMenus.some(m => m.contains(e.target)) && !e.target.closest('#menubar')) closePopup(); });

/* Toolbar: icon over a short label. */
function tool(id, name, label, tip, run, needs = 'project') {
  return el('button', { type: 'button', id, className: 'tool', title: tip, 'aria-label': tip, 'data-needs': needs, onclick: run }, icon(name), el('span', { textContent: label }));
}
$('gFile').append(tool('import', 'import', 'Import', 'Import…', e => below(e.currentTarget, importItems()), ''),
  tool('save', 'save', 'Save', 'Save (Ctrl+S)', save), tool('export', 'export', 'Export', 'Export…', e => below(e.currentTarget, exportItems())));
$('import').removeAttribute('data-needs');
$('gHistory').append(tool('undo', 'undo', 'Undo', 'Undo (Ctrl+Z)', undo, 'undo'), tool('redo', 'redo', 'Redo', 'Redo (Ctrl+Y or Ctrl+Shift+Z)', redo, 'redo'));
$('swapSlot').append(el('button', { type: 'button', id: 'swap', title: 'Swap the two languages', 'aria-label': 'Swap the two languages', onclick: () => { if (!P) return; const [a, b] = [ref(), tgt()]; $('refLang').value = b; $('tgtLang').value = a; keepPlace(render); } }, icon('swap')));
$('gAdd').append(tool('add', 'addString', 'String', 'New string', addString), tool('addCat', 'addCategory', 'Category', 'New category', addCategory), tool('addLang', 'addLang', 'Language', 'New language', addLanguage));
$('gTools').append(tool('focusBtn', 'focus', 'Focus', 'Focus on one string (Tab)', () => focusList ? closeFocus() : openFocus()),
  tool('slotBtn', 'braces', 'Insert', 'Insert a placeholder (Ctrl+E)', e => below(e.currentTarget, placeholderItems())),
  tool('replaceBtn', 'search', 'Replace', 'Find and replace (Ctrl+Shift+F)', findReplace));
$('treeBar').append(...[['treeSettings', 'settings', 'How keys are grouped', () => P && openSettings('Tree')], ['up', 'up', 'Move up (Ctrl+↑)', () => moveNode(-1)], ['down', 'down', 'Move down (Ctrl+↓)', () => moveNode(1)],
  ['expand', 'expand', 'Expand all (Alt+Shift+↓)', () => expandAll(true)], ['collapse', 'collapse', 'Collapse all (Alt+Shift+↑)', () => expandAll(false)]]
  .map(([id, name, tip, run]) => el('button', { type: 'button', id, className: 'mini', title: tip, 'aria-label': tip, onclick: run }, icon(name))));

