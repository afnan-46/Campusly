import { cleanMessage, newMessage } from './message.js';

const KEEP = 300;
// Temporary problems. Every other answer of the server is a refusal that will not change by trying again.
const temporary = (e) => !(e.status > 0) || e.status === 401 || e.status === 429 || e.status >= 500;

// Store-and-forward. Everything it needs is passed in: storage { read, save }, and the transports.
// A saved item: { message, peer, peerName, mine, via: 'server' | 'nearby' | null, uploaded, refused }
//   uploaded  the server has it. Each phone uploads only what its own user wrote, so nobody can write in another name.
export default class NearbyService {
  constructor({ storage, server }) {
    this.storage = storage;
    this.server = server;
    this.bluetooth = null;
    this.user = null;
    this.paused = false;
    this.items = [];
    this.people = new Map(); // everyone this account may write to, as last told by the server
    this.serverPeers = new Map();
    this.nearPeers = new Map();
    this.listeners = new Set();
    this.error = '';
    this.pages = 0;
    this.state = this.snapshot();
    this.subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
    this.getState = () => this.state;

    server.onReachable = () => { if (this.state.pending) this.forward(); };
    server.onMessage((m) => this.receive(m, 'server'));
    server.discover((p) => {
      this.serverPeers.set(p.id, p);
      const old = this.people.get(p.id);
      if (!old || old.name !== p.name || old.sub !== p.sub) { this.people.set(p.id, p); this.save(); }
      this.changed();
      this.forward();
    }, (id) => { this.serverPeers.delete(id); this.changed(); });
  }

  snapshot() {
    return {
      items: this.items,
      people: [...this.people.values()].sort((a, b) => a.name.localeCompare(b.name)),
      near: [...this.nearPeers.keys()],
      serverOn: this.serverPeers.size > 0,
      bluetoothOn: !!this.bluetooth,
      pending: this.items.filter((i) => i.mine && !i.uploaded && !i.refused).length,
      pageOpen: this.pages > 0,
      error: this.error,
    };
  }

  changed() {
    this.state = this.snapshot();
    this.listeners.forEach((fn) => fn());
  }

  // Counted, because a new page opens before the old one closes.
  setPageOpen(open) { this.pages = Math.max(0, this.pages + (open ? 1 : -1)); this.changed(); }

  key() { return `campusly-nearby:${this.user.id}`; }

  // Writes one after the other, so an older list can never overwrite a newer one.
  save() {
    if (!this.user) return Promise.resolve(false);
    const key = this.key();
    const data = { items: this.items, people: [...this.people.values()] };
    this.writing = Promise.resolve(this.writing).then(() => this.storage.save(key, data)).catch(() => false);
    return this.writing;
  }

  async open(user) {
    if (this.user && this.user.id === user.id) { this.user = user; return; }
    await this.close();
    this.user = user;
    const saved = (await this.storage.read(this.key())) || {};
    if (!this.user || this.user.id !== user.id) return; // signed out while reading
    const now = this.items; // anything that arrived while reading
    this.items = (Array.isArray(saved.items) ? saved.items : []).filter((i) => i && cleanMessage(i.message));
    now.forEach((i) => { if (!this.items.some((x) => x.message.id === i.message.id)) this.items.push(i); });
    (saved.people || []).forEach((p) => { if (!this.people.has(p.id)) this.people.set(p.id, p); });
    this.changed();
  }

  async close() {
    this.user = null;
    this.items = [];
    this.people.clear();
    this.serverPeers.clear();
    this.error = '';
    await this.useBluetooth(null);
    await this.server.stop();
    await this.writing;
    this.changed();
  }

  // Turns the Bluetooth transport on, or off with null. It can fail in many ways, and none of them may reach the app.
  async useBluetooth(transport) {
    const old = this.bluetooth;
    this.bluetooth = null;
    this.nearPeers.clear();
    if (old) { try { await old.stop(); } catch { /* it was already gone */ } }
    if (transport) {
      this.error = '';
      try {
        transport.onMessage((m) => this.receive(m, 'nearby'));
        transport.discover((p) => {
          if (this.bluetooth !== transport || !this.people.has(p.id)) return; // not someone of my institution I know
          this.nearPeers.set(p.id, p);
          this.changed();
          this.forward();
        }, (id) => { this.nearPeers.delete(id); this.changed(); });
        this.bluetooth = transport;
        await transport.start();
      } catch (e) {
        this.bluetooth = null;
        this.nearPeers.clear();
        this.error = (e && e.message) || 'error';
        try { await transport.stop(); } catch { /* it never started */ }
      }
    }
    this.changed();
  }

  receive(raw, via) {
    const message = cleanMessage(raw);
    if (!this.user || !message || message.from === this.user.id) return;
    const person = this.people.get(message.from);
    // Nearby phones could be anyone. Only people the server told us about are shown.
    if (via === 'nearby' && !person) return;
    if (this.items.some((i) => i.message.id === message.id && i.message.from === message.from)) return;
    this.add({ message: person ? { ...message, fromName: person.name } : message, peer: message.from, peerName: person ? person.name : message.fromName, mine: false, via, uploaded: via === 'server', refused: '' });
  }

  add(item) {
    let list = [...this.items, item].sort((a, b) => a.message.createdAt.localeCompare(b.message.createdAt));
    // Never drop something that still has to be sent.
    for (let over = list.length - KEEP; over > 0; over -= 1) {
      const old = list.findIndex((i) => !i.mine || i.uploaded || i.refused);
      if (old < 0) break;
      list = list.filter((_, n) => n !== old);
    }
    this.items = list;
    this.changed();
    return this.save();
  }

  update(item, change) {
    this.items = this.items.map((i) => (i.mine && i.message.id === item.message.id ? { ...i, ...change } : i));
    this.changed();
    return this.save();
  }

  // Saves first, then tries to send. Returns false if the phone could not save it.
  async send(peer, text) {
    const message = newMessage(this.user, text);
    if (!message.text) return false;
    const ok = await this.add({ message, peer: peer.id, peerName: peer.name, mine: true, via: null, uploaded: false, refused: '' });
    if (ok === false) {
      this.items = this.items.filter((i) => i.message.id !== message.id);
      this.changed();
      return false;
    }
    this.forward();
    return true;
  }

  // Sends everything that waits: nearby to phones in range, and to the server when it can be reached.
  async forward() {
    if (this.forwarding) { this.again = true; return; }
    this.forwarding = true;
    try {
      do {
        this.again = false;
        await this.forwardOnce();
      } while (this.again);
    } finally { this.forwarding = false; }
  }

  async forwardOnce() {
    const { user } = this;
    let serverOk = this.serverPeers.size > 0 && !this.paused;
    for (const item of this.items.filter((i) => i.mine && !i.uploaded && !i.refused)) {
      if (this.user !== user && (!user || !this.user || this.user.id !== user.id)) return;
      let { via } = item;
      if (!via && this.bluetooth && this.nearPeers.has(item.peer)) {
        try {
          await this.bluetooth.send(item.peer, item.message);
          via = 'nearby';
          await this.update(item, { via });
        } catch { /* out of range: try again when the phone is found again */ }
      }
      if (serverOk) {
        try {
          await this.server.send(item.peer, item.message); // safe to repeat: the server knows the id
          await this.update(item, { uploaded: true, via: via || 'server' });
        } catch (e) {
          if (temporary(e)) serverOk = false; else await this.update(item, { refused: e.message });
        }
      }
    }
  }
}
