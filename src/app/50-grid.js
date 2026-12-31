/* ---------- table and side panel ---------- */
function applyFont() {
  const font = P?.config.font;
  $('projectFont').textContent = font?.data ? `@font-face{font-family:"ProjectFont";src:url(${font.data})}` : '';
  const project = font ? (font.data ? '"ProjectFont"' : JSON.stringify(font.name)) + ', system-ui' : 'inherit';
  const typing = settings.typeFont ? JSON.stringify(settings.typeFont) + ', system-ui' : 'inherit';
  document.documentElement.style.setProperty('--pfont', project);
  document.documentElement.style.setProperty('--tfont', font && settings.projectFontInBoxes ? project : typing);
}
/* "Preview:" in the normal font, the string below it in the project font. */
function previewBlock(value) {
  const shown = el('div', { className: 'shown' }), box = el('div', { className: 'preview' }, el('span', { className: 'what', textContent: 'Preview:' }), shown);
  box.update = v => { box.hidden = !v || !(slots(v).length || P.config.font); shown.textContent = fillSample(v); };
  box.update(value);
  return box;
}
const editorFor = id => [...document.querySelectorAll('textarea[data-id]')].find(t => t.dataset.id === id && t.offsetParent);
/* Re-render without losing the spot you were looking at. */
function keepPlace(fn) {
  const grid = $('grid'), top = grid.getBoundingClientRect().top;
  const first = [...grid.querySelectorAll('.row[data-id]')].find(r => r.getBoundingClientRect().bottom > top + 50);
  const id = first?.dataset.id, offset = first ? first.getBoundingClientRect().top - top : 0, scroll = grid.scrollTop;
  fn();
  const again = [...grid.querySelectorAll('.row[data-id]')].find(r => r.dataset.id === id);
  grid.scrollTop = scroll;
  if (again) grid.scrollTop += again.getBoundingClientRect().top - grid.getBoundingClientRect().top - offset;
}
function render() {
  const start = !P;
  $('toolbar').hidden = start;
  document.querySelector('main').className = start ? 'start' : focusList ? 'focusing' : '';
  $('focus').hidden = !focusList || start;
  if (start) { $('grid').replaceChildren(startScreen()); return renderTree(); }
  renderTree();
  if (focusList) return renderFocus();
  view.assets ? renderAssets() : renderGrid(); renderSide();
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
    if (f === 'reviewed') return isReviewed(s);
    if (f === 'unreviewed') return !isHeader(s.key) && !isReviewed(s) && !isMissing(s);
    if (f) { const p = problems(s); return f === 'missing' ? p.includes('missing') : p.length > 0; }
    return true;
  });
}
function tags(box, s) { box.replaceChildren(...problems(s).map(p => el('span', { className: 'tag ' + (p === 'missing' ? p : ''), textContent: p }))); }

/* ---------- placeholders: {name}, the form Godot's String.format reads ---------- */
const slots = text => [...new Set((text || '').match(/\{[A-Za-z_]\w*\}/g) || [])];
const fillSample = text => text.replace(/\{([A-Za-z_]\w*)\}/g, (m, n) => P.config.placeholders.find(p => p.name === n)?.example || m).replace(/\\n/g, '\n');
function insertText(text) {
  const box = lastEditor;
  if (!box?.isConnected) return say('Click in a translation box first.');
  box.focus(); box.setRangeText(text, box.selectionStart, box.selectionEnd, 'end'); box.oninput();
}
/* Chips for every placeholder in the source: green once it is in the translation. */
function chips(box, s, value) {
  box.replaceChildren(...slots(get(ref(), s.cat, s.key)?.value).map(p => el('button', { type: 'button', className: 'chip' + (value.includes(p) ? ' ok' : ''), textContent: p, title: 'Insert ' + p, tabIndex: -1,
    onmousedown: e => e.preventDefault(), onclick: e => { e.stopPropagation(); lastEditor = box.editor; insertText(p); } })));
}
function placeholderItems() {
  const s = view.sel, names = [...new Set([...(s ? slots(get(ref(), s.cat, s.key)?.value) : []), ...P.config.placeholders.map(p => '{' + p.name + '}')])];
  return [{ title: 'Insert at the cursor' }, ...names.map(n => ({ label: n, run: () => insertText(n) })), '-', { icon: 'plus', label: 'New placeholder…', run: newPlaceholder }];
}
async function newPlaceholder() {
  const name = el('input', { placeholder: 'player' }), example = el('input', { placeholder: 'Alex' });
  const target = lastEditor?.dataset.id;
  if (!await dialog('New placeholder', el('table', {}, field('Name', name), field('Example value', example)), 'Add')) return;
  const n = name.value.trim().replace(/[{}]/g, '');
  if (!/^[A-Za-z_]\w*$/.test(n)) return alert('Use letters, numbers and _ (no spaces).');
  changeConfig('add placeholder ' + n, c => { c.placeholders = [...c.placeholders.filter(p => p.name !== n), { name: n, example: example.value }]; });
  lastEditor = editorFor(target) || lastEditor; insertText('{' + n + '}');
}

