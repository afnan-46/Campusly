// Run with: npm test --prefix server   (MongoDB must be running)
// Checks the network layer (headers, CORS, uploads) and the session layer (logout, expiry, lockout, password rules).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DB_NAME = `campusly_test_${process.pid}_${Date.now()}`;
const URI = `mongodb://127.0.0.1:27017/${DB_NAME}`;
Object.assign(process.env, { SMS_PROVIDER: 'simulated', SMS_API_URL: '', QUIET: 'true', CAMPUS_MODE: 'false', DEMO_MODE: 'true' });

const app = require('../src/index.js');
const store = require('../src/store.js');
const { seedDatabase } = require('../src/seed.js');
const { MongoClient } = require('mongodb');

let server;
let base;
let ewu;
let origin;

before(async () => {
  await store.load(URI);
  await seedDatabase();
  server = app.listen(0);
  await new Promise((r) => { server.once('listening', r); });
  origin = `http://127.0.0.1:${server.address().port}`;
  base = `${origin}/api`;
  ewu = store.db.institutions.find((i) => i.shortName === 'EWU');
});

after(async () => {
  if (server) { server.closeAllConnections(); server.close(); }
  await store.close();
  const c = await new MongoClient(URI, { serverSelectionTimeoutMS: 3000 }).connect();
  await c.db(DB_NAME).dropDatabase();
  await c.close();
});

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers };
}
const login = (identifier = '2023-1-60-145', password = 'student123', headers) =>
  call('POST', '/auth/login', { body: { institutionId: ewu.id, identifier, password }, headers });

test('security headers are set, and API answers are never cached', async () => {
  const r = await call('GET', '/health');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('only listed origins pass CORS', async () => {
  const bad = await call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const ok = await call('GET', '/health', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
});

test('signing in starts a session; logout ends it on the server', async () => {
  const r = await login();
  assert.equal(r.status, 200);
  const token = r.data.token;
  assert.equal((await call('GET', '/auth/me', { token })).status, 200);
  assert.equal((await call('POST', '/auth/logout', { token })).status, 200);
  const after = await call('GET', '/auth/me', { token });
  assert.equal(after.status, 401, 'the token must stop working after logout');
});

test('a token without a session is refused', async () => {
  const jwt = require('jsonwebtoken');
  const user = store.db.users.find((u) => u.sid === '2023-1-60-145');
  const secret = process.env.JWT_SECRET || store.db.secret;
  const old = jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '7d' });
  assert.equal((await call('GET', '/auth/me', { token: old })).status, 401);
  const forged = jwt.sign({ sub: user.id, role: user.role, sid: 'nope' }, secret, { expiresIn: '7d' });
  assert.equal((await call('GET', '/auth/me', { token: forged })).status, 401);
  const none = jwt.sign({ sub: user.id, role: user.role }, 'wrong-secret', { expiresIn: '7d' });
  assert.equal((await call('GET', '/auth/me', { token: none })).status, 401);
});

test('a session that is idle for too long ends, and an active one is kept', async () => {
  const token = (await login()).data.token;
  const sessions = (await call('GET', '/auth/sessions', { token })).data.sessions;
  const mine = store.db.sessions.find((s) => s.id === sessions.find((x) => x.current).id);
  mine.lastSeenAt = new Date(Date.now() - 25 * 3600e3).toISOString(); // idle limit for students is 24 hours
  assert.equal((await call('GET', '/auth/me', { token })).status, 401);
  const t2 = (await login()).data.token;
  const s2 = store.db.sessions.find((s) => s.userId && !s.revokedAt && s.lastSeenAt > mine.lastSeenAt && s.id !== mine.id);
  s2.expiresAt = new Date(Date.now() - 1000).toISOString(); // past its fixed end
  assert.equal((await call('GET', '/auth/me', { token: t2 })).status, 401);
});

test('admin sessions are shorter than student sessions', async () => {
  const { limitsFor } = require('../src/utils/sessions.js');
  assert.ok(limitsFor('admin').idle < limitsFor('student').idle);
  assert.ok(limitsFor('superadmin').absolute < limitsFor('student').absolute);
});

test('devices can be listed and signed out one by one', async () => {
  const a = (await login()).data.token;
  const b = (await login('2023-1-60-145', 'student123', { 'User-Agent': 'Mozilla/5.0 (iPhone) Safari/605.1' })).data.token;
  const list = (await call('GET', '/auth/sessions', { token: a })).data.sessions;
  assert.ok(list.length >= 2);
  const other = list.find((s) => !s.current);
  assert.equal((await call('DELETE', `/auth/sessions/${other.id}`, { token: a })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: a })).status, 200);
  const bAlive = (await call('GET', '/auth/me', { token: b })).status;
  assert.ok([200, 401].includes(bAlive));
  assert.equal((await call('DELETE', '/auth/sessions/does-not-exist', { token: a })).status, 404);
});

