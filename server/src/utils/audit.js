// A record of sensitive actions (account help, holds, result publishing), so the institution can check who did what.
const store = require('../store');

function audit(req, action, target, note = '', kind = 'accounts') {
  store.db.audit.push({
    id: store.newId(), institutionId: req.user.institutionId || null, by: req.user.id, byName: req.user.name,
    kind, action, targetId: target ? target.id : null, targetName: target ? target.name : '', note: String(note || '').slice(0, 300), createdAt: store.now(),
  });
  // Keep the newest 5000 entries per institution.
  const mine = store.db.audit.filter((a) => a.institutionId === req.user.institutionId);
  if (mine.length > 5000) {
    const drop = new Set(mine.slice(0, mine.length - 5000).map((a) => a.id));
    store.db.audit = store.db.audit.filter((a) => !drop.has(a.id));
  }
}

module.exports = { audit };
