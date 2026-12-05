'use strict';
// Replaces n8n node "Email Report to umer.tender@gmail.com" (SMTP, SSL 465, xlsx attachment).
const nodemailer = require('nodemailer');

async function sendReport(cfg, { subject, html, fileName, xlsx }) {
  if (!cfg.smtp.pass) throw new Error('SMTP_PASS is not set');
  const tx = nodemailer.createTransport({
    host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.secure,
    auth: { user: cfg.smtp.user, pass: cfg.smtp.pass },
    connectionTimeout: 30000, greetingTimeout: 30000, socketTimeout: 60000,
  });
  // same text substitution the n8n email node applies to the html field
  const body = html.replace('(Mon, Wed, Thu, Sat and Sun at 09:30 PKT)', '(daily at 09:30 PKT)');
  const info = await tx.sendMail({
    from: cfg.mail.from, to: cfg.mail.to, subject, html: body,
    attachments: [{
      filename: fileName, content: Buffer.from(xlsx),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }],
  });
  return info;
}

async function verify(cfg) {
  const tx = nodemailer.createTransport({
    host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.secure,
    auth: { user: cfg.smtp.user, pass: cfg.smtp.pass }, connectionTimeout: 30000,
  });
  return tx.verify();
}
module.exports = { sendReport, verify };
