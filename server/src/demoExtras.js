// Extra demo content: a staff account for every office, reports for every office in every state,
// and a few message threads, so each demo account has something real to show.
// Safe to run many times: it only adds what is missing (matched by email, report code or message id),
// and only for the three demo institutions. It never changes or removes existing data.
const store = require('./store');
const { hashPassword } = require('./utils/users');

const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();

// [shortName, name] of each demo institution, and what it should have.
const DEMO = [
  {
    shortName: 'EWU', name: 'East West University',
    staff: [
      { name: 'Mehnaz Kabir', email: 'studentservices@ewubd.edu', title: 'Student services officer', office: 'Student Services' },
    ],
    reports: [
      { code: 'CP-1045', title: 'Seniors ragging first-year students near the cafeteria', category: 'Misconduct or bullying', location: 'Cafeteria',
        description: 'A group of seniors make new students sing and take their seats at lunch time. Some first-years have stopped coming to the cafeteria.',
        priority: 'Urgent', anonymous: true, reporter: '2023-2-60-110', dept: 'Student Welfare', status: 'In progress',
        history: [['Submitted', 30, '', 'Anonymous'], ['Acknowledged', 26, 'Thank you for telling us. We are looking into it today.', 'Student Welfare'], ['In progress', 6, 'Meeting with the students involved and their advisors on Sunday.', 'Student Welfare']] },
      { code: 'CP-1046', title: 'Transcript request pending for three weeks', category: 'Something else', location: 'Admin building',
        description: 'I applied for an official transcript for a scholarship. The deadline is next week and there is no update.',
        priority: 'Normal', anonymous: false, reporter: '2022-3-60-021', dept: 'Student Services', status: 'Resolved',
        history: [['Submitted', 70, '', 'Arif Hossain'], ['Acknowledged', 60, 'Found your request, it was missing a signature.', 'Student Services'], ['Resolved', 20, 'Transcript is ready. Collect it from the Registrar counter with your ID card.', 'Student Services']] },
      { code: 'CP-1047', title: 'Cannot log in to the student portal after a password reset', category: 'Internet or IT', location: 'Student portal',
        description: 'The portal says my account is locked since I reset my password on Friday.',
        priority: 'Normal', anonymous: false, reporter: '2023-1-60-145', dept: 'IT Support', status: 'Resolved',
        history: [['Submitted', 44, '', 'Nusrat Jahan'], ['Acknowledged', 40, '', 'IT Support'], ['Resolved', 30, 'Account unlocked. Please sign in again and change your password.', 'IT Support']] },
      { code: 'CP-1048', title: 'Main gate light does not work at night', category: 'Safety incident', location: 'Main gate',
        description: 'The area outside the main gate is completely dark after 7 pm when evening classes end.',
        priority: 'Urgent', anonymous: false, reporter: 'sadia.islam@ewubd.edu', dept: 'Proctor Office', status: 'Resolved',
        history: [['Submitted', 80, '', 'Sadia Islam'], ['Acknowledged', 76, 'Security guards will stand at the gate until it is fixed.', 'Proctor Office'], ['In progress', 70, 'Electrician called.', 'Proctor Office'], ['Resolved', 50, 'New flood light installed at the main gate.', 'Proctor Office']] },
      { code: 'CP-1049', title: 'Washroom tap broken on the 2nd floor', category: 'Classroom or facility', location: '2nd floor washroom',
        description: 'The tap in the men\'s washroom keeps running and the floor is wet.',
        priority: 'Normal', anonymous: false, reporter: '2022-1-60-087', dept: 'Facilities & Maintenance', status: 'Resolved',
        history: [['Submitted', 14, '', 'Rafiq Ahmed'], ['Acknowledged', 12, '', 'Facilities & Maintenance'], ['Resolved', 6, 'Tap replaced by the plumber.', 'Facilities & Maintenance']] },
      { code: 'CP-1050', title: 'Offensive messages about a classmate in a course group', category: 'Misconduct or bullying', location: 'Online course group',
        description: 'Someone keeps posting insulting edited photos of a classmate in our course Messenger group.',
        priority: 'Normal', anonymous: true, reporter: '2022-1-60-087', dept: 'Student Welfare', status: 'Submitted',
        history: [['Submitted', 2, '', 'Anonymous']] },
    ],
    messages: [
      ['mahfuz.rahman@ewubd.edu', '2023-1-60-145', 30, 'Nusrat, please bring your updated course plan to Sunday\'s advising meeting.'],
      ['2023-1-60-145', 'mahfuz.rahman@ewubd.edu', 29, 'Yes sir, I will. Should I include the capstone pre-requisites too?'],
      ['mahfuz.rahman@ewubd.edu', '2023-1-60-145', 28, 'Yes, list them. We will check if you can start next semester.'],
      ['studentservices@ewubd.edu', '2022-3-60-021', 20, 'Arif, your transcript is ready at the Registrar counter (CP-1046).'],
      ['2022-3-60-021', 'studentservices@ewubd.edu', 19, 'Thank you so much, I will collect it today.'],
      ['2023-2-60-110', 'farhana.akter@ewubd.edu', 3, 'Ma\'am, is the CSE302 lab quiz still on Monday?'],
    ],
  },
  {
    shortName: 'GMC', name: 'Greenfield Model College',
    staff: [
      { name: 'Mahmuda Khatun', email: 'office@greenfield.edu.bd', title: 'Office secretary', office: "Principal's Office" },
      { name: 'Anwar Hossain', email: 'sciencelab@greenfield.edu.bd', title: 'Science lab assistant', office: 'Science Lab' },
      { name: 'Md. Shahidul Islam', email: 'discipline@greenfield.edu.bd', title: 'Convener, Discipline Committee', office: 'Discipline Committee' },
    ],
    reports: [
      { code: 'CP-1004', title: 'Burette stand broken in the chemistry lab', category: 'Lab equipment', location: 'Chemistry lab',
        description: 'Two burette stands are cracked. During titration practice one fell and acid spilled on the table.',
        priority: 'Urgent', anonymous: false, reporter: 'karim@greenfield.edu.bd', dept: 'Science Lab', status: 'In progress',
        history: [['Submitted', 28, '', 'Md. Abdul Karim'], ['Acknowledged', 25, 'Spill cleaned; the stands are removed from use.', 'Science Lab'], ['In progress', 8, 'New stands ordered from the supplier.', 'Science Lab']] },
      { code: 'CP-1005', title: 'Students smoking behind the canteen', category: 'Misconduct or bullying', location: 'Canteen',
        description: 'Some students smoke behind the canteen during the break and the smoke comes into the canteen.',
        priority: 'Normal', anonymous: true, reporter: 'GMC-24-0157', dept: 'Discipline Committee', status: 'Acknowledged',
        history: [['Submitted', 20, '', 'Anonymous'], ['Acknowledged', 15, 'Teachers on duty will check the area during breaks.', 'Discipline Committee']] },
      { code: 'CP-1006', title: 'Testimonial certificate is delayed', category: 'Something else', location: 'Office',
        description: 'I applied for a testimonial for university admission ten days ago.',
        priority: 'Normal', anonymous: false, reporter: 'GMC-24-0112', dept: "Principal's Office", status: 'Resolved',
        history: [['Submitted', 60, '', 'Tahmid Hasan'], ['Acknowledged', 50, '', "Principal's Office"], ['Resolved', 15, 'Testimonial signed. Collect it from the office.', "Principal's Office"]] },
      { code: 'CP-1007', title: 'Open electric wire near the staircase', category: 'Safety incident', location: 'Main staircase',
        description: 'A live wire is hanging from the switch board on the first floor landing.',
        priority: 'Urgent', anonymous: false, reporter: 'shirin@greenfield.edu.bd', dept: 'Facilities', status: 'Resolved',
        history: [['Submitted', 48, '', 'Shirin Akter'], ['Acknowledged', 47, 'Power to that board switched off.', 'Facilities'], ['Resolved', 40, 'Electrician fixed and covered the board.', 'Facilities']] },
      { code: 'CP-1008', title: 'Projector cable missing in Room 101', category: 'Internet or IT', location: 'Room 101',
        description: 'The HDMI cable is missing, so the projector cannot be used.',
        priority: 'Normal', anonymous: false, reporter: 'nazmul@greenfield.edu.bd', dept: 'IT & Computer Lab', status: 'Resolved',
        history: [['Submitted', 18, '', 'Nazmul Hoque'], ['Resolved', 10, 'New HDMI cable fixed to the desk.', 'IT & Computer Lab']] },
    ],
    messages: [
      ['karim@greenfield.edu.bd', 'GMC-24-0112', 12, 'Tahmid, solve the Chapter 3 problems before our meeting.'],
      ['GMC-24-0112', 'karim@greenfield.edu.bd', 11, 'Okay sir, I have done half already.'],
      ['office@greenfield.edu.bd', 'GMC-24-0112', 15, 'Your testimonial is signed. Please collect it from the office.'],
    ],
  },
  {
    shortName: 'SHS', name: 'Sunrise High School',
    faculty: [
      { name: 'Kamal Uddin', email: 'kamal@sunrise.edu.bd', title: 'Assistant Teacher, English', room: 'Teachers room',
        hours: [{ day: 0, start: '11:00', end: '12:00' }, { day: 3, start: '11:00', end: '12:00' }] },
    ],
    courses: [['ENG', 'English', 'Class 7 to 9', 'kamal@sunrise.edu.bd']],
    students: [
      { name: 'Tanha Akter', sid: '9B-03', dept: 'Class 9', advisor: 'kamal@sunrise.edu.bd', courses: ['ENG'] },
      { name: 'Rifat Hossain', sid: '7A-11', dept: 'Class 7', advisor: 'kamal@sunrise.edu.bd', courses: ['ENG'] },
    ],
    staff: [
      { name: 'Shahana Parvin', email: 'headoffice@sunrise.edu.bd', title: 'Office clerk', office: "Head Teacher's Office" },
      { name: 'Rubel Mia', email: 'computerlab@sunrise.edu.bd', title: 'Computer lab assistant', office: 'Computer Lab' },
      { name: 'Nurul Amin', email: 'discipline@sunrise.edu.bd', title: 'Assistant Head Teacher', office: 'Discipline Committee' },
    ],
    reports: [
      { code: 'CP-1003', title: 'Four computers do not start in the computer lab', category: 'Lab equipment', location: 'Computer lab',
        description: 'PCs 2, 5, 6 and 9 show no power. Students share computers in ICT class.',
        priority: 'Normal', anonymous: false, reporter: 'habib@sunrise.edu.bd', dept: 'Computer Lab', status: 'In progress',
        history: [['Submitted', 34, '', 'Habib Ullah'], ['Acknowledged', 30, '', 'Computer Lab'], ['In progress', 9, 'Two power supplies replaced; two more coming on Sunday.', 'Computer Lab']] },
      { code: 'CP-1004', title: 'No internet in the computer lab during ICT class', category: 'Internet or IT', location: 'Computer lab',
        description: 'The lab router light is red and no computer can open websites.',
        priority: 'Normal', anonymous: false, reporter: 'rokeya@sunrise.edu.bd', dept: 'Computer Lab', status: 'Resolved',
        history: [['Submitted', 26, '', 'Rokeya Sultana'], ['Acknowledged', 24, '', 'Computer Lab'], ['Resolved', 18, 'Router restarted and the internet bill paid.', 'Computer Lab']] },
      { code: 'CP-1005', title: 'Broken window glass in the Class 9 room', category: 'Safety incident', location: 'Class 9 room',
        description: 'A window pane is cracked and pieces are falling near the back benches.',
        priority: 'Urgent', anonymous: false, reporter: '9B-03', dept: "Head Teacher's Office", status: 'Resolved',
        history: [['Submitted', 50, '', 'Tanha Akter'], ['Acknowledged', 49, 'Back benches moved away from the window.', "Head Teacher's Office"], ['Resolved', 26, 'New glass fitted.', "Head Teacher's Office"]] },
      { code: 'CP-1006', title: 'Please add a fan in the library corner', category: 'Something else', location: 'Library',
        description: 'The reading corner is very hot in the afternoon and there is no fan.',
        priority: 'Normal', anonymous: false, reporter: '8A-15', dept: "Head Teacher's Office", status: 'Submitted',
        history: [['Submitted', 5, '', 'Nabila Islam']] },
      { code: 'CP-1007', title: 'No water in the toilet block since morning', category: 'Classroom or facility', location: 'Toilet block',
        description: 'None of the taps work in the girls\' toilet block.',
        priority: 'Urgent', anonymous: false, reporter: '8A-15', dept: 'Facilities', status: 'Resolved',
        history: [['Submitted', 9, '', 'Nabila Islam'], ['Acknowledged', 8, 'Checking the water pump.', 'Facilities'], ['Resolved', 4, 'Pump repaired; water is back.', 'Facilities']] },
      { code: 'CP-1008', title: 'A Class 7 student was pushed on the stairs', category: 'Misconduct or bullying', location: 'Main staircase',
        description: 'Two older boys pushed a Class 7 student on the stairs after school. He hurt his knee.',
        priority: 'Urgent', anonymous: false, reporter: '7A-11', dept: 'Discipline Committee', status: 'In progress',
        history: [['Submitted', 22, '', 'Rifat Hossain'], ['Acknowledged', 20, 'Thank you for reporting. A teacher will talk to you tomorrow.', 'Discipline Committee'], ['In progress', 3, 'Parents of the students involved called for a meeting.', 'Discipline Committee']] },
    ],
    messages: [
      ['rokeya@sunrise.edu.bd', '8A-07', 6, 'Ayan, your mother can meet me on Sunday after the 4th period.'],
      ['8A-07', 'rokeya@sunrise.edu.bd', 5, 'Thank you madam, I will tell her.'],
      ['discipline@sunrise.edu.bd', '7A-11', 20, 'Rifat, are you feeling better? Please meet me in the teachers room tomorrow.'],
      ['7A-11', 'discipline@sunrise.edu.bd', 19, 'Yes sir, my knee is better. I will come.'],
    ],
  },
];

