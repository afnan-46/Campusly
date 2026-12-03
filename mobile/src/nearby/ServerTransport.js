import { cleanMessage } from './message.js';

// Sends and receives through the Campusly server, also in campus-server mode (local Wi-Fi, no internet).
// Works in Expo Go. `api` is the function of lib/api.js; it is passed in so this file can be tested alone.
export default class ServerTransport {
  constructor({ api, pollMs = 5000 }) {
    this.api = api;
    this.pollMs = pollMs;
    this.timer = null;
    this.run = 0; // goes up at every start and stop, so an old answer is ignored
    this.peers = new Map();
    this.seen = new Map(); // person id -> id of the last message already read
    this.found = () => {};
    this.lost = () => {};
    this.received = () => {};
    this.onReachable = () => {}; // after every answer of the server: a chance to try waiting messages again
  }

  discover(onPeerFound, onPeerLost) {
    this.found = onPeerFound;
    this.lost = onPeerLost;
    this.peers.forEach((p) => this.found(p));
  }

  onMessage(callback) { this.received = callback; }

  async start() {
    if (this.timer) return;
    this.run += 1;
    this.timer = setInterval(() => this.poll(), this.pollMs);
    await this.poll();
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.run += 1;
    this.setPeers([]);
    this.seen.clear();
  }

  async send(peerId, message) {
    await this.api('/messages', { method: 'POST', body: { to: peerId, text: message.text, clientId: message.id } });
  }

  setPeers(list) {
    const next = new Map(list.map((p) => [p.id, p]));
    const before = this.peers;
    this.peers = next;
    before.forEach((p, id) => { if (!next.has(id)) this.lost(id); });
    next.forEach((p, id) => { if (!before.has(id)) this.found(p); });
  }

  // `fresh` is needed: a saved copy would make the server look reachable.
  async poll() {
    if (this.polling) return;
    this.polling = true;
    const run = this.run;
    try {
      const { contacts } = await this.api('/messages/contacts', { fresh: true });
      const { conversations } = await this.api('/messages', { fresh: true });
      if (run !== this.run) return;
      this.setPeers(contacts.map((c) => ({ id: c.id, name: c.name, sub: c.sub })));
      for (const c of conversations) {
        const known = this.seen.get(c.person.id);
        // The first time, only conversations with something unread are opened.
        if (known !== c.last.id && (known || c.unread)) {
          const { person, messages } = await this.api(`/messages/${c.person.id}`, { fresh: true });
          if (run !== this.run) return;
          messages.filter((m) => m.fromId === person.id).slice(-50).forEach((m) => {
            const clean = cleanMessage({ id: m.clientId, from: m.fromId, fromName: person.name, text: m.text, createdAt: m.createdAt, hops: 0 });
            if (clean) this.received(clean);
          });
        }
        this.seen.set(c.person.id, c.last.id);
      }
      this.onReachable();
    } catch (e) {
      if (run === this.run && !(e.status > 0)) this.setPeers([]); // the server cannot be reached
    } finally { this.polling = false; }
  }
}
