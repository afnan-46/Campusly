// University course registration: rules shared by the student and registrar routes.
//  - A term (semester) has one registration period. Each department opens at its own time, set by its registrar.
//  - Students may register from their department's opening time until the end of add/drop.
//  - A student can only take a section if: registration is open for their department, they have no
//    registration hold, they passed the prerequisites, there is a seat (or they join the waitlist),
//    nothing clashes with their other classes, and their credits stay within the department's limit.
const store = require('../store');

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const MODES = ['in_person', 'online', 'hybrid'];
const MODE_LABEL = { in_person: 'In person', online: 'Online', hybrid: 'Hybrid' };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const instTerms = (inst) => store.db.terms.filter((t) => t.institutionId === inst.id);
// The term students plan for: the one open for registration, else the newest one being planned.
function currentTerm(inst) {
  const list = instTerms(inst).filter((t) => t.status !== 'closed');
  return list.find((t) => t.status === 'open') || list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
}
const termById = (inst, id) => instTerms(inst).find((t) => t.id === id) || null;

// The department's rules for a term: when it opens and the credit limits.
function deptRule(term, dept) {
  const d = (term.depts || {})[dept] || {};
  return {
    opensAt: d.opensAt || null,
    min: Number.isFinite(d.min) ? d.min : term.minCredits,
    max: Number.isFinite(d.max) ? d.max : term.maxCredits,
  };
}

// Whether a student of this department can register right now, and why not.
function windowFor(term, dept, at = new Date()) {
  const r = deptRule(term, dept);
  const closesAt = term.addDropEnds;
  if (!term || term.status !== 'open') return { open: false, opensAt: r.opensAt, closesAt, reason: 'Registration for this term is not open yet.' };
  if (!r.opensAt) return { open: false, opensAt: null, closesAt, reason: `Your department has not set its registration time yet.` };
  if (at < new Date(r.opensAt)) return { open: false, opensAt: r.opensAt, closesAt, reason: 'Registration for your department has not started yet.' };
  if (closesAt && at > new Date(closesAt)) return { open: false, opensAt: r.opensAt, closesAt, reason: 'Add/drop has ended. Contact the registrar office.' };
  return { open: true, opensAt: r.opensAt, closesAt, reason: '' };
}

const catalogOf = (inst) => store.db.catalog.filter((c) => c.institutionId === inst.id);
const catalogItem = (inst, code) => catalogOf(inst).find((c) => c.code === code) || null;
const sectionsOf = (inst, termId) => store.db.sections.filter((s) => s.institutionId === inst.id && s.termId === termId);
const sectionById = (inst, id) => store.db.sections.find((s) => s.institutionId === inst.id && s.id === id) || null;
const creditsOf = (inst, s) => { const c = catalogItem(inst, s.code); return c ? c.credits : 3; };

// Two meeting times overlap on the same day.
const overlaps = (a, b) => a.day === b.day && a.start < b.end && b.start < a.end;
const sectionsClash = (a, b) => (a.meetings || []).some((m) => (b.meetings || []).some((n) => overlaps(m, n)));
const clashWithTimes = (s, times) => (s.meetings || []).some((m) => (times || []).some((t) => overlaps(m, t)));

// Courses a student has passed: published grades that are not a fail.
function passedCodes(inst, studentId) {
  return new Set(store.db.grades.filter((g) => g.institutionId === inst.id && g.studentId === studentId && g.status === 'published'
    && g.grade !== 'F' && (g.point == null || g.point > 0)).map((g) => g.course));
}
const missingPrereqs = (inst, studentId, code) => {
  const c = catalogItem(inst, code);
  const passed = passedCodes(inst, studentId);
  return ((c && c.prereqs) || []).filter((p) => !passed.has(p));
};

