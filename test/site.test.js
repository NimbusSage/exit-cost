const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const os = require('node:os');

const ROOT = path.resolve(__dirname, '..');
// Own output directory — test files run in parallel and both build the site.
const DIST = fs.mkdtempSync(path.join(os.tmpdir(), 'exitcost-site-'));
const NODE = process.execPath;

/**
 * The site is generated from data/build/, which is not committed. Rather than
 * depend on a previous command having run, these tests regenerate it — pinning
 * the clock to the date the committed pricing was collected, so the suite does
 * not start failing as that data ages.
 */
const vps = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'sources', 'vps.json'), 'utf8'));
const PINNED_NOW = vps.fetched_at;

let prepared = false;
function prepare() {
  if (prepared) return;
  try {
    execFileSync(NODE, [path.join(ROOT, 'pipeline', 'render', 'build.js')],
      { env: { ...process.env, EXITCOST_NOW: PINNED_NOW }, stdio: 'pipe' });
  } catch (e) {
    const detail = [e.stderr?.toString(), e.stdout?.toString()].filter(Boolean).join('\n---stdout---\n');
    assert.fail(`pipeline/render/build.js exited ${e.status}\n${detail.slice(0, 4000)}`);
  }
  prepared = true;
}

function buildWith(siteUrl) {
  prepare();
  // stdio pipe, not 'ignore': when the generator fails, this is the only place
  // its stderr ever appears — a bare "Command failed" with status 1 and no
  // reason is exactly what cost an hour today.
  try {
    execFileSync(NODE, [path.join(ROOT, 'site', 'build.js')], { env: { ...process.env, SITE_URL: siteUrl, EXITCOST_DIST: DIST }, stdio: 'pipe' });
  } catch (e) {
    const detail = [e.stderr?.toString(), e.stdout?.toString()].filter(Boolean).join('\n---stdout---\n');
    assert.fail(`site/build.js exited ${e.status}\n${detail.slice(0, 4000)}`);
  }
  return (rel) => fs.readFileSync(path.join(DIST, rel), 'utf8');
}

/** Every root-relative href/src the generator emitted. */
function internalRefs(html) {
  return [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]);
}

test('a subpath deploy prefixes every internal link with the base path', () => {
  const read = buildWith('https://nimbussage.github.io/exit-cost');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    for (const ref of internalRefs(read(page))) {
      assert.ok(ref.startsWith('/exit-cost/'), `${page}: ${ref} is not under the base path`);
    }
  }
});

test('every internal link resolves to a file that exists', () => {
  const read = buildWith('https://nimbussage.github.io/exit-cost');
  const seen = new Set();
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html', 'e/auth0-to-keycloak/index.html']) {
    for (const ref of internalRefs(read(page))) {
      const rel = ref.replace(/^\/exit-cost\//, '');
      const target = rel.endsWith('/') ? path.join(DIST, rel, 'index.html') : path.join(DIST, rel);
      if (seen.has(target)) continue;
      seen.add(target);
      assert.ok(fs.existsSync(target), `${page} links to ${ref}, which does not exist`);
    }
  }
  assert.ok(seen.size >= 6, 'expected several distinct internal links to check');
});

test('a root-domain deploy emits no base path', () => {
  const read = buildWith('https://exitcost.dev');
  const refs = internalRefs(read('index.html'));
  assert.ok(refs.includes('/assets/style.css'));
  assert.ok(!refs.some((r) => r.startsWith('/exit-cost/')));
});

test('canonical URLs and the sitemap use the configured site URL', () => {
  const read = buildWith('https://exitcost.dev');
  assert.match(read('index.html'), /<link rel="canonical" href="https:\/\/exitcost\.dev\/">/);
  assert.match(read('e/notion-to-outline/index.html'), /canonical" href="https:\/\/exitcost\.dev\/e\/notion-to-outline\/"/);
  const sm = read('sitemap.xml');
  assert.match(sm, /<loc>https:\/\/exitcost\.dev\/<\/loc>/);
  assert.ok((sm.match(/<loc>/g) || []).length >= 12);
});

test('every page carries the affiliate disclosure', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    assert.match(read(page), /Affiliate disclosure/, `${page} is missing the FTC disclosure`);
  }
});

