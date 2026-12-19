// Run with: npm test --prefix server   (MongoDB must be running)
// Email codes instead of temporary passwords: first password, forgotten password, first sign-in,
// admins on a new device, account support, applications and sign-ups.
// No email service is set up in tests, so the code comes back as devCode (only off a live server).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}_otp`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false', DEMO_MODE: 'true', PLACES_OFFLINE: 'true', DEMO_SCHOOLS: 'true' });
delete process.env.BREVO_API_KEY;
delete process.env.SMTP_HOST;
delete process.env.GOOGLE_CLIENT_ID;

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { MongoClient } = require('mongodb');

let server; let base; let ewu;
before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  ewu = store.db.institutions.find((i) => i.shortName === 'EWU');
});
after(async () => {
  if (server) { server.closeAllConnections(); server.close(); }
  await store.close();
  const c = await new MongoClient(URI, { serverSelectionTimeoutMS: 3000 }).connect();
  await c.db(DB_NAME).dropDatabase();
  await c.close();
});

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const DEVICE_A = 'device-a-0123456789abcdefghij';
const DEVICE_B = 'device-b-0123456789abcdefghij';
const login = (identifier, password, deviceKey = DEVICE_A) => call('POST', '/auth/login', { body: { institutionId: ewu.id, identifier, password, deviceKey } });
const token = async (identifier, password) => (await login(identifier, password)).data.token;
const byEmail = (email) => store.db.users.find((u) => u.email === email);
// Waits out the "please wait before asking again" gap without slowing the tests.
const freshCode = (key) => require('../src/utils/otp.js').drop(key);

let adminToken;
test('a person added by the admin has no password and sets one with an email code', async () => {
  adminToken = await token('admin@ewubd.edu', 'admin123');
  const r = await call('POST', '/admin/people', { token: adminToken, body: { role: 'student', name: 'Rafi Karim', sid: '2024-1-60-901', email: 'rafi.karim@gmail.com', dept: 'CSE' } });
  assert.equal(r.status, 201, r.data.message);
  assert.equal(r.data.temporaryPassword, undefined);
  // The sign-in page tells them it is their first time.
  const look = await call('POST', '/auth/lookup', { body: { identifier: '2024-1-60-901' } });
  assert.equal(look.data.matches[0].setup, true);
  assert.equal((await login('2024-1-60-901', 'anything')).status, 400);
  // Ask for a code; unknown people get exactly the same answer.
  const send = await call('POST', '/auth/code/send', { body: { institutionId: ewu.id, identifier: '2024-1-60-901' } });
  const unknown = await call('POST', '/auth/code/send', { body: { institutionId: ewu.id, identifier: 'nobody-here' } });
  assert.equal(send.data.message, unknown.data.message);
  assert.match(send.data.devCode, /^\d{6}$/);
  assert.equal(unknown.data.devCode, undefined);
  const weak = await call('POST', '/auth/code/reset', { body: { institutionId: ewu.id, identifier: '2024-1-60-901', code: send.data.devCode, password: 'password' } });
  assert.ok(weak.data.fields.password);
  const wrong = await call('POST', '/auth/code/reset', { body: { institutionId: ewu.id, identifier: '2024-1-60-901', code: '000000', password: 'Rafi-strong-26' } });
  assert.equal(wrong.status, 400);
  const ok = await call('POST', '/auth/code/reset', { body: { institutionId: ewu.id, identifier: '2024-1-60-901', code: send.data.devCode, password: 'Rafi-strong-26', deviceKey: DEVICE_A } });
  assert.equal(ok.status, 200, ok.data.message);
  assert.ok(ok.data.token, 'signed in at once');
  assert.equal(byEmail('rafi.karim@gmail.com').emailVerified, true);
  // A code works only once.
  const twice = await call('POST', '/auth/code/reset', { body: { institutionId: ewu.id, identifier: '2024-1-60-901', code: send.data.devCode, password: 'Other-strong-26' } });
  assert.equal(twice.status, 400);
  // Students sign in with only the password from now on.
  assert.ok((await login('2024-1-60-901', 'Rafi-strong-26', DEVICE_B)).data.token);
});

