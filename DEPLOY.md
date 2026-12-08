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

## 3. Before real customers (see also docs/SECURITY.md)
- Set `DEMO_MODE` to `false` in Render → Environment, so demo accounts and their passwords are not shown on the sign-in page. Render will also create a strong `JWT_SECRET` for you.
- Change the demo passwords, or empty the demo data.
- To send real SMS, set `SMS_PROVIDER=http`, `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` (see `server/.env.example`). Never put the key in code.

## Notes
- **Free plan sleeps** after ~15 minutes without visitors; the first visit then takes ~1 minute to wake up.
- **Uploaded report photos are lost on restart** on the free plan (no permanent disk). Use a paid plan with a disk mounted at `/app/server/uploads` if photos matter.
- **Run it anywhere with Docker:**
  ```
  docker build -t campusly .
  docker run -p 5000:5000 -e MONGO_URI="your-connection-string" -e JWT_SECRET="long-random-text" campusly
  ```
  Then open http://localhost:5000.
- **Mobile app:** in `mobile/`, set the server address to your live link (see `mobile/README.md`).
