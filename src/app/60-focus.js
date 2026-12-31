/* ---------- focus mode (Tab): one string, headers stay ---------- */
function openFocus() {
  if (!P || view.assets) return;
  const list = visible();
  if (!list.length) return say('No strings to focus on.');
  focusList = list.map(s => s.id);
  focusAt = Math.max(0, focusList.indexOf(view.sel?.id));
  render();
}
function closeFocus() {
  if (!focusList) return;
  focusList = null; render();
  const box = view.sel && editorFor(view.sel.id);
  box?.scrollIntoView({ block: 'center' }); box?.focus();
}
function focusStep(d) { focusAt = Math.max(0, Math.min(focusList.length - 1, focusAt + d)); renderFocus(); }
function renderFocus() {
  const byId = new Map(strings().map(s => [s.id, s]));
  focusList = focusList.filter(id => byId.has(id));
  if (!focusList.length) return closeFocus();
  focusAt = Math.min(focusAt, focusList.length - 1);
  const s = byId.get(focusList[focusAt]), r = get(ref(), s.cat, s.key), warn = el('div'); view.sel = s; tags(warn, s);
  const preview = el('div', { className: 'preview' });
  const showPreview = value => { preview.hidden = !slots(value).length; preview.textContent = 'Preview: ' + fillSample(value); };
  const [box, bar] = editor(s, warn, showPreview);
  showPreview(box.value);
  box.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (e.shiftKey) return box.newline();
      if (e.ctrlKey || e.metaKey) setReviewed(s, true);
      focusStep(1);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); focusStep(e.key === 'PageUp' ? -1 : 1); }
  };
  const others = Object.keys(P.langs).filter(l => l !== tgt() && l !== ref());
  const color = colorOf(s), similar = memoryList(s), hits = glossaryHits(s), one = ref() === tgt();
  $('focus').replaceChildren(el('div', { className: 'card' },
    el('div', { className: 'bar' }, el('button', { textContent: '‹ Previous', onclick: () => focusStep(-1), disabled: focusAt === 0 }),
      el('span', { className: 'note', textContent: `${focusAt + 1} of ${focusList.length}` + (s.section ? ' · ' + s.section : '') }),
      el('button', { textContent: 'Next ›', onclick: () => focusStep(1), disabled: focusAt === focusList.length - 1 })),
    el('progress', { max: focusList.length, value: focusAt + 1 }),
    el('div', { className: 'bar' }, el('div', { className: 'key', textContent: s.key, style: color ? '--c:' + color : '' }), reviewButton(s)),
    r?.comment ? el('div', { className: 'note', textContent: r.comment }) : null,
    one ? null : el('div', { className: 'label', textContent: ref() }),
    one ? null : el('div', { className: 'source big', textContent: r?.value ?? '—' }),
    el('div', { className: 'label', textContent: tgt() }), box, bar, preview, warn,
    similar.length ? el('div', {}, el('div', { className: 'label', textContent: 'Suggestions' }), ...similar) : null,
    hits.length ? el('div', {}, ...hits) : null,
    others.length ? el('div', { className: 'others' }, ...others.flatMap(l => [el('b', { textContent: l }), el('span', { textContent: get(l, s.cat, s.key)?.value || '—' })])) : null,
    el('div', { className: 'bar' }, el('span', { className: 'note', textContent: 'Enter: next · Ctrl+Enter: reviewed, next · Tab: back to the list' }), el('button', { textContent: 'Back to list', onclick: closeFocus }))));
  box.focus(); box.setSelectionRange(box.value.length, box.value.length);
}

