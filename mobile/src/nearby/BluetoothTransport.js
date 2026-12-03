// UNTESTED ON REAL PHONES. Only the logic was run, on a computer, with two pretend phones.
// Not connected to the app yet: see bluetooth.js and NEARBY.md.
//
// Sends messages from phone to phone with Bluetooth Low Energy, only while the app is open.
// Every phone does both jobs: it offers a small service that others can write to, and it looks for that service.
// `ble` is the munim-bluetooth module (written against version 0.11.1). It is passed in, so this file can be tested alone.
// Nothing is encrypted, and a phone cannot prove whose it is. NearbyService shows only people the server told it about.
import { cleanMessage } from './message.js';

export const SERVICE = '6b1d0001-5c3e-4f0a-9a55-ca3905170001';
export const WHO = '6b1d0002-5c3e-4f0a-9a55-ca3905170001'; // read: the user id of this phone
export const INBOX = '6b1d0003-5c3e-4f0a-9a55-ca3905170001'; // write: a message in pieces

const HEAD = 5; // bytes in front of each piece: tag (1), number (2), how many (2)
const MAX_BYTES = 8000;
const MAX_OPEN = 20; // half-received messages at the same time
const hex = (n, bytes) => n.toString(16).padStart(bytes * 2, '0');

export const toHex = (text) => encodeURIComponent(text).replace(/%([0-9A-F]{2})|[^%]/g, (c, h) => (h || hex(c.charCodeAt(0), 1)).toLowerCase());
export const fromHex = (h) => decodeURIComponent(h.replace(/../g, '%$&')); // throws if it is not text

export function toPieces(text, size, tag) {
  const data = toHex(text);
  const step = (size - HEAD) * 2;
  const count = Math.ceil(data.length / step);
  return Array.from({ length: count }, (_, i) => hex(tag, 1) + hex(i, 2) + hex(count, 2) + data.slice(i * step, (i + 1) * step));
}

export default class BluetoothTransport {
  constructor({ ble, user, texts, opTimeoutMs = 45000, sweepMs = 10000, lostMs = 40000 }) {
    Object.assign(this, { ble, user, texts, opTimeoutMs, sweepMs, lostMs });
    this.devices = new Map(); // device id -> { userId, seen, retryAt }
    this.near = new Map(); // user id -> device id
    this.open = new Map(); // half-received messages
    this.off = [];
    this.queue = Promise.resolve();
    this.tag = 0;
    this.running = false;
    this.found = () => {};
    this.lost = () => {};
    this.received = () => {};
  }

  discover(onPeerFound, onPeerLost) { this.found = onPeerFound; this.lost = onPeerLost; }

  onMessage(callback) { this.received = callback; }

  async start() {
    const { ble } = this;
    if (!(await ble.requestBluetoothPermission(['scan', 'connect', 'advertise']))) throw new Error(this.texts.denied);
    if (!(await ble.isBluetoothEnabled())) throw new Error(this.texts.bluetoothOff);
    this.running = true;
    this.off = [
      ble.addEventListener('deviceFound', (d) => this.seen(d.id)),
      ble.addEventListener('peripheralWriteRequest', (e) => this.piece(e)),
      ble.addEventListener('adapterStateChanged', ({ state }) => this.adapter(state)),
    ];
    this.radio();
    this.timer = setInterval(() => this.sweep(), this.sweepMs);
  }

  radio() {
    const { ble } = this;
    ble.setServices([{
      uuid: SERVICE,
      characteristics: [
        { uuid: WHO, properties: ['read'], value: toHex(this.user.id) },
        { uuid: INBOX, properties: ['write'] },
      ],
    }]);
    ble.startAdvertising({ serviceUUIDs: [SERVICE] }); // no name: strangers see only that Campusly is near
    ble.startScan({ serviceUUIDs: [SERVICE], allowDuplicates: true, scanMode: 'balanced' });
    this.radioOn = true;
  }

  async stop() {
    this.running = false;
    clearInterval(this.timer);
    this.off.forEach((remove) => { try { remove(); } catch { /* already gone */ } });
    this.off = [];
    for (const f of [() => this.ble.stopScan(), () => this.ble.stopAdvertising(), () => this.ble.setServices([])]) {
      try { f(); } catch { /* Bluetooth may be off already */ }
    }
    this.forget();
  }

  forget() {
    const ids = [...this.near.keys()];
    this.near.clear();
    this.devices.clear();
    this.open.clear();
    ids.forEach((id) => this.lost(id));
  }