async function ensureDemoExtras() {
  const db = store.db;
  let added = 0;
  const hash = {};
  const pw = async (role) => { hash[role] = hash[role] || await hashPassword(`${role}123`); return hash[role]; };
  const scale = require('./demoScale');
  added += scale.removeDemoSchools();

  for (const d of DEMO) {
    const inst = db.institutions.find((i) => i.shortName === d.shortName && i.name === d.name);
    if (!inst || !db.users.some((u) => u.institutionId === inst.id && u.isDemo)) continue;
    const users = () => db.users.filter((u) => u.institutionId === inst.id);
    const byKey = (k) => users().find((u) => (u.email && u.email === k) || (u.sid && u.sid === k));

    for (const f of d.faculty || []) {
      if (byKey(f.email)) continue;
      db.users.push({ id: store.newId(), institutionId: inst.id, role: 'faculty', status: 'active', isDemo: true, createdAt: ago(300), passwordHash: await pw('faculty'),
        ...f, hours: f.hours.map((h) => ({ _id: store.newId(), ...h })) });
      added += 1;
    }
    for (const [code, title, section, by] of d.courses || []) {
      const f = byKey(by);
      if (f && !db.courses.some((c) => c.institutionId === inst.id && c.code === code)) { db.courses.push({ institutionId: inst.id, code, title, section, facultyId: f.id }); added += 1; }
    }
    for (const s of d.students || []) {
      if (byKey(s.sid)) continue;
      const adv = s.advisor ? byKey(s.advisor) : null;
      if (s.dept && !inst.groups.includes(s.dept)) inst.groups.push(s.dept);
      db.users.push({ id: store.newId(), institutionId: inst.id, role: 'student', status: 'active', isDemo: true, createdAt: ago(300), passwordHash: await pw('student'),
        name: s.name, sid: s.sid, email: '', dept: s.dept, advisorId: adv ? adv.id : null, courses: s.courses || [] });
      added += 1;
    }
    for (const s of d.staff) {
      if (byKey(s.email)) continue;
      if (!inst.offices.includes(s.office)) inst.offices.push(s.office);
      db.users.push({ id: store.newId(), institutionId: inst.id, role: 'staff', status: 'active', isDemo: true, createdAt: ago(300), passwordHash: await pw('staff'), ...s });
      added += 1;
    }
    for (const { reporter, history, ...r } of d.reports) {
      if (db.reports.some((x) => x.institutionId === inst.id && x.code === r.code)) continue;
      const who = byKey(reporter);
      if (!who) continue;
      db.reports.push({
        institutionId: inst.id, photo: null, ...r, reporterId: who.id, reporterName: who.name,
        history: history.map(([status, h, note, by]) => ({ status, at: ago(h), note: note || '', by: by || '', kind: null })),
        createdAt: ago(history[0][1]),
      });
      const n = Number(r.code.replace(/\D/g, ''));
      if (n > (inst.reportCounter || 0)) inst.reportCounter = n;
      if (r.status === 'Submitted') {
        users().filter((u) => u.role === 'admin' || (u.role === 'staff' && u.office === r.dept))
          .forEach((u) => db.notifications.push({ id: store.newId(), to: u.id, text: `New report ${r.code} for ${r.dept}.`, link: '/queue', read: false, createdAt: ago(history[0][1]) }));
      }
      added += 1;
    }
    for (let i = 0; i < d.messages.length; i += 1) {
      const [from, to, h, text] = d.messages[i];
      const clientId = `demo-${d.shortName.toLowerCase()}-${i + 1}`;
      const a = byKey(from); const b = byKey(to);
      if (!a || !b || db.messages.some((m) => m.fromId === a.id && m.clientId === clientId)) continue;
      db.messages.push({ id: store.newId(), institutionId: inst.id, fromId: a.id, toId: b.id, text, createdAt: ago(h), readAt: h > 4 ? ago(h - 1) : null, clientId });
      added += 1;
    }
  }
  added += await ensureResultsDemo(pw);
  added += await ensureRegistrationDemo(pw);
  added += ensureHubDemo();
  added += await ensureK12Demo(pw);
  added += ensureFeesDemo();
  added += await scale.scaleEwu(pw);
  added += await scale.scaleEwu2(pw);
  if (added) {
    await store.save();
    console.log(`Demo content: added ${added} item${added === 1 ? '' : 's'} (office staff, reports, messages, results, notices).`);
  }
  return added;
}

