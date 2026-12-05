'use strict';
// Configuration comes from environment variables, optionally loaded from an .env file kept OUTSIDE the web root.
// Lookup order for the env file: $TENDER_ENV_FILE, then <DATA_DIR>/.env.
const fs = require('fs');
const path = require('path');

function loadEnvFile(file) {
  if (!file || !fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

function load() {
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  loadEnvFile(process.env.TENDER_ENV_FILE || path.join(dataDir, '.env'));
  const e = process.env;
  return {
    dataDir,
    smtp: {
      host: e.SMTP_HOST || 'smtp.hostinger.com',
      port: Number(e.SMTP_PORT || 465),
      secure: (e.SMTP_SECURE || 'true') !== 'false',
      user: e.SMTP_USER || 'manager.office@hike.com.pk',
      pass: e.SMTP_PASS || '',
    },
    mail: {
      from: e.MAIL_FROM || 'manager.office@hike.com.pk',
      to: e.MAIL_TO || 'umer.tender@gmail.com',
    },
    dryRun: e.DRY_RUN === '1',
  };
}
module.exports = { load };
