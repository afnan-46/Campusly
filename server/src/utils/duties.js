// Jobs an admin can give to one office. Staff of that office get the matching page; admins can always do them.
// If no office is chosen, the admins do the job themselves.
const store = require('../store');

const DUTIES = ['accounts', 'holds', 'results', 'registrar', 'fees'];

function dutyLabel(duty, type) {
  if (duty === 'registrar') return 'Central registrar';
  if (duty === 'fees') return 'Fees and payments';
  if (duty === 'accounts') return 'Account support';
  if (duty === 'holds') return 'Message holds';
  return type === 'university' ? 'Exam controller' : 'Results publishing';
}
function dutyHelp(duty, type) {
  if (duty === 'registrar') return 'Runs course registration for the whole university: terms, add/drop dates, credit limits and holds. Each department also has its own registrars.';
  if (duty === 'fees') return 'Adds fees to students\' accounts, records payments received and sends receipts. The money goes to the institution, never to Campusly.';
  if (duty === 'accounts') return 'Helps people who forgot their password, are locked out or blocked, or need their email changed.';
  if (duty === 'holds') return 'Gets the reason when a teacher puts a student\'s messages on hold, and can lift the hold.';
  return type === 'university'
    ? 'Checks grades that teachers enter and publishes them to students.'
    : 'Checks marks that teachers enter and publishes each class\'s results.';
}

const dutyOffice = (inst, duty) => {
  const o = inst && inst.duties && inst.duties[duty];
  return o && inst.offices.includes(o) ? o : null;
};

function hasDuty(user, inst, duty) {
  if (!user || !inst || user.institutionId !== inst.id) return false;
  if (user.role === 'admin') return true;
  const office = dutyOffice(inst, duty);
  return user.role === 'staff' && !!office && user.office === office;
}

// Everyone who should hear about this job: the office's staff, or the admins when no office is set.
function dutyPeople(inst, duty) {
  const office = dutyOffice(inst, duty);
  const users = store.db.users.filter((u) => u.institutionId === inst.id && (u.status || 'active') === 'active');
  const staff = office ? users.filter((u) => u.role === 'staff' && u.office === office) : [];
  return staff.length ? staff : users.filter((u) => u.role === 'admin');
}

const dutiesOf = (user, inst) => DUTIES.filter((d) => (d !== 'registrar' || (inst && inst.type === 'university')) && hasDuty(user, inst, d));

module.exports = { DUTIES, dutyLabel, dutyHelp, dutyOffice, hasDuty, dutyPeople, dutiesOf };
