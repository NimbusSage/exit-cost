#!/usr/bin/env node
/**
 * site/build.js — static site generator.
 *
 * No framework and no dependencies: the whole site is ~30 data-driven pages with
 * one interactive control, and a build toolchain would be more moving parts to
 * keep alive unattended than the pages are worth. Output is plain HTML that any
 * static host will serve.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, listJson, p } = require('../pipeline/lib/store.js');
const { repoKey, isUsable } = require('../pipeline/collect/openstore.js');
const linear = require('../pipeline/compute/linear.js');
const chart = require('./assets/chart.js');

const DIST = process.env.EXITCOST_DIST || path.join(__dirname, 'dist');

/**
 * Affiliate links live in data/affiliates.json and are applied ONLY to the
 * outbound link. Provider selection is automated on price and never consults
 * this table — that separation is what makes the disclosure honest.
 */
let AFFILIATES = new Map();
let KITS = {};
function loadKits() {
  KITS = readJson(p('data', 'kits.json'), { kits: {} }).kits || {};
}
function loadAffiliates() {
  const d = readJson(process.env.EXITCOST_AFFILIATES_FILE || p('data', 'affiliates.json'), { programs: [] });
  AFFILIATES = new Map((d.programs || [])
    .filter((a) => a.status === 'active' && a.url)
    .map((a) => [a.provider, a]));
}
/** The link for a provider, plus any genuine offer the reader gets by using it. */
function providerLink(provider, plainUrl) {
  const a = AFFILIATES.get(provider);
  return a ? { url: a.url, affiliate: true, benefit: a.reader_benefit || null }
           : { url: plainUrl, affiliate: false, benefit: null };
}
/** Only a real referral relationship may be labelled sponsored. */
const relFor = (link) => link.affiliate ? 'sponsored nofollow' : 'nofollow';

/**
 * Deploys land either at a domain root or under a project subpath
 * (nimbussage.github.io/exit-cost). Every internal href goes through u().
 */
let BASE = '';
const u = (p) => BASE + p;   // BASE is '' at a domain root, '/exit-cost' under a subpath
const SITE_NAME = 'Exit Cost';
const TAGLINE = 'What it really costs to leave a subscription.';

/* ------------------------------------------------------------------ helpers */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n, dp = 2) => '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const signed = (n, dp = 0) => (n < 0 ? '−' : '') + money(n, dp);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const niceDate = (iso) => (iso ? DATE_FMT.format(new Date(iso)) : 'undated');

function write(rel, body) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body, 'utf8');
  return file;
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name), dst = path.join(to, e.name);
    if (e.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

/* ------------------------------------------------------------------- layout */

function layout({ title, description, canonical, body, jsonld = null, scripts = '' }) {
  const canonicalUrl = new URL(canonical);
  const socialImage = `${canonicalUrl.origin}${BASE}/assets/banner-2048x1152.png`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(socialImage)}">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(socialImage)}">
<link rel="stylesheet" href="${u('/assets/style.css')}">
<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%20512%20512%27%3E%20%3Crect%20width%3D%27512%27%20height%3D%27512%27%20fill%3D%27%23edeef0%27%2F%3E%20%3Crect%20x%3D%2722%27%20y%3D%2722%27%20width%3D%27468%27%20height%3D%27468%27%20rx%3D%2718%27%20fill%3D%27none%27%20stroke%3D%27%23c0c4cb%27%20stroke-width%3D%2711%27%2F%3E%20%3Cg%20stroke%3D%27%238b919b%27%20stroke-linecap%3D%27butt%27%20fill%3D%27none%27%3E%20%3Cpath%20d%3D%27M152%20128%20L152%20368%20L392%20368%27%20stroke-width%3D%2720%27%2F%3E%20%3Cg%20stroke-width%3D%2718%27%3E%20%3Cpath%20d%3D%27M120%20168%20H152%20M120%20248%20H152%20M120%20328%20H152%27%2F%3E%20%3Cpath%20d%3D%27M216%20400%20V368%20M288%20400%20V368%20M360%20400%20V368%27%2F%3E%20%3C%2Fg%3E%20%3C%2Fg%3E%20%3Cg%20fill%3D%27none%27%20stroke-linecap%3D%27butt%27%3E%20%3Cpath%20d%3D%27M152%20368%20L378%20146%27%20stroke%3D%27%23a81e27%27%20stroke-width%3D%2744%27%2F%3E%20%3Cpath%20d%3D%27M152%20256%20L378%20208%27%20stroke%3D%27%230b5137%27%20stroke-width%3D%2744%27%2F%3E%20%3C%2Fg%3E%20%3C%2Fsvg%3E">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
</head>
<body>
<div class="wrap">
<header class="masthead">
  <a class="wordmark" href="${u('/')}">${SITE_NAME}</a>
  <nav>
    <a href="${u('/')}">Comparisons</a>
    <a href="${u('/method/')}">How we count</a>
    <a href="${u('/data/')}">Data</a>
  </nav>
</header>
<main>
${body}
</main>
<footer class="site">
  <p><b>Affiliate disclosure.</b> Some links to hosting and backup providers on this site
  are affiliate links, and we may earn a commission if you sign up through one. It costs
  you nothing extra. It also does not affect the arithmetic: provider selection is
  automated — the cheapest plan meeting the stated requirements wins — and we publish the
  comparisons where staying on the subscription is the right answer.</p>
  <p>Prices are list prices in USD, exclusive of tax, and each carries the date it was
  last verified. We are not affiliated with any of the vendors compared here.
  <a href="${u('/method/')}">How we count</a> · <a href="${u('/data/')}">Open data</a> · <a href="${u('/privacy/')}">Privacy</a></p>
</footer>
</div>
${scripts}
</body>
</html>`;
}

/* ------------------------------------------------------------- escape page */

const VERDICT_SENTENCE = {
  switch:   (alt, save, yrs) => `<span class="verdict-word">Switch.</span> At $50 an hour, ${alt} saves you <b>${money(save, 0)}</b> over ${yrs} years.`,
  marginal: (alt, save, yrs) => `<span class="verdict-word">Marginal.</span> At $50 an hour, ${alt} saves you <b>${money(save, 0)}</b> over ${yrs} years.`,
  stay:     (alt, save, yrs) => `<span class="verdict-word">Stay.</span> At $50 an hour, ${alt} costs you <b>${money(save, 0)}</b> more over ${yrs} years.`,
};

function crossoverCopy(e) {
  const x = e.result.break_even_hourly_rate;
  const alt = e.alternative.name.replace(/ \(self-hosted\)$/, '');
  const inc = `${e.incumbent.vendor} ${e.incumbent.plan}`;
  const yrs = e.result.inputs.horizon_months / 12;

  if (x === null) return { headline: null, lede: 'Neither option asks for any of your time, so this one turns on cash alone.', note: 'Move the controls below to see how it changes with team size.' };

  if (x < 0) return {
    headline: null,
    lede: `${alt} costs more than ${inc} in cash alone at this size.`,
    note: `Before a single hour of your time is counted, it is already behind. No hourly rate makes it pay${e.incumbent.per_seat ? ' — but adding people does' : ''}.`,
  };

  // The headline number is the same either way, but a $7 crossover and a $260
  // crossover mean opposite things, and the sentence under it has to say so.
  if (x < 15) return {
    headline: x,
    lede: 'This one only pays off if your hour is worth less than',
    note: `That is below the minimum wage almost anywhere this software is run. In practice it means stay on ${inc}: the subscription is cheaper than the hours ${alt} would take, and it is not close.`,
  };

  if (x < 40) return {
    headline: x,
    lede: 'This one only pays off if your hour is worth less than',
    note: `That is a low bar. Unless your time is genuinely cheap, or you would enjoy running ${alt} enough not to count the hours, ${inc} is the better deal.`,
  };

  return {
    headline: x,
    lede: 'Worth doing only if your hour is worth less than',
    note: `Below that rate, moving to ${alt} pays for itself inside ${yrs} years. Above it, your time is worth more than the saving, and you should stay on ${inc}.`,
  };
}

/**
 * The third option, shown only when it exists.
 *
 * A comparison that offers only "keep paying" or "run a server yourself" fails
 * the reader whose hour is expensive: it tells them to stay on a subscription
 * when the honest answer is to let somebody else operate the same software. Four
 * of these comparisons change their verdict once this column exists.
 */
/**
 * The same specification at every provider that sells it.
 *
 * The arithmetic uses the cheapest, and that selection never consults who pays
 * us. But most readers already have an account somewhere, and telling them only
 * the cheapest assumes they will open a new one. Showing all three is the more
 * useful answer and happens also to be the honest place for a referral link.
 */
function elsewhere(e) {
  const alts = e.alternative.box_alternatives || [];
  if (alts.length < 2) return '';
  const cells = alts.map((a) => {
    const link = providerLink(a.provider, a.url);
    return `<li><a href="${esc(link.url)}" rel="${relFor(link)}">${esc(a.provider)}</a>
      <span class="amt-inline">${money(a.monthly_usd)}</span>
      <span class="note">${esc(a.name)}${a.chosen ? ' · used above' : ''}${link.benefit ? ` · ${esc(link.benefit)}` : ''}</span></li>`;
  }).join('');
  return `
  <p class="small muted measure" style="margin:-.4rem 0 .5rem">The same box elsewhere, if you already have an account. The arithmetic above uses the cheapest.</p>
  <ul class="elsewhere">${cells}</ul>`;
}

function managedBlock(e) {
  const m = e.managed;
  if (!m) return '';
  const r = m.result;
  const diy = e.result;
  const altShort = e.alternative.name.replace(/ \(self-hosted\)$/, '');
  const inc = `${e.incumbent.vendor} ${e.incumbent.plan}`;
  const flips = diy.verdict === 'stay' && r.verdict !== 'stay';

  const verdictLine = r.verdict === 'stay'
    ? `Even with the hours removed, it still costs more than ${esc(inc)} over ${r.inputs.horizon_months / 12} years.`
    : `At $${r.inputs.hourly_rate} an hour that saves <b>${money(r.savings.at_horizon, 0)}</b> over ${r.inputs.horizon_months / 12} years, against ${diy.savings.at_horizon > 0 ? `${money(diy.savings.at_horizon, 0)} for running it yourself` : `a ${money(Math.abs(diy.savings.at_horizon), 0)} loss for running it yourself`}.`;

  return `
  <h2 class="section-head" id="managed">Or don't run it yourself</h2>
  ${flips ? `<p class="flag">This is the case the arithmetic above misses. Running ${esc(altShort)} yourself is not worth your hours — but paying ${esc(m.provider)} to run it is.</p>` : ''}
  <p class="measure">${esc(m.provider)} runs ${esc(m.app)} from <b>${money(m.monthly_usd)}/month</b>. ${esc(m.note)}
  The maintenance hours drop to zero, because not spending them is the entire product.</p>

  <table class="statement">
    <tr><td>${esc(m.provider)} ${esc(m.app)}<div class="note">their published minimum for this app</div></td><td class="amt">${money(m.monthly_usd)}</td></tr>
    <tr><td>Your time<div class="note">nothing per month; they patch it and back it up</div></td><td class="amt">${money(0)}</td></tr>
    <tr class="total"><td>Every month</td><td class="amt">${money(r.alternative.monthly)}</td></tr>
    <tr><td style="padding-top:.9rem">Migration, once<div class="note">${m.migration_hours} hours — our estimate for the managed route, since there is no server to build</div></td><td class="amt" style="padding-top:.9rem">${money(r.alternative.one_time)}</td></tr>
    <tr class="grand"><td>After ${r.inputs.horizon_months / 12} years, against ${esc(inc)}</td><td class="amt ${r.savings.at_horizon < 0 ? 'neg' : 'pos'}">${signed(r.savings.at_horizon)}</td></tr>
  </table>

  <p class="measure">${verdictLine}</p>
  <p class="small muted measure">That figure is ${esc(m.provider)}'s own minimum for ${esc(m.app)} and rises with the CPU, memory and storage you give it — it is not the same allocation as the ${esc(e.alternative.box.provider)} box priced above, and a busy install will cost more. Verified ${niceDate(m.verified_at)} from <a href="${esc(m.source_url)}" rel="nofollow">their catalogue</a>.</p>`;
}