test('a "stay" page reads as a recommendation to stay, not a soft sell', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('e/auth0-to-keycloak/index.html');
  assert.match(html, /verdict-line v-stay/);
  assert.match(html, /<span class="verdict-word">Stay\.<\/span>/);
  assert.match(html, /costs you/);
  assert.doesNotMatch(html, /breaks even, month/);
});

test('links to affiliate-eligible providers are marked rel="sponsored"', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('e/notion-to-outline/index.html');
  const vultr = html.match(/<a href="[^"]*vultr[^"]*"[^>]*>/i);
  assert.ok(vultr, 'expected a link to the hosting provider');
  assert.match(vultr[0], /rel="sponsored nofollow"/);
});

test('structured data is present and well formed on an escape page', () => {
  const read = buildWith('https://exitcost.dev');
  const m = read('e/notion-to-outline/index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m, 'no JSON-LD block');
  const ld = JSON.parse(m[1]);
  assert.equal(ld['@type'], 'Article');
  assert.ok(ld.about.length === 2);
  assert.equal(ld.about[0].offers.priceCurrency, 'USD');
});

test('the public API lists every published comparison with an absolute URL', () => {
  const read = buildWith('https://exitcost.dev');
  const api = JSON.parse(read('api/index.json'));
  assert.ok(api.count >= 10);
  assert.equal(api.escapes.length, api.count);
  for (const e of api.escapes) {
    assert.match(e.url, /^https:\/\/exitcost\.dev\/e\//);
    assert.ok(fs.existsSync(path.join(DIST, 'api', 'escapes', `${e.slug}.json`)));
  }
});

test('the index orders each group by the crossover rate, not alphabetically', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('index.html');
  const nums = [...html.matchAll(/class="idx-num">([^<]*)<span class="idx-verdict v-(\w+)-t"/g)]
    .map((m) => ({ raw: m[1].trim(), verdict: m[2] }));
  const parse = (r) => (r === '—' ? null : parseFloat(r.replace(/[$,]/g, '')));

  const sw = nums.filter((n) => n.verdict === 'switch').map((n) => parse(n.raw));
  assert.ok(sw.length >= 10);
  for (let i = 1; i < sw.length; i++) {
    assert.ok(sw[i] <= sw[i - 1], `switch list is not descending at ${i}: ${sw[i - 1]} then ${sw[i]}`);
  }

  const stay = nums.filter((n) => n.verdict === 'stay').map((n) => parse(n.raw)).filter((v) => v !== null);
  for (let i = 1; i < stay.length; i++) {
    assert.ok(stay[i] >= stay[i - 1], `stay list is not ascending at ${i}: ${stay[i - 1]} then ${stay[i]}`);
  }
});

test('a per-seat comparison ships a team-size control; a flat one explains why it does not', () => {
  const read = buildWith('https://exitcost.dev');
  // Notion is per-seat, Auth0 Essentials is flat.
  const perSeat = read('e/notion-to-outline/index.html');
  assert.match(perSeat, /id="seats"/, 'a per-seat comparison needs a team-size control');
  assert.match(perSeat, /id="threshold"/);
  assert.match(perSeat, /id="route-seats"/);

  const flat = read('e/auth0-to-keycloak/index.html');
  assert.doesNotMatch(flat, /id="seats"/, 'a flat subscription must not offer a meaningless control');
  assert.match(flat, /billed flat rather than per seat/, 'and must say why');
});

test('the controls can reach every advertised crossover and announce updates', () => {
  const read = buildWith('https://exitcost.dev');
  const index = JSON.parse(read('api/index.json'));
  for (const row of index.escapes) {
    const api = JSON.parse(read(`api/escapes/${row.slug}.json`));
    const html = read(`e/${row.slug}/index.html`);
    const max = Number(html.match(/id="rate"[^>]*max="(\d+)"/)?.[1]);
    const crossover = api.result.break_even_hourly_rate;
    assert.ok(max >= 250, `${row.slug}: the rate control lost its useful range`);
    if (crossover !== null && crossover > 0) {
      assert.ok(max >= crossover * 1.1, `${row.slug}: $${max} cannot reach the $${crossover} crossover`);
    }
    assert.match(html, /id="verdict"[^>]*aria-live="polite"/, `${row.slug}: verdict updates are not announced`);
    assert.match(html, /id="crossover-figure"[^>]*aria-live="polite"/, `${row.slug}: crossover updates are not announced`);
    if (html.includes('id="seats"')) {
      const seatsMax = Number(html.match(/id="seats"[^>]*max="(\d+)"/)?.[1]);
      assert.ok(seatsMax >= api.result.inputs.seats, `${row.slug}: the current team size is outside the control`);
    }
  }
});

test('social previews use the shipped banner and absolute page URLs', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    const html = read(page);
    assert.match(html, /property="og:url" content="https:\/\/exitcost\.dev\//);
    assert.match(html, /property="og:image" content="https:\/\/exitcost\.dev\/assets\/banner-2048x1152\.png"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
  }
  assert.ok(fs.existsSync(path.join(DIST, 'assets', 'banner-2048x1152.png')));
});

test('only actual referral links are labelled sponsored', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('e/airtable-to-baserow/index.html');
  const sponsored = [...html.matchAll(/<a href="([^"]+)" rel="sponsored nofollow">/g)].map((m) => m[1]);
  assert.ok(sponsored.length > 0, 'the active Vultr program should still be disclosed');
  for (const url of sponsored) assert.match(url, /vultr\.com\/\?ref=/, `unexpected sponsored URL: ${url}`);
  assert.doesNotMatch(html, /linode\.com\/pricing\/" rel="sponsored/);
  const api = JSON.parse(read('api/escapes/airtable-to-baserow.json'));
  assert.equal(api.alternative.storage.affiliate, undefined, 'storage affiliation comes from affiliates.json, not a stale flag');
});

