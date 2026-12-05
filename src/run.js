'use strict';
// Entry point: replaces the whole n8n workflow.
//   node src/run.js            full run (fetch -> screen -> email -> save register)
//   node src/run.js --dry-run  everything except sending the email and saving the register
//   node src/run.js --out DIR  also write the report .xlsx and .html to DIR
// Order of side effects is the same as the n8n workflow: the register is saved only AFTER the email was sent,
// so a failed email means the same tenders are reported as "new" again on the next run.
const fs = require('fs');
const path = require('path');
const { load } = require('./config');
const { Store } = require('./store');
const { buildSweeps, ACTIVE } = require('./sweeps');
const { fetchListingPages, fetchDetailPages } = require('./fetcher');
const { parseAndPick } = require('./parse');
const { screen } = require('./screen');
const { sendReport } = require('./mail');

function pktNow(nowMs) { return new Date(nowMs + 5 * 3600 * 1000).toISOString().slice(0, 10); }

async function run(opts = {}) {
  const cfg = opts.cfg || load();
  const dryRun = opts.dryRun !== undefined ? opts.dryRun : cfg.dryRun;
  const nowMs = opts.nowMs !== undefined ? opts.nowMs : Date.now();
  const store = new Store(cfg.dataDir);
  store.seedIfEmpty(path.join(__dirname, '..', 'seed', 'register.seed.json'));
  const log = opts.log || ((...a) => console.log(new Date().toISOString(), ...a));

  const lock = path.join(cfg.dataDir, 'run.lock');
  if (!dryRun) {
    try {
      const st = fs.statSync(lock);
      if (Date.now() - st.mtimeMs < 20 * 60 * 1000) throw new Error('another run is in progress (run.lock younger than 20 min)');
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    fs.writeFileSync(lock, String(process.pid));
  }
  try {
    const histRows = store.load();
    const histItems = histRows.map((r) => ({ json: r }));
    log(`register rows: ${histRows.length}`);

    const sweeps = buildSweeps();
    const pages = opts.pages || await fetchListingPages(sweeps, opts.fetchImpl);
    log(`listing pages fetched: ${pages.length}`);

    const parseItems = parseAndPick({ sweeps, histItems, pages, nowMs });
    const real = parseItems.filter((i) => !i.json.sentinel);
    log(`candidates: ${real.length}`);

    // The n8n flow fetches the active-tenders page for the sentinel item and ignores it; we skip that request.
    const detailItems = parseItems[0] && parseItems[0].json.sentinel
      ? parseItems.map((_, i) => ({ json: {}, pairedItem: { item: i } }))
      : (opts.details || await fetchDetailPages(parseItems, opts.fetchImpl));

    const res = screen({ parseItems, detailItems, histItems, nowMs });
    log('stats', JSON.stringify(res.json.stats));

    if (opts.outDir) {
      fs.mkdirSync(opts.outDir, { recursive: true });
      fs.writeFileSync(path.join(opts.outDir, res.json.fileName), Buffer.from(res.xlsx));
      fs.writeFileSync(path.join(opts.outDir, 'email.html'), res.json.html);
      fs.writeFileSync(path.join(opts.outDir, 'history_rows.json'), JSON.stringify(res.json.historyRows, null, 1));
    }
    if (dryRun) { log('DRY RUN: email not sent, register not saved'); return res; }

    const info = await sendReport(cfg, { subject: res.json.subject, html: res.json.html, fileName: res.json.fileName, xlsx: res.xlsx });
    log('email sent', info.messageId, 'accepted:', (info.accepted || []).join(','));
    const n = store.upsert(res.json.historyRows);
    log(`register saved (${n} rows)`);
    fs.writeFileSync(path.join(cfg.dataDir, 'status.json'), JSON.stringify({
      lastSuccessDatePkt: pktNow(nowMs), lastSuccessAt: new Date().toISOString(), records: res.json.stats.records,
      new: res.json.stats.new, updated: res.json.stats.updated, searchComplete: res.json.stats.searchComplete,
    }));
    return res;
  } finally {
    if (!dryRun) { try { fs.unlinkSync(lock); } catch (_) {} }
  }
}

module.exports = { run };

if (require.main === module) {
  const a = process.argv.slice(2);
  const oi = a.indexOf('--out');
  run({ dryRun: a.includes('--dry-run') || undefined, outDir: oi >= 0 ? a[oi + 1] : undefined })
    .then(() => process.exit(0))
    .catch((e) => { console.error(new Date().toISOString(), 'FAILED:', e && e.stack || e); process.exit(1); });
}