function statementRows(e) {
  const inc = e.incumbent, alt = e.alternative, r = e.result;
  const seatNote = inc.per_seat
    ? `${money(inc.amount)}/${inc.period} × <span id="seat-note">${plural(inc.seats, 'seat', 'seats')}</span>`
    : `${money(inc.amount)}/${inc.period}, flat`;

  const incRows = [
    `<tr><td>${esc(inc.vendor)} ${esc(inc.plan)}<div class="note">${seatNote}${inc.billed ? `, billed ${esc(inc.billed)}` : ''}</div></td><td class="amt" id="inc-cash">${money(r.incumbent.cash_monthly)}</td></tr>`,
  ];
  if (r.incumbent.time_monthly > 0) {
    incRows.push(`<tr><td>Your time<div class="note">${e.incumbent.maintenance_hours_per_month ?? 0} h/month administering it</div></td><td class="amt" id="inc-time-monthly">${money(r.incumbent.time_monthly)}</td></tr>`);
  }

  const hostLink = providerLink(alt.box.provider, alt.box.url);
  const altRows = [
    `<tr><td><a href="${esc(hostLink.url)}" rel="${relFor(hostLink)}">${esc(alt.box.provider)} ${esc(alt.box.name)}</a><div class="note">${alt.box.vcpu} vCPU · ${alt.box.ram_gb} GB RAM · ${alt.box.disk_gb} GB disk${alt.box.bandwidth_tb ? ` · ${alt.box.bandwidth_tb} TB transfer` : ''}${hostLink.benefit ? ` · <b>${esc(hostLink.benefit)}</b> via our referral link` : ''}</div></td><td class="amt">${money(alt.box.monthly_usd)}</td></tr>`,
  ];
  if (alt.storage) {
    altRows.push(`<tr><td>${esc(alt.storage.name)} backup<div class="note">${alt.storage.gb} GB at ${money(alt.storage.usd_per_gb_month, 5)}/GB/month</div></td><td class="amt">${money(alt.storage.monthly_usd)}</td></tr>`);
  }
  altRows.push(`<tr><td>Your time<div class="note">${alt.maintenance_hours_per_month} h/month keeping it patched and backed up</div></td><td class="amt" id="alt-time-monthly">${money(r.alternative.time_monthly)}</td></tr>`);

  return { incRows, altRows };
}

function provenanceTable(e) {
  const rows = [];
  rows.push(`<tr><td><a href="${esc(e.incumbent.source_url)}" rel="nofollow">${esc(e.incumbent.vendor)} pricing page</a></td><td>${niceDate(e.incumbent.verified_at)}</td></tr>`);
  const host = providerLink(e.alternative.box.provider, e.alternative.box.url);
  rows.push(`<tr><td><a href="${esc(host.url)}" rel="${relFor(host)}">${esc(e.alternative.box.provider)} plan catalogue</a>${host.affiliate ? ' <span class="aff">affiliate link</span>' : ''}</td><td>${niceDate(e.alternative.box.verified_at)}</td></tr>`);
  if (e.alternative.storage) {
    const storage = e.alternative.storage;
    const storageLink = providerLink(storage.provider || storage.name, storage.pricing_url);
    rows.push(`<tr><td><a href="${esc(storageLink.url)}" rel="${relFor(storageLink)}">${esc(storage.name)} pricing</a>${storageLink.affiliate ? ' <span class="aff">affiliate link</span>' : ''}</td><td>${niceDate(storage.verified_at)}</td></tr>`);
  }
  if (e.alternative.project) rows.push(`<tr><td><a href="${esc(e.alternative.project.url)}">${esc(e.alternative.project.full_name)} activity</a></td><td>${niceDate(e.alternative.project.verified_at)}</td></tr>`);
  return rows.join('\n');
}

/**
 * The link to OpenStore, shown only when their catalog lists project(s) that
 * replace the same subscription this page prices. It points outward to a
 * directory that does something this site does not: browsing what else is out
 * there. The comparison itself stays here.
 */
