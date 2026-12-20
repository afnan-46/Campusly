// The live demo keeps one institution only: East West University, filled out like a real one.
//  - Removes the demo school and college (only institutions where every account is a demo account).
//  - Adds departments' teachers, a chairperson and registrar for each department, every office,
//    and 220+ students with past grades, this semester's classes, next term's sections, fees and CourseHub content.
// Safe to run many times: it only adds what is missing (flag ewu.demoScale).
const store = require('./store');

const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

function removeDemoSchools() {
  if (String(process.env.DEMO_SCHOOLS).toLowerCase() === 'true') return 0;
  const db = store.db;
  const gone = db.institutions.filter((i) => i.shortName !== 'EWU' && i.type !== 'university'
    && db.users.some((u) => u.institutionId === i.id) && db.users.filter((u) => u.institutionId === i.id).every((u) => u.isDemo));
  if (!gone.length) return 0;
  const ids = new Set(gone.map((i) => i.id));
  store.COLLECTIONS.forEach((c) => {
    if (c === 'institutions') db.institutions = db.institutions.filter((i) => !ids.has(i.id));
    else db[c] = db[c].filter((x) => !ids.has(x.institutionId));
  });
  console.log(`Removed demo institutions: ${gone.map((i) => i.name).join(', ')}.`);
  return gone.length;
}

const MALE = ['Rakib', 'Tanvir', 'Sakib', 'Fahim', 'Imran', 'Nayeem', 'Shuvo', 'Mehedi', 'Rifat', 'Arafat', 'Sabbir', 'Tahsin', 'Zubair', 'Asif', 'Mahin', 'Farhan', 'Rayhan', 'Nafis', 'Siam', 'Tamim', 'Shahriar', 'Ashik', 'Rashed', 'Jubayer'];
const FEMALE = ['Nusrat', 'Sadia', 'Tasnim', 'Farzana', 'Sumaiya', 'Anika', 'Raisa', 'Mehjabin', 'Lamia', 'Nabila', 'Jannat', 'Tahmina', 'Afrin', 'Ishrat', 'Maliha', 'Sharmin', 'Fariha', 'Rumana', 'Tanjila', 'Sanjida', 'Mithila', 'Zarin'];
const LAST = ['Hossain', 'Rahman', 'Ahmed', 'Islam', 'Chowdhury', 'Akter', 'Khan', 'Sarker', 'Uddin', 'Talukder', 'Mahmud', 'Karim', 'Haque', 'Siddique', 'Bhuiyan', 'Alam', 'Miah', 'Kabir', 'Sultana', 'Begum', 'Das', 'Roy', 'Saha', 'Majumder'];

