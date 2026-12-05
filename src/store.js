'use strict';
// Replaces the n8n data table "Hike Tender Register": a JSON file, upserted by `key`.
// Writes are atomic (temp file + rename) and a dated backup is kept.
const fs = require('fs');
const path = require('path');

const COLS = ['key', 'source', 'decision', 'reason', 'short', 'ref_text', 'title_text', 'agency', 'published', 'closing', 'closing_time',
  'doc_url', 'doc_label', 'detail_url', 'fingerprint', 'first_reported', 'last_reported', 'last_verified', 'status', 'rating'];

class Store {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, 'register.json'); fs.mkdirSync(dir, { recursive: true }); }
  load() {
    if (!fs.existsSync(this.file)) return [];
    const rows = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    if (!Array.isArray(rows)) throw new Error('register.json is not an array');
    return rows;
  }
  // First run only: start from the register exported from the n8n data table.
  seedIfEmpty(seedFile) {
    if (fs.existsSync(this.file) || !fs.existsSync(seedFile)) return false;
    fs.copyFileSync(seedFile, this.file); return true;
  }
  // rows: array of history rows (same columns as the n8n table). Existing rows with the same key are replaced.
  upsert(rows) {
    const cur = this.load();
    const idx = new Map(cur.map((r, i) => [r.key, i]));
    for (const r of rows) {
      const clean = {}; for (const c of COLS) clean[c] = r[c] == null ? '' : String(r[c]);
      if (idx.has(r.key)) cur[idx.get(r.key)] = clean; else { idx.set(r.key, cur.length); cur.push(clean); }
    }
    this.write(cur);
    return cur.length;
  }
  write(rows) {
    this.backup();
    const tmp = this.file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(rows, null, 1));
    fs.renameSync(tmp, this.file);
  }
  backup() {
    if (!fs.existsSync(this.file)) return;
    const d = new Date().toISOString().slice(0, 10);
    const b = path.join(this.dir, `register.${d}.bak.json`);
    if (!fs.existsSync(b)) fs.copyFileSync(this.file, b);
    const baks = fs.readdirSync(this.dir).filter((f) => /^register\.\d{4}-\d{2}-\d{2}\.bak\.json$/.test(f)).sort();
    for (const f of baks.slice(0, Math.max(0, baks.length - 14))) fs.unlinkSync(path.join(this.dir, f));
  }
  setDecision(key, decision) {
    if (!['include', 'exclude', 'review'].includes(decision)) throw new Error('decision must be include, exclude or review');
    const cur = this.load(); const r = cur.find((x) => x.key === key);
    if (!r) throw new Error('no such key: ' + key);
    r.decision = decision; this.write(cur); return r;
  }
}
module.exports = { Store, COLS };