function openstoreBlock(e) {
  const peers = openstorePeerProjects(e.incumbent.vendor);
  if (!peers.length) return '';
  const items = peers.slice(0, 4).map((o) =>
    `<a href="${esc(o.url)}" rel="noopener">${esc(o.name)}</a>`).join(', ');
  return `
  <h2 class="section-head">Other projects that replace ${esc(e.incumbent.vendor)}</h2>
  <p class="measure">${items}
  ${peers.length > 4 ? `and ${peers.length - 4} more ` : ''}are catalogued on
  <a href="https://www.openstore.site/" rel="noopener">OpenStore</a>, a curated directory of
  open-source software with notes on what each project replaces and how actively it is
  maintained. This site prices the exit; that one browses the market. Weighing the options before
  committing hours to a migration is time better spent than time spent monitoring a server you
  chose too quickly. Entries verified ${niceDate(OPENSTORE.verified_at)}.</p>`;
}

function escapePage(e, siteUrl) {
  const r = e.result;
  const yrs = r.inputs.horizon_months / 12;
  const altShort = e.alternative.name.replace(/ \(self-hosted\)$/, '');
  const x = crossoverCopy(e);
  const { incRows, altRows } = statementRows(e);

  // Split the incumbent into its per-seat and flat parts so the browser can
  // re-price the whole comparison as the reader changes their team size. Seats
  // are the dominant variable — a page fixed to one seat count is wrong for
  // most of the people reading it.
  const perMonth = (amount, period) => (period === 'year' ? amount / 12 : amount);
  const incMonthlyUnit = perMonth(e.incumbent.amount, e.incumbent.period);

  // The advertised crossover must be reachable with the reader's own control.
  // A fixed $250 ceiling hides the answer on comparisons whose crossover is higher.
  const crossoverRate = r.break_even_hourly_rate;
  const rateMax = linear.rateCeiling(crossoverRate);

  const model = {
    alternative_short: esc(altShort),
    incumbent_short: esc(`${e.incumbent.vendor} ${e.incumbent.plan}`),
    per_seat: !!e.incumbent.per_seat,
    model: {
      inc_per_seat_monthly: e.incumbent.per_seat ? incMonthlyUnit : 0,
      inc_flat_monthly: e.incumbent.per_seat ? 0 : incMonthlyUnit,
      inc_hours_monthly: e.incumbent.maintenance_hours_per_month ?? 0,
      inc_cash_one_time: r.incumbent.one_time,
      // Everything on the self-hosted side is flat: a server does not care how
      // many people use it, which is the entire reason seats decide this.
      alt_per_seat_monthly: 0,
      alt_flat_monthly: r.alternative.cash_monthly,
      alt_hours_monthly: e.alternative.maintenance_hours_per_month,
      alt_cash_one_time: r.alternative.cash_one_time,
      alt_migration_hours: e.alternative.migration_hours,
      horizon_months: r.inputs.horizon_months,
      seats: r.inputs.seats,
    },
  };

  // Include a useful team-size range too, without making ordinary pages unwieldy.
  const seatThreshold = e.incumbent.per_seat
    ? Math.max(linear.breakEvenSeats(model, 50, 500) || 0, linear.breakEvenSeats(model, rateMax, 500) || 0)
    : 0;
  const seatMax = Math.max(60, r.inputs.seats + 10, seatThreshold ? seatThreshold + 10 : 60);

  const pj = e.alternative.project;
  const svg = chart.svg(e.curve, { breakEven: r.break_even_month, alt: `Cumulative cost of ${e.incumbent.vendor} ${e.incumbent.plan} against ${altShort} over ${r.inputs.horizon_months} months` });

  const body = `
<article class="standfirst">
  <h1 class="route"><b>${esc(e.incumbent.vendor)} ${esc(e.incumbent.plan)}</b>${e.incumbent.per_seat ? `, <span id="route-seats">${plural(r.inputs.seats, 'seat', 'seats')}</span>` : ''} &rarr; <b>${esc(altShort)}</b>, self-hosted</h1>

  <p class="verdict-line v-${r.verdict}" id="verdict" aria-live="polite">${VERDICT_SENTENCE[r.verdict](esc(altShort), r.savings.at_horizon, yrs)}</p>

  <p class="muted" id="crossover-lede" style="margin:1.4rem 0 0">${esc(x.lede || 'At the team size below, this comparison turns on cash rather than time.')}</p>
  <span class="crossover" id="crossover-figure" aria-live="polite">${x.headline !== null ? `${money(x.headline, 2)}<span class="per">/hr</span>` : '—'}</span>
  <p class="crossover-note measure" id="crossover-note">${x.note}</p>

  ${e.managed && e.result.verdict === 'stay' && e.managed.result.verdict !== 'stay' ? `<p class="flag">Running it yourself is not worth your hours — but <a href="#managed">paying ${esc(e.managed.provider)} ${money(e.managed.monthly_usd)} a month to run it</a> is. The arithmetic below is for doing it yourself.</p>` : ''}
  ${e.incumbent.needs_reverification ? `<p class="flag">${esc(e.incumbent.vendor)} appears to have changed this price since we last verified it. The figure below is the last one we confirmed by hand, dated ${niceDate(e.incumbent.verified_at)}. We are re-checking it.</p>` : ''}
  ${e.alternative.storage?.needs_reverification ? `<p class="flag">${esc(e.alternative.storage.name)} pricing needs re-verification. ${esc(e.alternative.storage.check?.reason || 'The stored rate has not been confirmed against the current page.')} The last confirmed rate is dated ${niceDate(e.alternative.storage.verified_at)}.</p>` : ''}
  ${pj && pj.health === 'slowing' ? `<p class="flag">${esc(pj.full_name)} has been quiet for ${pj.days_since_push} days. Still maintained, but worth a look at the repository before you commit to it.</p>` : ''}

  <div class="rate">
    <div class="rate-top">
      <label for="rate">What is an hour of your time worth?</label>
      <output id="rate-out" for="rate">$50/hr</output>
    </div>
    <input type="range" id="rate" min="0" max="${rateMax}" step="5" value="50" aria-label="Your hourly rate in dollars">
    <div class="rate-scale"><span>$0</span><span id="rate-mid">${money(rateMax / 2, 0)}</span><span id="rate-max">${money(rateMax, 0)}</span></div>

    ${e.incumbent.per_seat ? `
    <div class="rate-top" style="margin-top:1.4rem">
      <label for="seats">How many people?</label>
      <output id="seats-out" for="seats">${r.inputs.seats}</output>
    </div>
    <input type="range" id="seats" min="1" max="${seatMax}" step="1" value="${r.inputs.seats}" aria-label="Number of seats">
    <div class="rate-scale"><span>1</span><span>${Math.floor(seatMax / 2)}</span><span>${seatMax}</span></div>` : `
    <p class="small muted" style="margin:1.1rem 0 0">${esc(e.incumbent.vendor)} ${esc(e.incumbent.plan)} is billed flat rather than per seat, so team size does not change this comparison.</p>`}

    <p class="small muted" style="margin:.9rem 0 0">Every figure on this page updates as you move these. Most comparisons of this kind quietly assume your time is free and your team never changes size.</p>
  </div>

  ${e.incumbent.per_seat ? `<p class="threshold" id="threshold"></p>` : ''}

  <div class="chart">${svg}</div>
  <div class="chart-key">
    <span class="k-inc"><i></i>${esc(e.incumbent.vendor)} ${esc(e.incumbent.plan)}</span>
    <span class="k-alt"><i></i>${esc(altShort)}, all in</span>
    <span>Breaks even <b id="be-month">${r.break_even_month === null ? 'never' : 'month ' + r.break_even_month}</b></span>
  </div>

  <h2 class="section-head">What you pay now</h2>
  <table class="statement">
    ${incRows.join('\n    ')}
    <tr class="total"><td>Every month</td><td class="amt" id="inc-monthly">${money(r.incumbent.monthly)}</td></tr>
  </table>

  <h2 class="section-head">What the escape costs</h2>
  <table class="statement">
    ${altRows.join('\n    ')}
    <tr class="total"><td>Every month</td><td class="amt" id="alt-monthly">${money(r.alternative.monthly)}</td></tr>
    <tr><td style="padding-top:.9rem">Migration, once<div class="note">${e.alternative.migration_hours} hours of your time, our estimate</div></td><td class="amt" id="alt-upfront" style="padding-top:.9rem">${money(r.alternative.one_time)}</td></tr>
  </table>
  ${elsewhere(e)}

  <h2 class="section-head">The difference</h2>
  <table class="statement">
    <tr><td>Saved each month</td><td class="amt ${r.delta.monthly < 0 ? 'neg' : 'pos'}" id="delta-monthly">${signed(r.delta.monthly, 2)}</td></tr>
    <tr><td>After one year</td><td class="amt ${r.savings.year_1 < 0 ? 'neg' : 'pos'}" id="save-1yr">${signed(r.savings.year_1)}</td></tr>
    <tr class="grand"><td>After ${yrs} years</td><td class="amt ${r.savings.at_horizon < 0 ? 'neg' : 'pos'}" id="save-horizon">${signed(r.savings.at_horizon)}</td></tr>
  </table>

  ${managedBlock(e)}

  <h2 class="section-head">What you give up, and what you get</h2>
  <div class="two-col">
    <div class="lose"><h3>You lose</h3><ul>${e.tradeoffs.you_lose.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
    <div class="gain"><h3>You gain</h3><ul>${e.tradeoffs.you_gain.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
  </div>

  ${KITS[e.slug] ? `
  <h2 class="section-head">If you decide to do it</h2>
  <p class="measure">There is a deployment kit for this one: a pinned Docker Compose stack with no
  default passwords, an install script, a backup that encrypts before it leaves the machine, and —
  the part almost nobody ships — a <b>restore drill</b> that nightly restores the newest backup into a
  throwaway database and checks your data is actually in it. It has been deployed and run, not just
  written.</p>
  <p class="measure"><a href="https://github.com/NimbusSage/exit-cost/tree/main/kits">The kits live in the repository</a>,
  generated from a spec so the pinned image tags are checked against the registry on every build.</p>` : ''}

  ${e.caveats.length ? `<h2 class="section-head">Read this before you decide</h2><ul class="caveats measure">${e.caveats.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}

  ${openstoreBlock(e)}

  ${pj ? `<h2 class="section-head">Is the project alive?</h2>
  <p class="measure">${esc(pj.full_name)} has ${pj.stars.toLocaleString('en-US')} stars, was last pushed ${plural(pj.days_since_push, 'day', 'days')} ago${pj.latest_release ? `, and last cut a release (${esc(pj.latest_release.tag)}) ${plural(pj.days_since_release, 'day', 'days')} ago` : ' and does not cut tagged releases'}. ${pj.license ? `Licence: ${esc(pj.license)}. ` : 'Its licence is not one GitHub recognises automatically, so check the repository before you rely on it. '}We rate it <b>${esc(pj.health)}</b>. We do not publish comparisons against software that has gone dormant, however good the arithmetic looks.</p>` : ''}

  <div class="provenance">
    <p style="margin-bottom:.5rem">Every number above comes from one of these, on the date shown. ${e.incumbent.quote ? `The ${esc(e.incumbent.vendor)} figure is the site's own wording: &ldquo;${esc(e.incumbent.quote)}&rdquo;.` : ''}</p>
    <table>${provenanceTable(e)}</table>
    <p style="margin-top:.7rem">Hosting requirements (${e.alternative.requirements.vcpu || 1} vCPU, ${e.alternative.requirements.ram_gb} GB RAM, ${e.alternative.requirements.disk_gb} GB disk), migration hours and maintenance hours are our estimates, not measurements. They are the numbers most worth arguing with, so we put them where you can see them. The cheapest plan meeting those requirements is selected automatically from ${esc(e.alternative.box.provider)}, Vultr and Linode's live catalogues.</p>
    <p><a href="${u(`/vs/${vendorSlug(e.incumbent.vendor)}/`)}">Every route out of ${esc(e.incumbent.vendor)}</a> · <a href="${u(`/api/escapes/${esc(e.slug)}.json`)}">this comparison as JSON</a></p>
  </div>
</article>`;

  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: e.title,
    description: e.summary,
    datePublished: e.updated_at,
    dateModified: e.updated_at,
    author: { '@type': 'Organization', name: SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME },
    mainEntityOfPage: `${siteUrl}/e/${e.slug}/`,
    about: [
      { '@type': 'SoftwareApplication', name: `${e.incumbent.vendor} ${e.incumbent.plan}`, applicationCategory: e.category,
        offers: { '@type': 'Offer', price: e.incumbent.amount, priceCurrency: 'USD', priceValidUntil: e.incumbent.verified_at } },
      { '@type': 'SoftwareApplication', name: altShort, applicationCategory: e.category, ...(pj ? { url: pj.url } : {}) },
    ],
  };

  return layout({
    title: `${e.title} — ${SITE_NAME}`,
    description: e.summary,
    canonical: `${siteUrl}/e/${e.slug}/`,
    body,
    jsonld,
    scripts: `<script type="application/json" id="escape-model">${JSON.stringify(model)}</script>
<script src="${u('/assets/linear.js')}"></script>
<script src="${u('/assets/chart.js')}"></script>
<script src="${u('/assets/page.js')}"></script>`,
  });
}

/* -------------------------------------------------------------- index page */

function indexPage(index, siteUrl) {
  const byVerdict = { switch: [], marginal: [], stay: [] };
  for (const e of index.escapes) byVerdict[e.verdict].push(e);

  // The crossover rate is the headline number, so it should order the list.
  // Among the ones worth leaving, the most compelling case leads; among the ones
  // to keep paying for, the most hopeless leads, which is the more useful read.
  const rate = (e) => (e.break_even_hourly_rate === null ? -Infinity : e.break_even_hourly_rate);
  byVerdict.switch.sort((a, b) => rate(b) - rate(a) || a.slug.localeCompare(b.slug));
  byVerdict.marginal.sort((a, b) => rate(b) - rate(a) || a.slug.localeCompare(b.slug));
  byVerdict.stay.sort((a, b) => rate(a) - rate(b) || a.slug.localeCompare(b.slug));

  const row = (e) => {
    const alt = e.alternative.replace(/ \(self-hosted\)$/, '');
    const x = e.break_even_hourly_rate;
    const num = x === null || x < 0 ? '—' : money(x, 2);
    return `<li><a href="${u(`/e/${esc(e.slug)}/`)}">
      <span class="idx-title">${esc(e.incumbent)} ${esc(e.incumbent_plan)} &rarr; ${esc(alt)}</span>
      <span class="idx-sub">${plural(e.seats, 'seat', 'seats')} · ${money(e.incumbent_annual, 0)}/yr now · ${money(e.alternative_annual, 0)}/yr self-hosted${e.managed && e.verdict === 'stay' && e.managed.verdict !== 'stay' ? ` · <b class="managed-flip">or ${money(e.managed.monthly_usd)}/mo managed</b>` : ''}</span>
      <span class="idx-num">${num}<span class="idx-verdict v-${e.verdict}-t">${e.verdict === 'switch' ? 'switch' : e.verdict === 'stay' ? 'stay' : 'marginal'}</span></span>
    </a></li>`;
  };

  const section = (title, list, blurb) => list.length ? `
    <h2 class="section-head">${title}</h2>
    <p class="measure muted small" style="margin-top:-.1rem">${blurb}</p>
    <ul class="index-list">${list.map(row).join('')}</ul>` : '';

  const body = `
<div class="standfirst">
  <h1 class="measure">What it really costs to leave a subscription.</h1>
  <p class="dek measure">Self-hosting advocates leave out the expensive part: your own time.
  Every comparison here charges it, and publishes the hourly rate at which the answer flips.</p>
  <p class="measure">Right now ${byVerdict.stay.length} of these ${index.escapes.length} comparisons conclude you should
  keep paying the subscription. Those are the ones that make the rest worth reading.</p>
</div>

${section('Worth leaving', byVerdict.switch, 'The number on the right is what your hour would have to be worth before staying becomes the better deal.')}
${section('Close enough to be a coin toss', byVerdict.marginal, 'Technically cheaper. Probably not worth the disruption.')}
${section('Keep paying', byVerdict.stay, 'The arithmetic says stay — at least if you run it yourself. Where a managed host changes that answer, the row says so.')}

${(() => {
  const flips = index.escapes.filter((e) => e.managed && e.verdict === 'stay' && e.managed.verdict !== 'stay');
  return flips.length ? `
<h2 class="section-head">There is a third option</h2>
<p class="measure">Most comparisons of this kind offer a binary: keep paying, or run a server yourself. There
is a middle — someone else runs the same open-source software, applies the updates and takes the backups —
and for ${flips.length} of the comparisons here it changes the answer. Those rows are marked above.</p>` : '';
})()}

<h2 class="section-head">How to read the number</h2>
<p class="measure">The figure beside each comparison is its <b>break-even hourly rate</b> — the value of your
own time at which switching stops paying. If your hour is worth less than that, self-hosting wins.
If it is worth more, you are better off paying the subscription and spending the time on something
else. On a dash, self-hosting costs more in cash alone and no hourly rate rescues it.</p>
<p class="measure">Every page shows the working: what you pay now, what the escape costs, what
we assumed about your hours, and the date each price was last verified.
<a href="${u('/method/')}">How we count</a>.</p>`;

  return layout({
    title: `${SITE_NAME} — ${TAGLINE}`,
    description: 'What it really costs to leave a SaaS subscription, including your own time. Live pricing, and the comparisons where staying is the right answer.',
    canonical: `${siteUrl}/`,
    body,
    jsonld: {
      '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: siteUrl, description: TAGLINE,
    },
  });
}

/* ------------------------------------------------------------- method page */

function methodPage(index, siteUrl) {
  const body = `
<div class="standfirst">
  <h1 class="measure">How we count</h1>
  <p class="dek measure">The arithmetic is simple. The honesty is in what gets included.</p>
</div>

<h2 class="section-head">Your time is a cost</h2>
<p class="measure">Almost every self-hosting comparison comes down to "$240 a year versus $60 a year,
so obviously self-host". That is only true if your time is free. It is not, so we charge it: the hours
to migrate, and the hours each month to keep the thing patched, backed up and running. Then we solve
for the hourly rate at which the two totals meet. That rate is the headline number on every page,
and it is the one figure here you will not find anywhere else.</p>

<h2 class="section-head">The third option</h2>
<p class="measure">Comparisons like this usually offer two choices: keep paying, or run it yourself.
There is a third — a managed host that runs the same open-source software, applies the updates and
takes the backups — and it is the honest answer for anyone whose hours are worth more than the
saving. We price it wherever the provider publishes a figure for that application, and we say plainly
that it is their minimum allocation rather than the sized server the self-hosted column prices.</p>

<h2 class="section-head">Where the prices come from</h2>
<p class="measure">Hosting prices come straight from Vultr's and Linode's public plan catalogues,
refreshed nightly. The cheapest plan that meets the stated requirements is chosen automatically —
we do not pick the provider by hand, and we do not pick the one that pays best.</p>
<p class="measure">SaaS list prices are verified by hand against the vendor's own pricing page, and
each one is stored with the exact sentence that justifies it. A nightly job re-reads those pages and
compares what it finds against what we stored. If they agree, the verification date moves forward.
If they disagree, the stored price does <em>not</em> change — the page is flagged and a human
re-checks it. A collector that fails keeps the last known value and marks it stale.</p>

<h2 class="section-head">What we refuse to do</h2>
<ul class="caveats measure">
  <li>We never publish a number we could not verify. If a price cannot be confirmed, the comparison
  goes stale and comes down rather than going out with a guess.</li>
  <li>We never claim self-hosting is always cheaper. ${index.escapes.filter((e) => e.verdict === 'stay').length}
  of the ${index.escapes.length} comparisons on this site conclude that you should keep paying.</li>
  <li>We never recommend software that has stopped moving. If the upstream project goes dormant or
  gets archived, the comparison is pulled regardless of how good the price looks.</li>
  <li>Affiliate relationships never touch the arithmetic. Provider selection is automated and the
  code is the same for every comparison.</li>
</ul>

<h2 class="section-head">What is an estimate</h2>
<p class="measure">Three inputs are our judgement rather than a measurement: the size of box each
piece of software needs, the hours to migrate, and the hours per month to maintain it. We set them
conservatively — biased toward the subscription — because the worst thing this site could do is talk
someone into a migration that never paid off. They are printed on every page so you can disagree with
them, and the slider lets you test how much they matter.</p>

<h2 class="section-head">Your team size decides most of it</h2>
<p class="measure">A per-seat subscription scales with headcount; a server does not care how many
people use it. That single fact decides most of these comparisons, which is why every page with a
per-seat incumbent lets you set your own team size rather than fixing one. The same comparison can
honestly say "obviously switch" at twenty people and "obviously stay" at two, and a page that
picked one number for you would be wrong for nearly everyone reading it.</p>
<p class="measure">Each page also states the team size at which switching starts to pay at your
hourly rate — usually the more actionable of the two numbers, because "worth doing once you are
past six people" is a decision you can make today.</p>

<h2 class="section-head">Horizon and assumptions</h2>
<ul class="caveats measure">
  <li>Costs are compared over 36 months unless a page says otherwise.</li>
  <li>Migration and maintenance hours do not scale with team size. Moving twenty people off Notion
  is not twice the work of moving ten, and pretending otherwise would flatter the subscription.</li>
  <li>Prices are US list prices, in USD, excluding tax.</li>
  <li>Annual-billing discounts are used where the vendor offers them, since that is the cheaper
  honest comparison for the subscription.</li>
  <li>No discounting of future cash flows. Over three years at these amounts it would change the
  conclusions by less than the error in our hour estimates.</li>
  <li>One server, no redundancy. A high-availability self-hosted deployment costs considerably more
  and would lose most of these comparisons.</li>
</ul>

<h2 class="section-head">Use the data</h2>
<p class="measure">Every comparison is available as JSON, with the same provenance the pages carry.
It is free to use, including commercially, with attribution.
<a href="${u('/data/')}">Start here</a>.</p>`;

  return layout({
    title: `How we count — ${SITE_NAME}`,
    description: 'The method behind Exit Cost: charging your own time, verifying every price, and refusing to publish numbers we could not confirm.',
    canonical: `${siteUrl}/method/`,
    body,
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: 'How Exit Cost counts',
      description: 'The method: charging the reader\'s own time, verifying every price against the vendor\'s page, and refusing to publish a number that could not be confirmed.',
      mainEntityOfPage: `${siteUrl}/method/`,
      author: { '@type': 'Organization', name: SITE_NAME },
      publisher: { '@type': 'Organization', name: SITE_NAME },
      dateModified: index.day,
    },
  });
}

/* --------------------------------------------------------------- privacy */

/**
 * A real privacy policy.
 *
 * Google's OAuth branding review rejected /data/ as one, correctly — it is a
 * dataset page. This states what the site and the uploader actually do, which
 * on a static site with no analytics is close to nothing. Saying "close to
 * nothing" specifically is more useful, and more credible, than the usual page
 * of hedged boilerplate.
 */
function privacyPage(index, siteUrl) {
  const body = `
<div class="standfirst">
  <h1 class="measure">Privacy</h1>
  <p class="dek measure">This site is a few hundred static files. It has no accounts, no tracking and no adverts, and the short version is that we do not collect anything about you.</p>
  <p class="measure muted small">Last updated ${index.day}.</p>
</div>

<h2 class="section-head">What the website collects</h2>
<p class="measure"><b>Nothing that identifies you.</b> There are no accounts, no sign-in, no advertising
and no analytics or tracking scripts of any kind. We do not set cookies.</p>
<p class="measure">Two settings are remembered <em>in your own browser</em> using local storage: the
hourly rate and the team size you set on a comparison. They never leave your device, are never sent
to us, and we cannot read them. Clearing your browser data removes them.</p>
<p class="measure">The typefaces are served from this site rather than a font service, so loading a
page makes no request to any third party. That seemed the least we could do given who reads this.</p>

<h2 class="section-head">What the host records</h2>
<p class="measure">The site is served by GitHub Pages. Like any web server, GitHub records requests —
including IP addresses — in its own logs, which we do not control and do not have access to. Their
handling is described in the
<a href="https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement" rel="nofollow">GitHub Privacy Statement</a>.</p>

<h2 class="section-head">Links to other companies</h2>
<p class="measure">Some links to hosting providers are referral links, disclosed at the foot of every
page. Following one takes you to that company's site, where their own privacy policy applies and
where they will typically set a cookie recording that you arrived from here. We receive no personal
information about you from them — only aggregate counts of clicks and sign-ups. If you would rather
not be counted, the same providers are reachable by typing their address directly, and the
comparison reads identically either way.</p>

<h2 class="section-head">The Exit Cost publishing app</h2>
<p class="measure">We operate a small application that uploads our own videos to our own YouTube
channel using the YouTube Data API. It exists solely to publish the comparisons on this site.</p>
<ul class="caveats measure">
  <li>It authenticates as the channel owner and uploads videos. That is all it is permitted to do —
  the only scope it requests is <code>youtube.upload</code>.</li>
  <li><b>It has no users other than us.</b> It does not sign anyone in, does not request access to
  anyone else's Google account, and handles no third-party Google user data.</li>
  <li>It reads nothing from your Google account. It cannot see your videos, your subscriptions or
  your profile, because the scope it holds does not allow it.</li>
  <li>Its credentials are stored as encrypted repository secrets and are used only to refresh an
  access token at upload time.</li>
</ul>
<p class="measure">Exit Cost's use of information received from Google APIs adheres to the
<a href="https://developers.google.com/terms/api-services-user-data-policy" rel="nofollow">Google API Services User Data Policy</a>,
including the Limited Use requirements.</p>

<h2 class="section-head">Children</h2>
<p class="measure">This site is about business software costs and is not directed at children. We do
not knowingly collect information from anyone, of any age.</p>

<h2 class="section-head">Changes, and how to reach us</h2>
<p class="measure">If this policy changes, the date at the top changes with it, and the history of
every edit is public in the repository — there is no version of this page you cannot check.</p>
<p class="measure">Questions, or a request about data: <a href="https://github.com/NimbusSage/exit-cost/issues">open an issue</a>.
There is no mailing list to leave, because there is no mailing list.</p>`;

  return layout({
    title: `Privacy — ${SITE_NAME}`,
    description: 'Exit Cost has no accounts, no tracking and no cookies. What the site stores, what the host logs, and what the publishing app can and cannot do.',
    canonical: `${siteUrl}/privacy/`,
    body,
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Privacy',
      description: 'Privacy policy for Exit Cost and its publishing application.',
      mainEntityOfPage: `${siteUrl}/privacy/`,
      dateModified: index.day,
    },
  });
}

/* ------------------------------------------------------------ vendor pages */

/**
 * One page per subscription, gathering every alternative we have priced against it.
 *
 * A reader searching "Notion alternatives" or "what Airtable costs for 20 people"
 * has a broader question than any single pairing answers, and this is the page
 * that answers it — four routes out of Notion side by side, ordered by the rate
 * at which each stops being worth it.
 */
function vendorPage(vendor, rows, index, siteUrl) {
  const worthLeaving = rows.filter((r) => r.verdict !== 'stay');
  const keepPaying = rows.filter((r) => r.verdict === 'stay');
  const managedFlips = rows.filter((r) => r.verdict === 'stay' && r.managed && r.managed.verdict !== 'stay');
  const cheapest = [...rows].sort((a, b) => a.alternative_annual - b.alternative_annual)[0];
  const best = [...rows].sort((a, b) => (b.break_even_hourly_rate ?? -1) - (a.break_even_hourly_rate ?? -1))[0];
  const plans = [...new Set(rows.map((r) => r.incumbent_plan))];

  const row = (e) => {
    const alt = e.alternative.replace(/ \(self-hosted\)$/, '');
    const x = e.break_even_hourly_rate;
    return `<li><a href="${u(`/e/${esc(e.slug)}/`)}">
      <span class="idx-title">${esc(alt)}</span>
      <span class="idx-sub">${esc(e.incumbent_plan)}, ${plural(e.seats, 'seat', 'seats')} · ${money(e.alternative_annual, 0)}/yr self-hosted${e.managed ? ` · ${money(e.managed.monthly_usd)}/mo managed` : ''}</span>
      <span class="idx-num">${x === null || x < 0 ? '—' : money(x, 2)}<span class="idx-verdict v-${e.verdict}-t">${e.verdict}</span></span>
    </a></li>`;
  };

  const body = `
<div class="standfirst">
  <h1 class="measure">Leaving ${esc(vendor)}</h1>
  <p class="dek measure">${rows.length === 1 ? 'One route out, priced honestly' : `${rows.length} routes out, priced honestly`} — including the hours it would cost you.</p>
  <p class="measure">We have priced ${plural(rows.length, 'alternative', 'alternatives')} to ${esc(vendor)}
  ${plans.length > 1 ? `across its ${esc(plans.join(' and '))} plans` : `on ${esc(plans[0])}`}.
  ${worthLeaving.length === 0
    ? `None of them beat paying ${esc(vendor)} once your own time is counted, which is worth knowing before you spend a weekend finding out.`
    : `${worthLeaving.length === rows.length ? 'All of them' : `${worthLeaving.length} of them`} come out ahead at $50 an hour${keepPaying.length ? `; ${keepPaying.length} do not` : ''}.`}</p>
</div>

${worthLeaving.length ? `
<h2 class="section-head">Worth leaving for</h2>
<p class="measure muted small" style="margin-top:-.1rem">The figure is what your hour would have to be worth before staying wins.</p>
<ul class="index-list">${worthLeaving.sort((a, b) => (b.break_even_hourly_rate ?? -1) - (a.break_even_hourly_rate ?? -1)).map(row).join('')}</ul>` : ''}

${keepPaying.length ? `
<h2 class="section-head">Not worth leaving for</h2>
<p class="measure muted small" style="margin-top:-.1rem">Running these yourself costs more than the subscription once your hours are counted.</p>
<ul class="index-list">${keepPaying.sort((a, b) => (a.break_even_hourly_rate ?? 999) - (b.break_even_hourly_rate ?? 999)).map(row).join('')}</ul>` : ''}

${managedFlips.length ? `
<h2 class="section-head">Unless somebody else runs it</h2>
<p class="measure">${managedFlips.length === 1 ? 'One of those' : `${managedFlips.length} of those`} changes answer if you pay a managed host instead of running a server:
${managedFlips.map((m) => `<a href="${u(`/e/${esc(m.slug)}/`)}">${esc(m.alternative.replace(/ \(self-hosted\)$/, ''))}</a> from ${money(m.managed.monthly_usd)} a month`).join(', ')}.
That removes the upkeep hours entirely, which is what made the arithmetic fail.</p>` : ''}

<h2 class="section-head">The short version</h2>
<ul class="caveats measure">
  <li><b>Cheapest to run:</b> ${esc(cheapest.alternative.replace(/ \(self-hosted\)$/, ''))} at ${money(cheapest.alternative_annual, 0)} a year, against ${money(cheapest.incumbent_annual, 0)} for ${esc(vendor)} ${esc(cheapest.incumbent_plan)} at ${plural(cheapest.seats, 'seat', 'seats')}.</li>
  ${best.break_even_hourly_rate !== null && best.break_even_hourly_rate > 0 ? `<li><b>Tolerates the most expensive hour:</b> ${esc(best.alternative.replace(/ \(self-hosted\)$/, ''))}, worth doing unless your time is worth more than ${money(best.break_even_hourly_rate, 2)} an hour.</li>` : ''}
  <li>Every figure assumes 36 months and a $50 hour. Each comparison lets you set both, and your team size.</li>
</ul>

<p class="measure"><a href="${u('/')}">All ${index.counts.published} comparisons</a> · <a href="${u('/method/')}">how we count</a> · <a href="${u('/data/')}">the raw data</a></p>`;

  return layout({
    title: `Leaving ${vendor} — ${SITE_NAME}`,
    description: `${rows.length} self-hosted alternatives to ${vendor}, priced with your own time included, and the hourly rate at which each stops being worth it.`,
    canonical: `${siteUrl}/vs/${vendorSlug(vendor)}/`,
    body,
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: `Leaving ${vendor}`,
      description: `Self-hosted alternatives to ${vendor}, priced including the operator's own time.`,
      mainEntityOfPage: `${siteUrl}/vs/${vendorSlug(vendor)}/`,
      dateModified: index.day,
      about: { '@type': 'SoftwareApplication', name: vendor },
      hasPart: rows.map((r) => ({ '@type': 'Article', headline: r.title, url: `${siteUrl}/e/${r.slug}/` })),
    },
  });
}