// Results, notices and office jobs for the demo institutions. Runs once per institution.
async function ensureResultsDemo(pw) {
  const db = store.db;
  let added = 0;
  const day = (d) => new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
  const find = (inst, k) => db.users.find((u) => u.institutionId === inst.id && ((u.email && u.email === k) || (u.sid && u.sid === k)));
  const notice = (inst, by, title, body, audience, h, pinned = false) => {
    const u = find(inst, by);
    if (!u) return;
    db.notices.push({ id: store.newId(), institutionId: inst.id, authorId: u.id, authorName: u.name,
      authorRole: u.role === 'admin' ? 'Admin' : u.role === 'staff' ? u.office : 'Teacher', title, body, audience, until: null, pinned, createdAt: ago(h) });
    added += 1;
  };
  const demoInst = (short) => db.institutions.find((i) => i.shortName === short && db.users.some((u) => u.institutionId === i.id && u.isDemo));

  // ---- East West University: course grades, exam controller ----
  const ewu = demoInst('EWU');
  if (ewu && !ewu.demoResults) {
    ewu.demoResults = true;
    ewu.features = { results: true, notices: true, waitlist: true, ...(ewu.features || {}) };
    if (!ewu.offices.includes('Exam Controller')) ewu.offices.push('Exam Controller');
    ewu.duties = { accounts: 'Student Services', holds: 'Student Welfare', results: 'Exam Controller', ...(ewu.duties || {}) };
    ewu.currentSemester = 'Fall 2026';
    if (!find(ewu, 'exam@ewubd.edu')) {
      db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'staff', status: 'active', isDemo: true, createdAt: ago(300), passwordHash: await pw('staff'),
        name: 'Md. Jahangir Alam', email: 'exam@ewubd.edu', office: 'Exam Controller', title: 'Controller of Examinations' });
      added += 1;
    }
    ewu.degree = { CSE: { totalCredits: 140, required: ['CSE302', 'CSE325', 'CSE347', 'CSE405'] } };
    // Two people for account support to help: one blocked by the message rules, one with no email who asked for help.
    const adv = find(ewu, 'mahfuz.rahman@ewubd.edu');
    if (!find(ewu, '2024-2-60-044')) {
      db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'student', status: 'blocked', isDemo: true, createdAt: ago(200), passwordHash: await pw('student'),
        name: 'Sabbir Hossain', sid: '2024-2-60-044', email: '2024-2-60-044@std.ewubd.edu', dept: 'CSE', advisorId: adv ? adv.id : null, courses: ['CSE347'],
        blockedAt: ago(5), blockedReason: 'Sent a link in a message: "sir notes here bit.ly/cse347-notes"' });
      added += 1;
    }
    if (!find(ewu, '2024-3-60-019')) {
      db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'student', status: 'active', isDemo: true, createdAt: ago(200), passwordHash: await pw('student'),
        name: 'Sharmin Akter', sid: '2024-3-60-019', email: '', dept: 'CSE', advisorId: adv ? adv.id : null, courses: ['CSE347'], helpAskedAt: ago(3) });
      added += 1;
    }
    const past = {
      '2023-1-60-145': [
        ['Fall 2025', [['CSE103', 'Structured Programming', 3, 'A'], ['MAT101', 'Differential and Integral Calculus', 3, 'A-'], ['ENG101', 'Basic English', 3, 'A+'], ['PHY109', 'Engineering Physics I', 3, 'B+']]],
        ['Spring 2026', [['CSE106', 'Discrete Mathematics', 3, 'A-'], ['CSE110', 'Object Oriented Programming', 3, 'A'], ['MAT102', 'Linear Algebra', 3, 'B+'], ['STA102', 'Statistics and Probability', 3, 'A']]],
        ['Summer 2026', [['CSE207', 'Data Structures', 3, 'A'], ['CSE209', 'Electrical Circuits', 3, 'B'], ['CSE246', 'Algorithms', 3, 'A-']]],
      ],
      '2023-2-60-110': [
        ['Spring 2026', [['CSE103', 'Structured Programming', 3, 'B+'], ['MAT101', 'Differential and Integral Calculus', 3, 'B'], ['ENG101', 'Basic English', 3, 'A-']]],
        ['Summer 2026', [['CSE106', 'Discrete Mathematics', 3, 'C+'], ['CSE110', 'Object Oriented Programming', 3, 'B+']]],
      ],
      '2022-3-60-021': [
        ['Spring 2026', [['CSE207', 'Data Structures', 3, 'A-'], ['CSE246', 'Algorithms', 3, 'B+'], ['CSE302', 'Database Systems', 3, 'F']]],
        ['Summer 2026', [['CSE302', 'Database Systems', 3, 'B+'], ['CSE360', 'Computer Architecture', 3, 'A-']]],
      ],
    };
    const scale = { 'A+': 4, A: 3.75, 'A-': 3.5, 'B+': 3.25, B: 3, 'B-': 2.75, 'C+': 2.5, C: 2.25, D: 2, F: 0 };
    Object.entries(past).forEach(([sid, sems]) => {
      const s = find(ewu, sid);
      if (!s) return;
      sems.forEach(([semester, list]) => list.forEach(([course, title, credits, grade]) => {
        db.grades.push({ id: store.newId(), institutionId: ewu.id, studentId: s.id, semester, course, title, credits, grade, point: scale[grade], status: 'published', publishedAt: ago(500), by: null, updatedAt: ago(500) });
        added += 1;
      }));
    });
    // This semester: Dr. Farhana has entered CSE302 grades; they wait for the exam controller.
    [['2023-1-60-145', 'A'], ['2023-2-60-110', 'B+'], ['2022-1-60-087', 'A-']].forEach(([sid, grade]) => {
      const s = find(ewu, sid);
      if (s) db.grades.push({ id: store.newId(), institutionId: ewu.id, studentId: s.id, semester: 'Fall 2026', course: 'CSE302', title: 'Database Systems', credits: 3, grade, point: scale[grade], status: 'draft', updatedAt: ago(20) });
    });
    // A teacher's message hold, for the Student Welfare office to see.
    const sabbir = find(ewu, '2024-2-60-044');
    if (sabbir && adv) sabbir.messageHolds = [{ teacherId: adv.id, reason: 'Sent the same assignment question nine times in one evening after it was answered in class.', createdAt: ago(30) }];
    notice(ewu, 'admin@ewubd.edu', 'Fall 2026 final exams start on 20 December', 'The final exam routine is on the notice board outside the registrar office. Bring your ID card to every exam.', { kind: 'all' }, 30, true);
    notice(ewu, 'mahfuz.rahman@ewubd.edu', 'CSE347 project demo moved', 'Group project demos move to Thursday, 10:30 in Room 431. Bring your report printed.', { kind: 'course', code: 'CSE347' }, 8);
    notice(ewu, 'studentservices@ewubd.edu', 'Lost and found', 'A blue water bottle and a calculator were found in the library. Collect them from Student Services.', { kind: 'all' }, 50);
  }

  // Demo emails count as confirmed, so Settings does not ask them to confirm a made-up address.
  db.users.filter((u) => u.isDemo && u.email && !u.emailVerified).forEach((u) => { u.emailVerified = true; });

  // ---- Sunrise High School: exams for Class 8 ----
  const shs = demoInst('SHS');
  if (shs && !shs.demoResults) {
    shs.demoResults = true;
    shs.features = { results: true, notices: true, waitlist: true, ...(shs.features || {}) };
    shs.duties = { accounts: "Head Teacher's Office", holds: 'Discipline Committee', results: "Head Teacher's Office", ...(shs.duties || {}) };
    const exams = [
      ['Class Test 1', 20, 8, 70, { '8A-07': [17, 15], '8A-15': [19, 18] }, 'published'],
      ['Half Yearly', 100, 33, 40, { '8A-07': [78, 64], '8A-15': [91, 85] }, 'published'],
      ['Class Test 2', 20, 8, 6, { '8A-07': [16, null] }, 'draft'],
    ];
    exams.forEach(([name, total, passMark, ago_, marks, status]) => {
      const e = { id: store.newId(), institutionId: shs.id, name, group: 'Class 8', date: day(ago_), total, passMark, subjects: ['MATH-8', 'SCI-8'], status,
        submitted: status === 'published' ? { 'MATH-8': { by: 'Demo', at: ago(ago_ * 24) }, 'SCI-8': { by: 'Demo', at: ago(ago_ * 24) } } : { 'MATH-8': { by: 'Demo', at: ago(30) } },
        createdAt: ago(ago_ * 24 + 100), publishedAt: status === 'published' ? ago(ago_ * 24 - 48) : null };
      db.exams.push(e);
      added += 1;
      Object.entries(marks).forEach(([sid, [math, sci]]) => {
        const st = find(shs, sid);
        if (!st) return;
        [['MATH-8', math], ['SCI-8', sci]].forEach(([course, m]) => {
          if (m == null) return;
          db.marks.push({ id: store.newId(), institutionId: shs.id, examId: e.id, course, studentId: st.id, marks: m, absent: false, remarks: '', updatedAt: ago(ago_ * 24) });
        });
      });
    });
    notice(shs, 'admin@sunrise.edu.bd', 'Annual sports day on Thursday', 'Classes end at 11 am on Thursday for the annual sports day. Wear your house colour T-shirt.', { kind: 'all' }, 20, true);
    notice(shs, 'rokeya@sunrise.edu.bd', 'Class 8: Mathematics homework', 'Finish exercise 7.2 (questions 1 to 10) before Sunday.', { kind: 'group', group: 'Class 8' }, 6);
  }

  // ---- Greenfield Model College ----
  const gmc = demoInst('GMC');
  if (gmc && !gmc.demoResults) {
    gmc.demoResults = true;
    gmc.features = { results: true, notices: true, waitlist: true, ...(gmc.features || {}) };
    gmc.duties = { accounts: "Principal's Office", holds: 'Discipline Committee', results: "Principal's Office", ...(gmc.duties || {}) };
    Object.keys(gmc.duties).forEach((k) => { if (gmc.duties[k] && !gmc.offices.includes(gmc.duties[k])) gmc.duties[k] = null; });
    const gmcExam = (name, group, subjects, total, passMark, d, marks, status) => {
      const e = { id: store.newId(), institutionId: gmc.id, name, group, date: day(d), total, passMark, subjects, status,
        submitted: Object.fromEntries(subjects.map((c) => [c, { by: 'Demo', at: ago(d * 24) }])), createdAt: ago(d * 24 + 100), publishedAt: status === 'published' ? ago(d * 24 - 48) : null };
      db.exams.push(e);
      added += 1;
      Object.entries(marks).forEach(([sid, list]) => {
        const st = find(gmc, sid);
        if (st) list.forEach((m, i) => { if (m != null) db.marks.push({ id: store.newId(), institutionId: gmc.id, examId: e.id, course: subjects[i], studentId: st.id, marks: m, absent: false, remarks: '', updatedAt: ago(d * 24) }); });
      });
    };
    gmcExam('1st Term', 'Science', ['PHY-1', 'ENG-1', 'ICT'], 100, 33, 50, { 'GMC-24-0112': [74, 68, 85] }, 'published');
    gmcExam('Test Exam', 'Science', ['PHY-1', 'ENG-1', 'ICT'], 100, 33, 8, { 'GMC-24-0112': [null, 71, null] }, 'draft');
    gmcExam('1st Term', 'Business Studies', ['ENG-1', 'ICT'], 100, 33, 50, { 'GMC-24-0157': [77, 81] }, 'published');
    notice(gmc, 'admin@greenfield.edu.bd', 'Test exam form fill-up', 'HSC test exam form fill-up runs until the 20th. Pay the fee at the accounts desk.', { kind: 'all' }, 26, true);
  }
  return added;
}

