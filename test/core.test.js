const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../src/core.js');
const dir = process.env.LANG_DIR;
const sample = '\uFEFF# ----  UI  ----\r\n# shown on death\r\nui.die=Die \r\n\r\nui.b=a=b\r\n';

test('round trip is byte exact', () => assert.strictEqual(C.serialize(C.parseLang(sample)), sample));
test('real files round trip', { skip: !dir }, () => {
  for (const f of fs.readdirSync(dir)) { const t = fs.readFileSync(path.join(dir, f), 'utf8'); assert.strictEqual(C.serialize(C.parseLang(t)), t, f); }
});
test('index, edit, comment, rename, remove', () => {
  const d = C.parseLang(sample);
  assert.deepStrictEqual([C.index(d).get('ui.die').section, C.index(d).get('ui.die').comment], ['UI', 'shown on death']);
  C.setValue(d, 'ui.die', 'x\ny'); C.setComment(d, 'ui.b', 'note'); C.renameKey(d, 'ui.b', 'ui.c');
  assert.match(C.serialize(d), /ui\.die=x\\ny\r\n\r\n# note\r\nui\.c=a=b/);
  C.removeKey(d, 'ui.c'); assert.ok(!C.serialize(d).includes('note'));
});
test('missing key goes beside its neighbour', () => {
  const ref = C.parseLang('a=1\nb=2\nc=3\n'), d = C.parseLang('a=1\nc=3\n');
  C.setValue(d, 'b', '2', ref); assert.strictEqual(C.serialize(d), 'a=1\nb=2\nc=3\n');
});
test('layouts', () => {
  const f = (p, t) => ({ path: p, text: t });
  assert.strictEqual(C.detectLayout([f('p/English.lang', 'a=1'), f('p/French.lang', 'a=2')]).mode, 'files');
  assert.strictEqual(C.detectLayout([f('English/lang/gui.lang', 'a=1'), f('Portuguese/lang/gui.lang', 'a=2')]).mode, 'folders');
  assert.strictEqual(C.detectLayout([f('lang/gui.lang', 'a=1'), f('lang/item.lang', 'b=2')]).mode, 'single');
});
test('csv and zip survive a round trip', async () => {
  const rows = [['key', 'en'], ['a', 'say "hi", ok;\nbye']];
  assert.deepStrictEqual(C.parseCSV(C.toCSV(rows)), rows);
  const data = new TextEncoder().encode(sample);
  const out = await C.unzip(await C.zip([{ name: 'é/a.lang', data }]).arrayBuffer());
  assert.strictEqual(out[0].name, 'é/a.lang'); assert.deepStrictEqual([...out[0].data], [...data]);
});

const cats = '# ---- A ----\na=1\n# note b\nb=2\n\n\n# ---- B ----\nc=3\n';
test('reorder strings and categories', () => {
  let d = C.parseLang(cats); C.moveBefore(d, ['b'], ['a']);
  assert.strictEqual(C.serialize(d), '# ---- A ----\n# note b\nb=2\na=1\n\n\n# ---- B ----\nc=3\n');
  d = C.parseLang(cats); C.moveSection(d, 'B', 'A');
  assert.strictEqual(C.serialize(d), '# ---- B ----\nc=3\n\n\n# ---- A ----\na=1\n# note b\nb=2\n');
  d = C.parseLang(cats); C.moveToSection(d, ['b'], 'B');
  assert.strictEqual(C.serialize(d), '# ---- A ----\na=1\n\n\n# ---- B ----\nc=3\n# note b\nb=2\n');
  C.addSection(d, 'New'); C.renameSection(d, 'New', 'Z'); assert.deepStrictEqual(C.sections(d), ['A', 'B', 'Z']);
});
test('excel, semicolon csv and po round trips', async () => {
  const rows = [['key', 'en', 'pt'], ['a', ' <b> & "q" ', '=1+1'], ['b', '', 'Olá;\nx']];
  assert.deepStrictEqual(await C.parseXLSX(await C.toXLSX(rows).arrayBuffer()), rows);
  assert.deepStrictEqual(C.parseCSV(C.toCSV(rows, ';')), rows);
  const po = C.parsePO(C.toPO([{ context: 'gui|a', source: 's', text: 'say "x"\\n\ny', comment: 'c' }], 'Português'));
  assert.deepStrictEqual(po, { language: 'Português', entries: [{ context: 'gui|a', text: 'say "x"\\n\ny' }] });
});

test('category notes travel with their category', () => {
  const d = C.parseLang('# ---- A ----\na=1\n\n# ---- B ----\nb=2\n');
  C.setSectionComment(d, 'B', 'about b');
  assert.strictEqual(C.sectionComment(d, 'B'), 'about b');
  C.moveToSection(d, ['a'], 'A'); assert.strictEqual(C.sectionComment(d, 'B'), 'about b');
  C.moveSection(d, 'B', 'A');
  assert.ok(C.serialize(d).startsWith('# about b\n# ---- B ----\nb=2\n'));
});