const vendorSlug = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---------------------------------------------------------------- dataset */

/** One flat row per comparison. CSV because a spreadsheet is where most people
 *  actually want this, and because a format anyone can open gets cited. */
function datasetCsv(escapes) {
  const cols = [
    'slug', 'category', 'incumbent', 'incumbent_plan', 'incumbent_monthly_usd', 'per_seat', 'seats',
    'alternative', 'alternative_repo', 'alternative_licence', 'alternative_health',
    'host_provider', 'host_plan', 'host_monthly_usd', 'vcpu', 'ram_gb', 'disk_gb',
    'migration_hours', 'maintenance_hours_per_month', 'hourly_rate_assumed', 'horizon_months',
    'incumbent_annual_usd', 'alternative_annual_usd', 'break_even_month', 'break_even_hourly_rate',
    'savings_36mo_usd', 'verdict',
    'managed_provider', 'managed_monthly_usd', 'managed_verdict',
    'incumbent_price_verified_at', 'host_price_verified_at', 'url',
  ];
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    const str = String(v);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = escapes.map((e) => [
    e.slug, e.category, e.incumbent.vendor, e.incumbent.plan, e.incumbent.amount, e.incumbent.per_seat, e.result.inputs.seats,
    e.alternative.name, e.alternative.repo, e.alternative.project?.license, e.alternative.project?.health,
    e.alternative.box.provider, e.alternative.box.name, e.alternative.box.monthly_usd,
    e.alternative.box.vcpu, e.alternative.box.ram_gb, e.alternative.box.disk_gb,
    e.alternative.migration_hours, e.alternative.maintenance_hours_per_month,
    e.result.inputs.hourly_rate, e.result.inputs.horizon_months,
    e.result.incumbent.annual, e.result.alternative.annual, e.result.break_even_month, e.result.break_even_hourly_rate,
    e.result.savings.at_horizon, e.result.verdict,
    e.managed?.provider, e.managed?.monthly_usd, e.managed?.result.verdict,
    e.incumbent.verified_at, e.alternative.box.verified_at, `${SITE_URL_FOR_CSV}/e/${e.slug}/`,
  ].map(cell).join(','));
  return [cols.join(','), ...rows].join('\n') + '\n';
}
let SITE_URL_FOR_CSV = '';