test('a first sign-in proves the email with a code; wrong codes run out', async () => {
  const u = byEmail('rafi.karim@gmail.com');
  u.emailVerified = false;
  const r = await login('2024-1-60-901', 'Rafi-strong-26');
  assert.equal(r.data.step, 'code');
  assert.equal(r.data.token, undefined);
  assert.equal(r.data.sentTo, undefined, 'no email service in tests, so it does not claim it sent one');
  for (let i = 0; i < 4; i += 1) assert.equal((await call('POST', '/auth/otp/verify', { body: { challenge: r.data.challenge, code: '111111' } })).status, 400);
  const last = await call('POST', '/auth/otp/verify', { body: { challenge: r.data.challenge, code: '111111' } });
  assert.match(last.data.message, /Too many wrong codes/);
  const ok = await call('POST', '/auth/otp/verify', { body: { challenge: r.data.challenge, code: r.data.devCode } });
  assert.equal(ok.status, 400, 'the code was thrown away after 5 wrong tries');
  freshCode(`login:${u.id}`);
  const again = await login('2024-1-60-901', 'Rafi-strong-26');
  const done = await call('POST', '/auth/otp/verify', { body: { challenge: again.data.challenge, code: again.data.devCode, deviceKey: DEVICE_A } });
  assert.ok(done.data.token);
  assert.equal(u.emailVerified, true);
});

test('an account without an email adds one during sign-in', async () => {
  const u = byEmail('rafi.karim@gmail.com');
  u.email = '';
  u.emailVerified = false;
  const r = await login('2024-1-60-901', 'Rafi-strong-26');
  assert.equal(r.data.step, 'email');
  const taken = await call('POST', '/auth/otp/email', { body: { challenge: r.data.challenge, email: 'admin@ewubd.edu' } });
  assert.ok(taken.data.fields.email);
  freshCode(`login:${u.id}`);
  const sent = await call('POST', '/auth/otp/email', { body: { challenge: r.data.challenge, email: 'rafi.new@gmail.com' } });
  assert.equal(sent.data.step, 'code');
  const done = await call('POST', '/auth/otp/verify', { body: { challenge: r.data.challenge, code: sent.data.devCode } });
  assert.ok(done.data.token);
  assert.equal(u.email, 'rafi.new@gmail.com');
});

test('a real admin is asked for a code on each new device, not on a confirmed one', async () => {
  const admin = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'admin');
  admin.isDemo = false; // demo accounts skip codes; a real admin does not
  admin.emailVerified = true;
  const first = await login(admin.email, 'admin123', DEVICE_A);
  assert.equal(first.data.step, 'code');
  assert.equal(first.data.reason, 'device');
  const ok = await call('POST', '/auth/otp/verify', { body: { challenge: first.data.challenge, code: first.data.devCode, deviceKey: DEVICE_A } });
  assert.ok(ok.data.token);
  assert.ok((await login(admin.email, 'admin123', DEVICE_A)).data.token, 'same device: no code');
  assert.equal((await login(admin.email, 'admin123', DEVICE_B)).data.step, 'code', 'another device: code again');
  admin.isDemo = true;
});

test('account support: the chosen office helps, but cannot touch admins; every action is logged', async () => {
  const office = 'Student Services';
  assert.equal((await call('PATCH', '/admin/settings', { token: adminToken, body: { duties: { accounts: office } } })).status, 200);
  const helper = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'staff' && u.office === office);
  const other = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'staff' && u.office !== office);
  const ht = await token(helper.email, 'staff123');
  const me = await call('GET', '/auth/me', { token: ht });
  assert.deepEqual(me.data.user.duties, ['accounts']);
  assert.equal((await call('GET', '/support/people', { token: await token(other.email, 'staff123') })).status, 403);
  const rafi = byEmail('rafi.new@gmail.com');
  const found = await call('GET', '/support/people?q=rafi.new', { token: ht });
  assert.equal(found.data.people[0].id, rafi.id);
  const admin = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'admin');
  assert.equal((await call('POST', `/support/people/${admin.id}/send-code`, { token: ht })).status, 404, 'admins are out of reach');
  // Locked after wrong passwords, then unlocked.
  for (let i = 0; i < 8; i += 1) await login('2024-1-60-901', 'wrong-pass-1');
  assert.equal((await login('2024-1-60-901', 'Rafi-strong-26')).status, 429);
  assert.equal((await call('GET', '/support/people?q=2024-1-60-901', { token: ht })).data.people[0].locked, true);
  assert.equal((await call('POST', `/support/people/${rafi.id}/unlock`, { token: ht })).status, 200);
  assert.ok((await login('2024-1-60-901', 'Rafi-strong-26')).data.token);
  // Email change needs a face-to-face check, and ends their sessions.
  assert.equal((await call('POST', `/support/people/${rafi.id}/email`, { token: ht, body: { email: 'rafi.k@gmail.com' } })).status, 400);
  const ch = await call('POST', `/support/people/${rafi.id}/email`, { token: ht, body: { email: 'rafi.k@gmail.com', checked: true } });
  assert.equal(ch.status, 200, ch.data.message);
  assert.equal(rafi.emailVerified, false);
  assert.equal((await call('POST', `/support/people/${rafi.id}/send-code`, { token: ht })).status, 200);
  assert.equal((await call('POST', `/support/people/${rafi.id}/sign-out`, { token: ht })).status, 200);
  const log = await call('GET', '/support/log', { token: ht });
  assert.deepEqual(log.data.entries.slice(0, 4).map((e) => e.action), ['Signed out of all devices', 'Sent a password code', 'Changed the email', 'Unlocked sign-in']);
});

