# Campusly

Appointments, campus reports, messages, notices and results for **schools, colleges and universities** in Bangladesh.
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
| Institution admin: people, Excel/CSV import, join codes, sign-up approvals, billing, sections on/off, who does what | School / college / university admin | after sign-in |
| Account support, message holds, results publishing | The office the admin chooses for each job | after sign-in |
| Results: exams (schools, colleges) or semester grades, CGPA and degree progress (universities) | Students, teachers, results office | after sign-in, if switched on |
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
and `studentservices@ewubd.edu`. The sign-in page no longer lists demo accounts; the full list is in the private demo-accounts notebook. Each office has reports in
every state (new, acknowledged, in progress, resolved), and there are sample message threads. Missing demo content is
added at server start while `DEMO_MODE` is on; real institutions are never touched.
Each browser window has its own sign-in: a new window starts signed out, and two windows can use two different accounts.

The **Campusly owner and office staff** accounts are not demo accounts and their passwords are never published.
Set `OWNER_EMAIL` (and optionally `OWNER_PASSWORD`) in `server/.env` before the first start. Without a password, the owner
opens **Campusly staff login**, enters the email, and chooses **First time or forgot password?** to get a code by email.

The demo also has: an **Exam Controller** at EWU (`exam@ewubd.edu`, password `staff123`) with grades to publish,
published exams for **Class 8 at Sunrise High School** (results office: `headoffice@sunrise.edu.bd`), notices,
and two students for **account support** to help (one blocked, one who asked for help).

### Sign-in and passwords (no temporary passwords)

Nobody ever makes or hands over a password. When the admin adds a person (or imports them from Excel),
the person gets a welcome email and chooses their own password:

1. Open **Sign in** and type your ID or email.
2. Choose **First time or forgot password?**
3. A **6-digit code** goes to your email (works for 10 minutes, 5 tries). Enter it and choose a password.

The same steps work for a forgotten password. Email codes are also asked:

* once for everyone, the first time they sign in (this proves the email is theirs), and
* for **admins and the Campusly team on every new device** (a device is remembered for 60 days).

Students who sign up with a class code, and institutions that apply, confirm their email with a code too.
**Sign in with Google** appears when `GOOGLE_CLIENT_ID` is set. Demo accounts skip codes while `DEMO_MODE` is on.

**Account problems are handled by the institution, not by Campusly.** The admin chooses an **Account support**
office in **Settings → Who does what**. That office (or the admins) can email a password code, unlock a locked
account, unblock a blocked student after reading the reason, change an email after checking the person's ID face to face,
and sign an account out of every device. They never see a password, cannot touch admin accounts, and every action
is kept in **History**. Only an institution admin who cannot get in at all is helped by Campusly
(**Institutions → Email a password code**).

### Message rules

Campusly messages are for study and campus matters, not social media.

* **No links and no offensive words** (English, Bangla and Banglish). Such a message is never delivered.
  A **student** who sends one is **blocked** and signed out, and account support is told.
  Teachers and staff are stopped, not blocked.
* **Students cannot message other students.** They can message their advisor (class teacher at schools and colleges)
  and their course teachers.
* A student can send a teacher **3 messages without a reply**, then waits until the teacher answers.
* A teacher can put a student's messages **on hold with a reason**. The reason goes to the office chosen for
  **Message holds** (or the admins), which can lift it; the teacher can lift it too.
* Anyone can **Report** a message they received. At most 30 messages in 10 minutes per person.

### Results

Switch it on in **Settings → Sections** (it starts off for new institutions; switching off hides it and deletes nothing).

* **Schools and colleges:** the results office creates an exam for a class with any name (Class Test 1, Half Yearly, Test Exam),
  teachers enter marks for their own subjects by hand or from Excel, and the results office **publishes the class**.
  Students see marks, grades (board scale by default), GPA and a progress chart.
* **Universities:** teachers enter grades for their courses each semester; the **Exam Controller** publishes them.
  Students see GPA per semester, CGPA, credits done and left, and a degree checklist.
  Grades from the university's own system can be imported: export Excel/CSV, upload, **match the columns once**.
* Every Excel upload has an **empty template**, a **filled example**, short instructions and a **check before saving**.
* Nothing is visible before publishing. Changing published results needs a reason and is logged.

### Also new for students

Add a meeting to **Google Calendar**, a **reminder 10 minutes before** a meeting (and an SMS if turned on),
a **waitlist** for full time slots, **rate a fix** (thumbs down reopens the report), and a **notice board** on the home page.
Fair use: at most 5 upcoming meetings (2 with one teacher), 3 missed meetings in a month pause booking for a week,
and at most 10 reports a day.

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
2. The applicant confirms their email with a code while applying. The Campusly team approves the application in the
   company portal, which creates the institution and its admin. No password is made: the admin opens **Sign in**,
   enters the email, chooses **First time or forgot password?** and sets a password with an email code.
   **Check application** shows these steps once the application is approved.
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
Updated on 9 December 2026 after the security work and the first live deploy, and on 12 December 2026 after email codes, account support, results and the UI review.

**Tested, passed**

| What | Result |
|---|---|
| Server tests for SMS, messages and message rules, email codes, account support, results, notices, waitlist, reminders, campus-server mode, security and sessions: `npm test --prefix server` | 70 of 70 (12 December 2026) |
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
