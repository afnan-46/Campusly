// The message format of nearby messages, and the Transport interface.
//
// Message: { id, from, fromName, text, createdAt, hops }
//   id         8 to 64 letters, digits, "-" or "_". It is also the clientId when the message is sent to the server.
//   from       user id of the writer
//   createdAt  ISO time on the writer's phone
//   hops       0 when written, +1 for each phone it passed
// A message never holds a password or a token: cleanMessage() keeps only these six fields.
//
// Transport (one object per way of sending):
//   start()                              async, throws if it cannot run
//   stop()                               async, never throws
//   discover(onPeerFound, onPeerLost)    peer = { id, name, sub }, id is the user id
//   send(peerId, message)                async, throws an Error (with .status if the server answered)
//   onMessage(callback)                  callback(message)

export const MAX_TEXT = 1000;
export const MAX_HOPS = 3;
const ID = /^[\w-]{8,64}$/;

export const newId = () => `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;

export function newMessage(user, text) {
  return { id: newId(), from: user.id, fromName: user.name, text: text.trim().slice(0, MAX_TEXT), createdAt: new Date().toISOString(), hops: 0 };
}

// Anything from another phone is untrusted. Returns a clean message, or null.
export function cleanMessage(m) {
  if (!m || typeof m !== 'object') return null;
  const { id, from, fromName, text, createdAt, hops } = m;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (typeof from !== 'string' || !from || from.length > 64) return null;
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) return null;
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) return null;
  if (!Number.isInteger(hops) || hops < 0 || hops > MAX_HOPS) return null;
  return { id, from, fromName: String(fromName || '').slice(0, 80), text, createdAt: new Date(createdAt).toISOString(), hops };
}
