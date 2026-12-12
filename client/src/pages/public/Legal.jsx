// Privacy notice and terms of use, in plain words. A draft for the project: have a lawyer check it before real use.
const UPDATED = '12 December 2026';

export function Privacy() {
  return (
    <div className="wrap"><article className="page-narrow legal">
      <h1>Privacy</h1>
      <p className="hint">Last updated {UPDATED}.</p>
      <h2>Who decides about your data</h2>
      <p>Your school, college or university decides who has an account and what is stored. Campusly runs the service for them. Students and teachers use Campusly for free; the institution pays for it.</p>
      <h2>What we keep</h2>
      <ul>
        <li>Your name, ID or roll, email, class or department, and (if you add it) your mobile number.</li>
        <li>Meetings you book, reports you send (with any photo), messages, notices and, if your institution uses it, your results.</li>
        <li>Sign-in records: which devices are signed in, and a record of account help (for example "email changed by account support").</li>
      </ul>
      <p>Passwords are stored only as a one-way code (a hash). Nobody at your institution or at Campusly can read them.</p>
      <h2>Who can see what</h2>
      <ul>
        <li>Your teachers see your bookings and messages with them. Offices see the reports sent to them. Anonymous reports never show your name to the office.</li>
        <li>Your results are shown only to you, your teachers who enter them, and the results office.</li>
        <li>Admins of your institution can see accounts and reports of their institution. Campusly staff see only what is needed to run the service and handle payments.</li>
      </ul>
      <h2>Email and SMS</h2>
      <p>Sign-in codes and some notices are sent by email through an email service. If you add your mobile number and your institution turns SMS on, short alerts are sent through an SMS gateway. These services only receive what is needed to deliver the message.</p>
      <h2>How long we keep it</h2>
      <p>Data is kept while your institution uses Campusly. When an account is removed, its notifications are deleted; reports stay with the institution as records. Your institution can ask Campusly to delete its data when it stops using the service.</p>
      <h2>Your choices</h2>
      <p>You can change your email and mobile number, turn SMS alerts off, and sign out of other devices in Settings. To correct other details or remove your account, ask your institution's office.</p>
    </article></div>
  );
}

export function Terms() {
  return (
    <div className="wrap"><article className="page-narrow legal">
      <h1>Terms of use</h1>
      <p className="hint">Last updated {UPDATED}.</p>
      <h2>Using Campusly</h2>
      <ul>
        <li>Campusly is for study and campus matters: booking meetings, reporting problems, messages with your teachers and offices, notices and results.</li>
        <li>Keep your password and email codes to yourself. Never share a code, not even with staff.</li>
        <li>Links and offensive words are not allowed in messages. A student who sends them is blocked until the institution's account support office reviews it.</li>
        <li>Students cannot message other students. A student may send a teacher up to 3 messages before a reply, and a teacher may put messages on hold with a reason.</li>
        <li>Do not book meetings you do not plan to attend. Missing several meetings pauses booking for a week.</li>
      </ul>
      <h2>Institutions</h2>
      <ul>
        <li>The institution is responsible for its accounts and for helping its own people with sign-in problems.</li>
        <li>Plans are paid in advance by bKash or Nagad. When a plan ends, people can still read their information but cannot book or report until it is renewed.</li>
      </ul>
      <h2>Changes</h2>
      <p>We may update these terms. Important changes are shown in the app.</p>
    </article></div>
  );
}
