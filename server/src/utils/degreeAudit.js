// Degree audit for university students: which requirements are complete, in progress or still needed.
// A program (one per department) has requirement blocks:
//   { id, name, kind: 'all', courses: [...] }              every course is required
//   { id, name, kind: 'choose', credits, courses: [...] }  this many credits from the list
// plus totalCredits and minCgpa. Programs live on inst.programs[dept]; the old inst.degree checklist still works.
const store = require('../store');
const R = require('./registration');

function programFor(inst, dept) {
  const p = (inst.programs || {})[dept];
  if (p) return p;
  const d = (inst.degree || {})[dept];
  if (!d) return null;
  return { name: `B.Sc. in ${dept}`, totalCredits: d.totalCredits, minCgpa: 2, blocks: [{ id: 'core', name: `${dept} core`, kind: 'all', courses: d.required || [] }] };
}

function audit(inst, student, dept = student.dept) {
  const program = programFor(inst, dept);
  const { transcript } = require('../routes/results')._test;
  const tr = transcript(inst, student);
  const fail = 'F';
  const graded = new Map();
  tr.semesters.slice().reverse().forEach((s) => s.courses.forEach((c) => { if (c.point != null) graded.set(c.code, { ...c, semester: s.semester }); }));
  const passed = new Map([...graded].filter(([, g]) => g.grade !== fail));
  // In progress: this term's classes (user.courses) and next term's registration.
  const term = R.currentTerm(inst);
  const now = new Set([...(student.courses || []), ...(term ? R.enrolledIn(inst, term.id, student.id).map((s) => s.code) : [])]);
  const title = (code) => (R.catalogItem(inst, code) || {}).title || (graded.get(code) || {}).title || '';
  const credits = (code) => (R.catalogItem(inst, code) || {}).credits || (graded.get(code) || {}).credits || 3;
  const row = (code) => {
    const g = passed.get(code);
    if (g) return { code, title: title(code), credits: g.credits, status: 'done', grade: g.grade, semester: g.semester };
    if (now.has(code)) return { code, title: title(code), credits: credits(code), status: 'progress', note: term && R.enrolledIn(inst, term.id, student.id).some((s) => s.code === code) ? `Registered for ${term.name}` : 'This semester' };
    const missing = R.missingPrereqs(inst, student.id, code);
    return { code, title: title(code), credits: credits(code), status: 'needed', note: missing.length ? `Needs ${missing.join(', ')}` : graded.get(code) ? `Retake (${graded.get(code).grade})` : '' };
  };
  const used = new Set();
  const blocks = program ? program.blocks.map((b) => {
    const rows = b.courses.map(row);
    let status;
    let doneCredits;
    if (b.kind === 'choose') {
      const done = rows.filter((r) => r.status === 'done');
      const prog = rows.filter((r) => r.status === 'progress');
      doneCredits = done.reduce((n, r) => n + r.credits, 0);
      const soon = doneCredits + prog.reduce((n, r) => n + r.credits, 0);
      status = doneCredits >= b.credits ? 'done' : soon >= b.credits ? 'progress' : 'needed';
    } else {
      doneCredits = rows.filter((r) => r.status === 'done').reduce((n, r) => n + r.credits, 0);
      status = rows.every((r) => r.status === 'done') ? 'done' : rows.every((r) => r.status !== 'needed') ? 'progress' : 'needed';
    }
    b.courses.forEach((c) => used.add(c));
    const need = b.kind === 'choose' ? b.credits : rows.reduce((n, r) => n + r.credits, 0);
    return { id: b.id, name: b.name, kind: b.kind, need, doneCredits: Math.min(doneCredits, need), status, rule: b.kind === 'choose' ? `Choose ${b.credits} credits` : 'All courses required', courses: rows };
  }) : [];
  // Courses that count toward the total but are in no block: free electives.
  const extra = [...passed.values()].filter((g) => !used.has(g.code)).map((g) => ({ code: g.code, title: g.title, credits: g.credits, status: 'done', grade: g.grade, semester: g.semester }));
  const total = program ? program.totalCredits : null;
  const inProgress = [...now].filter((c) => !passed.has(c)).reduce((n, c) => n + credits(c), 0);
  const cgpaOk = program ? (tr.cgpa == null || tr.cgpa >= (program.minCgpa || 0)) : true;
  return {
    program: program ? { dept, name: program.name, totalCredits: total, minCgpa: program.minCgpa || null } : null,
    cgpa: tr.cgpa, creditsDone: tr.creditsDone, inProgress,
    percent: total ? Math.min(100, Math.round((tr.creditsDone / total) * 100)) : null,
    creditsLeft: total ? Math.max(0, total - tr.creditsDone) : null,
    cgpaOk, blocks, extra,
    complete: !!program && blocks.every((b) => b.status === 'done') && tr.creditsDone >= total && cgpaOk,
  };
}

module.exports = { programFor, audit };
