// Runs on the computer with a pretend server and a pretend radio. It proves the logic, not Bluetooth.
import test from 'node:test';
import assert from 'node:assert/strict';
import NearbyService from '../src/nearby/NearbyService.js';
import ServerTransport from '../src/nearby/ServerTransport.js';
import { cleanMessage, newMessage } from '../src/nearby/message.js';

const tick = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });
const ANA = { id: 'ana', name: 'Ana' };
const BEN = { id: 'ben', name: 'Ben' };

// Behaves like /api/messages: the same clientId is stored once.
function fakeServer() {
  const s = { up: true, refuse: 0, posts: 0, db: [], people: [ANA, BEN] };
  s.apiFor = (me) => async (path, { method, body } = {}) => {
    if (!s.up) throw Object.assign(new Error('offline'), { status: 0 });
    if (method === 'POST') {
      s.posts += 1;
      if (s.refuse) throw Object.assign(new Error('refused'), { status: s.refuse });
      if (!s.db.some((m) => m.fromId === me.id && m.clientId === body.clientId)) {
        s.db.push({ id: `s${s.db.length}`, fromId: me.id, toId: body.to, text: body.text, clientId: body.clientId, createdAt: new Date().toISOString() });
      }
      return {};
    }
    const other = s.people.find((p) => p.id !== me.id);
    if (path === '/messages/contacts') return { contacts: [other] };
    const mine = s.db.filter((m) => [m.fromId, m.toId].includes(me.id));
    if (path === '/messages') return { conversations: mine.length ? [{ person: other, last: mine.at(-1), unread: mine.filter((m) => m.toId === me.id).length }] : [] };
    return { person: other, messages: mine };
  };
  return s;
}
// Two phones that can be in range of each other.
function fakeRadio() {
  const r = { phones: {}, sent: [] };
  r.phone = (id, { fail } = {}) => ({
    async start() { if (fail) throw new Error('permission denied'); r.phones[id] = this; },
    async stop() { delete r.phones[id]; },
    discover(found, lost) { this.found = found; this.lost = lost; },
    onMessage(cb) { this.cb = cb; },
    async send(to, m) { if (!r.phones[to]) throw new Error('out of range'); r.sent.push(m); r.phones[to].cb({ ...m, hops: m.hops + 1 }); },
  });
  return r;
}
function memory() {
  const d = {};
  return { d, read: async (k) => (d[k] ? JSON.parse(d[k]) : null), save: async (k, v) => { d[k] = JSON.stringify(v); return true; } };
}
async function phone(t, server, me, storage = memory()) {
  const transport = new ServerTransport({ api: server.apiFor(me), pollMs: 10 });
  const n = new NearbyService({ storage, server: transport });
  await n.open(me);
  await transport.start();
  t.after(() => n.close());
  return n;
}

test('messages from outside are checked and cleaned', () => {
  const ok = newMessage(ANA, ' Hello ');
  assert.equal(ok.text, 'Hello');
  assert.match(ok.id, /^[\w-]{8,64}$/);
  assert.deepEqual(Object.keys(cleanMessage({ ...ok, token: 'secret', password: 'x' })), ['id', 'from', 'fromName', 'text', 'createdAt', 'hops']);
  for (const bad of [null, 'x', {}, { ...ok, text: 'a'.repeat(1001) }, { ...ok, text: ' ' }, { ...ok, id: '../x' }, { ...ok, hops: 99 }, { ...ok, hops: -1 }, { ...ok, createdAt: 'soon' }, { ...ok, from: 5 }]) {
    assert.equal(cleanMessage(bad), null);
  }
});

test('server transport: sent by one, received once by the other', async (t) => {
  const server = fakeServer();
  const a = await phone(t, server, ANA);
  const b = await phone(t, server, BEN);
  await a.send(BEN, 'Through the server');
  await tick(80);
  assert.equal(server.db.length, 1);
  assert.equal(a.getState().pending, 0);
  assert.deepEqual(b.getState().items.map((i) => [i.message.text, i.via]), [['Through the server', 'server']]);
});