test('the page model carries the parts the browser needs to re-price by seats', () => {
  const read = buildWith('https://exitcost.dev');
  const m = JSON.parse(read('e/notion-to-outline/index.html')
    .match(/<script type="application\/json" id="escape-model">([\s\S]*?)<\/script>/)[1]);
  for (const k of ['inc_per_seat_monthly', 'inc_flat_monthly', 'alt_flat_monthly', 'alt_per_seat_monthly', 'seats']) {
    assert.ok(k in m.model, `model is missing ${k}`);
  }
  // Notion Business is $20 per member per month, and a server is not per-seat.
  assert.equal(m.model.inc_per_seat_monthly, 20);
  assert.equal(m.model.inc_flat_monthly, 0);
  assert.equal(m.model.alt_per_seat_monthly, 0, 'a server does not cost more per person');
  assert.ok(m.model.alt_flat_monthly > 0);
});

test('INTEGRITY: the model in the page reproduces the page\'s own headline numbers', () => {
  // The static HTML and the in-page model must not disagree, or the page would
  // change its own answer the instant the script runs.
  const linear = require('../pipeline/compute/linear.js');
  const read = buildWith('https://exitcost.dev');
  for (const slug of ['notion-to-outline', 'airtable-to-baserow', 'auth0-to-keycloak']) {
    const html = read(`e/${slug}/index.html`);
    const m = JSON.parse(html.match(/id="escape-model">([\s\S]*?)<\/script>/)[1]);
    const api = JSON.parse(fs.readFileSync(path.join(DIST, 'api', 'escapes', `${slug}.json`), 'utf8'));
    const r = linear.at(m.model, api.result.inputs.hourly_rate, api.result.inputs.seats);
    assert.equal(r.incumbent_monthly, api.result.incumbent.monthly, `${slug}: incumbent monthly`);
    assert.equal(r.alternative_monthly, api.result.alternative.monthly, `${slug}: alternative monthly`);
    assert.equal(r.break_even_month, api.result.break_even_month, `${slug}: break-even`);
    assert.equal(r.verdict, api.result.verdict, `${slug}: verdict`);
    const x = linear.crossover(m.model, api.result.inputs.seats);
    if (api.result.break_even_hourly_rate !== null) {
      assert.ok(Math.abs(x - api.result.break_even_hourly_rate) < 0.02, `${slug}: crossover`);
    }
  }
});

