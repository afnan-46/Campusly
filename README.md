# Campusly

Appointments and campus reports for **schools, colleges and universities** in Bangladesh.
Campusly is sold to institutions as a monthly subscription. Students and teachers always use it free.

**Live demo:** https://campusly-g2jx.onrender.com (free hosting: the first visit after a quiet period takes about a minute to wake up).
Demo accounts are listed [below](#demo-accounts).

* **Frontend:** React 18, React Router, Vite (installable PWA, works offline for saved pages)
* **Backend:** Node.js, Express, JWT with server-side sessions, bcrypt, Multer, Helmet
* **Database:** MongoDB
* **Phone app:** Expo (React Native), for students, teachers and office staff

## What is inside

| Part | Who uses it | Where |
|------|-------------|-------|
| Public site: Home, Plans & Pricing, Apply, Check application | Anyone | `/` |
| Sign in (type your ID or email, Campusly finds your institution) | Everyone | `/login` |
| Join with a class code | New students | `/join` |
| Company portal: applications, institutions, payments, revenue, team | Campusly owner and office staff | `/company` |
| Institution admin: people, Excel/CSV import, join codes, sign-up approvals, billing | School / college / university admin | after sign-in |
| Student, teacher and office staff screens | Institution members | after sign-in |
| Phone app | Students, teachers and office staff | [mobile/README.md](mobile/README.md) |

Plans: **Starter ৳2,000**, **Standard ৳5,000**, **Premium ৳12,000** per month.
6 months −10%, 12 months −15%. 14-day free trial. Payment by bKash or Nagad transaction ID.

## Install and run (Windows)

You need **Node.js 18+** (22.13+ for the phone app), **Git**, and **MongoDB Community Server** running on the computer.
MongoDB Compass is optional, to look at the data.
The default address is `mongodb://127.0.0.1:27017/campusly`.

Run one step at a time in a terminal (for example **Terminal > New Terminal** in VS Code):

1. Download the code (once):

   ```
   git clone https://github.com/afnan-46/Campusly.git
   cd Campusly
   ```

2. Install everything (once, with internet):

   ```
   npm run install-all
   ```

3. Build the site and start the server:

   ```
   npm start
   ```

4. Open http://localhost:5000

To stop it, press **Ctrl + C**.

For development with auto reload, use `npm run dev` instead of step 3 and open http://localhost:5173 (the API runs on 5000).

To use another MongoDB (for example Atlas), copy `server/.env.example` to `server/.env`
and set `MONGO_URI`. Before going live, also set a long random `JWT_SECRET` and `DEMO_MODE=false`.
Keep `server/.env` private.

### Demo accounts

The first start fills an empty database with demo data. The same accounts work on the live demo.
**`npm run seed` deletes all current data** and fills the database with demo data again.
Admins and the Campusly team are signed out after 2 hours without use; others after 24 hours.
Every office in the three demo institutions has its own staff account (password `staff123`), for example
`discipline@sunrise.edu.bd`, `computerlab@sunrise.edu.bd`, `headoffice@sunrise.edu.bd`, `sciencelab@greenfield.edu.bd`
and `studentservices@ewubd.edu`. **Try a demo account** on the sign-in page lists them all. Each office has reports in
every state (new, acknowledged, in progress, resolved), and there are sample message threads. Missing demo content is
added at server start while `DEMO_MODE` is on; real institutions are never touched.
Each browser window has its own sign-in: a new window starts signed out, and two windows can use two different accounts.

The **Campusly owner and office staff** accounts are not demo accounts and their passwords are never published.
On the first start the server prints a random owner password once in its log (or set `OWNER_PASSWORD` and
`COMPANY_PASSWORD` in `server/.env` before the first start). Sign in at **Campusly staff login** and change it
in **My account**.

### Message rules

Campusly messages are for study and campus matters, not social media.

* **No links and no offensive words** (English, Bangla and Banglish). Such a message is never delivered.
  A **student** who sends one is **blocked** and signed out, and the admins are told. The admin sees
  "Blocked" and the reason in **People** and can **Unblock**. Teachers and staff are stopped, not blocked.
* **Students** can message their advisor and course teachers. To another **student** in the same
  department/class or course they can send **one emergency message a month**.
* Anyone can **Report** a message they received; the admins get it with the text.
* At most 30 messages in 10 minutes per person.

### Forgot password

There is no email service, so **Forgot password?** on the sign-in page asks the person who can help:

| Who forgot | Who is told | Where they reset it |
|---|---|---|
| Student, teacher, office staff | The institution's admins | **People → Password** |
| Institution admin | The Campusly owner | **Institutions → (institution) → Reset password** |
| Campusly office staff | The Campusly owner | **Team → Reset password** |

They give the person a temporary password, and the person chooses their own at the next sign-in.
Every old session of that account ends when the password is reset.

| Who | Sign in with | Password |
|-----|--------------|----------|
| EWU admin | `admin@ewubd.edu` | `admin123` |
| Teacher | `mahfuz.rahman@ewubd.edu` | `faculty123` |
| Office staff | `itsupport@ewubd.edu` | `staff123` |
| Student | `2023-1-60-145` | `student123` |
| Class code to join | `CSE26A` | |

### Windows notes

* Keep the project in a **single** folder. Do not leave `Campusly\Campusly` nested.
* Use `npm run install-all`, not plain `npm install` in the root. It installs each part once
  and skips install scripts, which avoids the endless-install loop.
* Do not run `npm audit fix`. It can install versions that do not fit together.
* If port 5000 is busy, set `PORT=5055` in `server/.env`.

## Security

HTTPS and security headers, rate limits, server-side sessions with logout and a devices list, account lockout and password rules are described in [docs/SECURITY.md](docs/SECURITY.md).

## Go live

The live demo runs on **Render** (free web service, built from `render.yaml` and the `Dockerfile`) with **MongoDB Atlas** (free M0 cluster).
Step-by-step setup: [DEPLOY.md](DEPLOY.md).

To publish new code: push to GitHub, then in Render open the **campusly** service and choose **Manual Deploy → Deploy latest commit**.

## How subscriptions work

1. An institution applies on the public site (trial or paid with a TrxID).
2. The Campusly team approves it in the company portal. This creates the institution and its
   admin, and shows a temporary password once. The admin gets in either way:
   * **Set their own password:** open **Check application** and enter the application number, email and the
     mobile number used to apply. An approved application then shows a "Set your admin password" form.
     This works once, within 14 days of approval.
   * **Temporary password:** the Campusly team sends it by phone or email. The admin must change it at first sign-in.
3. Renewals are sent by the admin from **Billing** with a TrxID. The company team verifies them in **Payments**.
4. When a plan ends or is suspended, the institution is **paused**: students and teachers see a neutral
   "access paused, please contact your administrator" notice. Only the admin can open Billing to renew.

## Offline

Pages you have opened are saved on the device and stay readable without internet.
Problem reports written offline are queued and sent when the connection returns.
The app can be installed to the home screen from the browser menu.

## SMS alerts

Off by default. To use them:

1. The admin turns them on in **Settings**.
2. Each person saves a mobile number in their own **Settings**, or the admin adds it in **People** or the Excel import.
3. The admin sees every text in the **SMS log**.

The server settings are in `server/.env`:

| Setting | What it does |
|---|---|
| `SMS_PROVIDER=simulated` | The default. Sends nothing, only fills the SMS log |
| `SMS_PROVIDER=http` | Sends real SMS through your provider |
| `SMS_API_URL` | The provider's address, with or without placeholders |
| `SMS_API_KEY` | The provider's key. Keep it only in `server/.env` |
| `SMS_SENDER_ID` | The sender name or number from the provider |

Examples are in `server/.env.example`. The server console shows phone numbers with the middle digits hidden.

## Messages

Students message their advisor and course instructors, teachers message their students, and office staff and admins
can message anyone in the institution. Students and teachers can answer an office or admin that wrote to them first.
Messages written offline are sent when the connection returns.

## Campus-server mode

Run Campusly on one computer inside the campus, with no internet: `npm run campus`, or double-click
`start-campus-server.bat`. Full guide: [docs/CAMPUS_SERVER.md](docs/CAMPUS_SERVER.md).

## Mobile app

A phone app in the `mobile` folder. It runs in the free **Expo Go** app, with no Mac and no Apple Developer account.
Step-by-step guide for iPhone: [mobile/README.md](mobile/README.md).

## Nearby messages (UNTESTED)

A page in the phone app for messages between phones without internet. **The Bluetooth code is written and connected, but it has never run on a real phone.** It needs an installed app, not Expo Go.
In Expo Go these messages go through the Campusly server, or wait on the phone until it can be reached.
What exists and how to try it: [mobile/NEARBY.md](mobile/NEARBY.md).

## What is tested and what is not

Checked on 3 December 2026 on one Windows computer, with temporary test databases.
Updated on 9 December 2026 after the security work and the first live deploy.

**Tested, passed**

| What | Result |
|---|---|
| Server tests for SMS, Messages, campus-server mode, security and sessions: `npm test --prefix server` | 48 of 48 |
| Live deploy on Render with MongoDB Atlas: site opens, admin sign-in works | OK |
| Client build: `npm run build` | No errors |
| Website in a desktop browser (Edge) | 19 of 19 |
| Phone app in a desktop browser, at phone size | 27 of 27 |
| API check with the phone app's requests: `npm run check-api` in `mobile` | All OK |
| Nearby and Bluetooth logic with a pretend server and pretend phones: `npm test` in `mobile` | 15 of 15 |
| iPhone bundle: `npx expo export --platform ios` | No errors |

The website check covered: public pages; sign-in as student, teacher, admin and owner; booking and accepting an
appointment; a report with a photo; the mobile number and SMS settings; the simulated SMS log; Messages; the Excel import
preview; plan prices; and a renewal payment that the owner can see.

The server tests need MongoDB running. They use their own temporary database, not `campusly`.

**Not tested**

* **Most of the phone app on a real phone.** On an iPhone it opened in Expo Go and connected to the server. Nothing else was confirmed there, and Android was not tried. The list to try is in [mobile/README.md](mobile/README.md).
* **Bluetooth messages.** The logic was run only with pretend phones.
* **Real SMS.** No provider was connected.
* **Real payments.** The company team checks the bKash or Nagad transaction ID by hand.
* Campus-server mode with a real router and many phones.
* Many users at the same time. (MongoDB Atlas and Render hosting were only checked with a sign-in.)
* Saving an Excel import (only the preview was checked this time), and the owner confirming a payment.
* Browsers other than Edge.

**Known issues**

* The server marks changes as saved before MongoDB confirms them. If MongoDB fails at that moment, the last changes can be lost.
* A report written offline on the website is dropped if the server refuses it later.
* The **All reports** button on the admin home page is hard to see in light mode.
* On free hosting, uploaded report photos are lost when the server restarts.
* The Excel import library (`xlsx`) has known security issues with untrusted files. See [docs/SECURITY.md](docs/SECURITY.md).
