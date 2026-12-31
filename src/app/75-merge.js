/* ---------- questions with more than two answers ---------- */
function choose(title, text, options) {
  const d = $('dlg');
  d.className = 'drop'; d.onkeydown = null;
  d.replaceChildren(el('form', { method: 'dialog' }, el('h3', { textContent: title }), el('p', { textContent: text }),
    el('div', { className: 'actions' }, ...options.map(([value, label], i) => el('button', { value, className: i ? '' : 'primary', textContent: label })),
      el('button', { value: '', textContent: 'Cancel' }))));
  d.returnValue = '';
  if (!d.open) d.showModal();
  return new Promise(res => d.onclose = () => res(d.returnValue));
}
/* Before the open project goes away. False means: stay here. */
async function leaveProject() {
  if (!P || !dirty.size) return true;
  const answer = await choose('Save your changes?', P.name + ' has unsaved changes.', [['save', 'Save'], ['drop', "Don't save"]]);
  if (answer === 'drop') { await db('readwrite', s => s.delete('recovery')).catch(() => {}); return true; }
  if (answer !== 'save') return false;
  await save();
  return !dirty.size;
}
/* Something was imported while a project is open: add it, or open it instead? */
async function arrive(incoming, label) {   // incoming: {project, name, extras, config}
  const answer = await choose('Import "' + label + '"', `Add it to "${P.name}", or open it as a separate project?`, [['add', 'Add to ' + P.name], ['new', 'Open as new project']]);
  if (answer === 'add') return await addToProject(incoming, label);
  return answer === 'new' && await leaveProject();
}