test('every page has exactly one h1, and it names the page subject', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    const h1s = [...read(page).matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    assert.equal(h1s.length, 1, `${page} has ${h1s.length} h1 elements`);
    assert.ok(h1s[0][1].replace(/<[^>]*>/g, '').trim().length > 8, `${page}: h1 is empty or trivial`);
  }
  assert.match(read('e/notion-to-outline/index.html'), /<h1[^>]*>.*Notion Business[\s\S]*?Outline/,
    'a comparison page should be headed by the comparison');
});

test('meta descriptions stay inside what a search result will show', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    const d = read(page).match(/<meta name="description" content="([^"]*)"/)[1];
    assert.ok(d.length > 40, `${page}: description is too short`);
    assert.ok(d.length <= 160, `${page}: description is ${d.length} chars and will be truncated`);
  }
});

test('every page carries valid structured data', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html']) {
    const blocks = [...read(page).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length >= 1, `${page} has no structured data`);
    for (const b of blocks) {
      const ld = JSON.parse(b[1]);
      assert.equal(ld['@context'], 'https://schema.org');
      assert.ok(ld['@type']);
    }
  }
});

test('heading levels never skip, so the page can be navigated by section', () => {
  const read = buildWith('https://exitcost.dev');
  for (const page of ['index.html', 'method/index.html', 'e/notion-to-outline/index.html', 'e/zapier-to-n8n/index.html']) {
    const levels = [...read(page).matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);
    assert.ok(levels.length >= 3, `${page} has almost no headings`);
    assert.equal(levels[0], 1, `${page} does not start at h1`);
    for (let i = 1; i < levels.length; i++) {
      assert.ok(levels[i] - levels[i - 1] <= 1,
        `${page} jumps h${levels[i - 1]} to h${levels[i]}`);
    }
  }
});

test('section headings are real headings, not styled paragraphs', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('e/notion-to-outline/index.html');
  assert.ok(!/<p class="section-head"/.test(html), 'a section heading must be a heading element');
  assert.ok((html.match(/<h2 class="section-head"/g) || []).length >= 4);
});

test('the dataset ships in both formats, with provenance and assumptions', () => {
  const read = buildWith('https://exitcost.dev');
  const ds = JSON.parse(read('api/dataset.json'));
  // Not a fixed number: a comparison whose price is too old is left out of the build.
  const built = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'build', 'index.json'), 'utf8'));
  assert.ok(ds.count > 0);
  assert.equal(ds.count, built.counts.published);
  assert.equal(ds.escapes.length, ds.count);
  assert.match(ds.licence, /CC BY 4\.0/);
  assert.ok(ds.assumptions.horizon_months && ds.assumptions.hourly_rate_usd);
  assert.match(ds.assumptions.note, /estimates/, 'the assumptions must admit what is estimated');
  for (const e of ds.escapes.slice(0, 5)) {
    assert.ok(e.incumbent.verified_at, 'every row carries its verification date');
    assert.ok(e.incumbent.quote, 'and the sentence that justifies it');
  }
});

test('the CSV has one row per comparison and escapes its own commas', () => {
  const read = buildWith('https://exitcost.dev');
  const csv = read('api/escapes.csv').trim().split('\n');
  const header = csv[0].split(',');
  assert.ok(header.includes('break_even_hourly_rate'));
  assert.ok(header.includes('incumbent_price_verified_at'));
  assert.ok(header.includes('managed_monthly_usd'));
  assert.equal(csv.length - 1, JSON.parse(read('api/index.json')).count);
  // Any field containing a comma must be quoted, or the file is unparseable.
  for (const line of csv.slice(1)) {
    const unquotedCommas = line.replace(/"[^"]*"/g, '').split(',').length - 1;
    assert.equal(unquotedCommas, header.length - 1, `row has the wrong field count: ${line.slice(0, 60)}`);
  }
});

