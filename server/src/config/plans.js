// Campusly plans. Institutions pay; students and teachers always use Campusly for free.
// Prices are in Bangladeshi taka (BDT) per month.

const PLANS = [
  // Schools and colleges (K-12)
  {
    key: 'starter', portal: 'k12', name: 'Starter', monthly: 2000, bestFor: 'Small schools',
    limits: { students: 300, staff: 30 },
    features: { import: false, insights: 'Basic', support: 'Email' },
  },
  {
    key: 'standard', portal: 'k12', name: 'Standard', monthly: 5000, bestFor: 'Colleges and large schools', popular: true,
    limits: { students: 1500, staff: 150 },
    features: { import: true, insights: 'Full', support: 'Email and phone' },
  },
  {
    key: 'plus', portal: 'k12', name: 'Plus', monthly: 10000, bestFor: 'Big schools with several campuses',
    limits: { students: 4000, staff: 400 },
    features: { import: true, insights: 'Full, with export', support: 'Dedicated account manager' },
  },
  // Universities
  {
    key: 'uni_small', portal: 'university', name: 'Small', monthly: 8000, bestFor: 'Universities up to 2,000 students',
    limits: { students: 2000, staff: 200 },
    features: { import: true, insights: 'Full', support: 'Email and phone' },
  },
  {
    key: 'uni_medium', portal: 'university', name: 'Medium', monthly: 18000, bestFor: 'Universities up to 6,000 students', popular: true,
    limits: { students: 6000, staff: 600 },
    features: { import: true, insights: 'Full, with export', support: 'Email and phone' },
  },
  {
    key: 'uni_large', portal: 'university', name: 'Large', monthly: 35000, bestFor: 'Universities up to 15,000 students',
    limits: { students: 15000, staff: 1500 },
    features: { import: true, insights: 'Full, with export', support: 'Dedicated account manager', campusServer: true },
  },
  {
    key: 'enterprise', portal: 'university', name: 'Enterprise', monthly: null, custom: true, bestFor: 'More than 15,000 students',
    limits: { students: null, staff: null }, // null = unlimited
    features: { import: true, insights: 'Full, with export', support: 'Dedicated account manager', campusServer: true },
  },
];

// Older plan names kept so existing subscriptions still read correctly.
const ALIASES = { premium: 'uni_large' };

// How long an institution pays for, and the discount for paying ahead (yearly = 2 months free).
const CYCLES = [
  { key: 'monthly', name: 'Monthly', months: 1, discount: 0 },
  { key: 'halfyear', name: '6 months', months: 6, discount: 0.05 },
  { key: 'yearly', name: 'Yearly', months: 12, discount: 2 / 12 },
];

// Free trials are no longer automatic: the Campusly team gives one to chosen institutions.
const TRIAL_DAYS = 14; // default length the team's form suggests
const PAYMENT_METHODS = ['bkash', 'nagad', 'invoice'];
const METHOD_LABEL = { bkash: 'bKash', nagad: 'Nagad', trial: 'Free trial', invoice: 'Invoice (custom price)' , gateway: 'Online (card, bKash, Nagad)'};
// Where institutions send money. Shown on the Apply and Billing pages.
const PAY_TO = { bkash: '01711-000000', nagad: '01811-000000', type: 'Merchant' };

const portalOf = (type) => (type === 'university' ? 'university' : 'k12');
const plansFor = (type) => PLANS.filter((p) => p.portal === portalOf(type));

const planByKey = (k) => PLANS.find((p) => p.key === (ALIASES[k] || k)) || null;
const cycleByKey = (k) => CYCLES.find((c) => c.key === k) || null;

// Total for a plan and billing period, rounded to the nearest 10 taka.
function priceFor(planKey, cycleKey) {
  const p = planByKey(planKey);
  const c = cycleByKey(cycleKey);
  if (!p || !c || p.custom) return null;
  return Math.round((p.monthly * c.months * (1 - c.discount)) / 10) * 10;
}

function addMonths(iso, months) {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}
const addDays = (iso, days) => new Date(new Date(iso).getTime() + days * 864e5).toISOString();

// Where an institution's subscription stands right now.
function accessOf(inst) {
  const s = inst && inst.subscription;
  if (!s) return { state: 'active', daysLeft: null };
  if (inst.suspended) return { state: 'suspended', daysLeft: 0 };
  const ms = new Date(s.endsAt) - Date.now();
  const daysLeft = Math.ceil(ms / 864e5);
  return { state: ms > 0 ? 'active' : 'expired', daysLeft: Math.max(0, daysLeft) };
}

module.exports = {
  PLANS, CYCLES, TRIAL_DAYS, portalOf, plansFor, PAYMENT_METHODS, METHOD_LABEL, PAY_TO,
  planByKey, cycleByKey, priceFor, addMonths, addDays, accessOf,
};
