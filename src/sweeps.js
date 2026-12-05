'use strict';
// Port of n8n node "Build Search Sweeps" (logic unchanged).
const BASE = 'https://epms.ppra.gov.pk/public/tenders/active-tenders';
const ACTIVE = BASE;

function buildSweeps() {
  const sweeps = [
    ['Category: Consultancy Services', { procurement_category: '3' }],
    ['Type: Request for Proposal', { tender_type: '3' }],
    ['Type: Expression of Interest', { tender_type: '4' }],
  ];
  const KEYWORDS = [
    'consultan', 'design', 'supervision', 'feasibility', 'expression of interest', 'EOI', 'survey',
    'project management', 'technical audit', 'third party', 'PC-1', 'detailed design', 'master plan',
    'structural', 'irrigation', 'hydraulic', 'MEP', 'highway', 'bridge', 'geotechnical', 'planning',
    'proof engineer', 'vetting', 'quality assurance', 'monitoring', 'valuation', 'engineering', 'architect',
    'estimat', 'inspection', 'investigation', 'assessment', 'resident engineer', 'validation', 'TPV',
    'study', 'studies', 'canal', 'dam', 'flood', 'water supply', 'sewerage', 'drainage', 'HVAC',
    'electrification', 'plumbing', 'fire fighting', 'rehabilitation',
  ];
  for (const k of KEYWORDS) sweeps.push([`Keyword: ${k}`, { keyword: k }]);
  return sweeps.map(([label, q], i) => ({
    sweep: label,
    sweepIndex: i,
    url: BASE + '?' + Object.entries(q).map(([a, b]) => `${a}=${encodeURIComponent(b)}`).join('&'),
  }));
}

module.exports = { buildSweeps, ACTIVE, BASE };
