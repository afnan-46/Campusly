// Tells an institution's admins, once, that their plan ends within 3 days.
const store = require('../store');
const { accessOf } = require('../config/plans');
const { notify } = require('./notify');

const WARN_DAYS = 3;

function warnExpiringPlans() {
  let changed = false;
  store.db.institutions.forEach((inst) => {
    const { state, daysLeft } = accessOf(inst);
    if (state !== 'active' || daysLeft === null || daysLeft > WARN_DAYS) return;
    const { endsAt } = inst.subscription;
    if (inst.expiryNotified === endsAt) return; // already told about this end date
    inst.expiryNotified = endsAt;
    changed = true;
    const when = `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`;
    store.db.users.filter((u) => u.institutionId === inst.id && u.role === 'admin').forEach((u) => notify(
      u.id, `${inst.name}'s Campusly plan ends in ${when}. Renew from Billing to keep access.`, '/billing',
      { sms: `${inst.name.slice(0, 60)}: your Campusly plan ends in ${when}. Sign in and open Billing to renew.` },
    ));
  });
  if (changed) store.save();
}

module.exports = { warnExpiringPlans };
