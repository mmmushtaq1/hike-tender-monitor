'use strict';
// Runs the ORIGINAL n8n code nodes (loaded from a saved copy of the workflow) and the port on identical input.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { T, makeFetch } = require('./fixtures');
const fetcher = require('../src/fetcher');
const { buildSweeps } = require('../src/sweeps');
const { parseAndPick } = require('../src/parse');
const { screen } = require('../src/screen');

const ORIG = process.argv[2] || path.join(__dirname, 'original-n8n');            // dir with the original node scripts

const rd = (f) => fs.readFileSync(path.join(ORIG, f), 'utf8');
fetcher.cfg.batchIntervalMs = 0; fetcher.cfg.pageIntervalMs = 0; fetcher.cfg.retryWaitMs = 0;

const NOW = Date.UTC(2026, 11, 5, 4, 30, 0);   // 2026-12-05 09:30 PKT
const realDate = Date; const realNow = Date.now;
function withClock(fn) {                      // original code calls Date.now()/new Date() directly
  Date.now = () => NOW;
  try { return fn(); } finally { Date.now = realNow; }
}
const hist = [
  { key: 'PPRA:TS0000090002E', source: 'PPRA', decision: 'include', reason: 'r', short: 's', ref_text: 'PPRA: TS0000090002E\nAgency ref: x', title_text: 'Hiring of Consultants for Feasibility Study of Dam', agency: 'WAPDA – Dams', published: '2026-11-28', closing: '2026-12-07', closing_time: '02:30 PM', doc_url: 'https://epms.ppra.gov.pk/pdf?file=old', doc_label: 'Tender document (PDF)', detail_url: 'https://epms.ppra.gov.pk/public/tenders/tender-details/TS0000090002E', fingerprint: '2026-12-07|02:30 PM|https://epms.ppra.gov.pk/pdf?file=old|x', first_reported: '2026-12-01', last_reported: '2026-12-04', last_verified: '2026-12-04', status: 'active', rating: 'High' },
  { key: 'PPRA:TS0000090005E', source: 'PPRA', decision: 'exclude', reason: '', short: '', ref_text: '', title_text: '', agency: '', published: '', closing: '2026-12-22', closing_time: '11:00 AM', doc_url: '', doc_label: '', detail_url: '', fingerprint: '', first_reported: '', last_reported: '', last_verified: '', status: 'active', rating: '' },
];
const histItems = hist.map((r) => ({ json: r }));

(async () => {
  const sweeps = buildSweeps();
  const pages = await fetcher.fetchListingPages(sweeps, makeFetch());
  assert(pages.length === 2 * sweeps.length, 'pagination should yield 2 pages per sweep, got ' + pages.length);

  // ---- ORIGINAL n8n sweeps node vs port
  const origSweeps = withClock(() => new Function(rd('Build_Search_Sweeps.js'))()).map((i) => i.json);
  assert.deepStrictEqual(origSweeps, sweeps, 'Build Search Sweeps differs');

  // ---- parse node
  const mkCtx = (map) => ($) => $; // unused
  const nodeData = { 'Build Search Sweeps': sweeps.map((s) => ({ json: s })), 'Get Tender History': histItems };
  const $ = (name) => ({ all: () => nodeData[name], first: () => nodeData[name][0] });
  const origParse = withClock(() => new Function('$', '$input', '$execution', rd('Parse_Listings_and_Pick_Candidates.js'))($, { all: () => pages }, { mode: 'trigger' }));
  const newParse = parseAndPick({ sweeps, histItems, pages, nowMs: NOW });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(newParse)), JSON.parse(JSON.stringify(origParse)), 'parse node output differs');
  console.log('parse node: identical,', newParse.length, 'candidates');

  // ---- details + screen node
  const details = await fetcher.fetchDetailPages(newParse, makeFetch());
  nodeData['Parse Listings & Pick Candidates'] = newParse;
  const origScreen = withClock(() => new Function('$', '$input', '$execution', rd('Screen_Build_Workbook_and_Email.js'))($, { all: () => details }, { mode: 'trigger' }))[0];
  const newScreen = screen({ parseItems: newParse, detailItems: details, histItems, nowMs: NOW });
  const strip = (j) => JSON.parse(JSON.stringify(j));
  const oj = strip(origScreen.json); delete oj.check;
  assert.deepStrictEqual(strip(newScreen.json), oj, 'screen node json differs');
  const origBytes = Buffer.from(origScreen.binary.report.data, 'base64');
  fs.mkdirSync('/tmp/tm-out', { recursive: true });
  fs.writeFileSync('/tmp/tm-out/orig.xlsx', origBytes);
  fs.writeFileSync('/tmp/tm-out/port.xlsx', Buffer.from(newScreen.xlsx));
  assert.strictEqual(origBytes.length, newScreen.xlsx.length, 'xlsx size differs');
  console.log('screen node: identical json; xlsx same size (' + origBytes.length + ' bytes), compare parts with compare_xlsx.py');
  console.log('stats:', JSON.stringify(newScreen.json.stats));
  fs.mkdirSync('/tmp/tm-out', { recursive: true });
  fs.writeFileSync('/tmp/tm-out/' + newScreen.json.fileName, Buffer.from(newScreen.xlsx));
  fs.writeFileSync('/tmp/tm-out/email.html', newScreen.json.html);
  console.log('PASS');
})().catch((e) => { console.error('FAIL', e.stack || e); process.exit(1); });
