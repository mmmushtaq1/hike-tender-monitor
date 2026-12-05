# Hike Consultancy Tender Monitor (standalone)

Replaces the n8n workflow of the same name. Same logic, no n8n.

**What it does every day at 09:30 PKT:** searches PPRA EPMS (51 searches), screens consultancy tenders, builds the
`Hike_Consultancy_Tender_Report_<date>.xlsx` register, emails it to the tender mailbox, then saves its history.

## Layout
| Path | Role |
|---|---|
| `src/run.js` | entry point (whole workflow) |
| `src/sweeps.js`, `parse.js`, `screen.js`, `xlsx-template.js` | n8n code nodes, unchanged logic |
| `src/fetcher.js` | HTTP nodes: batches of 3, pagination, 3 retries |
| `src/store.js` | replaces the n8n data table (`register.json`) |
| `src/mail.js` | replaces the n8n Email node (SMTP) |
| `index.php`, `status.php`, `.htaccess` | review page + heartbeat; everything else is denied from the web |
| `seed/register.seed.json` | register exported from n8n (used on first run only) |
| `.github/workflows/fallback.yml` | runs the report at 10:30 PKT only if Hostinger did not |

## Configuration (never commit)
`<DATA_DIR>/.env` (outside the web root): `SMTP_PASS`, optional `SMTP_USER`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `MAIL_TO`,
`ADMIN_SALT` + `ADMIN_PASSWORD_SHA256` (review page login).

## Commands
`node src/run.js` run now · `node src/run.js --dry-run --out ./out` no email/save · `node src/cli.js list-review` ·
`node src/cli.js decide <key> include|exclude` · `node src/cli.js verify-smtp` · `node test/smoke.js`

Hostinger cron (UTC): `30 4 * * *  DATA_DIR=... /opt/alt/alt-nodejs22/root/usr/bin/node <app>/src/run.js` (after a one-time `npm install --omit=dev` in the app folder)
