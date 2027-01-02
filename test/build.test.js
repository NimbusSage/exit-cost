const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pruneStaleEscapes } = require('../pipeline/render/build.js');

test('a rebuild removes generated JSON for comparisons that are no longer published', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exitcost-build-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'keep.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'stale.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a generated escape\n');

  assert.deepEqual(pruneStaleEscapes([{ slug: 'keep' }], dir), ['stale.json']);
  assert.ok(fs.existsSync(path.join(dir, 'keep.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'stale.json')));
  assert.ok(fs.existsSync(path.join(dir, 'notes.txt')), 'unrelated files must not be deleted');
});
