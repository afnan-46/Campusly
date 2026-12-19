require('dotenv').config();
// Campus time for office hours and "is this slot in the past".
process.env.TZ = process.env.APP_TZ || 'Asia/Dhaka';

const path = require('path');
const fs = require('fs');
const express = require('express');
const morgan = require('morgan');
const store = require('./store');
const { UPLOAD_DIR } = require('./middleware/upload');
const { seedDatabase } = require('./seed');
const { closeInterrupted } = require('./utils/sms');
const { warnExpiringPlans } = require('./utils/expiry');
const { isCampus, withoutWebFonts, printAddresses } = require('./utils/campus');
const security = require('./utils/security');
const sessions = require('./utils/sessions');

const app = express();
const isProd = () => process.env.NODE_ENV === 'production';

security.configure(app); // proxy trust, HTTPS, security headers, CORS and rate limits (see utils/security.js)
app.use(express.json({ limit: '2mb' }));
if (!isProd() && process.env.QUIET !== 'true') app.use(morgan('dev'));

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use('/uploads', (req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox"); // a photo can never run as a page
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
}, require('./utils/files').guard, express.static(UPLOAD_DIR, { dotfiles: 'deny', index: false }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/meta', require('./routes/meta'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/faculty', require('./routes/faculty'));
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/insights', require('./routes/insights'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/support', require('./routes/support'));
app.use('/api/notices', require('./routes/notices'));
app.use('/api/results', require('./routes/results'));
app.use('/api/registration', require('./routes/registration'));
app.use('/api/account', require('./routes/account'));
app.use('/api/hub', require('./routes/hub'));
app.use('/api/k12', require('./routes/k12'));
app.use('/api/fees', require('./routes/fees'));
app.use('/api/public', require('./routes/public'));
app.use('/api/company', require('./routes/company'));
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

// After "npm run build", the server also serves the React app.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  const indexFile = path.join(clientDist, 'index.html');
  let sendPage = (req, res) => res.sendFile(indexFile);
  if (isCampus()) {
    // No internet: send the page without the web fonts.
    const page = withoutWebFonts(fs.readFileSync(indexFile, 'utf8'));
    sendPage = (req, res) => res.type('html').send(page);
    app.get(['/', '/index.html'], sendPage);
  }
  app.use(express.static(clientDist));
  app.get('*', sendPage);
}

// Turns thrown errors into JSON the React app can show.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong.';
  if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON.';
  }
  if (status >= 500) {
    console.error(err);
    if (isProd()) message = 'Something went wrong on the server.';
  }
  res.status(status).json({ message, fields: err.fields });
});

// Loud warnings for unsafe settings on a live site.
function startupChecks() {
  if (!isProd()) return;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.warn('SECURITY: set JWT_SECRET to a random text of 32+ characters (login tokens are otherwise signed with a secret kept in the database).');
  }
  if (!require('./utils/mail').mailReady()) {
    console.warn('SECURITY: email is not set up (BREVO_API_KEY or SMTP_*), so sign-in codes cannot be sent. Email codes are skipped at sign-in and "forgot password" cannot work until you set it up. See DEPLOY.md.');
  }
  if (String(process.env.DEMO_MODE).toLowerCase() !== 'false') {
    console.warn('Note: DEMO_MODE is on, so the demo institutions and their sample accounts are kept. Set DEMO_MODE=false when only real institutions remain.');
  }
}

async function start() {
  let uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/campusly';
  // MONGO_PASSWORD (optional) replaces the password inside MONGO_URI, so changing it never means editing the link by hand.
  const dbPassword = String(process.env.MONGO_PASSWORD || '').trim();
  if (dbPassword) {
    uri = uri.replace(/^(mongodb(?:\+srv)?:\/\/[^:\/@]+)(?::.*)?@(?=[^@]*$)/, (m, head) => `${head}:${encodeURIComponent(dbPassword)}@`);
  }
  try {
    await store.load(uri);
  } catch (e) {
    // Never print the database password: logs are seen by more people than the secret should be.
    const hide = (t) => String(t || '').replace(/(mongodb(?:\+srv)?:\/\/[^:\/@\s]*:)[^\s"']*(@)/gi, '$1*****$2');
    console.error(`\nCould not connect to MongoDB at ${hide(uri)}\n${hide(e.message)}\nCheck MONGO_URI: it should look like mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/campusly (one @ only).\n`);
    process.exit(1);
  }
  if (!store.db.users.length && String(process.env.SEED_ON_EMPTY).toLowerCase() !== 'false') {
    console.log('No data yet: adding demo institutions, accounts and sample data.');
    await seedDatabase();
  }
  // Fills in demo staff, reports and messages the demo institutions are missing (never touches real data).
  if (String(process.env.DEMO_MODE).toLowerCase() !== 'false') {
    try { await require('./demoExtras').ensureDemoExtras(); } catch (e) { console.warn('Demo content skipped:', e.message); }
  }
  closeInterrupted();
  warnExpiringPlans();
  setInterval(warnExpiringPlans, 60 * 60 * 1000);
  // The owner and Campusly team are real accounts, even in databases made by older versions that marked them as demo.
  const fixed = store.db.users.filter((u) => (u.role === 'superadmin' || u.role === 'company') && u.isDemo);
  if (fixed.length) { fixed.forEach((u) => { u.isDemo = false; }); store.save(); console.log(`Marked ${fixed.length} Campusly team account(s) as real (not demo).`); }
  // OWNER_EMAIL moves the owner off the made-up starter address, so sign-in codes can reach them.
  const ownerEmail = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  if (owner && ownerEmail && owner.email === 'owner@campusly.com.bd' && ownerEmail !== owner.email) {
    owner.email = ownerEmail;
    owner.emailVerified = false;
    store.save();
    console.log('The owner account now uses the email from OWNER_EMAIL.');
  }
  require('./utils/reminders').startReminders();
  sessions.purge();
  setInterval(sessions.purge, 60 * 60 * 1000).unref();
  startupChecks();
  const port = Number(process.env.PORT) || 5000;
  const onListen = () => {
    console.log(`Campusly API on http://localhost:${port}`);
    console.log(`MongoDB database: ${store.name}`);
    if (isCampus()) printAddresses(port);
  };
  if (isCampus()) app.listen(port, '0.0.0.0', onListen);
  else app.listen(port, onListen);
}

if (require.main === module) {
  start().catch((e) => {
    console.error('Could not start the server:', e.message);
    process.exit(1);
  });
}

module.exports = app;