// Department: sid number, teachers, and courses [code, title, prerequisite]: 2 done, 2 this semester, 3 next term.
const DEPTS = [
  ['CSE', 60, [['Dr. Ahmed Wahid', 'Professor and Chairperson, CSE'], ['Dr. Rezwana Karim', 'Associate Professor, CSE'], ['Md. Shamim Reza', 'Lecturer, CSE']], null],
  ['EEE', 80, [['Dr. Nazmul Hasan', 'Professor and Chairperson, EEE'], ['Dr. Sharmeen Ara', 'Associate Professor, EEE'], ['Mostafizur Rahman', 'Assistant Professor, EEE'], ['Tahmid Anwar', 'Lecturer, EEE']],
    [['EEE101', 'Electrical Circuits I'], ['EEE111', 'Electronic Devices'], ['EEE201', 'Electrical Circuits II', 'EEE101'], ['EEE211', 'Digital Electronics', 'EEE111'], ['EEE301', 'Signals and Systems', 'EEE201'], ['EEE305', 'Power Systems I', 'EEE201'], ['EEE321', 'Control Systems', 'EEE211']]],
  ['ECE', 70, [['Dr. Moinul Islam', 'Professor and Chairperson, ECE'], ['Rumana Ferdous', 'Assistant Professor, ECE'], ['Sajid Hasan', 'Lecturer, ECE']],
    [['ECE101', 'Introduction to Electronics'], ['ECE111', 'Circuit Theory'], ['ECE201', 'Analog Communication', 'ECE101'], ['ECE211', 'Microprocessors', 'ECE111'], ['ECE301', 'Digital Communication', 'ECE201'], ['ECE311', 'Antennas and Propagation', 'ECE201'], ['ECE321', 'Embedded Systems', 'ECE211']]],
  ['BBA', 10, [['Dr. Farhana Haque', 'Professor and Chairperson, BBA'], ['Dr. Kazi Mahbub', 'Associate Professor, BBA'], ['Nadia Sultana', 'Assistant Professor, BBA'], ['Imtiaz Ahmed', 'Lecturer, BBA']],
    [['BUS101', 'Introduction to Business'], ['ACT101', 'Principles of Accounting'], ['MKT201', 'Principles of Marketing', 'BUS101'], ['FIN201', 'Business Finance', 'ACT101'], ['MGT301', 'Organizational Behavior', 'BUS101'], ['FIN301', 'Investment Analysis', 'FIN201'], ['MKT311', 'Consumer Behavior', 'MKT201']]],
  ['Economics', 40, [['Dr. Nazmul Haque', 'Associate Professor, Economics'], ['Dr. Selina Parvin', 'Professor and Chairperson, Economics'], ['Asif Iqbal', 'Lecturer, Economics']],
    [['ECO102', 'Principles of Macroeconomics'], ['ECO110', 'Mathematics for Economics'], ['ECO201', 'Intermediate Microeconomics', 'ECO102'], ['ECO211', 'Statistics for Economics', 'ECO110'], ['ECO301', 'Econometrics', 'ECO211'], ['ECO311', 'Development Economics', 'ECO201'], ['ECO321', 'Bangladesh Economy', 'ECO201']]],
  ['English', 20, [['Farzana Islam', 'Lecturer, English'], ['Dr. Shamim Ara', 'Professor and Chairperson, English'], ['Tanzina Rahman', 'Assistant Professor, English']],
    [['ENG111', 'Introduction to Literature'], ['ENG121', 'Phonetics and Phonology'], ['ENG211', 'Romantic Poetry', 'ENG111'], ['ENG221', 'Second Language Acquisition', 'ENG121'], ['ENG311', 'Shakespeare', 'ENG211'], ['ENG321', 'Postcolonial Literature', 'ENG211'], ['ENG331', 'ELT Methods', 'ENG221']]],
  ['Pharmacy', 50, [['Dr. Abu Saleh', 'Professor and Chairperson, Pharmacy'], ['Dr. Nasrin Jahan', 'Associate Professor, Pharmacy'], ['Kawsar Ahmed', 'Lecturer, Pharmacy']],
    [['PHR101', 'Introduction to Pharmacy'], ['PHR111', 'Organic Chemistry I'], ['PHR201', 'Pharmaceutical Analysis', 'PHR111'], ['PHR211', 'Physiology', 'PHR101'], ['PHR301', 'Pharmacology I', 'PHR211'], ['PHR311', 'Pharmaceutics I', 'PHR201'], ['PHR321', 'Medicinal Chemistry', 'PHR201']]],
  ['Civil Engineering', 90, [['Dr. Mizanur Rahman', 'Professor and Chairperson, Civil Engineering'], ['Sharmin Sultana', 'Assistant Professor, Civil Engineering'], ['Rakibul Hasan', 'Lecturer, Civil Engineering']],
    [['CE101', 'Engineering Drawing'], ['CE111', 'Engineering Mechanics'], ['CE201', 'Mechanics of Solids', 'CE111'], ['CE211', 'Surveying', 'CE101'], ['CE301', 'Structural Analysis', 'CE201'], ['CE311', 'Geotechnical Engineering', 'CE201'], ['CE321', 'Transportation Engineering', 'CE211']]],
  ['Law', 30, [['Dr. Taslima Monsoor', 'Professor and Chairperson, Law'], ['Arif Billah', 'Assistant Professor, Law'], ['Sabrina Zaman', 'Lecturer, Law']],
    [['LAW101', 'Legal System of Bangladesh'], ['LAW111', 'Law of Contract'], ['LAW201', 'Constitutional Law', 'LAW101'], ['LAW211', 'Law of Torts', 'LAW111'], ['LAW301', 'Criminal Law', 'LAW201'], ['LAW311', 'Land Law', 'LAW211'], ['LAW321', 'International Law', 'LAW201']]],
  ['Mathematics', 35, [['Dr. Ruhul Amin', 'Professor and Chairperson, Mathematics'], ['Mahfuza Khatun', 'Assistant Professor, Mathematics'], ['Shafayet Hossain', 'Lecturer, Mathematics']],
    [['MAT111', 'Calculus I'], ['MAT121', 'Set Theory and Logic'], ['MAT211', 'Calculus II', 'MAT111'], ['MAT221', 'Linear Algebra II', 'MAT121'], ['MAT311', 'Real Analysis', 'MAT211'], ['MAT321', 'Numerical Methods', 'MAT211'], ['MAT331', 'Abstract Algebra', 'MAT221']]],
];
const STAFF = [
  ['Registrar Office', 'Md. Abdul Mannan', 'registrar.office@ewubd.edu', 'Assistant Registrar'],
  ['Exam Controller', 'Rokshana Parvin', 'exam.office@ewubd.edu', 'Deputy Controller of Examinations'],
  ['Accounts Office', 'Golam Mostafa', 'accounts@ewubd.edu', 'Accounts Officer'],
  ['Accounts Office', 'Shirin Akhter', 'cashier@ewubd.edu', 'Cashier'],
  ['Admissions Office', 'Mahmudul Hasan', 'admissions@ewubd.edu', 'Admissions Officer'],
  ['Library', 'Kohinoor Begum', 'library@ewubd.edu', 'Librarian'],
  ['Transport Office', 'Jalal Uddin', 'transport@ewubd.edu', 'Transport Coordinator'],
];
const SLOTS = [['08:30', '10:00'], ['10:10', '11:40'], ['11:50', '13:20'], ['13:30', '15:00'], ['15:10', '16:40']];
const PAIRS = [['Sun', 'Tue'], ['Mon', 'Wed'], ['Sat', 'Thu']];

