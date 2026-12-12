# Go live: run Campusly on the internet (free)

Campusly runs as **one service**: the Node server also serves the website.
Free setup: **MongoDB Atlas** (database) + **Render** (hosting). Takes about 15 minutes.

## 1. Database (MongoDB Atlas)
1. Sign up at https://www.mongodb.com/cloud/atlas and create a free **M0** cluster.
2. **Database Access** → add a user (username + password). Save the password.
3. **Network Access** → add IP address `0.0.0.0/0` (Render's address changes).
4. **Connect → Drivers** → copy the connection string and put your password in it, and add the database name:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/campusly?retryWrites=true&w=majority`

## 2. Hosting (Render)
1. Sign up at https://render.com with your GitHub account.
2. **New → Blueprint** → choose this repository (`afnan-46/Campusly`). Render reads `render.yaml`.
3. When asked for `MONGO_URI`, paste the Atlas string from step 1.
4. Click **Apply**. The first build takes a few minutes. You get a link like `https://campusly.onrender.com`.

The first start fills an empty database with demo data (see README for demo accounts).

## 3. Email (needed for sign-in codes)
Campusly sends 6-digit codes by email (first sign-in, admins on a new device, forgotten passwords, sign-ups, applications).
Without email set up, codes are skipped at sign-in and "forgot password" cannot work, so set one of these up:

**Brevo (recommended, free, about 300 emails a day, works on Render):**
1. Sign up at https://www.brevo.com and verify the sender email you want to use (for example your Gmail).
2. **SMTP & API → API keys → Generate a new API key.**
3. In Render → **Environment**, add `BREVO_API_KEY` (the key) and `MAIL_FROM` (the verified sender email).

**Or Gmail SMTP** (about 500 emails a day; Render's free plan may block SMTP ports, so Brevo is safer there):
turn on 2-step verification, create an **App password**, then set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`,
`SMTP_USER=you@gmail.com`, `SMTP_PASS=<the app password>`.

**Sign in with Google (optional, free):** in Google Cloud Console → APIs & Services → Credentials, create an
**OAuth client ID** (Web application), add your site address under "Authorised JavaScript origins", and set
`GOOGLE_CLIENT_ID` in Render. The button then appears on the sign-in pages.

**Owner email:** set `OWNER_EMAIL` to the owner's real email before the first start, so codes reach you.

## 4. Before real customers (see also docs/SECURITY.md)
- Set `DEMO_MODE` to `false` in Render → Environment, so demo accounts and their passwords are not shown on the sign-in page. Render will also create a strong `JWT_SECRET` for you.
- Change the demo passwords, or empty the demo data.
- To send real SMS, set `SMS_PROVIDER=http`, `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` (see `server/.env.example`). Never put the key in code.

## Notes
- **Free plan sleeps** after ~15 minutes without visitors; the first visit then takes ~1 minute to wake up.
- **Report photos** are also saved in MongoDB, so they come back after a restart on the free plan. They open only through
  short-lived signed links, for people allowed to see the report. Atlas M0 has 512 MB: watch the size if many photos are sent.
- **Backups:** the free Atlas M0 cluster has no automatic backups. Export the collections now and then (MongoDB Compass →
  Export Collection), or move to a paid tier with backups before real customers.
- **Run it anywhere with Docker:**
  ```
  docker build -t campusly .
  docker run -p 5000:5000 -e MONGO_URI="your-connection-string" -e JWT_SECRET="long-random-text" campusly
  ```
  Then open http://localhost:5000.
- **Mobile app:** in `mobile/`, set the server address to your live link (see `mobile/README.md`). For an Android APK
  anyone can install, build it free with Expo EAS (`npx eas build -p android --profile preview`). The iPhone App Store needs an
  Apple Developer account ($99 a year); until then iPhones use Expo Go or the website (it installs as an app from Safari).
