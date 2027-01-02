const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'publish-video.yml'), 'utf8');

test('video publishing is manual, explicit, and unlisted', () => {
  assert.doesNotMatch(workflow, /^\s*schedule:/m, 'a site refresh must never trigger an upload');
  assert.match(workflow, /default: false/, 'publishing must default to a dry run');
  assert.match(workflow, /inputs\.publish == false/, 'the preview path must be explicit');
  assert.match(workflow, /YOUTUBE_PRIVACY: unlisted/, 'the workflow must not inherit public privacy');
  assert.match(workflow, /secrets\.YOUTUBE_REFRESH_TOKEN/, 'the upload path must use the documented secret');
});
