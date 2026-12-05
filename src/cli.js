'use strict';
// node src/cli.js list-review            tenders waiting for a decision
// node src/cli.js decide <key> include|exclude|review
// node src/cli.js verify-smtp            test SMTP login only (sends nothing)
const { load } = require('./config');
const { Store } = require('./store');
const cfg = load();
const store = new Store(cfg.dataDir);
const [cmd, a, b] = process.argv.slice(2);
(async () => {
  if (cmd === 'list-review') {
    for (const r of store.load().filter((x) => x.decision === 'review' && x.status !== 'closed'))
      console.log(`${r.key}\t${r.closing}\t${r.short || r.title_text.split('\n')[0]}`);
  } else if (cmd === 'decide') {
    const r = store.setDecision(a, b); console.log('updated', r.key, '->', r.decision);
  } else if (cmd === 'verify-smtp') {
    await require('./mail').verify(cfg); console.log('SMTP login OK for', cfg.smtp.user);
  } else { console.log('usage: list-review | decide <key> <include|exclude|review> | verify-smtp'); process.exit(2); }
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
