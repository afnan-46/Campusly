<h1 align="center">Campusly</h1>

<p align="center">
  <b>Appointments, campus reports, messages, notices and results for schools, colleges and universities in Bangladesh.</b><br>
  Sold to institutions as a monthly plan. Students and teachers always use it free.
</p>

<p align="center">
  <a href="https://campusly-g2jx.onrender.com"><b>Live demo</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#run-it-on-your-computer">Run it</a> ·
  <a href="DEPLOY.md">Go live</a> ·
  <a href="docs/SECURITY.md">Security</a> ·
  <a href="mobile/README.md">Phone app</a>
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-Express-339933">
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Atlas-47A248">
  <img alt="Expo" src="https://img.shields.io/badge/Phone%20app-Expo-000020">
  <img alt="Tests" src="https://img.shields.io/badge/server%20tests-70%20passing-2ea44f">
</p>

<p align="center">
  <img src="docs/screenshots/student-home.png" width="200" alt="Student home">
  <img src="docs/screenshots/university-grades.png" width="200" alt="University grades">
  <img src="docs/screenshots/school-results.png" width="200" alt="School results">
  <img src="docs/screenshots/messages.png" width="200" alt="Messages">
</p>

> The live demo runs on free hosting: the first visit after a quiet period takes about a minute to wake up.
> Demo accounts are shared privately with the team. They are not listed here or on the sign-in page.

---

## Features

### For students
- **Book meetings** with their advisor (class teacher at schools and colleges) or a course teacher, in free office-hour slots.
- **Waitlist** for a full slot, **Add to Google Calendar**, and a **reminder 10 minutes before** (in the app, and by SMS if turned on).
- **Report a problem** (with a photo, or anonymously). It goes to the right office, and the student follows each step.
  Once it is fixed they press 👍 or 👎; 👎 reopens it.
- **Messages** with their teachers and offices, and a **notice board** on the home page.
- **Results:** marks, grades, GPA and a progress chart (schools and colleges), or semester GPA, CGPA, credits and a
  degree checklist (universities).

### For teachers
- Accept, decline and complete meetings, and set office hours.
- Enter marks or grades **by hand or from Excel**. Every upload comes with an empty template, a filled example and a check before saving.
- Put a student's messages **on hold, with a reason** that goes to the office that handles holds.

### For the institution
- **Admin:** people, Excel import, class codes, sign-up approvals, offices, billing.
- **Sections on/off:** Results, Notice board and Waitlist can each be switched off. Switching off hides them and deletes nothing.
- **Who does what:** each job goes to one office:

| Job | What the office does |
|---|---|
| **Account support** | Emails a password code, unlocks, unblocks after reading why, changes an email after checking ID, signs out everywhere. Every action is logged. |
| **Message holds** | Reads a teacher's reason for a hold and can lift it. |
| **Exam controller / results** | Publishes results: a class at a time (schools, colleges) or a course at a time (universities). Imports grades from the university's own system. |

Account problems are solved by the institution itself, not by Campusly.

### For the Campusly team
A company portal for applications, institutions, payments (bKash or Nagad transaction IDs), revenue and the team.

<p align="center">
  <img src="docs/screenshots/admin-settings.png" width="220" alt="Admin settings: sections and jobs">
  <img src="docs/screenshots/account-support.png" width="220" alt="Account support">
</p>

---

## Sign-in and passwords

There are **no temporary passwords**. Nobody else ever knows a person's password.

1. The admin adds a person (or imports them). The person gets a welcome email.
2. On **Sign in** they type their ID or email and choose **First time or forgot password?**
3. A **6-digit code** arrives by email. With it they choose their own password.

Email codes are also needed once for everyone at the first sign-in, and for **admins and the Campusly team on each new device**.
Students who join with a class code, and institutions that apply, confirm their email with a code too.
**Sign in with Google** is available when a Google client ID is set.

## Message rules

Messages are for study and campus matters, not social media.