async function scaleEwu(pw) {
  const db = store.db;
  const ewu = db.institutions.find((i) => i.shortName === 'EWU' && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  if (!ewu || ewu.demoScale) return 0;
  ewu.demoScale = true;
  let added = 0;
  const users = () => db.users.filter((u) => u.institutionId === ewu.id);
  const byEmail = (e) => users().find((u) => u.email === e);
  const emailOf = (name) => `${name.replace(/^Dr\.\s*|^Md\.\s*/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/).join('.')}@ewubd.edu`;
  ['Law', 'Mathematics'].forEach((g) => { if (!ewu.groups.includes(g)) ewu.groups.push(g); });
  [...new Set(STAFF.map((s) => s[0]))].forEach((o) => { if (!ewu.offices.includes(o)) ewu.offices.push(o); });
  // Each job to its own office.
  ewu.duties = { ...(ewu.duties || {}), fees: 'Accounts Office', registrar: 'Registrar Office', results: 'Exam Controller' };

  const fPw = await pw('faculty');
  const sPw = await pw('staff');
  const stPw = await pw('student');
  const aPw = await pw('admin');
  // Management: the Vice-Chancellor (an admin account, mostly for viewing reports and insights).
  if (!byEmail('vc@ewubd.edu')) {
    db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'admin', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(900), passwordHash: aPw,
      name: 'Prof. Dr. Shamsul Alam', email: 'vc@ewubd.edu', title: 'Vice-Chancellor' });
    added += 1;
  }
  for (const [office, name, email, title] of STAFF) {
    if (byEmail(email)) continue;
    db.users.push({ id: store.newId(), institutionId: ewu.id, role: 'staff', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(600), passwordHash: sPw, name, email, office, title });
    added += 1;
  }

  // Teachers, a chairperson and a department registrar for every department.
  const teachers = {};
  DEPTS.forEach(([dept]) => { teachers[dept] = users().filter((u) => u.role === 'faculty' && (u.dept === dept || String(u.title || '').endsWith(`, ${dept}`))); });
  for (const [dept, , list] of DEPTS) {
    for (const [name, title] of list) {
      const email = emailOf(name);
      let f = byEmail(email);
      if (!f) {
        f = { id: store.newId(), institutionId: ewu.id, role: 'faculty', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(700), passwordHash: fPw,
          name, email, title, dept, room: `Room ${200 + Math.floor(Math.random() * 500)}`, hours: [{ _id: store.newId(), day: 1 + (teachers[dept].length % 4), start: '11:00', end: '12:00' }] };
        db.users.push(f);
        added += 1;
      }
      if (!teachers[dept].includes(f)) teachers[dept].push(f);
    }
    const chair = teachers[dept].find((t) => /Chairperson/.test(t.title || '')) || teachers[dept][0];
    if (!(ewu.deptRegistrars || {})[dept] || !ewu.deptRegistrars[dept].length) {
      const reg = teachers[dept].find((t) => t !== chair) || chair;
      ewu.deptRegistrars = { ...(ewu.deptRegistrars || {}), [dept]: [reg.id] };
    }
  }

  // Courses: catalog, this semester's classes, next term's sections, degree programs.
  const term = db.terms.find((t) => t.institutionId === ewu.id && t.status === 'open');
  const at = (days, h) => { const d = new Date(Date.now() + days * 86400e3); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  const gen = ['ENG101', 'ENG102', 'MAT101', 'STA102'];
  let slot = 0;
  for (const [dept, , , courses] of DEPTS) {
    if (!courses) continue;
    const ts = teachers[dept];
    courses.forEach(([code, title, pre], i) => {
      if (!db.catalog.some((c) => c.institutionId === ewu.id && c.code === code)) db.catalog.push({ id: store.newId(), institutionId: ewu.id, code, title, credits: 3, dept, prereqs: pre ? [pre] : [], description: '', createdAt: ago(900) });
      if ((i === 2 || i === 3) && !db.courses.some((c) => c.institutionId === ewu.id && c.code === code)) db.courses.push({ institutionId: ewu.id, code, title, section: '1', facultyId: ts[i % ts.length].id });
      if (i >= 4 && term) {
        [1, 2].forEach((sec) => {
          // Every section of a department has its own day pair and time, so no teacher is in two places at once.
          const c = (i - 4) * 2 + (sec - 1);
          const [s, e] = SLOTS[c % SLOTS.length];
          const meetings = PAIRS[c % 3].map((day) => ({ day, start: s, end: e }));
          const R = require('./utils/registration');
          const busy = (f) => db.sections.some((x) => x.institutionId === ewu.id && x.facultyId === f.id && R.sectionsClash(x, { meetings }));
          const t = [...ts.slice((i + sec) % ts.length), ...ts].find((f) => !busy(f)) || ts[0];
          db.sections.push({ id: store.newId(), institutionId: ewu.id, termId: term.id, code, sec: String(sec), facultyId: t.id, meetings,
            room: `Room ${300 + slot * 7 + sec}`, mode: sec === 2 && i === 6 ? 'online' : 'in_person', seats: 40, restrictDept: null, enrolled: [], waitlist: [], createdAt: ago(40) });
          added += 1;
        });
        slot += 1;
      }
    });
    if (term && !(term.depts || {})[dept]) term.depts = { ...(term.depts || {}), [dept]: { opensAt: at(1 + (slot % 4), 10), min: 9, max: dept === 'Pharmacy' ? 18 : 15 } };
    ewu.programs = { ...(ewu.programs || {}), [dept]: (ewu.programs || {})[dept] || {
      name: { BBA: 'Bachelor of Business Administration', Law: 'LL.B. (Honours)', English: 'B.A. (Hons) in English', Economics: 'B.S.S. (Hons) in Economics', Pharmacy: 'Bachelor of Pharmacy', Mathematics: 'B.Sc. (Hons) in Mathematics' }[dept] || `B.Sc. in ${dept}`,
      totalCredits: { Pharmacy: 160, Law: 135, BBA: 123 }[dept] || 140, minCgpa: 2.5,
      blocks: [{ id: 'gen', name: 'General education', kind: 'all', courses: gen }, { id: 'core', name: `${dept} core`, kind: 'all', courses: courses.slice(0, 5).map((c) => c[0]) },
        { id: 'elec', name: `${dept} electives`, kind: 'choose', credits: 6, courses: courses.slice(5).map((c) => c[0]) }] } };
  }
  ['ENG101', 'ENG102', 'MAT101', 'STA102'].forEach((code, i) => {
    if (!db.catalog.some((c) => c.institutionId === ewu.id && c.code === code)) db.catalog.push({ id: store.newId(), institutionId: ewu.id, code, title: ['Basic English', 'Composition and Communication', 'Differential and Integral Calculus', 'Statistics and Probability'][i], credits: 3, dept: i < 2 ? 'English' : 'Mathematics', prereqs: i === 1 ? ['ENG101'] : [], description: '', createdAt: ago(900) });
  });

  // Students: 22 per department (CSE gets extra to reach its own numbers), with past grades, classes and fees.
  const scale = { 'A+': 4, A: 3.75, 'A-': 3.5, 'B+': 3.25, B: 3, 'B-': 2.75, 'C+': 2.5, C: 2.25 };
  const grades = Object.keys(scale);
  const cseNow = db.courses.filter((c) => c.institutionId === ewu.id && /^CSE/.test(c.code)).map((c) => c.code);
  const date = (d) => new Date(Date.now() + 6 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
  let n = 0;
  for (const [dept, num, , courses] of DEPTS) {
    const ts = teachers[dept];
    const count = dept === 'CSE' ? 26 : 22;
    for (let k = 0; k < count; k += 1) {
      n += 1;
      const year = 2022 + (k % 4);
      const sid = `${year}-${1 + (k % 3)}-${num}-${String(200 + k).padStart(3, '0')}`;
      if (users().some((u) => u.sid === sid)) continue;
      const female = (n * 7) % 3 === 0;
      const first = female ? FEMALE : MALE;
      const lasts = female ? LAST : LAST.filter((l) => !['Akter', 'Sultana', 'Begum'].includes(l));
      const name = `${first[n % first.length]} ${lasts[(n * 7 + Math.floor(n / first.length)) % lasts.length]}`;
      const now = courses ? [courses[2][0], courses[3][0]] : cseNow.slice(k % 2, (k % 2) + 3);
      const s = { id: store.newId(), institutionId: ewu.id, role: 'student', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(500), passwordHash: stPw,
        name, sid, email: `${sid}@std.ewubd.edu`, dept, advisorId: ts[k % ts.length].id, courses: now };
      db.users.push(s);
      added += 1;
      // Past grades: general education and the first department courses.
      const past = [['Fall 2025', ['ENG101', 'MAT101', ...(courses ? [courses[0][0]] : ['CSE103'])]], ['Spring 2026', ['STA102', ...(courses ? [courses[1][0]] : ['CSE106', 'CSE110'])]]];
      past.forEach(([semester, codes]) => codes.forEach((code, j) => {
        const c = db.catalog.find((x) => x.institutionId === ewu.id && x.code === code);
        const g = grades[(n + j * 3) % grades.length];
        db.grades.push({ id: store.newId(), institutionId: ewu.id, studentId: s.id, semester, course: code, title: c ? c.title : code, credits: 3, grade: g, point: scale[g], status: 'published', publishedAt: ago(400), by: null, updatedAt: ago(400) });
      }));
      // Fees: the Spring installment, and a few with an overdue Fall balance.
      db.fees.push({ id: store.newId(), institutionId: ewu.id, studentId: s.id, title: 'Spring 2027 first installment', amount: 34000, dueDate: date(25), waived: 0, payments: [], createdAt: ago(100) });
      const overdue = n % 9 === 0;
      db.fees.push({ id: store.newId(), institutionId: ewu.id, studentId: s.id, title: 'Fall 2026 tuition and fees', amount: 68500, dueDate: date(-80), waived: n % 13 === 0 ? 17000 : 0, createdAt: ago(2400),
        payments: [{ id: store.newId(), no: `EWU-${String(1000 + n).padStart(6, '0')}`, amount: overdue ? 40000 : 68500 - (n % 13 === 0 ? 17000 : 0), method: n % 2 ? 'bank' : 'bkash', ref: `TX${(n * 7919) % 100000}`, at: ago(1900), by: 'Accounts' }] });
    }
  }

  // CourseHub: an announcement, a note and an assignment in each department's first class this semester.
  for (const [dept, , , courses] of DEPTS) {
    if (!courses) continue;
    const code = courses[2][0];
    const t = db.courses.find((c) => c.institutionId === ewu.id && c.code === code);
    if (!t || db.hub.some((h) => h.institutionId === ewu.id && h.course === code)) continue;
    const by = t.facultyId;
    db.hub.push({ id: store.newId(), institutionId: ewu.id, course: code, kind: 'post', title: 'Midterm on the 9th week', body: 'Syllabus: chapters 1 to 5. Bring your ID card.', link: '', unit: '', pinned: true, authorId: by, createdAt: ago(30) });
    db.hub.push({ id: store.newId(), institutionId: ewu.id, course: code, kind: 'content', title: 'Lecture 1 slides and reading list', body: 'Read chapter 1 before the next class.', link: '', unit: 'Week 1', pinned: false, authorId: by, createdAt: ago(900) });
    db.hub.push({ id: store.newId(), institutionId: ewu.id, course: code, kind: 'task', title: 'Assignment 1', body: 'Answer the questions at the end of chapter 2. Hand in a PDF link.', link: '', unit: '', pinned: false, authorId: by, createdAt: ago(100), due: new Date(Date.now() + 5 * 86400e3).toISOString(), points: 10, submissions: [] });
    added += 3;
  }
  return added;
}


// More teachers and this semester's courses, class times for every course, and six weeks of attendance.
const MORE = {
  CSE: [['Dr. Kamrul Hasan', 'Associate Professor, CSE'], ['Nazia Tabassum', 'Lecturer, CSE'], [['CSE207', 'Data Structures'], ['CSE360', 'Computer Architecture']]],
  EEE: [['Dr. Rafiqul Islam', 'Professor, EEE'], ['Sumaiya Kabir', 'Lecturer, EEE'], [['EEE221', 'Electromagnetic Fields'], ['EEE231', 'Electrical Machines I']]],
  ECE: [['Dr. Habibur Rahman', 'Associate Professor, ECE'], ['Tasnuva Alam', 'Lecturer, ECE'], [['ECE221', 'Digital Logic'], ['ECE231', 'Signals and Systems']]],
  BBA: [['Dr. Shahidul Islam', 'Professor, BBA'], ['Farjana Yasmin', 'Lecturer, BBA'], [['HRM201', 'Human Resource Management'], ['MIS201', 'Management Information Systems']]],
  Economics: [['Dr. Mustafizur Rahman', 'Professor, Economics'], ['Nusrat Jahan Mim', 'Lecturer, Economics'], [['ECO221', 'Money and Banking'], ['ECO231', 'Public Finance']]],
  English: [['Dr. Rubina Khan', 'Associate Professor, English'], ['Mashrur Ahmed', 'Lecturer, English'], [['ENG231', 'American Literature'], ['ENG241', 'Sociolinguistics']]],
  Pharmacy: [['Dr. Selim Reza', 'Professor, Pharmacy'], ['Afsana Mimi', 'Lecturer, Pharmacy'], [['PHR221', 'Biochemistry'], ['PHR231', 'Microbiology']]],
  'Civil Engineering': [['Dr. Anisur Rahman', 'Associate Professor, Civil Engineering'], ['Tanjim Hossain', 'Lecturer, Civil Engineering'], [['CE221', 'Fluid Mechanics'], ['CE231', 'Concrete Technology']]],
  Law: [['Dr. Mahbuba Nasreen', 'Professor, Law'], ['Rezaul Karim', 'Lecturer, Law'], [['LAW221', 'Family Law'], ['LAW231', 'Company Law']]],
  Mathematics: [['Dr. Abdul Hakim', 'Professor, Mathematics'], ['Shaila Parvin', 'Lecturer, Mathematics'], [['MAT231', 'Differential Equations'], ['MAT241', 'Probability Theory']]],
};
const JS_DAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

async function scaleEwu2(pw) {
  const db = store.db;
  const ewu = db.institutions.find((i) => i.shortName === 'EWU' && db.users.some((u) => u.institutionId === i.id && u.isDemo));
  if (!ewu || ewu.demoScale2) return 0;
  ewu.demoScale2 = true;
  let added = 0;
  const fPw = await pw('faculty');
  const mine = (u) => u.institutionId === ewu.id;
  const emailOf = (name) => `${name.replace(/^Dr\.\s*/, '').toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/).join('.')}@ewubd.edu`;
  for (const [dept, [a, b, courses]] of Object.entries(MORE)) {
    const fs = [a, b].map(([name, title]) => {
      let f = db.users.find((u) => mine(u) && u.email === emailOf(name));
      if (!f) {
        f = { id: store.newId(), institutionId: ewu.id, role: 'faculty', status: 'active', isDemo: true, emailVerified: true, createdAt: ago(600), passwordHash: fPw,
          name, email: emailOf(name), title, dept, room: `Room ${400 + added}`, hours: [{ _id: store.newId(), day: 2, start: '14:00', end: '15:00' }] };
        db.users.push(f); added += 1;
      }
      return f;
    });
    courses.forEach(([code, title], i) => {
      if (!db.catalog.some((c) => c.institutionId === ewu.id && c.code === code)) db.catalog.push({ id: store.newId(), institutionId: ewu.id, code, title, credits: 3, dept, prereqs: [], description: '', createdAt: ago(900) });
      if (!db.courses.some((c) => c.institutionId === ewu.id && c.code === code)) { db.courses.push({ institutionId: ewu.id, code, title, section: '1', facultyId: fs[i].id }); added += 1; }
      db.users.filter((u) => mine(u) && u.role === 'student' && u.dept === dept && (u.courses || []).length < 4 && !u.courses.includes(code)).forEach((u, k) => { if (k % 2 === i % 2 || dept !== 'CSE') u.courses = [...u.courses, code]; });
    });
  }
  // Class times: two days a week, never two classes at once for one teacher.
  const busy = {};
  const pairs = [['Sun', 'Tue'], ['Mon', 'Wed'], ['Sat', 'Thu']];
  const slots = [['08:30', '10:00'], ['10:10', '11:40'], ['11:50', '13:20'], ['13:30', '15:00'], ['15:10', '16:40']];
  db.courses.filter((c) => c.institutionId === ewu.id).forEach((c, n) => {
    if (c.meetings && c.meetings.length) return;
    for (let k = 0; k < 15; k += 1) {
      const p = pairs[(n + k) % 3]; const t = slots[(n * 2 + k) % 5];
      const key = `${c.facultyId}:${p[0]}:${t[0]}`;
      if (busy[key]) continue;
      busy[key] = busy[`${c.facultyId}:${p[1]}:${t[0]}`] = true;
      c.meetings = p.map((day) => ({ day, start: t[0], end: t[1] }));
      c.room = `Room ${200 + ((n * 37) % 500)}`;
      break;
    }
  });
  // Six weeks of attendance: most students present, a few often absent.
  const bdNow = new Date(Date.now() + 6 * 3600e3);
  db.courses.filter((c) => c.institutionId === ewu.id && c.meetings).forEach((c) => {
    const days = new Set(c.meetings.map((m) => JS_DAY[m.day]));
    const studs = db.users.filter((u) => mine(u) && u.role === 'student' && (u.courses || []).includes(c.code));
    if (!studs.length) return;
    for (let d = 42; d >= 1; d -= 1) {
      const dt = new Date(bdNow.getTime() - d * 86400e3);
      if (!days.has(dt.getUTCDay())) continue;
      const date = dt.toISOString().slice(0, 10);
      if (db.attendance.some((a) => a.institutionId === ewu.id && a.course === c.code && a.date === date)) continue;
      const marks = {};
      studs.forEach((s, i) => { const weak = i % 7 === 3; marks[s.id] = (weak ? (d + i) % 3 === 0 : (d * 7 + i * 13) % 11 === 0) ? 'A' : 'P'; });
      db.attendance.push({ id: store.newId(), institutionId: ewu.id, course: c.code, date, marks, by: c.facultyId, at: dt.toISOString() });
      added += 1;
    }
  });
  return added;
}

module.exports = { removeDemoSchools, scaleEwu, scaleEwu2 };