test('changing the password signs out the other devices but not this one', async () => {
  const a = (await login('2022-3-60-021', 'student123')).data.token;
  const b = (await login('2022-3-60-021', 'student123')).data.token;
  const r = await call('POST', '/auth/password', { token: a, body: { current: 'student123', password: 'Another-pass-77' } });
  assert.equal(r.status, 200, r.data.message);
  assert.equal((await call('GET', '/auth/me', { token: a })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: b })).status, 401);
  assert.equal((await login('2022-3-60-021', 'student123')).status, 401);
  assert.equal((await login('2022-3-60-021', 'Another-pass-77')).status, 200);
});

test('"sign out everywhere" ends every session', async () => {
  const a = (await login('2023-2-60-110')).data.token;
  const b = (await login('2023-2-60-110')).data.token;
  assert.equal((await call('POST', '/auth/logout-all', { token: a })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: a })).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: b })).status, 401);
});

test('weak new passwords are refused', async () => {
  const token = (await login('2023-2-60-110')).data.token;
  for (const bad of ['short', '1234567', 'password', 'student123', 'aaaaaaaaa', 'x'.repeat(80)]) {
    const r = await call('POST', '/auth/password', { token, body: { current: 'student123', password: bad } });
    assert.equal(r.status, 400, `"${bad.slice(0, 12)}" should be refused`);
  }
});

test('a temporary password must be changed before anything else works', async () => {
  const user = store.db.users.find((u) => u.sid === '2023-2-60-110');
  user.mustChangePassword = true;
  const token = (await login('2023-2-60-110')).data.token;
  assert.equal((await call('GET', '/auth/me', { token })).status, 200);
  assert.equal((await call('GET', '/appointments', { token })).status, 403);
  user.mustChangePassword = false;
});

test('too many wrong passwords lock the account, even for the right password', async () => {
  for (let i = 0; i < 8; i += 1) assert.equal((await login('2024-1-60-310', 'wrong-password-1')).status, 401);
  const locked = await login('2024-1-60-310', 'wrong-password-1');
  assert.equal(locked.status, 429);
  assert.match(locked.data.message, /locked/);
});

