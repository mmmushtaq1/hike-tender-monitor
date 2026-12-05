'use strict';
// Port of n8n node "Screen, Build Workbook & Email" (classification rules, change detection,
// HTML email and hand-built .xlsx). Body is the original code; only the n8n accessors became arguments.
// args: { parseItems, detailItems:[{json,pairedItem}], histItems:[{json:row}], nowMs? }
// returns: { json:{subject,html,fileName,historyRows,stats,register}, xlsx:Uint8Array }
const TPL = require('./xlsx-template');

function screen(args) {
const PKT_OFFSET_MS = 5 * 3600 * 1000;
const nowPkt = new Date((args.nowMs !== undefined ? args.nowMs : Date.now()) + PKT_OFFSET_MS);
const todayIso = nowPkt.toISOString().slice(0, 10);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso) => { if (!iso) return 'Not Available'; const [y, m, d] = iso.split('-'); return `${d}-${MON[+m - 1]}-${y}`; };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
if (e[0] === '#') { const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
});
const clean = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function parseDate(s) {
const m = String(s || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
if (!m || MONTHS[m[1].toLowerCase()] === undefined) return null;
return `${m[3]}-${String(MONTHS[m[1].toLowerCase()] + 1).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
}
function t24(s) {
const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*([AP]M)/i);
if (!m) return '23:59';
let h = parseInt(m[1], 10) % 12; if (m[3].toUpperCase() === 'PM') h += 12;
return `${String(h).padStart(2, '0')}:${m[2]}`;
}
function closesAt(iso, time) { if (!iso) return Infinity; const [y, mo, d] = iso.split('-').map(Number); const [h, mi] = t24(time).split(':').map(Number); return Date.UTC(y, mo - 1, d, h, mi); }
const isOpen = (iso, time) => closesAt(iso, time) > nowPkt.getTime();
const daysLeft = (iso) => { if (!iso) return 9999; const [y, mo, d] = iso.split('-').map(Number); const [ty, tm, td] = todayIso.split('-').map(Number); return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000); };
function parseDetail(html, tno) {
const label = (lab) => clean((html.match(new RegExp(`detail-label">\\s*${lab.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}:?\\s*</span>\\s*<span[^>]*>([\\s\\S]*?)</span>\\s*</(?:li|div)>`)) || [])[1]);
const docs = [...html.matchAll(/<a href="(\/pdf\?file=[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => ({ label: clean(m[2]), url: 'https://epms.ppra.gov.pk' + decode(m[1]) }));
const cl = html.match(/Closing Date &(?:amp;)? Time\s*<\/span>\s*<span[^>]*>\s*<strong>([\s\S]*?)<\/strong>\s*at\s*<strong>([\s\S]*?)<\/strong>/);
const adv = html.match(/Advertisement Date\s*<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/);
return {
confirmed: html.includes(tno),
title: clean((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]),
org: label('Organization Name'), office: label('Office Name'), city: label('City'),
tenderType: label('Tender Type'), ref: label('Tender No / Reference No / Tender Inquiry No'),
category: label('Procurement Category'), procedure: label('Procurement Procedure'),
description: clean((html.match(/Description<\/h6>\s*<div[^>]*>([\s\S]*?)<\/div>/) || [])[1]),
published: adv ? parseDate(clean(adv[1])) : null,
closing: cl ? parseDate(clean(cl[1])) : null,
closingTime: cl ? clean(cl[2]) : '',
tenderDoc: (docs.find(d => /Tender Document/i.test(d.label)) || {}).url || '',
advDoc: (docs.find(d => /Advertisement/i.test(d.label)) || {}).url || '',
corrigendum: /Corrigendum Issued/.test(html),
};
}
const STRIP = /non[- ]?consult\w*(\s+services?)?|capacity building|enterprise resource planning|study tour/gi;
const STRONG_CONSULT = /consult(ant|ants|ancy|ing)\s+(services?|firms?|for)|hiring of (a |an |the )?(individual )?consult|engagement of (a |an )?consult|design review|construction supervision|resident (engineer|construction supervision)|third[- ]party validation|\btpv\b|technical audit|feasibility stud|detailed design|engineering services|supervision consultant/i;
const ENG_STRONG = /\bdesign(ing|s)?\b|supervision|railway|\brail\b|upgradation|terminal (building|complex)|airside|landside|feasibility|resident engineer|structural|hydraul|hydrolog|irrigation|highway|motorway|carriageway|road (works?|projects?|design|construction|improvement|rehabilitation|dualization|widening)|(construction|design|rehabilitation|improvement|widening|dualization|upgradation|repair) of [\w ,/&-]{0,40}?\broads?\b|bridge|interchange|\bmep\b|hvac|plumbing|technical audit|third[- ]party validation|\btpv\b|estimation|\bboq|architect|geotech|water supply|sewerage|drainage|\bdams?\b|canal|flood|master ?plan|topograph|retrofit|vetting|proof check|electrification|civil works|construction|campus|hospital planning|urban planning|town planning|infrastructure development|pc-?i\b/i;
const NONENG_TITLE = /\bIT\b|software|\berp\b|cyber|information security|network|server|data ?cent(er|re)|portal|website|web hosting|digital|track (&|and) trace|audit of accounts|annual audit|chartered accountant|financial advis|transaction advis|privati[sz]|legal|lawyer|human resource|head ?hunt|recruit|advertis|media|marketing|insurance|ifrs|\btax\b|freight|security (guards?|services?)|janitorial|catering|valuation of|scrap|customer survey|employee engagement|training|event management|franchise|business plan|organi[sz]ational|workforce|e-?learning|\blms\b|printing|promotional|video|actuar|tickets?\b|hiring of (vehicles?|buses?|machinery)|rent(ing)? out|lease\b/i;
const OUTSIDE = /hvdc|pipelines?\b|corrosion|cathodic|transmission line|grid station|sub-?station|\bt&d\b|technical losses|\blng\b|mining|drilling|iron ore|mineral|telecom|aviation/i;
const WORKS_LIKE = /^\s*(construction|supply|procurement|provision|installation|repair|maintenance|purchase|fabrication|erection)\s+(of|and)\b/i;
const HIGH = /\bdesign(ing|s)?\b|supervision|feasibility|resident engineer|structural|hydraul|irrigation|highway|motorway|bridge|\bmep\b|hvac|technical audit|\btpv\b|third[- ]party validation|estimation|master ?plan|architect/i;
function classify(d, l) {
const title = String(d.title || l.title || '');
const tClean = title.replace(STRIP, ' ');
const text = `${title} ${d.description || ''} ${l.notes || ''}`.replace(STRIP, ' ');
const category = d.category || l.category || '';
const type = d.tenderType || l.tender_type || '';
const strong = STRONG_CONSULT.test(text);
const isConsultancy = category === 'Consultancy Services' || /Expression of Interest/i.test(type) || strong;
if (!isConsultancy) return { decision: 'exclude', reason: 'Not a consultancy assignment (auto rule)', rating: '' };
const ne = tClean.match(NONENG_TITLE);
if (ne && !ENG_STRONG.test(tClean.replace(NONENG_TITLE, ' '))) return { decision: 'exclude', reason: `Non-engineering assignment – "${ne[0]}" (auto rule)`, rating: '' };
if (category === 'Non-consultancy Services' && !strong) return { decision: 'exclude', reason: 'Non-consultancy services (auto rule)', rating: '' };
if (category === 'Non-consultancy Services') return { decision: 'review', reason: 'Consultancy-type wording but filed as non-consultancy services (often staffing) – needs manual review', rating: '' };
const out = text.match(OUTSIDE);
if (out) return { decision: 'review', reason: `Engineering field outside Hike's listed services ("${out[0]}") – needs manual review`, rating: '' };
if ((WORKS_LIKE.test(tClean) || WORKS_LIKE.test(String(d.description || ''))) && !strong) return { decision: 'review', reason: 'Title reads like a works/supply contract filed as consultancy – needs manual review', rating: '' };
if (ENG_STRONG.test(text)) {
const constrained = /international consultant|pre-?qualified|in (a )?joint venture|in jv\b/i.test(text);
return { decision: 'include', reason: 'Engineering consultancy (auto rule)', rating: HIGH.test(text) && !constrained ? 'High' : 'Medium' };
}
return { decision: 'review', reason: 'Consultancy, engineering scope unclear – needs manual review', rating: '' };
}
const GENERIC = /^(procurement of consultancy services?|invitations? (to|for|of) bids?.*|tender notice|eoi|expression of interest|request for proposals?|rfp|hiring of consultan(t|cy)( services?)?|consultancy services?)$/i;
const parseNode = args.parseItems;
const runStats = (parseNode[0] && parseNode[0].json.runStats) || {};
const histRows = args.histItems.map(i => i.json).filter(j => j && j.key);
const hist = Object.fromEntries(histRows.map(h => [h.key, h]));
const records = [];   // rows for the register
const newOnes = [];   // new this report
const updated = [];   // changed since last report
const review = [...(runStats.reviewPending || [])];
const historyOut = [];
const detailFailures = [];
const seenKeys = new Set();
let verified = 0;
const carriedPpra = [];
const searchComplete = (runStats.incompleteSweeps || []).length === 0 && (runStats.sweepsCompleted || 0) > 0;
args.detailItems.forEach((it, i) => {
const pi = Array.isArray(it.pairedItem) ? it.pairedItem[0] : it.pairedItem;
const cand = parseNode[pi && typeof pi.item === 'number' ? pi.item : i];
if (!cand || cand.json.sentinel) return;
const c = cand.json;
seenKeys.add(c.key);
const body = it.json && typeof it.json.data === 'string' ? it.json.data : '';
const keepUnverified = () => { detailFailures.push(c.tender_no); const h0 = c.history; if (h0 && h0.decision === 'include' && isOpen(h0.closing, h0.closing_time)) { carriedPpra.push(h0); records.push({ ...h0, state: 'Previously reported (not re-verified)' }); } };
if (!body) { keepUnverified(); return; }
const d = parseDetail(body, c.tender_no);
if (!d.confirmed || !d.closing) { keepUnverified(); return; }
verified += 1;
const h = c.history;
const fp = `${d.closing}|${d.closingTime}|${d.tenderDoc}|${d.advDoc}`;
const open = isOpen(d.closing, d.closingTime);
let decision, reason, rating, refText, titleText, docLabel, shortName;
if (h) {
decision = h.decision; reason = h.reason; rating = h.rating;
refText = h.ref_text; titleText = h.title_text; docLabel = h.doc_label || 'Tender document (PDF)'; shortName = h.short;
} else {
({ decision, reason, rating } = classify(d, c.listing));
refText = `PPRA: ${c.tender_no}\nAgency ref: ${d.ref || 'Not Available'}`;
const t = d.title || c.listing.title;
titleText = GENERIC.test(t.trim()) || (t.length < 40 && d.description.length > t.length + 20)
? `${t}\n${d.description.slice(0, 350)}${d.description.length > 350 ? '…' : ''}` : t;
docLabel = 'Tender document (PDF)';
shortName = (GENERIC.test(t.trim()) && d.description ? d.description : t).slice(0, 90);
}
const agency = [d.org, d.office].filter(Boolean).join(' – ');
const row = {
key: c.key, source: 'PPRA', decision, reason: reason || '', short: shortName || '', ref_text: refText, title_text: titleText,
agency, published: d.published || '', closing: d.closing, closing_time: d.closingTime, doc_url: d.tenderDoc,
doc_label: docLabel, detail_url: c.detail_url, fingerprint: fp,
first_reported: h ? h.first_reported : (decision === 'include' && open ? todayIso : ''),
last_reported: h ? h.last_reported : '', last_verified: todayIso,
status: open ? 'active' : 'closed', rating: rating || '',
};
if (decision === 'include' && open) {
let change = null;
if (!h || !h.first_reported) newOnes.push({ ...row, category: d.category, type: d.tenderType });
else if (h.fingerprint && h.fingerprint !== fp) {
const parts = [];
const [oc, ot, odoc, oadv] = String(h.fingerprint).split('|');
if (oc !== d.closing) parts.push(`closing date ${fmtDate(oc)} → ${fmtDate(d.closing)}`);
if (ot !== d.closingTime) parts.push(`closing time ${ot || 'n/a'} → ${d.closingTime}`);
if (odoc !== d.tenderDoc) parts.push('tender document replaced');
if (oadv !== d.advDoc) parts.push('advertisement / corrigendum file replaced');
change = parts.join('; ') || 'details changed';
updated.push({ ...row, change });
}
row.last_reported = todayIso;
records.push({ ...row, state: !h || !h.first_reported ? 'New' : (change ? 'Updated' : 'Previously reported') });
} else if (decision === 'review' && open) {
review.push({ key: c.key, tender_no: c.tender_no, title: d.title, organization: d.org, closing: d.closing, closing_time: d.closingTime });
}
historyOut.push(row);
});
const notListed = [];
const carried = [];
for (const h of histRows) {
if (h.decision !== 'include' || seenKeys.has(h.key)) continue;
const open = isOpen(h.closing, h.closing_time);
if (h.source === 'PUNJAB') {
if (open) { carried.push(h); records.push({ ...h, state: 'Previously reported (not re-verified)' }); historyOut.push({ ...h, last_reported: todayIso, status: 'active' }); }
else if (h.status !== 'closed') historyOut.push({ ...h, status: 'closed' });
} else {
if (open && !searchComplete) { carriedPpra.push(h); records.push({ ...h, state: 'Previously reported (not re-verified)' }); }
else if (open && h.status !== 'closed') { notListed.push(h); historyOut.push({ ...h, status: 'not_listed' }); }
else if (!open && h.status !== 'closed') historyOut.push({ ...h, status: 'closed' });
}
}
records.sort((a, b) => closesAt(a.closing, a.closing_time) - closesAt(b.closing, b.closing_time));
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
function utf8(str) {
const out = [];
for (const ch of str) {
let cp = ch.codePointAt(0);
if (cp < 0x80) out.push(cp);
else if (cp < 0x800) out.push(0xC0 | (cp >> 6), 0x80 | (cp & 63));
else if (cp < 0x10000) out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
else out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
}
return Uint8Array.from(out);
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) { // [{name, data:Uint8Array}] -> Uint8Array (stored, no compression)
const chunks = []; const central = []; let offset = 0;
const d = new Date(args.nowMs !== undefined ? args.nowMs : Date.now()); const dosTime = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
const dosDate = ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
const u16 = (v) => [v & 255, (v >> 8) & 255]; const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
for (const f of files) {
const name = utf8(f.name); const crc = crc32(f.data); const size = f.data.length;
const local = Uint8Array.from([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0)]);
chunks.push(local, name, f.data);
central.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
offset += local.length + name.length + size;
}
const cdSize = central.reduce((s, c) => s + c.length, 0);
const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
const all = [...chunks, ...central, end]; const total = all.reduce((s, c) => s + c.length, 0);
const out = new Uint8Array(total); let p = 0; for (const c of all) { out.set(c, p); p += c.length; } return out;
}
function b64(bytes) {
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let s = '';
for (let i = 0; i < bytes.length; i += 3) {
const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
s += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
}
return s;
}
const WIDTH = { B: 14.42578125, C: 34.5703125, G: 11.5703125 };
function lines(text, width) {
const cap = width * 0.97; let total = 0;
for (const para of String(text).split('\n')) {
let line = 0, n = 1;
for (const word of para.split(' ')) {
let wl = 0; for (const ch of word) wl += (ch >= 'A' && ch <= 'Z') ? 1.2 : 1;
if (line && line + 1 + wl > cap) { n++; line = 0; }
while (wl > cap) { n++; wl -= cap; }
line += (line ? 1 : 0) + wl;
}
total += n;
}
return total;
}
let PARTS_CRC = {};
const serial = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); };
function buildXlsx(rows) {
const sst = []; const sIdx = new Map();
const S = (t) => { t = String(t); if (!sIdx.has(t)) { sIdx.set(t, sst.length); sst.push(t); } return sIdx.get(t); };
let refs = 0;
const cellS = (ref, style, text) => { refs++; return `<c r="${ref}" s="${style}" t="s"><v>${S(text)}</v></c>`; };
const x = [];
x.push(`<row r="1" spans="1:8" ht="21">${cellS('A1', 8, 'Hike Engineering Consultants – Consultancy Tender Report')}<c r="B1" s="8"/><c r="C1" s="8"/><c r="D1" s="8"/><c r="E1" s="8"/><c r="F1" s="8"/><c r="G1" s="8"/></row>`);
x.push(`<row r="2" spans="1:8" ht="34.5">${cellS('A2', 9, 'Sr.No')}${cellS('B2', 5, 'Reference ID')}${cellS('C2', 5, 'Tender Title / Description')}${cellS('D2', 5, 'Publication Date')}${cellS('E2', 5, 'Closing Date')}${cellS('F2', 5, 'Closing Time')}${cellS('G2', 5, 'TOR / RFP')}</row>`);
const links = [];
rows.forEach((r, k) => {
const n = k + 3;
const urgent = daysLeft(r.closing) <= 3;
const a = k === 0 ? `<c r="A${n}" s="${urgent ? 10 : 11}"><v>1</v></c>` : `<c r="A${n}" s="${urgent ? 10 : 11}"><f>A${n - 1}+1</f><v>${k + 1}</v></c>`;
const dateCell = (col, iso) => iso ? `<c r="${col}${n}" s="3"><v>${serial(iso)}</v></c>` : cellS(`${col}${n}`, 2, 'Not Available');
const hasLink = /^https?:\/\//.test(r.doc_url || '');
const g = hasLink ? cellS(`G${n}`, 4, r.doc_label || 'Tender document (PDF)') : cellS(`G${n}`, 2, 'Not Available');
if (hasLink) links.push({ ref: `G${n}`, url: r.doc_url });
const ht = 15.75 * (Math.max(lines(r.ref_text, WIDTH.B), lines(r.title_text, WIDTH.C), lines(hasLink ? (r.doc_label || '') : 'Not Available', WIDTH.G)) + 1);
x.push(`<row r="${n}" spans="1:8" ht="${ht}">${a}${cellS(`B${n}`, 2, r.ref_text)}${cellS(`C${n}`, 6, r.title_text)}${dateCell('D', r.published)}${dateCell('E', r.closing)}${cellS(`F${n}`, 2, r.closing_time || 'Not Available')}${g}</row>`);
});
const last = Math.max(2, rows.length + 2);
const hyper = links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : '';
const sheet = TPL.sheetHead.replace('{{DIMENSION}}', `A1:H${last}`).replace('{{SELECTION}}', `A1:G${last}`)
+ x.join('') + TPL.sheetTail.replace('{{HYPERLINKS}}', hyper);
const sheetRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.map((l, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEsc(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`;
const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${refs}" uniqueCount="${sst.length}">${sst.map(t => `<si><t xml:space="preserve">${xmlEsc(t)}</t></si>`).join('')}</sst>`;
const files = [
['[Content_Types].xml', TPL.contentTypes], ['_rels/.rels', TPL.rels], ['docProps/app.xml', TPL.app], ['docProps/core.xml', TPL.core],
['xl/workbook.xml', TPL.workbook.replace('{{FILTER_RANGE}}', `$B$2:$G$${last}`)], ['xl/_rels/workbook.xml.rels', TPL.wbRels],
['xl/styles.xml', TPL.styles], ['xl/theme/theme1.xml', TPL.theme], ['xl/sharedStrings.xml', sstXml],
['xl/worksheets/sheet1.xml', sheet],
];
if (links.length) files.push(['xl/worksheets/_rels/sheet1.xml.rels', sheetRels]);
const parts = files.map(([name, s]) => ({ name, data: utf8(s) }));
PARTS_CRC = Object.fromEntries(parts.map(f => [f.name, crc32(f.data).toString(16)]));
return zipStore(parts);
}
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const reportDate = fmtDate(todayIso);
const fileName = `Hike_Consultancy_Tender_Report_${todayIso}.xlsx`;
const subject = `Hike Engineering Consultants | Consultancy Tender Report | ${reportDate}`;
const firstLine = (s) => String(s || '').split('\n')[0];
const refOf = (r) => firstLine(r.ref_text).replace(/^PPRA:\s*/, '').replace(/^Agency ref:\s*/, '');
const linkOf = (r) => r.detail_url || r.doc_url || '';
const td = 'style="border:1px solid #c9d1d6;padding:6px 8px;vertical-align:top;font-family:Calibri,Arial,sans-serif;font-size:14px"';
const th = 'style="border:1px solid #c9d1d6;padding:6px 8px;text-align:left;background:#f1f3f4;font-family:Calibri,Arial,sans-serif;font-size:14px"';
const table = (head, rows) => rows.length ? `<table style="border-collapse:collapse;width:100%;margin:6px 0 18px">${'<tr>' + head.map(h => `<th ${th}>${h}</th>`).join('') + '</tr>'}${rows.map(r => '<tr>' + r.map(c => `<td ${td}>${c}</td>`).join('') + '</tr>').join('')}</table>` : '';
const closingCell = (r) => `${esc(fmtDate(r.closing))}<br>${esc(r.closing_time || '')}${daysLeft(r.closing) <= 3 ? ' <b style="color:#c00000">(closes in ' + Math.max(0, daysLeft(r.closing)) + 'd)</b>' : ''}`;
const titleCell = (r) => { const u = linkOf(r); const t = esc(r.short || firstLine(r.title_text)); return u ? `<a href="${esc(u)}">${t}</a>` : t; };
const within7 = records.filter(r => daysLeft(r.closing) <= 7);
const incomplete = (runStats.incompleteSweeps || []);
const p = (s) => `<p style="font-family:Calibri,Arial,sans-serif;font-size:14px;margin:0 0 10px">${s}</p>`;
const h3 = (s) => `<h3 style="font-family:Calibri,Arial,sans-serif;font-size:16px;margin:18px 0 6px">${s}</h3>`;
let html = '';
html += p(`Dear Team,`);
html += p(`<b>Total active consultancy opportunities: ${records.length}</b> &nbsp;|&nbsp; New: ${newOnes.length} &nbsp;|&nbsp; Updated: ${updated.length} &nbsp;|&nbsp; Closing within 7 days: ${within7.length}`);
if (!newOnes.length) html += p(`<b>No new consultancy tenders were found since the last report.</b> The attached register lists all ${records.length} opportunities that are still open.`);
if (newOnes.length) html += h3('New tenders') + table(['Reference', 'Tender', 'Procuring agency', 'Closing (PKT)', 'Fit'], newOnes.map(r => [esc(refOf(r)), titleCell(r), esc(r.agency), closingCell(r), esc(r.rating || '')]));
if (updated.length) html += h3('Updated since last report') + table(['Reference', 'Tender', 'Change', 'Closing (PKT)'], updated.map(r => [esc(refOf(r)), titleCell(r), esc(r.change), closingCell(r)]));
if (within7.length) html += h3('Upcoming deadlines (next 7 days)') + table(['Reference', 'Tender', 'Closing (PKT)'], within7.map(r => [esc(refOf(r)), titleCell(r), closingCell(r)]));
if (review.length) html += h3('Needs manual review') + p('Consultancy notices whose scope could not be classified automatically. They are <b>not</b> in the register. Set the row\'s <i>decision</i> to include or exclude in the n8n data table "Hike Tender Register" to settle them.') + table(['Tender No.', 'Title', 'Agency', 'Closing (PKT)'], review.map(r => [`<a href="https://epms.ppra.gov.pk/public/tenders/tender-details/${esc(r.tender_no)}">${esc(r.tender_no)}</a>`, esc(r.title), esc(r.organization || ''), closingCell(r)]));
if (notListed.length) html += h3('No longer listed on PPRA') + p('Previously reported, closing date not yet passed, but no longer in PPRA\'s active list (possibly cancelled or withdrawn). Removed from the register; please confirm with the agency.') + table(['Reference', 'Tender', 'Last known closing'], notListed.map(r => [esc(refOf(r)), titleCell(r), closingCell(r)]));
html += h3('Search coverage');
const cov = [];
cov.push(`<b>PPRA EPMS (Federal):</b> ${incomplete.length ? '<b style="color:#c00000">INCOMPLETE</b> – ' : 'searched – '}${runStats.sweepsPlanned || 0} searches (consultancy category, RFP and EOI types, engineering keywords); ${runStats.uniqueListings || 0} listings read, ${runStats.openListings || 0} still open; ${verified} tender pages verified.${incomplete.length && incomplete.length >= (runStats.sweepsPlanned || 0) ? ' The portal could not be reached – all searches failed (' + esc(String((incomplete[0].errors || [])[0] || 'no response')) + ').' : (incomplete.length ? ' Failed or partial searches: ' + esc(incomplete.slice(0, 10).map(s => s.sweep).join(', ')) + (incomplete.length > 10 ? ` and ${incomplete.length - 10} more` : '') + '.' : '')}${detailFailures.length ? ' Tender pages that could not be verified: ' + esc(detailFailures.join(', ')) + '.' : ''}`);
if (carriedPpra.length) cov.push(`<b style="color:#c00000">Not re-verified this run:</b> ${carriedPpra.length} previously reported PPRA tender(s) could not be re-checked (search incomplete or page unavailable) and are shown with their last verified details: ${esc(carriedPpra.map(h => firstLine(h.ref_text).replace(/^PPRA:\s*/, '')).join(', '))}.`);
cov.push(`<b>Punjab e-Procurement (eproc.punjab.gov.pk):</b> not searched automatically – the portal refuses connections from servers outside Pakistan.${carried.length ? ` ${carried.length} Punjab tender(s) from earlier reports are carried in the register until their closing dates; they were last verified on ${esc([...new Set(carried.map(c => fmtDate(c.last_verified)))].join(', '))} and are not re-checked by this automation.` : ''}`);
cov.push('<b>EPADS vendor dashboard (vendors.epads.gov.pk):</b> login required – not searched. EPADS states its procurements are published automatically on PPRA EPMS, which is covered above.');
cov.push('<b>eprocure.gov.pk:</b> no public tender listing – nothing to search.');
html += cov.map(p).join('');
html += p(`The updated register is attached (${esc(fileName)}).`);
html += p('<span style="color:#5f6b73">This report is generated automatically (Mon, Wed, Thu, Sat and Sun at 09:30 PKT). Tender details are taken from the official portals; always confirm deadlines and documents on the portal before submission.</span>');
const historyCols = ['key', 'source', 'decision', 'reason', 'short', 'ref_text', 'title_text', 'agency', 'published', 'closing', 'closing_time', 'doc_url', 'doc_label', 'detail_url', 'fingerprint', 'first_reported', 'last_reported', 'last_verified', 'status', 'rating'];
const historyRows = historyOut.map(r => Object.fromEntries(historyCols.map(c => [c, r[c] == null ? '' : String(r[c])])));
const xlsx = buildXlsx(records);
const out = {
json: {
subject, html, fileName, historyRows,
stats: { ...runStats, reviewPending: undefined, verified, detailFailures, records: records.length, new: newOnes.length, updated: updated.length, closingWithin7: within7.length, review: review.length, notListed: notListed.length, carriedPunjab: carried.length, carriedPpraUnverified: carriedPpra.length, searchComplete },
register: records.map(r => ({ key: r.key, state: r.state, ref: firstLine(r.ref_text), closing: r.closing, closing_time: r.closing_time })),
},
xlsx,
};
return out;
}

module.exports = { screen };
