const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { HttpError } = require('../utils/http');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  // Random file names, so nobody can guess or overwrite another report's photo.
  filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + ALLOWED[file.mimetype]),
});

const uploadPhoto = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED[file.mimetype]) return cb(null, true);
    cb(new HttpError(400, 'The photo must be a JPG, PNG, WebP or GIF image.'));
  },
}).single('photo');

// The browser says what a file is, but it can lie. Check the first bytes of the saved file as well.
const SIGNATURES = {
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.png': (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.gif': (b) => ['GIF87a', 'GIF89a'].includes(b.slice(0, 6).toString('latin1')),
  '.webp': (b) => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
};

// Express middleware: runs the upload, then deletes the file and answers 400 if it is not really a picture.
function uploadPhotoChecked(req, res, next) {
  uploadPhoto(req, res, (err) => {
    if (err) return next(err.code === 'LIMIT_FILE_SIZE' ? new HttpError(400, 'The photo must be smaller than 5 MB.') : err);
    if (!req.file) return next();
    const file = req.file.path;
    let head = Buffer.alloc(12);
    try {
      const fd = fs.openSync(file, 'r');
      fs.readSync(fd, head, 0, 12, 0);
      fs.closeSync(fd);
    } catch { head = Buffer.alloc(12); }
    const ok = SIGNATURES[path.extname(file).toLowerCase()];
    if (!ok || !ok(head)) {
      fs.unlink(file, () => {});
      return next(new HttpError(400, 'That file is not a real image. Use a JPG, PNG, WebP or GIF photo.'));
    }
    next();
  });
}

module.exports = { uploadPhoto: uploadPhotoChecked, UPLOAD_DIR };
