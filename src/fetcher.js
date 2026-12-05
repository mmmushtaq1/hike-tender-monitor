'use strict';
// Replaces the two n8n "HTTP Request" nodes. Same behaviour:
//  - User-Agent header, text response, 30 s timeout
//  - batches of 3 requests at a time, 1 s between batches
//  - listing pages: follow "Page X of Y" via ?page=N, max 30 requests per search, 1 s between pages
//  - retry up to 3 tries, 5 s apart; on final failure an error item is returned instead of throwing
//    (n8n: onError = continueRegularOutput)
const UA = 'HikeTenderMonitor/1.0 (tender research for Hike Engineering Consultants; projects@hike.com.pk)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cfg = {
  timeoutMs: 30000, batchSize: 3, batchIntervalMs: 1000,
  maxTries: 3, retryWaitMs: 5000, pageIntervalMs: 1000, maxRequests: 30,
};

async function getText(url, fetchImpl) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), cfg.timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: ctl.signal, redirect: 'follow' });
    const text = await res.text();
    if (!res.ok) throw new Error(`Request failed with status code ${res.status}`);
    return text;
  } finally { clearTimeout(t); }
}

async function getWithRetry(url, fetchImpl) {
  let lastErr;
  for (let i = 1; i <= cfg.maxTries; i++) {
    try { return { ok: true, text: await getText(url, fetchImpl) }; }
    catch (e) {
      lastErr = e.name === 'AbortError' ? new Error('timeout of 30000ms exceeded') : e;
      if (i < cfg.maxTries) await sleep(cfg.retryWaitMs);
    }
  }
  return { ok: false, error: lastErr };
}

async function inBatches(list, fn) {
  const out = new Array(list.length);
  for (let i = 0; i < list.length; i += cfg.batchSize) {
    const slice = list.slice(i, i + cfg.batchSize);
    const res = await Promise.all(slice.map((x, k) => fn(x, i + k)));
    res.forEach((r, k) => { out[i + k] = r; });
    if (i + cfg.batchSize < list.length) await sleep(cfg.batchIntervalMs);
  }
  return out;
}

const withPage = (url, n) => url + (url.includes('?') ? '&' : '?') + 'page=' + n;
const isLastPage = (body) => { const m = String(body).match(/Page (\d+) of (\d+)/); return !m || Number(m[1]) >= Number(m[2]); };

// sweeps: [{url,...}] -> flat array of items { json:{data}|{error}, pairedItem:{item:sweepIndex} }
async function fetchListingPages(sweeps, fetchImpl = fetch) {
  const perSweep = await inBatches(sweeps, async (sw, idx) => {
    const items = [];
    let pageCount = 0;
    while (pageCount < cfg.maxRequests) {
      const url = pageCount === 0 ? sw.url : withPage(sw.url, pageCount + 1);
      if (pageCount > 0) await sleep(cfg.pageIntervalMs);
      const r = await getWithRetry(url, fetchImpl);
      pageCount += 1;
      if (!r.ok) { items.push({ json: { error: { message: r.error.message } }, pairedItem: { item: idx } }); break; }
      items.push({ json: { data: r.text }, pairedItem: { item: idx } });
      if (isLastPage(r.text)) break;
    }
    return items;
  });
  return perSweep.flat();
}

// candidates: parse-node items -> detail items aligned 1:1 (pairedItem.item = candidate index)
async function fetchDetailPages(candidates, fetchImpl = fetch) {
  return inBatches(candidates, async (c, idx) => {
    const r = await getWithRetry(c.json.detail_url, fetchImpl);
    return r.ok
      ? { json: { data: r.text }, pairedItem: { item: idx } }
      : { json: { error: { message: r.error.message } }, pairedItem: { item: idx } };
  });
}

module.exports = { fetchListingPages, fetchDetailPages, UA, cfg };
