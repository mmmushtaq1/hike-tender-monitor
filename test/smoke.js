'use strict';
// End-to-end smoke test with synthetic PPRA pages and a temp data dir. No network, no email.
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const fetcher = require('../src/fetcher');
const { makeFetch } = require('./fixtures');
const { run } = require('../src/run');
fetcher.cfg.batchIntervalMs = 0; fetcher.cfg.pageIntervalMs = 0; fetcher.cfg.retryWaitMs = 0;
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-'));
  const out = path.join(dir, 'out');
  const res = await run({
    cfg: { dataDir: dir, smtp: {}, mail: {}, dryRun: true }, dryRun: true, outDir: out,
    nowMs: Date.UTC(2026, 11, 5, 4, 30), fetchImpl: makeFetch(), log: () => {},
  });
  assert(res.json.stats.searchComplete && res.json.stats.sweepsPlanned === 51);
  assert(res.json.stats.records >= 1 && res.xlsx.length > 1000);
  assert(fs.existsSync(path.join(out, res.json.fileName)));
  assert(!fs.existsSync(path.join(dir, 'run.lock')), 'dry run must not leave a lock');
  console.log('smoke OK', JSON.stringify(res.json.stats));
})().catch((e) => { console.error(e); process.exit(1); });
