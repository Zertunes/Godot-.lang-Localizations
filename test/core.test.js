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