test('forgot password tells the right person and never returns a link', async () => {
  const student = store.db.users.find((u) => u.sid === '2023-1-60-145');
  const admins = store.db.users.filter((u) => u.institutionId === student.institutionId && u.role === 'admin');
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  const before = store.db.notifications.length;
  const r = await call('POST', '/auth/forgot', { body: { identifier: '2023-1-60-145' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.resetLink, undefined);
  const mine = store.db.notifications.slice(before);
  admins.forEach((a) => assert.ok(mine.some((n) => n.to === a.id && /forgot their password/.test(n.text)), 'admin told'));
  // An admin's request goes to the Campusly owner.
  const admin = admins[0];
  const r2 = await call('POST', '/auth/forgot', { body: { identifier: admin.email } });
  assert.equal(r2.status, 200);
  assert.ok(store.db.notifications.some((n) => n.to === owner.id && n.text.includes(admin.name) && /admin of/.test(n.text)));
  // Unknown accounts get the same answer.
  const r3 = await call('POST', '/auth/forgot', { body: { identifier: 'nobody@nowhere.example' } });
  assert.equal(r3.status, 200);
  assert.equal(r3.data.message, r.data.message);
});

test('the owner can reset an institution admin and office staff, ending their sessions', async () => {
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  const staffer = store.db.users.find((u) => u.role === 'company');
  const admin = store.db.users.find((u) => u.institutionId === ewu.id && u.role === 'admin');
  const { signToken } = require('../src/middleware/auth.js');
  const ownerToken = signToken(owner);
  const adminToken = signToken(admin);
  const r = await call('POST', `/company/institutions/${ewu.id}/admins/${admin.id}/password`, { token: ownerToken });
  assert.equal(r.status, 200, r.data.message);
  assert.ok(r.data.credentials.password);
  assert.equal((await call('GET', '/auth/me', { token: adminToken })).status, 401, 'old session ended');
  const r2 = await call('POST', `/company/team/${staffer.id}/password`, { token: ownerToken });
  assert.equal(r2.status, 200);
  // Office staff cannot reset anyone.
  const r3 = await call('POST', `/company/team/${staffer.id}/password`, { token: signToken(staffer) });
  assert.ok([401, 403].includes(r3.status));
  // Company accounts are never listed as demo accounts.
  const demo = await call('GET', '/auth/demo-accounts?role=company');
  assert.equal(demo.data.accounts.length, 0);
});

test('a file that only claims to be a picture is rejected and deleted', async () => {
  const fs = require('fs');
  const { UPLOAD_DIR } = require('../src/middleware/upload.js');
  const token = (await login('2023-2-60-110', 'student123')).data.token;
  const before = fs.readdirSync(UPLOAD_DIR).length;
  const form = new FormData();
  form.append('photo', new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }), 'cat.png');
  form.append('title', 'Broken light in the lab');
  const res = await fetch(`${base}/reports`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  assert.equal(res.status, 400);
  assert.equal(fs.readdirSync(UPLOAD_DIR).length, before, 'the bad file must not stay on disk');
});

test('uploaded files cannot run as pages', async () => {
  const fs = require('fs');
  const { UPLOAD_DIR } = require('../src/middleware/upload.js');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `test-${Date.now()}.png`;
  fs.writeFileSync(`${UPLOAD_DIR}/${name}`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  try {
    const res = await fetch(`${origin}/uploads/${name}`);
    assert.match(res.headers.get('content-security-policy'), /sandbox/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  } finally { fs.unlinkSync(`${UPLOAD_DIR}/${name}`); }
});

test('an approved applicant sets the admin password once from the status page', async () => {
  const { approveApplication } = require('../src/utils/company.js');
  const owner = store.db.users.find((u) => u.role === 'superadmin');
  const app = {
    id: store.newId(), code: 'APP-9901', status: 'approved', decidedAt: store.now(), notes: [], createdAt: store.now(),
    institution: { type: 'college', name: `Test College ${Date.now()}`, city: 'Dhaka' },
    contact: { name: 'Test Principal', email: 'principal@test.edu', phone: '01712345678' }, students: 100,
    payment: { trial: true, plan: 'starter', cycle: 'monthly', amount: 0 },
  };
  store.db.applications.push(app);
  await approveApplication(app, owner);
  const pub = (path, opts) => call(opts ? 'POST' : 'GET', `/public${path}`, opts);
  // Number and email alone show the status but do not allow setting the password.
  const plain = await pub('/apply/APP-9901?email=principal@test.edu');
  assert.equal(plain.data.canSetPassword, false);
  assert.equal(plain.data.setupNeedsPhone, true);
  const withPhone = await pub('/apply/APP-9901?email=principal@test.edu&phone=+8801712345678');
  assert.equal(withPhone.data.canSetPassword, true);
  // Wrong mobile is refused.
  const wrong = await pub('/apply/APP-9901/password', { body: { email: 'principal@test.edu', phone: '01799999999', password: 'Good-pass-2026' } });
  assert.equal(wrong.status, 404);
  const ok = await pub('/apply/APP-9901/password', { body: { email: 'principal@test.edu', phone: '01712345678', password: 'Good-pass-2026' } });
  assert.equal(ok.status, 200, ok.data.message);
  const again = await pub('/apply/APP-9901/password', { body: { email: 'principal@test.edu', phone: '01712345678', password: 'Other-pass-2026' } });
  assert.equal(again.status, 400, 'only once');
  const inst = store.db.institutions.find((i) => i.applicationId === app.id);
  const r = await call('POST', '/auth/login', { body: { institutionId: inst.id, identifier: 'principal@test.edu', password: 'Good-pass-2026' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.mustChangePassword, false);
});