test('the data page declares itself as a Dataset for search engines', () => {
  const read = buildWith('https://exitcost.dev');
  const ld = JSON.parse(read('data/index.html').match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'Dataset');
  assert.match(ld.license, /creativecommons/);
  assert.equal(ld.isAccessibleForFree, true);
  assert.equal(ld.distribution.length, 2);
});

test('every subscription gets a page gathering all its alternatives', () => {
  const read = buildWith('https://exitcost.dev');
  const index = JSON.parse(read('api/index.json'));
  const vendors = [...new Set(index.escapes.map((e) => e.incumbent))];
  assert.ok(vendors.length > 0);
  for (const v of vendors) {
    const slug = v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const file = path.join(DIST, 'vs', slug, 'index.html');
    assert.ok(fs.existsSync(file), `no page for ${v}`);
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, new RegExp(`<h1[^>]*>Leaving ${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    // It must list every comparison for that vendor, or it is a partial answer.
    const mine = index.escapes.filter((e) => e.incumbent === v);
    for (const e of mine) assert.match(html, new RegExp(`/e/${e.slug}/`), `${v} page omits ${e.slug}`);
  }
});

test('vendor pages are in the sitemap and reachable from a comparison', () => {
  const read = buildWith('https://exitcost.dev');
  const sm = read('sitemap.xml');
  assert.match(sm, /<loc>https:\/\/exitcost\.dev\/vs\/notion\/<\/loc>/);
  assert.match(sm, /<loc>https:\/\/exitcost\.dev\/data\/<\/loc>/);
  assert.match(read('e/notion-to-outline/index.html'), /href="\/vs\/notion\/"/,
    'a comparison should link to its vendor page');
});

test('a vendor page states plainly when nothing is worth leaving for', () => {
  const read = buildWith('https://exitcost.dev');
  const index = JSON.parse(read('api/index.json'));
  const byVendor = new Map();
  for (const e of index.escapes) {
    if (!byVendor.has(e.incumbent)) byVendor.set(e.incumbent, []);
    byVendor.get(e.incumbent).push(e);
  }
  for (const [v, rows] of byVendor) {
    if (rows.every((r) => r.verdict === 'stay')) {
      const slug = v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const html = fs.readFileSync(path.join(DIST, 'vs', slug, 'index.html'), 'utf8');
      assert.match(html, /None of them beat paying/, `${v}: should say so outright`);
    }
  }
});

test('a kit is advertised only on comparisons that actually have one', () => {
  const read = buildWith('https://exitcost.dev');
  const kits = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'kits.json'), 'utf8')).kits;
  const index = JSON.parse(read('api/index.json'));
  for (const e of index.escapes) {
    const html = read(`e/${e.slug}/index.html`);
    const mentions = /If you decide to do it/.test(html);
    assert.equal(mentions, !!kits[e.slug],
      `${e.slug}: ${mentions ? 'advertises a kit it does not have' : 'has a kit but does not mention it'}`);
  }
});

test('every kit in data/kits.json has a spec and a published comparison', () => {
  const kits = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'kits.json'), 'utf8')).kits;
  assert.ok(Object.keys(kits).length >= 3);
  for (const [slug, k] of Object.entries(kits)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'kits', 'apps', `${k.id}.json`)), `no spec for ${k.id}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'data', 'escapes', `${slug}.json`)), `no comparison ${slug}`);
    assert.equal(k.validated, true, `${k.id} is listed but not marked validated`);
  }
});