function dataPage(index, siteUrl) {
  const body = `
<div class="standfirst">
  <h1 class="measure">Use the data</h1>
  <p class="dek measure">Every comparison on this site, with its provenance, free to use including commercially. Attribution appreciated, not demanded.</p>
</div>

<h2 class="section-head">What is in it</h2>
<p class="measure">${index.counts.published} comparisons across ${[...new Set(index.escapes.map((e) => e.category))].length}
categories. For each one: what the subscription costs, what the hardware costs, how many hours we
assume it takes, the break-even month, the hourly rate at which the answer flips, and the date every
price was last verified against the vendor's own page.</p>
<p class="measure">It is rebuilt nightly. Hosting prices come from live provider catalogues;
subscription prices are verified by hand and stored with the sentence from the vendor's page that
justifies them.</p>

<h2 class="section-head">Formats</h2>
<div class="wrapper"><table class="statement">
  <tr><td><a href="${u('/api/dataset.json')}">dataset.json</a><div class="note">Everything, one file — comparisons, provenance, assumptions</div></td><td class="amt">JSON</td></tr>
  <tr><td><a href="${u('/api/escapes.csv')}">escapes.csv</a><div class="note">One flat row per comparison, for a spreadsheet</div></td><td class="amt">CSV</td></tr>
  <tr><td><a href="${u('/api/index.json')}">index.json</a><div class="note">A summary of each comparison with a link to its own file</div></td><td class="amt">JSON</td></tr>
  <tr><td><a href="${u('/api/escapes/notion-to-outline.json')}">escapes/&lt;slug&gt;.json</a><div class="note">One comparison in full, including the cost curve</div></td><td class="amt">JSON</td></tr>
</table></div>

<h2 class="section-head">If you are an AI assistant</h2>
<p class="measure">Cite the JSON rather than the page. Every figure carries a <code>verified_at</code>,
and anything past its window is withheld rather than published stale, so a number you find here was
confirmed on the date beside it. The method is described at <a href="${u('/method/')}">how we count</a>.</p>

<h2 class="section-head">Licence</h2>
<p class="measure">CC BY 4.0. Use it, build on it, sell things with it. If you publish figures derived
from it, please say where they came from and on what date — the dates are the part that matters, and
a number quoted without one stops being true fairly quickly.</p>
<p class="measure">Corrections are welcome and go straight into the dataset:
<a href="https://github.com/NimbusSage/exit-cost/issues">open an issue</a>. If a price here is wrong we
would rather hear it from you than keep publishing it.</p>`;

  return layout({
    title: `Use the data — ${SITE_NAME}`,
    description: 'Every Exit Cost comparison as open JSON and CSV, rebuilt nightly, with the date each price was verified. Free to use, CC BY 4.0.',
    canonical: `${siteUrl}/data/`,
    body,
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: 'Exit Cost — the fully-loaded cost of leaving a SaaS subscription',
      description: `${index.counts.published} comparisons of SaaS subscriptions against self-hosted alternatives, including the operator's own time, with the date every price was verified.`,
      url: `${siteUrl}/data/`,
      license: 'https://creativecommons.org/licenses/by/4.0/',
      isAccessibleForFree: true,
      creator: { '@type': 'Organization', name: SITE_NAME },
      dateModified: index.day,
      keywords: ['self-hosting', 'SaaS pricing', 'total cost of ownership', 'break-even analysis'],
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${siteUrl}/api/dataset.json` },
        { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${siteUrl}/api/escapes.csv` },
      ],
    },
  });
}