/* ---------- adding another project's strings to this one ---------- */
async function addToProject({ project, extras = [], config }, label) {
  const langs = Object.keys(project.langs).filter(l => Object.keys(project.langs[l]).length), mine = Object.keys(P.langs);
  if (langs.some(n => /[\\/]|\.\.|^__proto__$/.test(n))) return alert('Unsafe language name.');
  const localeOf = (owner, l) => Object.values(owner[l] || {}).map(f => C.index(f.doc).get('locale')?.value).find(Boolean);
  /* "pt" goes to the language whose name or header says pt. */
  const guess = n => mine.find(m => m.toLowerCase() === n.toLowerCase())
    || mine.find(m => [localeOf(P.langs, m), m].includes(localeOf(project.langs, n) || n)) || '';
  const picks = langs.map(n => [n, pickOne(guess(n), [...mine.map(m => [m, m]), ['', 'New language: ' + n], ['-', 'Skip']], () => {})]);
  const theirs = el('input', { type: 'radio', name: 'who', checked: true }), keep = el('input', { type: 'radio', name: 'who' });
  const body = el('div', {}, el('table', {}, ...picks.map(([n, s]) => field(n, s))),
    el('label', { className: 'toggle' }, theirs, ' Where both have a text, use the imported one'),
    el('label', { className: 'toggle' }, keep, ' Where both have a text, keep mine'),
    el('p', { className: 'note', textContent: 'Empty imported texts never erase yours. One undo takes the whole import back.' }));
  if (!await dialog('Add to ' + P.name, body, 'Add')) return false;
  const target = new Map(picks.map(([n, s]) => [n, s.value === '-' ? null : s.value || n]).filter(([, t]) => t));
  const overwrite = theirs.checked, header = new Set([...HEADER, ...headerFields()]);

  /* Which of my files does each string belong in? */
  const cats = catNames(), owner = new Map();
  for (const s of strings()) if (!owner.has(s.key)) owner.set(s.key, s.cat);
  const inKeys = [...target.keys()].flatMap(l => Object.values(project.langs[l]).flatMap(f => [...C.index(f.doc).keys()]));
  const score = cat => inKeys.filter(k => owner.get(k) === cat).length;
  const usual = cats.map(c => [score(c), c]).sort((a, b) => b[0] - a[0])[0];
  const fallback = usual?.[0] ? usual[1] : 'imported';
  const catFor = (cat, key) => P.mode === 'files' ? '' : cats.includes(cat) ? cat : cat || (owner.get(key) ?? fallback);

  let added = 0, changed = 0;
  group('import ' + label, () => {
    const jobs = new Map();   // one entry per file of mine
    for (const [from, to] of target) for (const [cat, f] of Object.entries(project.langs[from])) {
      for (const [key, e] of C.index(f.doc)) {
        const into = catFor(cat, key), id = uid(to, into);
        if (!jobs.has(id)) jobs.set(id, { to, into, source: f.doc, list: [] });
        jobs.get(id).list.push({ key, ...e, note: f.doc });
      }
    }
    for (const { to, into, source, list } of jobs.values()) {
      change('import ' + label, [[to, into]], () => {
        const isNew = !file(to, into), doc = ensureFile(to, into).doc;
        if (isNew && list.every(e => e.note === source) && C.index(source).size === list.length) {   // a new file: take it as it is
          doc.lines = C.parseLang(C.serialize(source)).lines; doc.bom = source.bom; doc.eol = source.eol;
          added += list.length; list.forEach(e => edited.add(uid(into, e.key)));
          return;
        }
        const have = C.index(doc), fresh = new Map(), mineSections = new Set(C.sections(doc));
        for (const e of list) {
          const old = have.get(e.key);
          if (!old) {
            C.setValue(doc, e.key, e.value); added++;
            if (e.comment) C.setComment(doc, e.key, e.comment);
            if (e.section) fresh.set(e.section, [...(fresh.get(e.section) || []), e.key]);
          } else {
            if (e.value && e.value !== old.value && !header.has(e.key) && (overwrite || !old.value)) { C.setValue(doc, e.key, e.value); changed++; } else if (e.value !== old.value) continue;
            if (e.comment && (overwrite || !old.comment)) C.setComment(doc, e.key, e.comment);
          }
          edited.add(uid(into, e.key));
        }
        for (const [name, keys] of fresh) {
          C.moveToSection(doc, keys, name);
          const note = !mineSections.has(name) && C.sectionComment(source, name);
          if (note) C.setSectionComment(doc, name, note);
        }
      });
    }
    /* Images and text files go to the matching language folder. */
    const any = Object.values(Object.values(P.langs).find(c => Object.keys(c).length))[0].path;
    const base = any.split('/').slice(0, P.mode === 'folders' ? P.depth : any.split('/').length - 1).map(x => x + '/').join('');
    for (const x of extras) {
      if (isShot(x.name)) continue;
      const parts = x.name.split('/'), at = project.mode === 'folders' ? project.depth : -1;
      if (at >= 0 && parts.length > at + 1 && project.langs[parts[at]] && !target.has(parts[at])) continue;
      const to = target.get(parts[at]);
      const name = to ? base + to + '/' + parts.slice(at + 1).join('/') : base + parts.slice(Math.max(0, at)).join('/');
      if (!asset(name) || overwrite) changeAsset(name, x.data);
    }
    if (config) changeConfig('import settings', c => {
      for (const [k, id] of [['colors', 'match'], ['glossary', 'term'], ['placeholders', 'name'], ['groups', 'name']])
        c[k] = [...c[k], ...(config[k] || []).filter(x => !c[k].some(y => y[id] === x[id]))];
      c.notes = { ...config.notes, ...c.notes };
    });
  });
  view.assets = false; fillLanguages([ref(), tgt()]); keepPlace(render);
  say(`Imported ${label}: ${added} new string(s), ${changed} replaced. Undo reverts it.`);
  return false;   // the open project stays
}
/* Renamed or moved keys keep their screenshots and review marks. */
function moveMeta(pairs) {
  changeConfig('keep screenshots and marks', c => {
    for (const [cat, key, toCat, to] of pairs) {
      const a = JSON.stringify([cat, key]), b = JSON.stringify([toCat, to]);
      if (a === b) continue;
      if (c.shots[a]) { c.shots[b] = c.shots[a]; delete c.shots[a]; }
      for (const l of Object.keys(P.langs)) {
        const old = JSON.stringify([l, cat, key]);
        if (c.status[old] !== undefined) { c.status[JSON.stringify([l, toCat, to])] = c.status[old]; delete c.status[old]; }
      }
    }
  });
}