  // The person turned Bluetooth off or on again in the phone's settings.
  adapter(state) {
    if (state === 'poweredOff' && this.radioOn) { this.radioOn = false; this.forget(); }
    if (state === 'poweredOn' && this.running && !this.radioOn) { try { this.radio(); } catch { /* the next change tries again */ } }
  }

  seen(deviceId) {
    if (!this.running) return;
    const now = Date.now();
    const d = this.devices.get(deviceId) || { userId: null, retryAt: 0 };
    d.seen = now;
    this.devices.set(deviceId, d);
    if (d.userId) { this.arrive(d.userId, deviceId); return; }
    if (d.asking || now < d.retryAt) return;
    d.asking = true;
    this.withDevice(deviceId, async () => {
      const { value } = await this.ble.readCharacteristic(deviceId, SERVICE, WHO);
      const id = fromHex(value);
      if (!id || id.length > 64) throw new Error('not a Campusly phone');
      return id;
    }).then((id) => {
      if (!this.running || this.devices.get(deviceId) !== d) return;
      d.userId = id;
      this.arrive(id, deviceId);
    }, () => { d.retryAt = Date.now() + 30000; }).finally(() => { d.asking = false; });
  }

  arrive(userId, deviceId) {
    if (userId === this.user.id) return;
    const isNew = !this.near.has(userId);
    this.near.set(userId, deviceId); // a phone changes its Bluetooth address from time to time
    if (isNew) this.found({ id: userId });
  }

  sweep() {
    const now = Date.now();
    this.devices.forEach((d, id) => { if (!d.asking && now - d.seen > this.lostMs) this.devices.delete(id); });
    this.near.forEach((deviceId, userId) => {
      if (this.devices.has(deviceId)) this.found({ id: userId }); // also the chance to send again what failed
      else { this.near.delete(userId); this.lost(userId); }
    });
    this.open.forEach((o, key) => { if (now - o.at > 60000) this.open.delete(key); });
  }

  // One connection at a time. It always ends, even when the phone walks away.
  withDevice(deviceId, work) {
    const job = async () => {
      if (!this.running) throw new Error('stopped');
      let timer;
      const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('too slow')), this.opTimeoutMs); });
      const steps = async () => {
        await this.ble.connect(deviceId, { timeoutMs: 10000 });
        await this.ble.discoverServices(deviceId);
        return work();
      };
      try { return await Promise.race([steps(), limit]); } finally {
        clearTimeout(timer);
        try { this.ble.disconnect(deviceId); } catch { /* already gone */ }
      }
    };
    const result = this.queue.then(job);
    this.queue = result.catch(() => {});
    return result;
  }

  async send(peerId, message) {
    const deviceId = this.near.get(peerId);
    if (!deviceId) throw new Error('out of range');
    this.tag = (this.tag + 1) % 256;
    const { tag } = this;
    await this.withDevice(deviceId, async () => {
      try { await this.ble.requestMTU(deviceId, 247); } catch { /* small pieces also work */ }
      // "withoutResponse" is the size of one packet. The pieces are still confirmed one by one.
      const max = await this.ble.getMaximumWriteLength(deviceId, 'withoutResponse');
      const size = Math.max(20, Math.min(180, max || 20));
      for (const p of toPieces(JSON.stringify(cleanMessage(message)), size, tag)) {
        await this.ble.writeCharacteristic(deviceId, SERVICE, INBOX, p, 'write');
      }
    });
  }

  // Anything here may come from a stranger's phone.
  piece({ centralId, characteristicUUID, value }) {
    if (!this.running || String(characteristicUUID).toLowerCase() !== INBOX || typeof value !== 'string') return;
    if (value.length <= HEAD * 2 || !/^([0-9a-f]{2})+$/i.test(value)) return;
    const at = parseInt(value.slice(2, 6), 16);
    const count = parseInt(value.slice(6, 10), 16);
    const key = `${centralId}:${value.slice(0, 2)}`;
    if (at === 0) {
      if (!this.open.has(key) && this.open.size >= MAX_OPEN) this.open.delete(this.open.keys().next().value);
      this.open.set(key, { next: 0, count, data: '', at: Date.now() });
    }
    const o = this.open.get(key);
    if (!o) return;
    if (at !== o.next || count !== o.count || o.data.length + value.length > MAX_BYTES * 2) { this.open.delete(key); return; }
    o.data += value.slice(HEAD * 2);
    o.next += 1;
    if (o.next < count) return;
    this.open.delete(key);
    try {
      const m = cleanMessage(JSON.parse(fromHex(o.data)));
      if (m) this.received({ ...m, hops: m.hops + 1 });
    } catch { /* not a message */ }
  }
}
