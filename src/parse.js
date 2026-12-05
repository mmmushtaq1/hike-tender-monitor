'use strict';
// Port of n8n node "Parse Listings & Pick Candidates".
// Body is the original code; only the n8n accessors ($('..').all(), $input.all()) became arguments.
// args: { sweeps:[{sweep,url,...}], histItems:[{json:row}], pages:[{json:{data|error}, pairedItem}], nowMs? }
// returns: array of { json } items (same shape the next n8n node received)
function parseAndPick(args) {
const DETAIL = 'https://epms.ppra.gov.pk/public/tenders/tender-details/';
const ACTIVE = 'https://epms.ppra.gov.pk/public/tenders/active-tenders';
const PKT_OFFSET_MS = 5 * 3600 * 1000; // Pakistan Standard Time, no DST
const nowPkt = new Date((args.nowMs !== undefined ? args.nowMs : Date.now()) + PKT_OFFSET_MS); // read with getUTC*()
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#38': '&' };
function decode(s) {
return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
if (e[0] === '#') {
const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
return Number.isFinite(code) ? String.fromCodePoint(code) : m;
}
return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
});
}
function clean(s) {
return decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function parseDate(s) { // "Nov 04, 2026" or "November 04, 2026" -> "2026-11-04"
const m = String(s || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
if (!m || MONTHS[m[1].toLowerCase()] === undefined) return null;
const mm = String(MONTHS[m[1].toLowerCase()] + 1).padStart(2, '0');
return `${m[3]}-${mm}-${String(m[2]).padStart(2, '0')}`;
}
function parseTime(s) { // "11:00 AM" -> "11:00"
const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*([AP]M)/i);
if (!m) return null;
let h = parseInt(m[1], 10) % 12;
if (m[3].toUpperCase() === 'PM') h += 12;
return `${String(h).padStart(2, '0')}:${m[2]}`;
}
function isOpen(dateIso, time) {
if (!dateIso) return true; // unknown deadline: keep for review rather than drop silently
const t = parseTime(time) || '23:59';
const [y, mo, d] = dateIso.split('-').map(Number);
const [h, mi] = t.split(':').map(Number);
return Date.UTC(y, mo - 1, d, h, mi) > nowPkt.getTime();
}
function parseListing(h) {
const rows = [];
const parts = h.split('<tr class="cb-rt-main">').slice(1);
for (const seg0 of parts) {
const seg = seg0.split('<!-- main row -->')[0];
const tno = (seg.match(/cb-rt-name text-primary[^>]*>([^<]+)<\/strong>/) || [])[1];
if (!tno) continue;
const td = (seg.match(/data-label="Tender Details">([\s\S]*?)<\/td>/) || [])[1] || '';
const title = (td.match(/<strong>([\s\S]*?)<\/strong>/) || [])[1] || '';
const status = [...seg.matchAll(/class="tender-badge[^"]*">([\s\S]*?)<\/span>/g)].map(m => clean(m[1]));
const adv = (seg.match(/data-label="Advertised">([\s\S]*?)<\/td>/) || [])[1] || '';
const cl = seg.match(/data-label="Closing">\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*<small[^>]*>([\s\S]*?)<\/small>/);
const dl = (label) => clean((seg.match(new RegExp(`cb-rt-dl">${label}</span>\\s*<span class="cb-rt-dv">([\\s\\S]*?)</span>\\s*</div>`)) || [])[1]);
const ob = (seg.match(/cb-rt-dl">Organization<\/span>([\s\S]*?)<\/div>/) || [])[1] || '';
rows.push({
tender_no: clean(tno),
title: clean(title),
notes: [...td.matchAll(/<small[^>]*>([\s\S]*?)<\/small>/g)].map(m => clean(m[1])).join(' | '),
status_badges: status,
advertised: parseDate(clean(adv)),
closing: cl ? parseDate(clean(cl[1])) : null,
closing_time: cl ? clean(cl[2]) : '',
organization: clean((ob.match(/<strong>([\s\S]*?)<\/strong>/) || [])[1]),
office: clean((ob.match(/ri-building-4-line"><\/i>([\s\S]*?)<\/span>/) || [])[1]),
city: clean((ob.match(/ri-map-pin-line"><\/i>([\s\S]*?)<\/small>/) || [])[1]),
tender_type: dl('Tender Type'),
category: dl('Procurement Category'),
sector: dl('Sector'),
});
}
const pg = h.match(/Page (\d+) of (\d+)/);
const tot = h.match(/Showing \d+ of (\d+) tenders/);
return { rows, page: pg ? +pg[1] : 1, pages: pg ? +pg[2] : 1, total: tot ? +tot[1] : rows.length };
}
const sweeps = args.sweeps;
const hist = {};
for (const it of args.histItems) {
if (it.json && it.json.key) hist[it.json.key] = it.json;
}
const sigOfUrl = (u) => { const q = {}; (String(u).split('?')[1] || '').split('&').forEach(kv => { const [a, b] = kv.split('='); if (a) q[a] = decodeURIComponent(b || ''); }); return `${q.procurement_category || ''}|${q.tender_type || ''}|${(q.keyword || '').toLowerCase()}`; };
// n8n pagination does not keep pairedItem pointing at the originating sweep, so each page is matched to its sweep by the filters PPRA echoes back in the page.
function sigOfPage(h) {
const sel = (name) => { const m = h.match(new RegExp(`<select[^>]*name="${name}"([\\s\\S]*?)</select>`)); const o = m && m[1].match(/<option value="([^"]*)" selected/); return o ? o[1] : ''; };
const kw = decode((h.match(/name="keyword"[^>]*value="([^"]*)"/) || [])[1] || '').trim();
return `${sel('procurement_category')}|${sel('tender_type')}|${kw.toLowerCase()}`;
}
const sweepBySig = {};
sweeps.forEach((s, i) => { sweepBySig[sigOfUrl(s.url)] = i; });
const perSweep = sweeps.map(s => ({ sweep: s.sweep, reported: null, pagesSeen: 0, pagesTotal: null, rows: 0, errors: [] }));
const found = {};
const items = args.pages;
items.forEach((it, i) => {
const pi = Array.isArray(it.pairedItem) ? it.pairedItem[0] : it.pairedItem;
const body = it.json && typeof it.json.data === 'string' ? it.json.data : '';
const bySig = body ? sweepBySig[sigOfPage(body)] : undefined;
const sIdx = bySig !== undefined ? bySig : (pi && typeof pi.item === 'number' ? pi.item : null);
const st = sIdx !== null && perSweep[sIdx] ? perSweep[sIdx] : null;
if (!body || (it.json && it.json.error)) {
if (st) st.errors.push(String((it.json && (it.json.error && (it.json.error.message || it.json.error))) || 'empty response').slice(0, 200));
return;
}
const res = parseListing(body);
if (st) {
st.pagesSeen += 1;
st.pagesTotal = res.pages;
st.reported = res.total;
st.rows += res.rows.length;
}
for (const r of res.rows) {
if (!found[r.tender_no]) found[r.tender_no] = { ...r, found_by: [] };
if (st && !found[r.tender_no].found_by.includes(st.sweep)) found[r.tender_no].found_by.push(st.sweep);
}
});
const all = Object.values(found);
const open = all.filter(r => isOpen(r.closing, r.closing_time));
const CONSULT = /consult|design review|supervision|feasibilit|resident engineer|third[- ]party validation|\btpv\b|detailed design|master ?plan|pc-?1|technical audit|proof (check|engineer)|vetting/i;
function preScreen(r) {
if (r.category === 'Consultancy Services') return true;
if (/Expression of Interest/i.test(r.tender_type)) return true;
if (r.category !== 'Goods' && CONSULT.test(r.title + ' ' + r.notes)) return true;
return false;
}
const candidates = [];
const reviewPending = [];
for (const r of open) {
const key = 'PPRA:' + r.tender_no;
const h = hist[key];
if (h && h.decision === 'exclude') continue;
if (h && h.decision === 'review') { reviewPending.push({ key, tender_no: r.tender_no, title: r.title, organization: r.organization, closing: r.closing, closing_time: r.closing_time }); continue; }
if (h && h.decision === 'include') { candidates.push({ key, kind: 'known', r }); continue; }
if (!h && preScreen(r)) candidates.push({ key, kind: 'new', r });
}
const stats = {
runAtPkt: nowPkt.toISOString().replace('Z', '+05:00'),
sweepsPlanned: sweeps.length,
sweepsCompleted: perSweep.filter(s => s.errors.length === 0 && s.pagesSeen > 0 && s.pagesSeen >= (s.pagesTotal || 1)).length,
sweepsWithZeroResults: perSweep.filter(s => s.errors.length === 0 && s.reported === 0).length,
incompleteSweeps: perSweep.filter(s => s.errors.length > 0 || s.pagesSeen === 0 || (s.pagesTotal && s.pagesSeen < s.pagesTotal) || (s.reported !== null && s.rows < s.reported))
.map(s => ({ sweep: s.sweep, pagesSeen: s.pagesSeen, pagesTotal: s.pagesTotal, rows: s.rows, reported: s.reported, errors: s.errors.slice(0, 2) })),
uniqueListings: all.length,
openListings: open.length,
candidatesKnown: candidates.filter(c => c.kind === 'known').length,
candidatesNew: candidates.filter(c => c.kind === 'new').length,
reviewPending,
};
if (candidates.length === 0) {
return [{ json: { sentinel: true, detail_url: ACTIVE, runStats: stats } }];
}
return candidates.map((c, i) => ({
json: {
key: c.key,
kind: c.kind,
tender_no: c.r.tender_no,
detail_url: DETAIL + c.r.tender_no,
listing: c.r,
history: hist[c.key] || null,
...(i === 0 ? { runStats: stats } : {}),
},
}));
}

module.exports = { parseAndPick };