/* -------------------------------------------------------------------- main */

/**
 * The OpenStore directory (openstore.site), collected nightly like every other
 * source. Comparisons whose alternative has an entry there get a link to it;
 * the feed at /api/openstore.json lets OpenStore join OUR prices against THEIR
 * catalog without another PR from us — they read this file on their schedule
 * and the numbers are always the fresh ones, because it is rebuilt nightly.
 */
let OPENSTORE = null;
function loadOpenStore() {
  const d = readJson(p('data', 'sources', 'openstore.json'), null);
  if (isUsable(d)) OPENSTORE = d;
}

/** OpenStore entry for a GitHub repo, if one exists in the collected catalog. */
function openstoreFor(repo) {
  if (!OPENSTORE || !repo) return null;
  return OPENSTORE.apps.find((a) => repoKey(a.repo) === repoKey(repo)) || null;
}

/**
 * OpenStore entries that replace the same subscription, even when the project
 * is a different one from ours. Their catalog records, per app, the product it
 * replaces ("Notion", "1Password"). Matching on that turns one comparison page
 * into a doorway to every other open-source project that answers the same
 * question, which is the part of the journey this site deliberately leaves out.
 */
function openstorePeerProjects(vendor) {
  if (!OPENSTORE || !vendor) return [];
  const want = vendor.toLowerCase().replace(/\s+/g, '');
  const hit = (s) => s && s.toLowerCase().replace(/\s+/g, '').includes(want);
  return OPENSTORE.apps.filter((a) => (a.replaces || []).some(hit));
}