const enrolledIn = (inst, termId, studentId) => sectionsOf(inst, termId).filter((s) => (s.enrolled || []).includes(studentId));
const waitlistedIn = (inst, termId, studentId) => sectionsOf(inst, termId).filter((s) => (s.waitlist || []).includes(studentId));
const creditsTaken = (inst, termId, studentId) => enrolledIn(inst, termId, studentId).reduce((n, s) => n + creditsOf(inst, s), 0);
const isFull = (s) => (s.enrolled || []).length >= s.seats;
const activeHolds = (u) => {
  const list = (u.regHolds || []).filter((h) => !h.liftedAt);
  // Overdue fees, when the institution turns that on.
  const inst = store.instById(u.institutionId);
  const fee = inst ? require('../routes/fees').feeHold(inst, u) : null;
  return fee ? [...list, fee] : list;
};

// Everything wrong with adding `adds` for a student, given what they keep (`keep`). Empty list = fine.
// opts.waitlist: a full section is allowed (it goes to the waitlist). opts.force: a registrar override.
function problemsFor(inst, term, student, adds, keep, opts = {}) {
  const out = [];
  const dept = student.dept;
  if (!opts.force) {
    const w = windowFor(term, dept);
    if (!w.open && !opts.skipWindow) out.push(w.reason);
    if (activeHolds(student).length) out.push(`You have a hold on registration: ${activeHolds(student)[0].reason}`);
  }
  const rule = deptRule(term, dept);
  const keepCodes = new Set(keep.map((s) => s.code));
  const seen = new Set();
  adds.forEach((s) => {
    if (keepCodes.has(s.code) || seen.has(s.code)) out.push(`You are already registered for ${s.code}. Use Swap to change the section.`);
    seen.add(s.code);
    if (!opts.force) {
      const miss = missingPrereqs(inst, student.id, s.code);
      if (miss.length) out.push(`${s.code} needs ${miss.join(' and ')} first.`);
      if (s.restrictDept && s.restrictDept !== dept) out.push(`${s.code} section ${s.sec} is only for ${s.restrictDept} students.`);
      if (isFull(s) && !opts.waitlist) out.push(`${s.code} section ${s.sec} is full. Join its waitlist or pick another section.`);
    }
  });
  const all = [...keep, ...adds.filter((s) => !isFull(s) || opts.force)];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      if (sectionsClash(all[i], all[j])) out.push(`${all[i].code} and ${all[j].code} meet at the same time.`);
    }
  }
  const credits = all.reduce((n, s) => n + creditsOf(inst, s), 0);
  if (!opts.force && credits > rule.max) out.push(`That makes ${credits} credits. Your department allows at most ${rule.max}.`);
  return [...new Set(out)];
}

// All timetables with no clash for the chosen courses. Sorted, at most `limit`.
function buildOptions(inst, term, codes, { pinned = [], personal = [], modes = MODES, includeFull = false, sort = 'days', limit = 60 } = {}) {
  const all = sectionsOf(inst, term.id);
  const missing = [];
  const pools = codes.map((code) => {
    const pin = all.find((s) => s.code === code && pinned.includes(s.id));
    let pool = pin ? [pin] : all.filter((s) => s.code === code
      && modes.includes(s.mode) && (includeFull || !isFull(s)) && !clashWithTimes(s, personal));
    if (!pool.length) missing.push(code);
    pool = pool.sort((a, b) => String(a.sec).localeCompare(String(b.sec), undefined, { numeric: true }));
    return pool;
  });
  if (missing.length) return { options: [], missing, total: 0 };
  const results = [];
  const CAP = 500;
  const pick = [];
  (function walk(i) {
    if (results.length >= CAP) return;
    if (i === pools.length) { results.push([...pick]); return; }
    for (const s of pools[i]) {
      if (pick.some((p) => sectionsClash(p, s))) continue;
      pick.push(s);
      walk(i + 1);
      pick.pop();
    }
  }(0));
  const score = (opt) => {
    const meets = opt.flatMap((s) => (s.mode === 'online' ? [] : s.meetings || []));
    const days = new Set(meets.map((m) => m.day)).size;
    const allMeets = opt.flatMap((s) => s.meetings || []);
    const start = allMeets.map((m) => m.start).sort()[0] || '23:59';
    const end = allMeets.map((m) => m.end).sort().pop() || '00:00';
    return { days, start, end };
  };
  const scored = results.map((opt) => ({ sections: opt, ...score(opt) }));
  scored.sort((a, b) => (sort === 'late' ? b.start.localeCompare(a.start) || a.days - b.days
    : sort === 'early' ? a.end.localeCompare(b.end) || a.days - b.days
      : a.days - b.days || b.start.localeCompare(a.start)));
  return { options: scored.slice(0, limit), missing: [], total: results.length };
}