test('a person with no email who forgot the password is sent to account support', async () => {
  const rafi = byEmail('rafi.k@gmail.com');
  rafi.email = '';
  const helper = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'staff' && u.office === 'Student Services');
  const r = await call('POST', '/auth/code/send', { body: { institutionId: ewu.id, identifier: '2024-1-60-901' } });
  assert.equal(r.status, 200);
  assert.ok(store.db.notifications.some((n) => n.to === helper.id && /no email/.test(n.text)));
});

test('signing up needs a confirmed email', async () => {
  const jc = store.db.joinCodes.find((j) => j.institutionId === ewu.id && j.active);
  const body = { joinCode: jc.code, name: 'Sadia Noor', sid: '2024-2-60-777', email: 'sadia.noor@gmail.com', password: 'Sadia-pass-26', password2: 'Sadia-pass-26' };
  const noCode = await call('POST', '/auth/register', { body });
  assert.ok(noCode.data.fields.emailCode);
  const sent = await call('POST', '/auth/register/code', { body: { joinCode: jc.code, email: 'sadia.noor@gmail.com' } });
  const ok = await call('POST', '/auth/register', { body: { ...body, emailCode: sent.data.devCode } });
  assert.equal(ok.status, 201, ok.data.message);
  assert.equal(byEmail('sadia.noor@gmail.com').emailVerified, true);
});

