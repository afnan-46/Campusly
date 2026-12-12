// Report photos.
//  - Kept in MongoDB as well as on disk: free hosting (Render) wipes the disk at every deploy or restart,
//    so a missing file is put back from the database the first time it is asked for.
//  - Private: a photo opens only with a signed link that the server gives to people allowed to see the report.
//    The link stops working after a few hours, so a copied link does not work forever.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('../store');
const { UPLOAD_DIR } = require('../middleware/upload');

const LINK_HOURS = 12;
const NAME_RE = /^[a-f0-9]{24}\.(jpg|png|webp|gif)$/;
const secret = () => process.env.JWT_SECRET || store.db.secret;
const sig = (name, exp) => crypto.createHmac('sha256', secret()).update(`photo:${name}:${exp}`).digest('base64url').slice(0, 32);

// Saves a copy of an uploaded file in MongoDB. Never throws: the disk copy still works.
async function keep(filePath) {
  const name = path.basename(filePath);
  try {
    const db = store.raw();
    if (!db) return;
    const data = fs.readFileSync(filePath).toString('base64');
    await db.collection('files').updateOne({ _id: name }, { $set: { data, createdAt: store.now() } }, { upsert: true });
  } catch (e) {
    console.warn(`Could not keep a copy of ${name} in MongoDB: ${e.message}`);
  }
}

// Puts a file back on disk from MongoDB if it is missing. Returns true when the file is there.
async function restore(name) {
  const file = path.join(UPLOAD_DIR, name);
  if (fs.existsSync(file)) return true;
  try {
    const doc = await store.raw().collection('files').findOne({ _id: name });
    if (!doc || !doc.data) return false;
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(file, Buffer.from(doc.data, 'base64'));
    return true;
  } catch { return false; }
}

// "/uploads/abc.jpg" -> "/uploads/abc.jpg?e=...&s=..."
function signedUrl(url) {
  const name = path.basename(String(url || ''));
  if (!NAME_RE.test(name)) return null;
  const exp = Math.floor(Date.now() / 3600e3) * 3600 + LINK_HOURS * 3600; // rounded, so the same link is reused for an hour (browser cache)
  return `/uploads/${name}?e=${exp}&s=${sig(name, exp)}`;
}

// Express middleware for /uploads: checks the signature, puts the file back if needed.
async function guard(req, res, next) {
  const name = path.basename(req.path);
  const exp = Number(req.query.e);
  const ok = NAME_RE.test(name) && exp * 1000 > Date.now() && typeof req.query.s === 'string'
    && req.query.s.length === 32 && crypto.timingSafeEqual(Buffer.from(req.query.s), Buffer.from(sig(name, exp)));
  if (!ok) return res.status(403).type('text').send('This photo link has expired. Open the report again.');
  if (!(await restore(name))) return res.status(404).type('text').send('Photo not found.');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  next();
}

module.exports = { keep, restore, signedUrl, guard };
