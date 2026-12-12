// The email a new person gets when the institution adds them. It has no password in it:
// they choose their own with a code sent to this same email.
const { sendMail } = require('./mail');
const { TERMS } = require('../config/terms');

function welcomeEmail(user, inst) {
  if (!user.email || user.isDemo) return;
  const site = process.env.CLIENT_URL || process.env.PUBLIC_URL || 'the Campusly website';
  const t = TERMS[inst.type];
  const id = user.sid ? `your ${t.sid.toLowerCase()} (${user.sid}) or this email` : 'this email';
  sendMail({
    to: user.email,
    subject: `Your Campusly account at ${inst.name}`,
    heading: `Welcome to Campusly, ${user.name.split(' ')[0]}`,
    lines: [
      `${inst.name} created a Campusly account for you.`,
      `To start, open ${site}, choose Sign in, enter ${id}, then choose "First time or forgot password?". We will email you a code, and you choose your own password.`,
    ],
  }).catch(() => {});
}

module.exports = { welcomeEmail };
