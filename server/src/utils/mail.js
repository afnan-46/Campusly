// Sends email: sign-in codes, password codes and a few notices.
//
// Choose one way to send (set it in .env or on Render):
//   Brevo (free, about 300 emails a day, works on Render):  BREVO_API_KEY=...  MAIL_FROM=you@gmail.com
//   Gmail or any SMTP server:  SMTP_HOST=smtp.gmail.com  SMTP_PORT=465  SMTP_USER=you@gmail.com  SMTP_PASS=<app password>
// Without either, emails are printed in the server console (fine on your own computer, not for real use).
const FROM = () => process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@campusly.local';
const FROM_NAME = () => process.env.MAIL_FROM_NAME || 'Campusly';

function provider() {
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  return 'console';
}
// True when real emails can be sent.
const mailReady = () => provider() !== 'console';

let transport = null;
function smtp() {
  if (!transport) {
    // Loaded only when SMTP is used, so the package is optional.
    // eslint-disable-next-line global-require
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT) || 465;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// A plain, readable email: a heading, a few lines, and an optional big code.
function layout({ heading, lines = [], code }) {
  const body = lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#222">${escape(l)}</p>`).join('');
  const box = code ? `<p style="margin:18px 0;font-size:30px;letter-spacing:8px;font-weight:700;color:#c8102e">${escape(code)}</p>` : '';
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;background:#fff">
<p style="margin:0 0 18px;font-weight:700;color:#c8102e;font-size:18px">Campusly</p>
<h1 style="margin:0 0 14px;font-size:20px;color:#111">${escape(heading)}</h1>${box}${body}
<p style="margin:24px 0 0;font-size:12px;color:#777">You get this email because this address is used for a Campusly account. If it was not you, you can ignore it.</p></div>`;
}

// Sends one email. Never throws: returns { sent, provider, error? }.
async function sendMail({ to, subject, heading, lines = [], code }) {
  const p = provider();
  const text = [heading, code ? `Code: ${code}` : '', ...lines].filter(Boolean).join('\n\n');
  try {
    if (p === 'console') {
      if (process.env.NODE_ENV !== 'test' && process.env.QUIET !== 'true') console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
      return { sent: false, provider: p };
    }
    if (p === 'brevo') {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: FROM(), name: FROM_NAME() }, to: [{ email: to }], subject, htmlContent: layout({ heading, lines, code }), textContent: text }),
      });
      if (!r.ok) throw new Error(`Brevo answered ${r.status}`);
    } else {
      await smtp().sendMail({ from: `"${FROM_NAME()}" <${FROM()}>`, to, subject, text, html: layout({ heading, lines, code }) });
    }
    return { sent: true, provider: p };
  } catch (e) {
    console.error(`Could not send email to ${to}: ${e.message}`);
    return { sent: false, provider: p, error: e.message };
  }
}

// "ra****@gmail.com": enough to recognise, not enough to learn someone's address.
function maskEmail(email) {
  const [name, domain] = String(email || '').split('@');
  if (!domain) return '';
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(2, Math.min(6, name.length - 2)))}@${domain}`;
}

module.exports = { sendMail, mailReady, maskEmail, provider };