test('offline: saved, kept after a restart, uploaded once', async (t) => {
  const server = fakeServer();
  const storage = memory();
  const a = await phone(t, server, ANA, storage);
  server.up = false;
  await tick(40);
  await a.send(BEN, 'Later');
  assert.equal(a.getState().serverOn, false);
  assert.equal(a.getState().pending, 1);
  await a.close();
  const again = await phone(t, server, ANA, storage);
  assert.equal(again.getState().pending, 1);
  server.up = true;
  await tick(80);
  assert.equal(again.getState().pending, 0);
  assert.equal(server.db.length, 1);
});

test('nearby first, then the server: no duplicate on either side', async (t) => {
  const server = fakeServer();
  const radio = fakeRadio();
  const a = await phone(t, server, ANA);
  const b = await phone(t, server, BEN);
  server.up = false;
  await tick(40);
  await a.useBluetooth(radio.phone('ana'));
  await b.useBluetooth(radio.phone('ben'));
  await a.send(BEN, 'By radio');
  assert.equal(radio.sent.length, 0); // not found yet
  radio.phones.ana.found(BEN);
  await tick();
  assert.equal(b.getState().items[0].via, 'nearby');
  assert.equal(b.getState().items[0].message.hops, 1);
  assert.equal(a.getState().pending, 1); // the server does not have it yet
  server.up = true;
  await tick(80);
  assert.equal(server.db.length, 1);
  assert.equal(server.db[0].fromId, 'ana'); // only the writer uploads
  assert.equal(a.getState().pending, 0);
  assert.equal(b.getState().items.length, 1);
  assert.equal(radio.sent.length, 1);
});

test('strangers are neither shown nor listed', async (t) => {
  const a = await phone(t, fakeServer(), ANA);
  const radio = fakeRadio();
  await a.useBluetooth(radio.phone('ana'));
  radio.phones.ana.found({ id: 'eve', name: 'Eve' });
  radio.phones.ana.cb({ ...newMessage({ id: 'eve', name: 'Ben' }, 'Hi'), hops: 1 });
  radio.phones.ana.cb({ ...newMessage(ANA, 'I am you'), hops: 1 });
  assert.equal(a.getState().items.length, 0);
  assert.deepEqual(a.getState().near, []);
});

test('Bluetooth that cannot start leaves everything else working', async (t) => {
  const server = fakeServer();
  const a = await phone(t, server, ANA);
  await a.useBluetooth(fakeRadio().phone('ana', { fail: true }));
  assert.equal(a.getState().bluetoothOn, false);
  assert.equal(a.getState().error, 'permission denied');
  await a.send(BEN, 'Still works');
  await tick(60);
  assert.equal(server.db.length, 1);
});

test('a refusal stops, a server problem is tried again', async (t) => {
  const server = fakeServer();
  const a = await phone(t, server, ANA);
  server.refuse = 403;
  await a.send(BEN, 'No');
  await tick(40);
  assert.equal(a.getState().items[0].refused, 'refused');
  server.refuse = 503;
  await a.send(BEN, 'Busy');
  await tick(40);
  assert.equal(a.getState().pending, 1);
  server.refuse = 0;
  await tick(60); // tried again by itself
  assert.equal(a.getState().pending, 0);
});

test('a paused institution keeps messages waiting', async (t) => {
  const server = fakeServer();
  const a = await phone(t, server, ANA);
  a.paused = true;
  await a.send(BEN, 'Wait');
  await tick(40);
  assert.equal(server.posts, 0);
  assert.equal(a.getState().pending, 1);
});

test('another account on the same phone sees nothing of the first', async (t) => {
  const server = fakeServer();
  const storage = memory();
  const a = await phone(t, server, ANA, storage);
  await a.send(BEN, 'Private');
  await a.open(BEN);
  assert.equal(a.getState().items.length, 0);
});