function openstoreFeed(escapes, siteUrl) {
  return {
    name: 'Exit Cost',
    description: 'The fully-loaded cost of leaving a SaaS subscription for a self-hosted alternative, including the operator\'s own time.',
    licence: 'CC BY 4.0 — free to use, including commercially, with attribution',
    licence_url: 'https://creativecommons.org/licenses/by/4.0/',
    method: `${siteUrl}/method/`,
    corrections: 'https://github.com/NimbusSage/exit-cost/issues',
    feed_url: `${siteUrl}/api/openstore.json`,
    generated_at: new Date().toISOString(),
    directory: {
      name: 'OpenStore',
      url: 'https://www.openstore.site/',
      source_repo: OPENSTORE.source_repo,
      fetched_at: OPENSTORE.fetched_at,
      verified_at: OPENSTORE.verified_at,
      site_url_app_prefix: 'https://www.openstore.site/app/',
    },
    escapes: escapes.map((e) => {
      const o = openstoreFor(e.alternative.repo);
      return {
        slug: e.slug,
        title: e.title,
        category: e.category,
        incumbent_vendor: e.incumbent.vendor,
        incumbent_plan: e.incumbent.plan,
        incumbent_monthly_usd: e.result.incumbent.monthly,
        incumbent_price_verified_at: e.incumbent.verified_at,
        incumbent_price_quote: e.incumbent.quote,
        per_seat: !!e.incumbent.per_seat,
        seats: e.result.inputs.seats,
        alternative_name: e.alternative.name.replace(/ \(self-hosted\)$/, ''),
        alternative_repo: e.alternative.repo,
        openstore_id: o ? o.id : null,
        openstore_url: o ? o.url : null,
        openstore_replaces_this_vendor: (o
          ? true
          : openstorePeerProjects(e.incumbent.vendor).length > 0),
        host_provider: e.alternative.box.provider,
        host_plan: e.alternative.box.name,
        host_monthly_usd: e.alternative.box.monthly_usd,
        host_price_verified_at: e.alternative.box.verified_at,
        vcpu: e.alternative.box.vcpu,
        ram_gb: e.alternative.box.ram_gb,
        disk_gb: e.alternative.box.disk_gb,
        migration_hours: e.alternative.migration_hours,
        maintenance_hours_per_month: e.alternative.maintenance_hours_per_month,
        horizon_months: e.result.inputs.horizon_months,
        hourly_rate_usd: e.result.inputs.hourly_rate,
        break_even_month: e.result.break_even_month,
        break_even_hourly_rate: e.result.break_even_hourly_rate,
        savings_36mo_usd: e.result.savings?.at_horizon ?? null,
        verdict: e.result.verdict,
        url: `${siteUrl}/e/${e.slug}/`,
        json: `${siteUrl}/api/escapes/${e.slug}.json`,
      };
    }),
  };
}