test('a comparison shows the same spec at every provider that sells it', () => {
  const read = buildWith('https://exitcost.dev');
  const html = read('e/airtable-to-baserow/index.html');
  assert.match(html, /The same box elsewhere/);
  for (const p of ['Vultr', 'Linode', 'DigitalOcean']) {
    assert.match(html, new RegExp(`<a[^>]*>${p}</a>`), `${p} is missing from the alternatives`);
  }
  assert.match(html, /used above/, 'the one the arithmetic used must be marked');
});

test('INTEGRITY: showing alternatives does not change which box the arithmetic used', () => {
  const read = buildWith('https://exitcost.dev');
  const api = JSON.parse(read('api/escapes/airtable-to-baserow.json'));
  const chosen = api.alternative.box_alternatives.filter((a) => a.chosen);
  assert.equal(chosen.length, 1, 'exactly one alternative is the chosen box');
  assert.equal(chosen[0].provider, api.alternative.box.provider);
  assert.equal(chosen[0].monthly_usd, api.alternative.box.monthly_usd);
  // And it is genuinely the cheapest of them.
  const cheapest = [...api.alternative.box_alternatives].sort((a, b) => a.monthly_usd - b.monthly_usd)[0];
  assert.equal(cheapest.provider, api.alternative.box.provider,
    'the arithmetic must use the cheapest, whoever that is');
});

test('INTEGRITY: every provider listed actually meets the requirement', () => {
  const read = buildWith('https://exitcost.dev');
  const index = JSON.parse(read('api/index.json'));
  for (const e of index.escapes.slice(0, 8)) {
    const api = JSON.parse(read(`api/escapes/${e.slug}.json`));
    const req = api.alternative.requirements;
    for (const a of api.alternative.box_alternatives || []) {
      assert.ok(a.ram_gb >= (req.ram_gb || 0), `${e.slug}: ${a.provider} box is too small on RAM`);
      assert.ok(a.vcpu >= (req.vcpu || 0), `${e.slug}: ${a.provider} box is too small on vCPU`);
      assert.ok(a.disk_gb >= (req.disk_gb || 0), `${e.slug}: ${a.provider} box is too small on disk`);
    }
  }
});

test('root-level static files survive the rebuild that clears dist', () => {
  // A verification file dropped into dist by hand disappears on the next build,
  // which is how a verified property quietly unverifies weeks later.
  const read = buildWith('https://exitcost.dev');
  const staticDir = path.join(ROOT, 'site', 'static');
  const expected = fs.readdirSync(staticDir).filter((f) => f !== 'README.md');
  assert.ok(expected.length >= 1, 'nothing in site/static to check');
  for (const name of expected) {
    const out = path.join(DIST, name);
    assert.ok(fs.existsSync(out), `${name} did not reach the site root`);
    assert.equal(fs.readFileSync(out, 'utf8'), fs.readFileSync(path.join(staticDir, name), 'utf8'),
      `${name} was altered on the way through`);
  }
});

test('the Google verification token is served verbatim at the site root', () => {
  const read = buildWith('https://exitcost.dev');
  const file = fs.readdirSync(path.join(ROOT, 'site', 'static')).find((f) => /^google[0-9a-f]+\.html$/.test(f));
  assert.ok(file, 'no Google verification file present');
  const body = fs.readFileSync(path.join(DIST, file), 'utf8');
  assert.match(body, /^google-site-verification:/, 'Google requires the file contents unchanged');
  assert.ok(body.includes(file), 'the file must name itself, which is what Google checks');
});

test('the privacy policy exists and says what the publishing app does', () => {
  // Google's OAuth branding review rejects a policy that does not describe the
  // app's handling of Google user data.
  const read = buildWith('https://exitcost.dev');
  const html = read('privacy/index.html');
  const words = html.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).length;
  assert.ok(words > 300, `privacy policy is only ${words} words`);
  assert.match(html, /youtube\.upload/, 'must name the scope it requests');
  assert.match(html, /Limited Use/, 'must carry the Google API Limited Use declaration');
  assert.match(html, /no users other than us|handles no third-party Google user data/i,
    'must state whether it handles other people\'s Google data');
  assert.match(read('index.html'), /href="\/privacy\/"/, 'every page must link to it');
});