// East West University: a Spring 2027 registration term. CSE is open now; other departments open later.
async function ensureRegistrationDemo(pw) {
  const db = store.db;
  const ewu = db.institutions.find((i) => i.shortName === 'EWU' && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  if (!ewu || ewu.demoRegistration) return 0;
  ewu.demoRegistration = true;
  let added = 0;
  const find = (k) => db.users.find((u) => u.institutionId === ewu.id && ((u.email && u.email === k) || (u.sid && u.sid === k)));
  ['Economics', 'English'].forEach((g) => { if (!ewu.groups.includes(g)) ewu.groups.push(g); });
  if (!ewu.offices.includes('Registrar Office')) ewu.offices.push('Registrar Office');
  ewu.duties = { ...(ewu.duties || {}), registrar: 'Registrar Office' };
  if (!find('registrar@ewubd.edu')) {
    db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'staff', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(300), passwordHash: await pw('staff'),
      name: 'Shahana Parvin', email: 'registrar@ewubd.edu', office: 'Registrar Office', title: 'Deputy Registrar' });
    added += 1;
  }
  const newFaculty = [
    ['Dr. Sadia Rahman', 'sadia.rahman@ewubd.edu', 'Assistant Professor, CSE', 'CSE'],
    ['Farzana Islam', 'farzana.islam@ewubd.edu', 'Lecturer, English', 'English'],
    ['Dr. Nazmul Haque', 'nazmul.haque@ewubd.edu', 'Associate Professor, Economics', 'Economics'],
  ];
  for (const [name, email, title, dept] of newFaculty) {
    if (find(email)) continue;
    db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'faculty', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(300), passwordHash: await pw('faculty'),
      name, email, title, dept, room: '', hours: [] });
    added += 1;
  }
  const mahfuz = find('mahfuz.rahman@ewubd.edu');
  ewu.deptRegistrars = { ...(ewu.deptRegistrars || {}), CSE: mahfuz ? [mahfuz.id] : [] };

  const at = (days, h = 10) => { const d = new Date(Date.now() + days * 86400e3); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  const term = { id: store.newId(), institutionId: ewu.id, name: 'Spring 2027', status: 'open', classesStart: at(12, 8), classesEnd: at(120, 17), addDropEnds: at(20, 23),
    minCredits: 9, maxCredits: 15, depts: { CSE: { opensAt: at(-1, 10), min: 9, max: 15 }, EEE: { opensAt: at(3, 10), min: 9, max: 15 }, BBA: { opensAt: at(4, 10), min: 9, max: 15 }, Economics: { opensAt: at(4, 14), min: 9, max: 15 }, English: { opensAt: at(5, 10), min: 9, max: 15 } },
    createdAt: ago(48) };
  db.terms.push(term);
  const cat = [
    ['CSE345', 'Digital Logic Design', 3, 'CSE', ['CSE209']],
    ['CSE360', 'Computer Architecture', 3, 'CSE', ['CSE207']],
    ['CSE366', 'Artificial Intelligence', 3, 'CSE', ['CSE246']],
    ['CSE405', 'Computer Networks', 3, 'CSE', ['CSE325']],
    ['CSE420', 'Compiler Design', 3, 'CSE', ['CSE246']],
    ['ENG102', 'Composition and Communication', 3, 'English', ['ENG101']],
    ['ECO101', 'Principles of Microeconomics', 3, 'Economics', []],
  ];
  cat.forEach(([code, title, credits, dept, prereqs]) => {
    if (!db.catalog.some((c) => c.institutionId === ewu.id && c.code === code)) db.catalog.push({ id: store.newId(), institutionId: ewu.id, code, title, credits, dept, prereqs, description: '', createdAt: ago(48) });
  });
  const T = { 1: ['08:30', '10:00'], 2: ['10:10', '11:40'], 3: ['11:50', '13:20'], 4: ['13:30', '15:00'], 5: ['15:10', '16:40'] };
  const meet = (days, slot) => days.map((day) => ({ day, start: T[slot][0], end: T[slot][1] }));
  const ST = ['Sun', 'Tue'];
  const MW = ['Mon', 'Wed'];
  const who = (e) => { const u = find(e); return u ? u.id : null; };
  const arif = who('2022-3-60-021');
  const mim = who('2023-2-60-110');
  const secs = [
    ['CSE345', '1', 'mahfuz.rahman@ewubd.edu', meet(ST, 1), 'Room 431', 'in_person', 40, []],
    ['CSE345', '2', 'tanvir.hasan@ewubd.edu', meet(MW, 3), 'Room 431', 'in_person', 40, []],
    ['CSE360', '1', 'farhana.akter@ewubd.edu', meet(ST, 3), 'Room 340', 'in_person', 35, []],
    ['CSE360', '2', 'farhana.akter@ewubd.edu', meet(MW, 4), 'Room 340', 'in_person', 35, []],
    ['CSE366', '1', 'sadia.rahman@ewubd.edu', meet(MW, 2), 'Room 222', 'hybrid', 2, [arif, mim].filter(Boolean)],
    ['CSE366', '2', 'sadia.rahman@ewubd.edu', meet(ST, 2), 'Room 222', 'in_person', 35, []],
    ['CSE405', '1', 'tanvir.hasan@ewubd.edu', meet(ST, 4), 'Room 538', 'in_person', 35, []],
    ['CSE420', '1', 'mahfuz.rahman@ewubd.edu', meet(MW, 1), 'Room 642', 'in_person', 30, []],
    ['ENG102', '1', 'farzana.islam@ewubd.edu', meet(['Sun'], 5), 'Online', 'online', 40, []],
    ['ENG102', '2', 'farzana.islam@ewubd.edu', meet(['Thu'], 3), 'Room 310', 'in_person', 40, []],
    ['ECO101', '1', 'nazmul.haque@ewubd.edu', meet(MW, 4), 'Room 105', 'in_person', 45, []],
    ['ECO101', '2', 'nazmul.haque@ewubd.edu', meet(ST, 5), 'Room 105', 'in_person', 45, []],
  ];
  secs.forEach(([code, sec, email, meetings, room, mode, seats, enrolled]) => {
    db.sections.push({ id: store.newId(), institutionId: ewu.id, termId: term.id, code, sec, facultyId: who(email), meetings, room, mode, seats, restrictDept: null, enrolled, waitlist: [], createdAt: ago(40) });
    added += 1;
  });
  ewu.programs = { ...(ewu.programs || {}), CSE: { name: 'B.Sc. in Computer Science and Engineering', totalCredits: 140, minCgpa: 2.5, blocks: [
    { id: 'gen', name: 'General education', kind: 'all', courses: ['ENG101', 'ENG102', 'MAT101', 'MAT102', 'STA102', 'PHY109'] },
    { id: 'core', name: 'CSE core', kind: 'all', courses: ['CSE103', 'CSE106', 'CSE110', 'CSE207', 'CSE209', 'CSE246', 'CSE302', 'CSE325', 'CSE345', 'CSE347', 'CSE360', 'CSE405'] },
    { id: 'elec', name: 'CSE electives', kind: 'choose', credits: 9, courses: ['CSE366', 'CSE420', 'CSE411', 'CSE430', 'CSE477'] },
    { id: 'hum', name: 'Humanities and social science', kind: 'choose', credits: 6, courses: ['ECO101', 'SOC101', 'BNG101', 'HIS101'] },
    { id: 'cap', name: 'Capstone project', kind: 'all', courses: ['CSE400'] },
  ] } };
  const sharmin = find('2024-3-60-019');
  if (sharmin) sharmin.regHolds = [{ id: store.newId(), kind: 'documents', reason: 'Submit your HSC certificate copy to the Registrar Office.', by: 'Shahana Parvin', at: ago(30) }];
  return added;
}

