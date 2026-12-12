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
- 8 wrong passwords lock that account for 15 minutes (`LOGIN_MAX_FAILS`). The count is saved on the account, so a restart does not reset it. Account support can unlock it.
- **Email codes** (6 digits, 10 minutes, 5 tries, at most 6 a hour, stored only as a hash): needed for a first password,
  a forgotten password, the first sign-in of every account (proves the email), sign-ups and applications, and for admins and
  the Campusly team on every new device (devices are remembered for 60 days by a random key; only its hash is stored).
- There are **no temporary passwords**. Admins, account support and the Campusly team never see or set a password.
  (Old accounts that still have a temporary password from before can only change it.)
- **Sign in with Google** checks Google's signed token (audience, issuer, verified email) on the server.
- Tokens are signed with HS256 only.
- The sign-in is kept per browser window (`sessionStorage`): a new window starts signed out, and closing the window forgets it.
- Forgot password sends a code to the account's email and always answers the same, so it does not reveal which accounts exist. An account with no email is sent to the institution's account support office, which checks the person face to face.
- Account support actions (send code, unlock, unblock, change email, sign out everywhere) are written to an audit log. Helpers cannot act on admins or on each other.
- The Campusly owner and office staff passwords are never published or listed as demo accounts. A forgotten owner password is reset with an email code to `OWNER_EMAIL`.
- Report photos open only through signed links that expire, and only for people allowed to see the report. They are also kept in MongoDB so they survive restarts.
- Class codes are 8 characters and the code check is rate limited. When a student joins with a code, their class teacher is told, so a stranger using a leaked code is noticed.

## Passwords
- New passwords: 8 to 72 characters, not a common password.
- Stored with bcrypt (cost 11). A wrong ID takes as long to answer as a wrong password.

## Before real customers use it
1. Set `DEMO_MODE=false`. In demo mode the sign-in page shows demo accounts and passwords.
2. Set `JWT_SECRET` to 32+ random characters (Render creates one for you).
3. Remove or change the demo accounts. They use well-known passwords. Set up email (DEPLOY.md, step 3) so codes are sent.
4. Use MongoDB Atlas with a strong database password, and rotate it if it was ever shared.
5. Set `CORS_ORIGINS` only if another website must call the API.

## Known limits
- The login token is kept in the browser's storage, as before; the strict Content Security Policy is the protection against stolen tokens. Moving it to an `HttpOnly` cookie is a possible next step.
- The Excel import uses the `xlsx` package, which has known issues with files from untrusted sources. It runs in the admin's own browser on a file they choose. Only import files you trust, or use CSV.
- Lockout and rate-limit counters are kept in memory, so they reset when the server restarts and are per server instance.
- There is no email service, so password resets go through the admin or the Campusly owner (see Forgot password in the README).
- Free hosting loses uploaded photos on restart.

Report a problem privately to the project owner rather than in a public issue.