/* A text box bound to one string of the translation language. */
function editor(s, warn, after) {
  let burst = 0, last = 0;
  const lang = tgt(), box = el('textarea', { rows: 1, value: get(lang, s.cat, s.key)?.value ?? '', spellcheck: true, 'aria-label': s.key, 'data-id': s.id });
  const bar = el('div', { className: 'chips' }); bar.editor = box;
  box.onfocus = () => { burst++; lastEditor = box; };
  box.oninput = e => {
    const now = performance.now();
    if (now - last > 1200 || e?.data === ' ') burst++;
    last = now; edited.add(s.id);
    write(s, lang, box.value, `${lang}|${s.id}|${burst}`);
    tags(warn, s); chips(bar, s, box.value); updateCounts(); after?.(box.value);
  };
  box.onblur = () => { box.value = get(lang, s.cat, s.key)?.value ?? ''; };
  box.newline = () => { box.setRangeText('\\n', box.selectionStart, box.selectionEnd, 'end'); box.oninput(); };
  chips(bar, s, box.value);
  return [box, bar];
}
function reviewButton(s) {
  const on = isReviewed(s);
  return el('button', { type: 'button', className: 'review' + (on ? ' on' : ''), title: on ? 'Reviewed (click to undo)' : 'Mark as reviewed (Ctrl+Enter)', 'aria-pressed': String(on), tabIndex: -1,
    onclick: e => { e.stopPropagation(); setReviewed(s, !isReviewed(s)); keepPlace(render); } }, icon('check'));
}
function renderGrid() {
  const rows = visible(), one = ref() === tgt();
  const at = view.sel ? rows.findIndex(s => s.id === view.sel.id) : -1;
  if (at >= view.limit) view.limit = at + 50;
  $('grid').classList.toggle('one', one);
  const out = [el('div', { className: 'row head' }, el('div', { textContent: `Key · ${rows.length}` }), one ? null : el('div', { textContent: ref() }), el('div', { textContent: tgt() }), el('div'))];
  const node = nodes.get(view.node), note = !$('search').value && noteOf(node);
  if (note) out.push(el('div', { className: 'banner', onclick: () => editNote(node) }, icon('note'), el('span', { textContent: note })));
  for (const s of rows.slice(0, view.limit)) {
    const r = get(ref(), s.cat, s.key), color = colorOf(s), warn = el('div'); tags(warn, s);
    const [box, bar] = editor(s, warn, v => { if (view.sel?.id === s.id) $('side').querySelector('.preview')?.update(v); });
    const select = () => { if (view.sel?.id === s.id) return; view.sel = s; document.querySelectorAll('.row.sel').forEach(e => e.classList.remove('sel')); row.classList.add('sel'); renderSide(); };
    const focused = box.onfocus;
    box.onfocus = () => { focused(); select(); };
    box.onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (e.shiftKey) return box.newline();
      const next = () => { const boxes = [...$('grid').querySelectorAll('textarea')]; boxes[boxes.findIndex(b => b.dataset.id === s.id) + 1]?.focus(); };
      if (e.ctrlKey || e.metaKey) { setReviewed(s, true); keepPlace(render); }
      next();
    };
    const row = el('div', { className: 'row' + (view.sel?.id === s.id ? ' sel' : ''), 'data-id': s.id, style: color ? '--c:' + color : '', onclick: select },
      el('div', {}, el('div', { className: 'key', textContent: s.key }), r?.comment ? el('div', { className: 'note', textContent: r.comment }) : null, shotsOf(s).length ? el('span', { className: 'hasshot', title: 'Has a context screenshot' }, icon('image'), ' ' + shotsOf(s).length) : null, warn),
      one ? null : el('div', { className: 'ref', textContent: r?.value ?? '—' }), el('div', {}, box, bar), reviewButton(s));
    out.push(row);
  }
  if (!rows.length) out.push(el('p', { className: 'empty note', textContent: 'Nothing here. Try another filter or search.' }));
  if (rows.length > view.limit) out.push(el('button', { textContent: `Show more (${rows.length - view.limit} left)`, onclick: () => { view.limit += 200; renderGrid(); } }));
  $('grid').replaceChildren(...out);
}
function glossaryHits(s) {
  const text = (get(ref(), s.cat, s.key)?.value || '').toLowerCase(), lang = tgt();
  return glossary().filter(g => text.includes(g.term.toLowerCase())).map(g =>
    el('p', {}, el('b', { textContent: g.term }), ' → ' + (g[lang] || '(no ' + lang + ' term yet)'), g.note ? el('div', { className: 'note', textContent: g.note }) : null));
}
/* ---------- translation memory: text already translated elsewhere ---------- */
function trigrams(t) { const s = ' ' + t.toLowerCase() + ' ', out = new Set(); for (let i = 0; i < s.length - 2; i++) out.add(s.slice(i, i + 3)); return out; }
function memory(s) {
  const source = get(ref(), s.cat, s.key)?.value, lang = tgt(), found = new Map();
  if (!source || ref() === lang) return [];
  const a = trigrams(source), current = get(lang, s.cat, s.key)?.value;
  for (const o of strings()) {
    if (o.id === s.id || isHeader(o.key)) continue;
    const from = get(ref(), o.cat, o.key)?.value, to = get(lang, o.cat, o.key)?.value;
    if (!from || !to || to === current || from.length > source.length * 2 || source.length > from.length * 2) continue;
    let score = 1;
    if (from !== source) { const b = trigrams(from); let same = 0; a.forEach(g => b.has(g) && same++); score = 2 * same / (a.size + b.size); }
    if (score >= .6 && !(found.get(to)?.score >= score)) found.set(to, { to, from, score });
  }
  return [...found.values()].sort((x, y) => y.score - x.score).slice(0, 3);
}
function memoryList(s) {
  return memory(s).map(m => el('button', { type: 'button', className: 'suggest', title: 'Use this translation', onclick: () => {
    change('use suggestion on ' + s.key, [[tgt(), s.cat]], () => put(tgt(), s.cat, s.key, m.to), null, s); edited.add(s.id); keepPlace(render);
  } }, el('b', { textContent: Math.round(m.score * 100) + '%' }), el('span', {}, m.to, el('small', { textContent: m.from }))));
}
function renderSide() {
  const s = view.sel, node = nodes.get(view.node);
  if (!s && node && ['section', 'file'].includes(node.type)) {
    const note = el('textarea', { value: noteOf(node), placeholder: 'What should translators know about this group?', 'aria-label': 'Category note' });
    note.onchange = () => { setNote(node, note.value); keepPlace(render); };
    return $('side').replaceChildren(el('h3', { textContent: 'Note for ' + node.name }), note);
  }
  if (!s || !filesWith(s.cat, s.key).length) return $('side').replaceChildren(el('p', { className: 'note', textContent: 'Select a string to see its comment, glossary matches, suggestions and other languages. Press Tab to focus on it.' }));
  const r = get(ref(), s.cat, s.key);
  const note = el('textarea', { value: r?.comment || '', placeholder: 'Context for translators, e.g. "shown when the player dies"', disabled: !r, 'aria-label': 'Comment' });
  note.onchange = () => { edited.add(s.id); change('comment ' + s.key, [[ref(), s.cat]], () => C.setComment(file(ref(), s.cat).doc, s.key, note.value)); keepPlace(renderGrid); };
  const hits = glossaryHits(s), similar = memoryList(s);
  $('side').replaceChildren(...[
    el('div', { className: 'key', textContent: s.key }),
    previewBlock(get(tgt(), s.cat, s.key)?.value || ''),
    el('h3', { textContent: `Comment (saved in ${ref()})` }), note,
    el('h3', { textContent: 'Screenshots' }), shotsBlock(s),
    similar.length ? el('h3', { textContent: 'Suggestions' }) : null, ...similar,
    el('h3', { textContent: 'Glossary' }), ...(hits.length ? hits : [el('p', { className: 'note', textContent: 'No terms in this string.' })]),
    el('h3', { textContent: 'All languages' }), ...Object.keys(P.langs).map(l => el('p', {}, el('b', { textContent: l + ': ' }), get(l, s.cat, s.key)?.value || '—'))].filter(Boolean));
}