// CourseHub (EWU CSE347) and ClassHub (Sunrise Class 8 Mathematics) sample content.
function ensureHubDemo() {
  const db = store.db;
  let added = 0;
  const day = (d, h = 23) => { const x = new Date(Date.now() + d * 86400e3); x.setHours(h, 59, 0, 0); return x.toISOString(); };
  const put = (inst, course, by, kind, extra, hoursAgo) => {
    db.hub.push({ id: store.newId(), institutionId: inst.id, course, kind, body: '', link: '', unit: '', pinned: false, authorId: by.id, createdAt: ago(hoursAgo), ...extra });
    added += 1;
  };
  const demo = (short) => db.institutions.find((i) => i.shortName === short && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  const ewu = demo('EWU');
  const by = (inst, email) => db.users.find((u) => u.institutionId === inst.id && u.email === email);
  const sid = (inst, k) => db.users.find((u) => u.institutionId === inst.id && u.sid === k);
  if (ewu && !ewu.demoHub && by(ewu, 'mahfuz.rahman@ewubd.edu')) {
    ewu.demoHub = true;
    const t = by(ewu, 'mahfuz.rahman@ewubd.edu');
    const n = sid(ewu, '2023-1-60-145');
    const a = sid(ewu, '2022-3-60-021');
    put(ewu, 'CSE347', t, 'post', { title: 'Project demo moved to Thursday', body: 'Group project demos are on Thursday, 10:30 in Room 431. Bring your report printed and your slides on a pen drive.', pinned: true }, 8);
    put(ewu, 'CSE347', t, 'content', { unit: 'Week 1', title: 'Introduction to systems analysis', body: 'What a system is, the SDLC and the role of the analyst. Read chapter 1 before class.', link: 'https://en.wikipedia.org/wiki/Systems_analysis' }, 900);
    put(ewu, 'CSE347', t, 'content', { unit: 'Week 3', title: 'Requirements: interviews and use cases', body: 'How to gather requirements, write use cases and draw a use case diagram.' }, 700);
    put(ewu, 'CSE347', t, 'content', { unit: 'Week 6', title: 'Data flow diagrams', body: 'Context diagram, level-0 and level-1 DFDs. Practice sheet at the end.' }, 400);
    put(ewu, 'CSE347', t, 'task', { title: 'Assignment 2: DFD for a library system', body: 'Draw the context diagram and the level-0 DFD for a university library. Hand in a PDF link.', due: day(4), points: 10,
      submissions: n ? [{ studentId: n.id, text: 'My diagrams are in the PDF.', link: 'https://drive.google.com/file/d/example', at: ago(20), late: false, score: null, feedback: '' }] : [] }, 120);
    put(ewu, 'CSE347', t, 'task', { title: 'Assignment 1: Use case diagram', body: 'Use case diagram for an online food ordering app.', due: day(-20), points: 10,
      submissions: [n, a].filter(Boolean).map((s, i) => ({ studentId: s.id, text: 'Submitted.', link: '', at: ago(500), late: false, score: [9, 7][i], feedback: ['Clear and complete.', 'Missing the admin actor.'][i] })) }, 600);
    put(ewu, 'CSE347', t, 'quiz', { title: 'Quiz 1: SDLC basics', minutes: 10, questions: [
      { text: 'Which phase comes first in the SDLC?', options: ['Design', 'Planning', 'Testing', 'Maintenance'], answer: 1, points: 2 },
      { text: 'A use case describes…', options: ['How the database is stored', 'What a user does with the system', 'The network layout'], answer: 1, points: 2 },
      { text: 'A context diagram shows the system as…', options: ['Many processes', 'One single process', 'A list of tables'], answer: 1, points: 1 },
    ], attempts: a ? [{ studentId: a.id, answers: [1, 1, 0], score: 4, at: ago(30) }] : [] }, 72);
    put(ewu, 'CSE347', n || t, 'thread', { title: 'Can our group use a different case study?', body: 'Sir, can we analyse our university\'s canteen system instead of the library?',
      replies: [{ id: store.newId(), userId: t.id, body: 'Yes, as long as it has at least 3 external entities. Tell me your group number.', at: ago(10) }] }, 14);
  }
  const shs = demo('SHS');
  if (shs && !shs.demoHub && by(shs, 'rokeya@sunrise.edu.bd')) {
    shs.demoHub = true;
    const t = by(shs, 'rokeya@sunrise.edu.bd');
    put(shs, 'MATH-8', t, 'post', { title: 'Class test on Thursday', body: 'Chapter 3 (algebraic expressions). Bring your geometry box.', pinned: true }, 6);
    put(shs, 'MATH-8', t, 'content', { unit: 'Chapter 3', title: 'Algebraic expressions: class note', body: '(a + b)² = a² + 2ab + b²\n(a − b)² = a² − 2ab + b²\na² − b² = (a + b)(a − b)\nPractise exercise 3.1, questions 1 to 10.' }, 50);
    put(shs, 'MATH-8', t, 'task', { title: 'Homework: Exercise 3.1 (Q 1–10)', body: 'Do it in your homework copy. Write the answers here or bring the copy on Sunday.', due: day(2), points: null, submissions: [] }, 26);
    put(shs, 'MATH-8', t, 'quiz', { title: 'Class test practice: Chapter 3', minutes: 15, questions: [
      { text: '(x + 3)² = ?', options: ['x² + 9', 'x² + 6x + 9', 'x² + 3x + 9'], answer: 1, points: 1 },
      { text: 'a² − b² = ?', options: ['(a − b)²', '(a + b)(a − b)', 'a² + b²'], answer: 1, points: 1 },
    ], attempts: [] }, 20);
  }
  return added;
}

// Sunrise High School: class teacher, routine, two weeks of attendance, a guardian account and a leave application.
async function ensureK12Demo(pw) {
  const db = store.db;
  const shs = db.institutions.find((i) => i.shortName === 'SHS' && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  if (!shs || shs.demoK12) return 0;
  shs.demoK12 = true;
  let added = 0;
  const by = (k) => db.users.find((u) => u.institutionId === shs.id && (u.email === k || u.sid === k));
  const rokeya = by('rokeya@sunrise.edu.bd');
  const sci = db.courses.find((c) => c.institutionId === shs.id && c.code === 'SCI-8');
  shs.classTeachers = { ...(shs.classTeachers || {}), 'Class 8': rokeya ? rokeya.id : null };
  const P = [['09:00', '09:45'], ['09:50', '10:35'], ['10:40', '11:25'], ['11:45', '12:30'], ['12:35', '13:20']];
  const subj = { M: ['Mathematics', rokeya && rokeya.id], S: ['General Science', sci && sci.facultyId], E: ['English', null], B: ['Bangla', null], R: ['Religion', null], I: ['ICT', null] };
  const plan = { Sat: 'MSEBR', Sun: 'BMSEI', Mon: 'MESBR', Tue: 'SMBEI', Wed: 'EMSBR', Thu: 'MBSE' };
  const periods = [];
  Object.entries(plan).forEach(([day, row]) => row.split('').forEach((k, i) => periods.push({ day, start: P[i][0], end: P[i][1], subject: subj[k][0], teacherId: subj[k][1] || null, room: 'Room 8A' })));
  shs.routines = { ...(shs.routines || {}), 'Class 8': periods };
  const kids = db.users.filter((u) => u.institutionId === shs.id && u.role === 'student' && u.dept === 'Class 8');
  const ayan = by('8A-07');
  // Two weeks of attendance (Sun–Thu and Sat), Ayan absent twice.
  for (let d = 14; d >= 1; d -= 1) {
    const date = new Date(Date.now() + 6 * 3600e3 - d * 86400e3);
    if (date.getUTCDay() === 5) continue;
    const iso = date.toISOString().slice(0, 10);
    const marks = {};
    kids.forEach((k, i) => { marks[k.id] = (k === ayan && (d === 3 || d === 9)) ? 'A' : (i === 1 && d === 6) ? 'T' : 'P'; });
    db.attendance.push({ id: store.newId(), institutionId: shs.id, group: 'Class 8', date: iso, marks, by: rokeya ? rokeya.id : null, at: ago(d * 24), smsSent: [] });
    added += 1;
  }
  if (ayan && !by('guardian@sunrise.edu.bd')) {
    const parent = { id: store.newId(), institutionId: shs.id, role: 'parent', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(300), passwordHash: await pw('parent'),
      name: 'Mahbub Chowdhury', email: 'guardian@sunrise.edu.bd', phone: '+8801711000807', childIds: [ayan.id], relations: { [ayan.id]: 'Father' } };
    db.users.push(parent);
    const day = (n) => new Date(Date.now() + 6 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
    db.leaves.push({ id: store.newId(), institutionId: shs.id, studentId: ayan.id, studentName: ayan.name, group: 'Class 8', from: day(2), to: day(3), reason: 'Family wedding in Sylhet.', byId: parent.id, byName: parent.name, status: 'pending', createdAt: ago(5) });
    added += 2;
  }
  return added;
}

// Fees: EWU tuition (one student overdue) and Sunrise monthly fees.
function ensureFeesDemo() {
  const db = store.db;
  let added = 0;
  const date = (d) => new Date(Date.now() + 6 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
  const charge = (inst, s, title, amount, due, paid) => {
    if (!s) return;
    db.fees.push({ id: store.newId(), institutionId: inst.id, studentId: s.id, title, amount, dueDate: due, waived: 0, createdAt: ago(200),
      payments: paid ? [{ id: store.newId(), no: `${inst.shortName}-${String(++added).padStart(6, '0')}`, amount: paid, method: 'bank', ref: 'DBBL-55821', at: ago(150), by: 'Accounts' }] : [] });
    added += 1;
  };
  const demo = (short) => db.institutions.find((i) => i.shortName === short && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  const ewu = demo('EWU');
  if (ewu && !ewu.demoFees) {
    ewu.demoFees = true;
    ewu.duties = { ...(ewu.duties || {}), fees: 'Student Services' };
    ewu.fees = { payLink: 'https://www.ewubd.edu/online-payment', payNote: 'Pay with bKash, Nagad, card or at Dutch-Bangla Bank. Keep the receipt.', holdOnOverdue: true };
    const sid = (k) => db.users.find((u) => u.institutionId === ewu.id && u.sid === k);
    charge(ewu, sid('2023-1-60-145'), 'Fall 2026 tuition and fees', 68500, date(-80), 68500);
    charge(ewu, sid('2023-1-60-145'), 'Spring 2027 first installment', 34000, date(25), 0);
    charge(ewu, sid('2022-3-60-021'), 'Fall 2026 tuition and fees', 72000, date(-40), 50000);
    charge(ewu, sid('2023-2-60-110'), 'Spring 2027 first installment', 34000, date(25), 0);
  }
  const shs = demo('SHS');
  if (shs && !shs.demoFees) {
    shs.demoFees = true;
    shs.fees = { payLink: '', payNote: 'Pay at the school accounts office (Sunday to Thursday, 9 am to 1 pm) or bKash merchant 01700-000000.' };
    db.users.filter((u) => u.institutionId === shs.id && u.role === 'student').forEach((s) => {
      charge(shs, s, 'November monthly fee', 1800, date(-25), 1800);
      charge(shs, s, 'December monthly fee', 1800, date(5), 0);
    });
  }
  return added;
}

module.exports = { ensureDemoExtras };
