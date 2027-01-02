const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const vps = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'sources', 'vps.json'), 'utf8'));
let built = false;

function ensureBuilt() {
  if (built) return;
  execFileSync(NODE, [path.join(ROOT, 'pipeline', 'render', 'build.js')], {
    env: { ...process.env, EXITCOST_NOW: vps.fetched_at },
    stdio: 'ignore',
  });
  built = true;
}

function model(slug) {
  ensureBuilt();
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'build', 'escapes', `${slug}.json`), 'utf8'));
}

const { buildMetadata, videoMatchesData } = require('../pipeline/publish/youtube.js');
const money0 = (n) => '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
const money2 = (n) => '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test('YouTube metadata uses the live comparison count and active referral link', () => {
  const e = model('notion-to-outline');
  const meta = buildMetadata(e);
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'build', 'index.json'), 'utf8'));
  const programs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'affiliates.json'), 'utf8')).programs;
  const active = programs.find((p) => p.status === 'active' && p.provider === e.alternative.box.provider);

  assert.ok(meta.snippet.description.includes(`All ${index.counts.published} comparisons`));
  assert.ok(!meta.snippet.description.includes('All 30 comparisons'));
  assert.ok(active, 'the fixture should use the active hosting program');
  assert.ok(meta.snippet.description.includes(active.url));
  assert.ok(meta.snippet.description.includes(active.reader_benefit));
  assert.ok(meta.snippet.title.length <= 100);
  assert.ok(meta.snippet.description.length <= 5000);
  assert.ok(meta.snippet.tags.join(',').length <= 500);
});

test('marginal videos do not get a switch-style sales pitch', () => {
  const e = model('notion-to-outline');
  e.result.verdict = 'marginal';
  e.result.savings.at_horizon = 50;
  const description = buildMetadata(e).snippet.description;
  assert.match(description, /barely worth it/);
  assert.doesNotMatch(description, /worth leaving/);
});

test('YouTube metadata uses the comparison horizon rather than assuming three years', () => {
  const e = model('notion-to-outline');
  e.result.inputs.horizon_months = 24;
  assert.match(buildMetadata(e).snippet.description, /over 2 years/);
});

function fixture(t, { licence = null, stale = false, omitMonthly = false } = {}) {
  ensureBuilt();
  const e = model('notion-to-outline');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exitcost-youtube-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const htmlPath = path.join(dir, 'index.html');
  const mp4Path = path.join(dir, 'short.mp4');
  const licencePath = path.join(dir, 'licence.json');
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'build', 'index.json'), 'utf8'));
  const verdict = e.result.verdict === 'switch' ? 'Leave it.' : e.result.verdict === 'stay' ? 'Keep paying.' : 'Barely worth it.';
  const figures = [
    money0(e.result.incumbent.annual),
    money0(e.result.alternative.cash_monthly * 12),
    omitMonthly ? '$0.00' : money2(e.result.alternative.monthly),
    money2(e.result.break_even_hourly_rate),
    verdict,
    `${index.counts.published} of these`,
  ];
  fs.writeFileSync(htmlPath, figures.join(' '));
  fs.writeFileSync(mp4Path, 'rendered video');
  fs.writeFileSync(licencePath, JSON.stringify(licence || {
    licence: 'Owner supplied; verified source', verified_at: '2027-01-01', blocks_public_release: false,
  }));
  const old = new Date(Date.now() - 10_000);
  const recent = new Date();
  fs.utimesSync(htmlPath, stale ? recent : old, stale ? recent : old);
  fs.utimesSync(mp4Path, stale ? old : recent, stale ? old : recent);
  return { e, htmlPath, mp4Path, licencePath };
}

test('a current composition, MP4 and confirmed licence pass the release guard', (t) => {
  const f = fixture(t);
  assert.deepEqual(videoMatchesData(f.e, f), { ok: true });
});

test('an MP4 older than its composition is blocked', (t) => {
  const f = fixture(t, { stale: true });
  const result = videoMatchesData(f.e, f);
  assert.equal(result.ok, false);
  assert.match(result.why, /older than its composition/);
});

test('changed monthly figures are blocked', (t) => {
  const f = fixture(t, { omitMonthly: true });
  const result = videoMatchesData(f.e, f);
  assert.equal(result.ok, false);
  assert.match(result.why, /monthly total/);
});

test('an unconfirmed music licence blocks publication', (t) => {
  const f = fixture(t, { licence: { licence: 'UNCONFIRMED', verified_at: null, blocks_public_release: true } });
  const result = videoMatchesData(f.e, f);
  assert.equal(result.ok, false);
  assert.match(result.why, /music licence is unconfirmed/);
});