test('applying needs a confirmed email; the approved admin chooses a password with a code', async () => {
  const email = 'principal@newcollege.edu.bd';
  const form = {
    type: 'college', name: 'New Model College', city: 'Dhaka', contactName: 'Nasrin Haque', email, phone: '01712345670', students: 300,
    plan: 'starter', cycle: 'monthly', method: 'bkash', trxId: 'BKTEST1234', payerNumber: '01712345670', listed: true,
  };
  const noCode = await call('POST', '/public/apply', { body: form });
  assert.ok(noCode.data.fields.emailCode, JSON.stringify(noCode.data));
  const sent = await call('POST', '/public/apply/email-code', { body: { email } });
  const r = await call('POST', '/public/apply', { body: { ...form, emailCode: sent.data.devCode } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const appRec = store.db.applications.find((a) => a.code === r.data.code);
  assert.equal(appRec.emailVerified, true);
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  const { signToken } = require('../src/middleware/auth.js');
  const ot = signToken(owner);
  const ap = await call('POST', `/company/applications/${appRec.id}/approve`, { token: ot });
  assert.equal(ap.status, 200, ap.data.message);
  assert.equal(ap.data.credentials, undefined, 'no password is shown to Campusly');
  const status = await call('GET', `/public/apply/${r.data.code}?email=${email}`);
  assert.equal(status.data.needsPassword, true);
  const inst = store.db.institutions.find((i) => i.applicationId === appRec.id);
  const code = await call('POST', '/auth/code/send', { body: { institutionId: inst.id, identifier: email } });
  const set = await call('POST', '/auth/code/reset', { body: { institutionId: inst.id, identifier: email, code: code.data.devCode, password: 'Nasrin-strong-26', deviceKey: DEVICE_A } });
  assert.ok(set.data.token);
  // The owner can email a code to a locked-out admin, but never sees it.
  const admin = byEmail(email);
  const help = await call('POST', `/company/institutions/${inst.id}/admins/${admin.id}/send-code`, { token: ot });
  assert.equal(help.status, 200, help.data.message);
  assert.equal(help.data.devCode, undefined);
  assert.equal((await call('POST', `/company/institutions/${inst.id}/admins/${admin.id}/password`, { token: ot })).status, 404);
});

test('apply: no automatic trial, plans match the institution type, and an unlisted institution must send proof', async () => {
  const email = 'head@newschool.edu.bd';
  const sent = await call('POST', '/public/apply/email-code', { body: { email } });
  const base = {
    type: 'school', name: 'Green Valley School', city: 'Sylhet', contactName: 'Rahim Uddin', email, phone: '01712345671', students: 200,
    cycle: 'monthly', method: 'bkash', trxId: 'BKTEST5678', payerNumber: '01712345671', emailCode: sent.data.devCode,
  };
  const wrongPlan = await call('POST', '/public/apply', { body: { ...base, plan: 'uni_small', listed: true } });
  assert.match(wrongPlan.data.fields.plan, /school and college plans/);
  const noProof = await call('POST', '/public/apply', { body: { ...base, plan: 'starter', listed: false } });
  assert.ok(noProof.data.fields.website && noProof.data.fields.proof);
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 proof').toString('base64');
  const ok = await call('POST', '/public/apply', { body: { ...base, plan: 'starter', listed: false, website: 'www.greenvalley.edu.bd', proof: pdf, proofName: 'licence.pdf' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  const appRec = store.db.applications.find((a) => a.code === ok.data.code);
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  const { signToken } = require('../src/middleware/auth.js');
  const ot = signToken(owner);
  const list = await call('GET', '/company/applications?status=all', { token: ot });
  const shown = list.data.applications.find((a) => a.id === appRec.id);
  assert.equal(shown.needsCheck, true);
  assert.equal(shown.proof.data, undefined, 'the file itself is fetched separately');
  // A free trial is only given by the team.
  const plans = await call('GET', '/public/plans');
  assert.equal(plans.data.trialDays, undefined);
  const inst = store.db.institutions.find((i) => i.type === 'school');
  const tr = await call('POST', `/company/institutions/${inst.id}/trial`, { token: ot, body: { plan: 'standard', days: 30 } });
  assert.equal(tr.status, 200, tr.data.message);
  assert.equal(tr.data.institution.subscription.trial, true);
  const bad = await call('POST', `/company/institutions/${inst.id}/trial`, { token: ot, body: { plan: 'uni_small', days: 30 } });
  assert.equal(bad.status, 400);
});

test('Google sign-in is refused when it is not set up', async () => {
  const r = await call('POST', '/auth/google', { body: { credential: 'x', institutionId: ewu.id } });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /not set up/);
});

test('address suggestions know well-known universities', async () => {
  const r = await call('GET', '/public/places?q=BRAC University');
  assert.equal(r.data.places[0].name, 'BRAC University');
  assert.match(r.data.places[0].address, /Merul Badda, Dhaka/);
  assert.equal((await call('GET', '/public/places?q=ewu')).data.places[0].name, 'East West University');
});

test('with email set up, codes go only by email; demo accounts and the owner can never get a code on screen', async () => {
  const otp = require('../src/utils/otp.js');
  const sent = [];
  const realFetch = global.fetch;
  process.env.BREVO_API_KEY = 'test-key';
  process.env.MAIL_FROM = 'campusly@example.com';
  global.fetch = async (url, opts) => {
    if (!String(url).includes('brevo.com')) return realFetch(url, opts); // only email is pretended
    sent.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, status: 201, json: async () => ({}) };
  };
  try {
    const real = await otp.send('t:real', { email: 'rafi.karim@gmail.com', subject: 's', heading: 'h', fallback: true });
    assert.equal(real.devCode, undefined, 'a code is never shown on screen once email works');
    assert.match(real.sentTo, /^ra\*+@gmail\.com$/);
    assert.equal(sent[0].body.to[0].email, 'rafi.karim@gmail.com');
    // A demo account cannot reset its password at all (its email is made up, so nobody can prove who is asking).
    const demo = await call('POST', '/auth/code/send', { body: { institutionId: ewu.id, identifier: '2023-1-60-145' } });
    assert.equal(demo.status, 400);
    assert.equal(demo.data.devCode, undefined);
    // The owner is never a demo account, even if an old database says so.
    const owner = store.db.users.find((u) => u.role === 'superadmin');
    owner.isDemo = true;
    const o = await call('POST', '/auth/code/send', { body: { identifier: owner.email } });
    assert.equal(o.status, 200);
    assert.equal(o.data.devCode, undefined, 'never on screen');
    assert.equal(sent[sent.length - 1].body.to[0].email, owner.email, 'emailed to the owner instead');
    owner.isDemo = false;
  } finally {
    global.fetch = realFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.MAIL_FROM;
  }
});