// After a seat frees up: the first eligible student on the waitlist gets it. Returns who was moved in.
function fillFromWaitlist(inst, term, section) {
  const moved = [];
  while (!isFull(section) && (section.waitlist || []).length) {
    const next = section.waitlist.find((id) => {
      const st = store.userById(id);
      if (!st || (st.status || 'active') !== 'active') return false;
      const keep = enrolledIn(inst, term.id, id);
      // A student with a hold, a clash or too many credits is skipped and keeps their place.
      return !problemsFor(inst, term, st, [{ ...section, enrolled: [] }], keep, { waitlist: true, skipWindow: true }).length;
    });
    if (!next) break;
    section.waitlist = section.waitlist.filter((id) => id !== next);
    section.enrolled = [...(section.enrolled || []), next];
    moved.push(next);
  }
  return moved;
}

// What the browser sees of a section.
function sectionOut(inst, s, viewerId) {
  const c = catalogItem(inst, s.code) || {};
  const f = s.facultyId ? store.userById(s.facultyId) : null;
  const wl = s.waitlist || [];
  return {
    id: s.id, termId: s.termId, code: s.code, title: c.title || s.code, credits: c.credits || 3, dept: c.dept || null, prereqs: c.prereqs || [],
    sec: s.sec, faculty: f ? { id: f.id, name: f.name } : null, meetings: s.meetings || [], room: s.room || '', mode: s.mode,
    modeLabel: MODE_LABEL[s.mode] || s.mode, seats: s.seats, taken: (s.enrolled || []).length,
    open: Math.max(0, s.seats - (s.enrolled || []).length), waitlist: wl.length, restrictDept: s.restrictDept || null,
    mine: viewerId ? (s.enrolled || []).includes(viewerId) : undefined,
    waitPos: viewerId && wl.includes(viewerId) ? wl.indexOf(viewerId) + 1 : undefined,
  };
}

// Who may run registration: the registrar office (or admins) for every department,
// and each department's own registrars for their department.
function registrarDepts(user, inst) {
  if (!user || !inst || inst.type !== 'university' || user.institutionId !== inst.id) return [];
  const { hasDuty } = require('./duties');
  if (hasDuty(user, inst, 'registrar')) return [...inst.groups];
  return Object.entries(inst.deptRegistrars || {}).filter(([d, ids]) => inst.groups.includes(d) && (ids || []).includes(user.id)).map(([d]) => d);
}
const isCentralRegistrar = (user, inst) => !!inst && inst.type === 'university' && require('./duties').hasDuty(user, inst, 'registrar');

module.exports = {
  DAYS, MODES, MODE_LABEL, TIME_RE, instTerms, currentTerm, termById, deptRule, windowFor, catalogOf, catalogItem,
  sectionsOf, sectionById, creditsOf, overlaps, sectionsClash, clashWithTimes, passedCodes, missingPrereqs,
  enrolledIn, waitlistedIn, creditsTaken, isFull, activeHolds, problemsFor, buildOptions, fillFromWaitlist,
  sectionOut, registrarDepts, isCentralRegistrar,
};
