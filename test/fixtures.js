'use strict';
// Synthetic PPRA pages shaped like the real markup the parsers expect (derived from the n8n regexes).
const T = [
  { no: 'TS0000090001E', title: 'Detailed Design and Supervision Consultancy for Dualization of Road Section', cat: 'Consultancy Services', type: 'Request for Proposal', org: 'NHA', office: 'NHA HQ', city: 'Islamabad', close: 'Dec 30, 2026', time: '11:00 AM', adv: 'Dec 01, 2026', desc: 'Consultancy services for detailed design and construction supervision of highway' },
  { no: 'TS0000090002E', title: 'Hiring of Consultants for Feasibility Study of Dam', cat: 'Consultancy Services', type: 'Expression of Interest', org: 'WAPDA', office: 'Dams', city: 'Lahore', close: 'Dec 08, 2026', time: '02:30 PM', adv: 'Nov 28, 2026', desc: 'Feasibility study for a dam and canal' },
  { no: 'TS0000090003E', title: 'Software Development and Website Hosting Consultancy', cat: 'Consultancy Services', type: 'Request for Proposal', org: 'FBR', office: 'IT', city: 'Islamabad', close: 'Dec 20, 2026', time: '10:00 AM', adv: 'Dec 02, 2026', desc: 'IT consultancy for portal' },
  { no: 'TS0000090004E', title: 'Shariah Consultancy Services', cat: 'Consultancy Services', type: 'Request for Proposal', org: 'CDNS', office: 'Finance', city: 'Islamabad', close: 'Dec 15, 2026', time: '11:00 AM', adv: 'Nov 30, 2026', desc: 'Shariah advisory' },
  { no: 'TS0000090005E', title: 'Supply of Office Furniture', cat: 'Goods', type: 'Open Competitive Bidding', org: 'MoD', office: 'Stores', city: 'Rawalpindi', close: 'Dec 22, 2026', time: '11:00 AM', adv: 'Dec 01, 2026', desc: 'Furniture' },
  { no: 'TS0000090006E', title: 'Resident Engineer Services for Bridge Rehabilitation', cat: 'Consultancy Services', type: 'Request for Proposal', org: 'Pakistan Railways', office: 'Works', city: 'Lahore', close: 'Nov 01, 2026', time: '11:00 AM', adv: 'Oct 01, 2026', desc: 'closed already' },
];
const esc = (s) => String(s).replace(/&/g, '&amp;');
function listingRow(t) {
  return `<tr class="cb-rt-main"><td><strong class="cb-rt-name text-primary fw-bold">${t.no}</strong></td>
<td data-label="Tender Details"><strong>${esc(t.title)}</strong><small class="text-muted">Note ${t.no}</small><span class="tender-badge bg-success">Active</span></td>
<td data-label="Advertised">${t.adv}</td>
<td data-label="Closing"> <strong class="x">${t.close}</strong> <small class="y">${t.time}</small></td>
<div><span class="cb-rt-dl">Organization</span><strong>${esc(t.org)}</strong><span><i class="ri-building-4-line"></i>${esc(t.office)}</span><small><i class="ri-map-pin-line"></i>${t.city}</small></div>
<div><span class="cb-rt-dl">Tender Type</span> <span class="cb-rt-dv">${t.type}</span> </div>
<div><span class="cb-rt-dl">Procurement Category</span> <span class="cb-rt-dv">${t.cat}</span> </div>
<div><span class="cb-rt-dl">Sector</span> <span class="cb-rt-dv">Works</span> </div>
<!-- main row --></tr>`;
}
function listingPage(rows, page, pages, extra = '') {
  return `<html><body>${extra}Showing ${rows.length} of ${rows.length} tenders<div>Page ${page} of ${pages}</div><table>${rows.map(listingRow).join('')}</table></body></html>`;
}
function detailPage(t) {
  const lab = (l, v) => `<li><span class="detail-label">${l}:</span><span class="v">${esc(v)}</span></li>`;
  return `<html><h1>${esc(t.title)}</h1><ul>${lab('Organization Name', t.org)}${lab('Office Name', t.office)}${lab('City', t.city)}${lab('Tender Type', t.type)}${lab('Tender No / Reference No / Tender Inquiry No', 'REF/' + t.no)}${lab('Procurement Category', t.cat)}${lab('Procurement Procedure', 'Single Stage')}</ul>
<h6>Description</h6><div class="d">${esc(t.desc)}</div>
<span>Advertisement Date </span><span class="a">${t.adv}</span>
<span>Closing Date &amp; Time </span><span class="c"><strong>${t.close}</strong> at <strong>${t.time}</strong></span>
<a href="/pdf?file=${Buffer.from('doc_' + t.no).toString('base64')}" class="l">Tender Document</a>
<a href="/pdf?file=${Buffer.from('adv_' + t.no).toString('base64')}" class="l">Advertisement</a>
<p>${t.no}</p></html>`;
}
// fake fetch: every listing request returns pages of the same synthetic data; page 2 exists for the first sweep family
function makeFetch(log) {
  return async (url) => {
    if (log) log.push(url);
    const u = new URL(url);
    if (u.pathname.includes('tender-details')) {
      const no = u.pathname.split('/').pop(); const t = T.find((x) => x.no === no);
      return { ok: !!t, status: t ? 200 : 404, text: async () => (t ? detailPage(t) : 'nf') };
    }
    const page = Number(u.searchParams.get('page') || 1);
    const rows = page === 1 ? T.slice(0, 4) : T.slice(4);
    return { ok: true, status: 200, text: async () => listingPage(rows, page, 2) };
  };
}
module.exports = { T, makeFetch, listingPage, detailPage };
