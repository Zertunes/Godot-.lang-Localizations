/* ---------- wiring ---------- */
$('refLang').onchange = $('tgtLang').onchange = () => keepPlace(render);
$('search').oninput = $('filter').onchange = () => { view.limit = 200; view.assets = false; if (!P) return; if (focusList) { focusList = null; render(); } else renderGrid(); };
$('splitter').onpointerdown = e => {
  const move = ev => document.documentElement.style.setProperty('--tree', Math.max(220, Math.min(innerWidth * .5, ev.clientX)) + 'px');
  e.target.setPointerCapture(e.pointerId); e.target.onpointermove = move;
  e.target.onpointerup = () => { e.target.onpointermove = null; };
};
document.addEventListener('keydown', e => {
  if ($('dlg').open) return;
  if (openMenus.length) { if (e.key === 'Escape') closePopup(); return; }
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  /* Text fields other than the translation boxes keep the browser's own undo. */
  const otherField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.dataset.id;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === 'Tab' && !ctrl && !e.shiftKey && !e.altKey && P) { e.preventDefault(); focusList ? closeFocus() : openFocus(); }
  else if (e.key === 'Escape' && focusList) closeFocus();
  else if (e.altKey && e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); expandAll(e.key === 'ArrowDown'); }
  else if (!ctrl && e.shiftKey && !typing && !focusList && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); jumpCategory(e.key === 'ArrowDown' ? 1 : -1); }
  else if (!ctrl) return;
  else if (k === 's') { e.preventDefault(); document.activeElement?.blur(); save(); }
  else if (k === 'o') { e.preventDefault(); pickFiles('files', '.lang'); }
  else if (k === 'f' && e.shiftKey) { e.preventDefault(); findReplace(); }
  else if (k === 'f') { e.preventDefault(); closeFocus(); $('search').focus(); }
  else if (k === 'h') { e.preventDefault(); showHistory(); }
  else if (k === 'e' && P) { e.preventDefault(); below($('slotBtn'), placeholderItems()); }
  else if (k === 'r' && P) { e.preventDefault(); reload(); }
  else if (!otherField && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (!otherField && k === 'y') { e.preventDefault(); redo(); }
});
window.addEventListener('beforeunload', e => { if (dirty.size) { writeRecovery(); e.preventDefault(); e.returnValue = ''; } });
applySettings(); buttons(); render(); recents().then(r => { recentList = r; if (!P) render(); }).then(recover);
