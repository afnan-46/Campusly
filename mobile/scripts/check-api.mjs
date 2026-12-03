// Signs in with the demo student through the real API and reads what the app needs.
// It only reads. It does not book, report or change anything.
//
//   npm run check-api                              (http://localhost:5000)
//   npm run check-api -- http://192.168.0.12:5000
//
// Another account: set CAMPUSLY_ID and CAMPUSLY_PASSWORD first.

const server = (process.argv[2] || 'http://localhost:5000').replace(/\/+$/, '');
const identifier = process.env.CAMPUSLY_ID || '2023-1-60-145';
const password = process.env.CAMPUSLY_PASSWORD || 'student123';
let token = '';

async function call(path, body) {
  const res = await fetch(`${server}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} answered ${res.status}: ${data.message || 'no message'}`);
  return data;
}
function check(ok, text) {
  if (!ok) throw new Error(`Unexpected answer: ${text}`);
  console.log(`OK  ${text}`);
}

try {
  check((await call('/health')).ok === true, `GET  /api/health (${server})`);

  const { matches } = await call('/auth/lookup', { identifier });
  check(matches.length > 0, `POST /api/auth/lookup, found at: ${matches.map((m) => m.institution.name).join(', ')}`);

  const login = await call('/auth/login', { institutionId: matches[0].institution.id, identifier, password });
  token = login.token;
  check(!!token && login.user.role === 'student', `POST /api/auth/login, signed in as ${login.user.name}`);
  check(['active', 'expired', 'suspended'].includes(login.user.access.state), `     access is "${login.user.access.state}"`);
  check((await call('/auth/me')).user.id === login.user.id, 'GET  /api/auth/me');

  const { appointments } = await call('/appointments');
  check(Array.isArray(appointments), `GET  /api/appointments, ${appointments.length} found`);
  appointments.slice(0, 3).forEach((a) => console.log(`       ${a.date} ${a.time}  ${a.facultyName}  ${a.status}`));

  const { reports } = await call('/reports/mine');
  check(Array.isArray(reports), `GET  /api/reports/mine, ${reports.length} found`);
  reports.slice(0, 3).forEach((r) => console.log(`       ${r.id}  ${r.title}  ${r.status}`));

  const meta = await call(`/meta?institution=${login.user.institution.id}`);
  check(meta.categories.length > 0, `GET  /api/meta, ${meta.categories.length} report types`);
  if (login.user.advisorId) {
    const { faculty } = await call(`/faculty/${login.user.advisorId}`);
    check(Array.isArray(faculty.days), `GET  /api/faculty/:id, advisor ${faculty.name}`);
  }
  check(Array.isArray((await call('/faculty/courses')).courses), 'GET  /api/faculty/courses');
  check(Array.isArray((await call('/messages')).conversations), 'GET  /api/messages');
  check(Array.isArray((await call('/messages/contacts')).contacts), 'GET  /api/messages/contacts');
  check(Array.isArray((await call('/notifications')).notifications), 'GET  /api/notifications');
  console.log('\nAll endpoints the app reads are working.');
} catch (e) {
  console.error(`\nFAILED: ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`);
  process.exitCode = 1;
}
