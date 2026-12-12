// Network-layer protection for the whole app: proxy trust, HTTPS, security headers, CORS and rate limits.
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const isProd = () => process.env.NODE_ENV === 'production';

// Origins that may call the API from another site (for example the dev server). Comma-separated.
function allowedOrigins() {
  const list = String(process.env.CORS_ORIGINS || process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  return new Set(list);
}

function configure(app) {
  // Behind Render, Railway, Nginx and similar, the real visitor address is in X-Forwarded-For.
  // Without this every visitor would share one rate-limit bucket. TRUST_PROXY=0 turns it off.
  const tp = process.env.TRUST_PROXY;
  if (tp === '0' || tp === 'false') app.set('trust proxy', false);
  else app.set('trust proxy', tp && /^\d+$/.test(tp) ? Number(tp) : 1);
  app.disable('x-powered-by');

  // Send people who open the http:// address to https:// (only when running for real).
  if (isProd() && String(process.env.FORCE_HTTPS).toLowerCase() !== 'false' && String(process.env.CAMPUS_MODE).toLowerCase() !== 'true') {
    // A proxy adds X-Forwarded-Proto. Opened directly (for example Docker on your own computer) there is no proxy, so nothing is redirected.
    app.use((req, res, next) => {
      if (req.headers['x-forwarded-proto'] !== 'http' || req.path === '/api/health') return next();
      res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    });
  }

  const campus = String(process.env.CAMPUS_MODE).toLowerCase() === 'true';
  const google = !!process.env.GOOGLE_CLIENT_ID && !campus;
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    // Only our own scripts run. Styles may be inline (React uses style attributes).
    // Fonts come from Google Fonts. Pictures may be our own files, data: or blob: (photo previews).
    // With Google sign-in switched on (GOOGLE_CLIENT_ID), Google's sign-in button is allowed as well.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", ...(google ? ['https://accounts.google.com/gsi/client'] : [])],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', ...(google ? ['https://accounts.google.com/gsi/style'] : [])],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'", ...(google ? ['https://accounts.google.com/gsi/'] : [])],
        'frame-src': google ? ['https://accounts.google.com/gsi/'] : ["'none'"],
        'manifest-src': ["'self'"],
        'worker-src': ["'self'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
      },
    },
    // Tell browsers to use HTTPS only (not for the campus server, which has no certificate).
    strictTransportSecurity: isProd() && !campus ? { maxAge: 15552000, includeSubDomains: true } : false,
    // Google's sign-in popup needs these two to be a little more open.
    referrerPolicy: { policy: google ? 'strict-origin-when-cross-origin' : 'no-referrer' },
    crossOriginOpenerPolicy: { policy: google ? 'same-origin-allow-popups' : 'same-origin' },
  }));
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store'); // private data is never cached by browsers or proxies
    next();
  });

  // The site and the API share one address, so CORS only needs to allow the listed origins.
  const origins = allowedOrigins();
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || origins.has(origin)),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));

  // A general ceiling for every API call from one address. Sign-in routes have stricter limits of their own.
  app.use('/api', rateLimit({
    windowMs: 60 * 1000, limit: Number(process.env.API_RATE_LIMIT) || 600, standardHeaders: true, legacyHeaders: false,
    skip: (req) => req.path === '/health',
    message: { message: 'Too many requests. Please slow down and try again in a minute.' },
  }));
}

module.exports = { configure };
