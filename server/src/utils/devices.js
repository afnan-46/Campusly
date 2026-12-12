// Devices a person confirmed with an email code. Admins and the Campusly team are asked for a code
// on any device that is not on this list. The browser keeps a random device key; only its hash is stored.
const crypto = require('crypto');

const KEEP_DAYS = 60;
const MAX = 8;
const h = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');
const validKey = (key) => typeof key === 'string' && key.length >= 20 && key.length <= 100;

function trusted(user, key) {
  if (!validKey(key)) return false;
  const limit = Date.now() - KEEP_DAYS * 86400e3;
  return (user.trustedDevices || []).some((d) => d.h === h(key) && new Date(d.at).getTime() > limit);
}

function trust(user, key, req) {
  if (!validKey(key)) return;
  const limit = Date.now() - KEEP_DAYS * 86400e3;
  const list = (user.trustedDevices || []).filter((d) => d.h !== h(key) && new Date(d.at).getTime() > limit);
  const ua = String((req && req.headers['user-agent']) || '');
  const label = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows computer' : /Mac/.test(ua) ? 'Mac' : 'Browser';
  list.push({ h: h(key), at: new Date().toISOString(), label });
  user.trustedDevices = list.slice(-MAX);
}

const forgetAll = (user) => { user.trustedDevices = []; };

module.exports = { trusted, trust, forgetAll };
