<h1 align="center">Campusly</h1>

<p align="center">
  <b>A campus platform for universities, schools and colleges: course registration, CourseHub, degree audit,
  attendance, guardians, fees, appointments, reports, messages, notices and results.</b><br>
  Institutions pay a subscription. Students, teachers and guardians always use it free.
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
  <img alt="Tests" src="https://img.shields.io/badge/server%20tests-86%20passing-2ea44f">
</p>

<p align="center">
  <img src="docs/screenshots/student-home.png" width="200" alt="Student home">
  <img src="docs/screenshots/university-grades.png" width="200" alt="University grades">
  <img src="docs/screenshots/school-results.png" width="200" alt="School results">
  <img src="docs/screenshots/messages.png" width="200" alt="Messages">
</p>

> The live demo runs on free hosting: the first visit after a quiet period takes about a minute to wake up.
> The demo is East West University with 10 departments and 231 practice students. Demo account details are not listed here.

---

## Features

Campusly has two portals. **Universities** get course registration, CourseHub and the degree audit.
**Schools and colleges (K-12)** get ClassHub, daily attendance, guardian accounts and leave applications.
Both get appointments, reports, messages, notices, results and fees.

### Universities
- **Account Center:** the student home. Tasks and holds come first, then Schedule Builder, Degree Audit, CourseHub,
  Grades and Transcript, Financial Account, Advisors and Profile.
- **Schedule Builder:** pick courses and get every timetable with **no time clash**, one at a time with Shuffle.
  Pin a section, block busy times (job, travel), filter by in person / online / hybrid or full sections,
  save up to 5 favourite builds and register a whole build in one click.
- **Registration rules:** each department opens at its own time; missing prerequisites block a course;
  a full section offers the waitlist and a freed seat goes to the next student automatically;
  credits must stay between the department's minimum and maximum; add/drop and swap until add/drop ends.
  No advisor approval is needed.
- **Registrars:** the central registrar office runs terms, add/drop dates, credit limits, registration holds and
  chooses each department's registrars. Department registrars add their own courses, sections, seats, opening time
  and degree program.
- **Degree Audit:** requirement blocks marked complete, in progress or still needed, with a **What-If** for another program.
- **CourseHub:** announcements, content by week, assignments (hand in, marks and comments), quizzes marked
  automatically, discussions, gradebook and classlist.

### Schools and colleges
- **ClassHub:** notices, class notes, homework, class tests and marks for each subject.
- **Attendance:** the class teacher taps present, absent, late or leave. Guardians of an absent child get one SMS that day.
- **Guardian accounts:** guardians follow attendance, homework, marks, today's classes, the class routine, fees and leave.
- **Leave applications:** a guardian applies, the class teacher approves; approved days do not count as absent.
- **Class routine:** periods cannot overlap and a teacher cannot be in two classes at once.
- **Today at school:** the principal sees attendance by class, missing registers and pending leave, and picks class teachers.

### Everyone
- **Appointments** with advisors and teachers in office-hour slots, with a waitlist, calendar link and reminders.
- **Report a problem** (with a photo, or anonymously). It goes to the right office and the person follows each step.
- **Messages** with teachers and offices, and a **notice board**.
- **Results:** marks and GPA (schools and colleges) or semester GPA, CGPA and credits (universities), entered by hand or from Excel.
- **Fees:** the fees office adds fees, records payments with receipts and gives waivers. Students and guardians pay
  **the institution directly** through its own payment link; Campusly never holds the money. A university can block
  registration while fees are overdue.

### Who does what

| Job | Done by |
|---|---|
| Central registrar | Registrar office (universities) |
| Department registration | Each department's registrars |
| Results / exam controller | Exam office |
| Fees and payments | Accounts office |
| Account support (passwords, unblocking) | Student services |
| Message holds | Student welfare |
| Attendance, leave, guardians | Class teacher (schools and colleges) |

One person can do several jobs. Account problems are solved by the institution itself, not by Campusly.

### For the Campusly team
A company portal for applications (with proof for institutions not in the list), institutions, free trials,
payments and revenue.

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

Everyone signs in with their password only. An email code is needed at the **first sign-in**, for a **forgotten password**
and when changing email, and for **admins, registrars, the fees office and the Campusly team on a new device**.
Students who join with a class code, and institutions that apply, confirm their email with a code too.
**Sign in with Google** is available when a Google client ID is set.

## Message rules

Messages are for study and campus matters, not social media.

- No links and no offensive words (English, Bangla, Banglish). A student who sends one is blocked until account support reviews it.
- Students cannot message other students.
- A student can send a teacher 3 messages without a reply, then waits for an answer.
- Anyone can report a message they received.

## Plans

Only the institution pays. Prices are per month.

| Schools and colleges | Price | Students |
|---|---|---|
| Starter | ৳2,000 | up to 300 |
| Standard | ৳5,000 | up to 1,500 |
| Plus | ৳10,000 | up to 4,000 |

| Universities | Price | Students |
|---|---|---|
| Small | ৳8,000 | up to 2,000 |
| Medium | ৳18,000 | up to 6,000 |
| Large | ৳35,000 | up to 15,000 |
| Enterprise | Custom | more |

6 months: 5% off. 12 months: 2 months free. Free trials are given by the Campusly team, not automatically.
Institutions pay by bKash or Nagad (checked by the team), or online through SSLCommerz, which renews the plan
automatically once the payment is confirmed (set `SSLC_STORE_ID` and `SSLC_STORE_PASS` to switch it on).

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

The first start fills an empty database with the demo university.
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
| Server tests: `npm test --prefix server` (registration and Schedule Builder, degree audit, CourseHub/ClassHub, attendance, guardians, leave, fees, online payment, sign-in, messages, results, security) | 86 of 86 |
| Website build: `npm run build` | No errors |
| Phone app API check: `npm run check-api` in `mobile` | All OK |
| Phone app logic tests: `npm test` in `mobile` | 15 of 15 |
| Every new screen at phone and desktop size (screenshot review) | No layout errors |

**Not tested yet:** the new registration, CourseHub, attendance and fees screens in the phone app (they work in the phone browser), most of the phone app on a real phone, Bluetooth messages, real SMS, real bKash/Nagad and SSLCommerz payments,
many users at once, and browsers other than Edge and Chrome.

**Known issues**
- The server marks changes as saved before MongoDB confirms them; a MongoDB failure at that moment can lose the last change.
- A report written offline on the website is dropped if the server later refuses it.
- The Excel library (`xlsx`) has known issues with untrusted files. See [docs/SECURITY.md](docs/SECURITY.md).

---

<p align="center">Designed and built by <b>Mohammed Afnan Ahmad Bhuiyan</b> · <a href="https://github.com/afnan-46">github.com/afnan-46</a></p>
