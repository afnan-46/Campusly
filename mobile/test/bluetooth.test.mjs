// Runs on the computer with two pretend phones. It proves the logic, NOT that Bluetooth works on a real phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import BluetoothTransport, { INBOX, fromHex, toHex, toPieces } from '../src/nearby/BluetoothTransport.js';
import { newMessage } from '../src/nearby/message.js';

const tick = (ms = 30) => new Promise((r) => { setTimeout(r, ms); });
const texts = { denied: 'denied', bluetoothOff: 'off' };

// Behaves like the parts of munim-bluetooth that are used.
function air(size = 100) {
  const phones = {};
  return (id, { allowed = true, on = true } = {}) => {
    const p = { id, services: [], on: {}, fail: false, links: 0 };
    phones[id] = p;
    const emit = (name, data) => (p.on[name] || []).forEach((f) => f(data));
    p.emit = emit;
    p.other = (x) => { const o = phones[x]; if (!o || o.fail || !o.services.length) throw new Error('gone'); return o; };
    p.ble = {
      requestBluetoothPermission: async () => allowed,
      isBluetoothEnabled: async () => on,
      addEventListener: (n, f) => { (p.on[n] ||= []).push(f); return () => { p.on[n] = p.on[n].filter((x) => x !== f); }; },
      setServices: (s) => { p.services = s; },
      startAdvertising() {}, stopAdvertising() {}, startScan() {}, stopScan() {},
      connect: async (x) => { p.other(x); p.links += 1; },
      disconnect: () => { p.links -= 1; },
      discoverServices: async () => [],
      requestMTU: async () => { throw new Error('no'); },
      getMaximumWriteLength: async () => size,
      readCharacteristic: async (x) => ({ value: p.other(x).services[0].characteristics[0].value }),
      writeCharacteristic: async (x, s, c, value) => {
        assert.ok(value.length / 2 <= size);
        p.other(x).emit('peripheralWriteRequest', { centralId: id, characteristicUUID: c.toUpperCase(), value });
      },
    };
    return p;
  };
}
async function pair(t, size) {
  const phone = air(size);
  const make = async (id) => {
    const p = phone(id);
    const log = { found: [], lost: [], got: [] };
    const tr = new BluetoothTransport({ ble: p.ble, user: { id: `user-${id}` }, texts, sweepMs: 20, lostMs: 80 });
    tr.discover((x) => log.found.push(x.id), (x) => log.lost.push(x));
    tr.onMessage((m) => log.got.push(m));
    await tr.start();
    t.after(() => tr.stop());
    return { p, tr, log };
  };
  return [await make('a'), await make('b')];
}

test('text survives the way to bytes and back', () => {
  for (const s of ['Hello 100% ok', 'আমি ক্লাসে আসছি', '😀\n"x"']) assert.equal(fromHex(toHex(s)), s);
  assert.ok(toPieces('x'.repeat(100), 20, 255).every((p) => p.length <= 40 && p.startsWith('ff')));
});

test('finds the other phone, and a long Bangla message arrives once in small pieces', async (t) => {
  const [a, b] = await pair(t, 20);
  a.p.emit('deviceFound', { id: 'b' });
  await tick();
  assert.equal(a.log.found[0], 'user-b');
  const m = newMessage({ id: 'user-a', name: 'Ana' }, 'আ'.repeat(1000));
  await a.tr.send('user-b', { ...m, token: 'secret' });
  assert.deepEqual(b.log.got, [{ ...m, hops: 1 }]);
  assert.equal(a.p.links, 0); // disconnected again
});

test('two messages at once do not mix', async (t) => {
  const [a, b] = await pair(t, 30);
  a.p.emit('deviceFound', { id: 'b' });
  await tick();
  await Promise.all(['One', 'Two'].map((x) => a.tr.send('user-b', newMessage({ id: 'user-a', name: 'Ana' }, x))));
  assert.deepEqual(b.log.got.map((m) => m.text), ['One', 'Two']);
});

test('a phone that walks away is reported lost, and sending fails cleanly', async (t) => {
  const [a, b] = await pair(t);
  a.p.emit('deviceFound', { id: 'b' });
  await tick();
  b.p.fail = true;
  await assert.rejects(a.tr.send('user-b', newMessage({ id: 'user-a', name: 'Ana' }, 'Hi')));
  await tick(150);
  assert.deepEqual(a.log.lost, ['user-b']);
  await assert.rejects(a.tr.send('user-b', {}), /out of range/);
});

test('rubbish from strangers is ignored', async (t) => {
  const [, b] = await pair(t);
  const put = (value, characteristicUUID = INBOX) => b.p.emit('peripheralWriteRequest', { centralId: 'x', characteristicUUID, value });
  [undefined, '', 'zz', '0100000001', `0100000001${toHex('not json')}`, `0100000001${'ff'.repeat(9)}`, `0100010002${toHex('x')}`, `0100000000${toHex('{}')}`].forEach((v) => put(v));
  for (let i = 0; i < 300; i += 1) put(`02${i.toString(16).padStart(4, '0')}ffff${'61'.repeat(100)}`);
  for (let i = 0; i < 100; i += 1) put(`${i.toString(16).padStart(2, '0')}00000002${toHex('x')}`);
  assert.deepEqual(b.log.got, []);
  assert.ok(b.tr.open.size <= 20);
});

test('no permission and Bluetooth off give a clear error; off and on again recovers', async (t) => {
  const phone = air();
  const start = (o) => new BluetoothTransport({ ble: phone('c', o).ble, user: { id: 'c' }, texts }).start();
  await assert.rejects(start({ allowed: false }), /denied/);
  await assert.rejects(start({ on: false }), /off/);
  const [a] = await pair(t);
  a.p.emit('deviceFound', { id: 'b' });
  await tick();
  a.p.emit('adapterStateChanged', { state: 'poweredOff' });
  assert.deepEqual(a.log.lost, ['user-b']);
  a.p.emit('adapterStateChanged', { state: 'poweredOn' });
  a.p.emit('deviceFound', { id: 'b' });
  await tick();
  assert.equal(a.log.found.at(-1), 'user-b');
  await a.tr.stop();
  assert.equal(a.p.services.length, 0);
});
