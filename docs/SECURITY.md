# Security in Campusly

What protects the website and API, and what you must still do yourself.

## Network layer (`server/src/utils/security.js`)
| Protection | What it does |
|---|---|
| HTTPS | A proxy that reports plain `http` is redirected to `https`. HSTS tells browsers to use HTTPS only (not in campus-server mode, which has no certificate). |
| Content Security Policy | Only Campusly's own scripts run. Other sites cannot frame the app. Uploaded photos are served in a sandbox. |
| Other headers | `nosniff`, no referrer, camera/microphone/location blocked, `X-Powered-By` removed, and API answers are never cached. |
| CORS | Only origins in `CORS_ORIGINS` (default `CLIENT_URL`) may call the API from another site. The site itself is same-origin. |
| Rate limits | 600 API calls per minute per visitor; sign-in, lookup, register, forgot and reset routes allow 40 per 15 minutes; applications 30 per hour. `TRUST_PROXY` makes the limits count the real visitor behind Render. |
| Uploads | Photos only (JPG, PNG, WebP, GIF), 5 MB. The file's first bytes are checked, so a page renamed `.png` is rejected and deleted. |
| Request size | JSON bodies are limited to 2 MB. |

## Session layer (`server/src/utils/sessions.js`)
- Every sign-in creates a **server-side session**. The login token carries its id, so a token only works while its session is live.
- Sessions end by **logout**, **sign out everywhere**, a **password change** (other devices), a **password reset** or an **admin-set password** (all devices), after an **idle period** and after a **fixed maximum**:
  - Students, teachers, staff: 24 hours idle, 7 days maximum.
  - Admins and Campusly staff: 2 hours idle, 12 hours maximum.
- At most 5 live sessions per person; a 6th sign-in ends the oldest.
- People see their devices in **Settings → Signed-in devices** and can sign any of them out.
- 8 wrong passwords lock that account for 15 minutes (`LOGIN_MAX_FAILS`).
- A person with a temporary password can only change it (or sign out) until they do.
- Tokens are signed with HS256 only.
- The sign-in is kept per browser window (`sessionStorage`): a new window starts signed out, and closing the window forgets it.
- Forgot password sends no link. It notifies the person who can reset the account (institution admins, or the Campusly owner for admins and office staff), who sets a temporary password.
- The Campusly owner and office staff passwords are never published or listed as demo accounts. A forgotten **owner** password is reset on the server: set `OWNER_PASSWORD` in the environment and run `npm run seed` only on an empty database, or update the password hash in MongoDB.

## Passwords
- New passwords: 8 to 72 characters, not a common password.
- Stored with bcrypt (cost 11). A wrong ID takes as long to answer as a wrong password.
- Temporary passwords look like `Rose-Lotus-4821`.

## Before real customers use it
1. Set `DEMO_MODE=false`. In demo mode the sign-in page shows demo accounts and passwords.
2. Set `JWT_SECRET` to 32+ random characters (Render creates one for you).
3. Remove or change the demo accounts. They use well-known passwords. Change the owner password in **My account**, and reset or remove any office staff accounts from **Team**.
4. Use MongoDB Atlas with a strong database password, and rotate it if it was ever shared.
5. Set `CORS_ORIGINS` only if another website must call the API.

## Known limits
- The login token is kept in the browser's storage, as before; the strict Content Security Policy is the protection against stolen tokens. Moving it to an `HttpOnly` cookie is a possible next step.
- The Excel import uses the `xlsx` package, which has known issues with files from untrusted sources. It runs in the admin's own browser on a file they choose. Only import files you trust, or use CSV.
- Lockout and rate-limit counters are kept in memory, so they reset when the server restarts and are per server instance.
- There is no email service, so password resets go through the admin or the Campusly owner (see Forgot password in the README).
- Free hosting loses uploaded photos on restart.

Report a problem privately to the project owner rather than in a public issue.