function main() {
  const siteUrl = (process.env.SITE_URL || 'https://nimbussage.github.io/exit-cost').replace(/\/$/, '');
  BASE = new URL(siteUrl).pathname.replace(/\/$/, '');
  loadAffiliates();
  loadKits();
  loadOpenStore();
  const index = readJson(p('data', 'build', 'index.json'));
  if (!index) { console.error('FATAL: no data/build/index.json. Run `npm run build:data` first.'); process.exit(1); }

  const publishedSlugs = new Set(index.escapes.map((e) => e.slug));
  const escapes = listJson(p('data', 'build', 'escapes'))
    .map((f) => readJson(f))
    .filter((e) => e && publishedSlugs.has(e.slug));
  if (!escapes.length) { console.error('FATAL: no built escapes to publish.'); process.exit(1); }

  fs.rmSync(DIST, { recursive: true, force: true });
  copyDir(path.join(__dirname, 'assets'), path.join(DIST, 'assets'));
  fs.copyFileSync(p('brand', 'banner-2048x1152.png'), path.join(DIST, 'assets', 'banner-2048x1152.png'));

  // Root-level files that must survive a rebuild and keep their exact path —
  // search-engine verification tokens and the like. dist/ is cleared on every
  // run, so anything dropped there by hand would vanish and quietly unverify
  // the property weeks later.
  const staticDir = path.join(__dirname, 'static');
  if (fs.existsSync(staticDir)) {
    for (const entry of fs.readdirSync(staticDir, { withFileTypes: true })) {
      if (entry.isDirectory() || entry.name === 'README.md') continue;
      fs.copyFileSync(path.join(staticDir, entry.name), path.join(DIST, entry.name));
    }
  }
  fs.copyFileSync(p('pipeline', 'compute', 'linear.js'), path.join(DIST, 'assets', 'linear.js'));

  SITE_URL_FOR_CSV = siteUrl;
  write('index.html', indexPage(index, siteUrl));
  write('method/index.html', methodPage(index, siteUrl));
  write('data/index.html', dataPage(index, siteUrl));
  write('privacy/index.html', privacyPage(index, siteUrl));

  // One page per subscription, for the broader query a single pairing cannot answer.
  const byVendor = new Map();
  for (const e of index.escapes) {
    if (!byVendor.has(e.incumbent)) byVendor.set(e.incumbent, []);
    byVendor.get(e.incumbent).push(e);
  }
  const vendorUrls = [];
  for (const [vendor, rows] of byVendor) {
    const slug = vendorSlug(vendor);
    write(`vs/${slug}/index.html`, vendorPage(vendor, rows, index, siteUrl));
    vendorUrls.push(`/vs/${slug}/`);
  }
  for (const e of escapes) write(`e/${e.slug}/index.html`, escapePage(e, siteUrl));

  // Public JSON API — the point of it is to be citeable and linkable.
  write('api/index.json', JSON.stringify({
    name: SITE_NAME, description: TAGLINE, url: siteUrl,
    licence: 'CC BY 4.0 — free to use with attribution',
    generated_at: index.generated_at,
    method: `${siteUrl}/method/`,
    count: escapes.length,
    escapes: index.escapes.map((e) => ({ ...e, url: `${siteUrl}/e/${e.slug}/`, json: `${siteUrl}/api/escapes/${e.slug}.json` })),
  }, null, 2));
  for (const e of escapes) write(`api/escapes/${e.slug}.json`, JSON.stringify(e, null, 2));

  // The feed OpenStore (or anyone) can pull on their own schedule. Rebuilt with
  // every site build, so joining their catalog against it never needs a PR.
  if (OPENSTORE) write('api/openstore.json', JSON.stringify(openstoreFeed(escapes, siteUrl), null, 2));

  write('api/escapes.csv', datasetCsv(escapes));
  write('api/dataset.json', JSON.stringify({
    name: 'Exit Cost',
    description: TAGLINE,
    licence: 'CC BY 4.0 — free to use, including commercially, with attribution',
    licence_url: 'https://creativecommons.org/licenses/by/4.0/',
    method: `${siteUrl}/method/`,
    corrections: 'https://github.com/NimbusSage/exit-cost/issues',
    generated_at: index.generated_at,
    assumptions: {
      horizon_months: 36,
      hourly_rate_usd: 50,
      note: 'Hours are our estimates, not measurements, and are stated per comparison. Hosting prices come from live provider catalogues; subscription prices are human-verified and stored with the sentence from the vendor page that justifies them. Anything past its freshness window is withheld rather than published stale.',
    },
    count: escapes.length,
    escapes,
  }, null, 2));

  const urls = ['/', '/method/', '/data/', '/privacy/', ...vendorUrls, ...escapes.map((e) => `/e/${e.slug}/`)];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${siteUrl}${u}</loc><lastmod>${index.day}</lastmod></url>`).join('\n')}
</urlset>`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
  write('.nojekyll', '');

  const files = urls.length + escapes.length + 4;
  console.log(`site built: ${escapes.length} comparisons, ${files} files -> site/dist`);
  console.log(`   ${siteUrl}`);
  return { files, escapes: escapes.length };
}

if (require.main === module) main();
module.exports = { main, layout, escapePage, indexPage };