- No links and no offensive words (English, Bangla, Banglish). A student who sends one is blocked until account support reviews it.
- Students cannot message other students.
- A student can send a teacher 3 messages without a reply, then waits for an answer.
- Anyone can report a message they received.

## Plans

| Plan | Per month | Best for |
|---|---|---|
| Starter | ৳2,000 | Small schools |
| Standard | ৳5,000 | Colleges and large schools |
| Premium | ৳12,000 | Universities |

6 months: 10% off. 12 months: 15% off. 14-day free trial.

---

## Run it on your computer

You need **Node.js 18+** (22.13+ for the phone app), **Git**, and **MongoDB Community Server** running locally
(`mongodb://127.0.0.1:27017/campusly`). MongoDB Compass is optional.

```bash
git clone https://github.com/afnan-46/Campusly.git
cd Campusly
npm run install-all     # once, with internet
npm start               # builds the site and starts the server
```

Open **http://localhost:5000**. Stop it with **Ctrl + C**.
For development with auto reload, run `npm run dev` and open http://localhost:5173.

The first start fills an empty database with demo institutions (a university, a college and a school).
**`npm run seed` deletes all data** and adds the demo data again.

Settings go in `server/.env`. Copy `server/.env.example` first; it explains every option.
Keep `server/.env` private and never commit it.

<details>
<summary><b>Windows notes</b></summary>

- Keep the project in one folder (not `Campusly\Campusly`).
- Use `npm run install-all`, not plain `npm install` in the root.
- Do not run `npm audit fix`. It can install versions that do not fit together.
- If port 5000 is busy, set `PORT=5055` in `server/.env`.
</details>

## Go live

The live demo runs on **Render** (free, from `render.yaml` and the `Dockerfile`) with **MongoDB Atlas** (free M0).
Email codes are sent with **Brevo** (free). Step by step: [DEPLOY.md](DEPLOY.md).

To publish new code: push to GitHub, then in Render choose **Manual Deploy → Deploy latest commit**.

## More guides

| Topic | Guide |
|---|---|
| Security: sessions, email codes, lockout, headers, photos | [docs/SECURITY.md](docs/SECURITY.md) |
| Hosting, email and Google sign-in | [DEPLOY.md](DEPLOY.md) |
| Phone app (Expo Go on iPhone, Android APK) | [mobile/README.md](mobile/README.md) |
| Campus server with no internet | [docs/CAMPUS_SERVER.md](docs/CAMPUS_SERVER.md) |
| Nearby Bluetooth messages (untested on real phones) | [mobile/NEARBY.md](mobile/NEARBY.md) |

## Tech stack

| Part | Built with |
|---|---|
| Website | React 18, React Router, Vite. Installable PWA; saved pages work offline. |
| Server | Node.js, Express, JWT with server-side sessions, bcrypt, Helmet, rate limits |
| Database | MongoDB (Atlas in production) |
| Email | Brevo API or any SMTP server |
| SMS | Any HTTP SMS gateway (simulated by default) |
| Phone app | Expo (React Native) for students, teachers and office staff |

---

## Testing

| Check | Result |
|---|---|
| Server tests: `npm test --prefix server` (sign-in and email codes, account support, message rules, results, notices, waitlist, reminders, SMS, security, sessions) | 70 of 70 |
| Website build: `npm run build` | No errors |
| Phone app API check: `npm run check-api` in `mobile` | All OK |
| Phone app logic tests: `npm test` in `mobile` | 15 of 15 |
| Every new screen at phone and desktop size (screenshot review) | No layout errors |

**Not tested yet:** most of the phone app on a real phone, Bluetooth messages, real SMS, real bKash/Nagad payments,
many users at once, and browsers other than Edge and Chrome.

**Known issues**
- The server marks changes as saved before MongoDB confirms them; a MongoDB failure at that moment can lose the last change.
- A report written offline on the website is dropped if the server later refuses it.
- The Excel library (`xlsx`) has known issues with untrusted files. See [docs/SECURITY.md](docs/SECURITY.md).

---

<p align="center">Project Management & Entrepreneurship, Group 6, East West University</p>
