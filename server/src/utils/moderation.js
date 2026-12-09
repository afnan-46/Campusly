// Message rules: Campusly messages are for study and campus matters, not social media.
// A message with a link or an offensive word is refused. When a student sends one, the account is
// blocked and the institution's admins are told; an admin can review it and unblock the account.

// Links: http(s)://, www., short links and bare domains like "example.com". Email addresses are allowed.
const URL_RE = /(https?:\/\/|www\.|\b(?:bit\.ly|t\.me|wa\.me|tinyurl\.com|fb\.me|m\.me)\b)/i;
const DOMAIN_RE = /(^|[^@\w.])([a-z0-9-]{2,}\.)+(com|net|org|info|biz|xyz|io|me|co|ly|gg|tv|link|site|online|top|club|app|dev|in|bd|pk|ru|cn|uk|us)(\/|\b)/i;

// Offensive words: English and common Bangla in Latin letters. Matched as whole words after
// lower-casing and undoing simple tricks (repeated letters, l33t digits, dots between letters).
const WORDS = [
  // English abuse and sexual words
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'bastard', 'asshole', 'dick', 'dickhead', 'pussy', 'cunt', 'slut', 'whore',
  'nigger', 'nigga', 'faggot', 'retard', 'porn', 'porno', 'nude', 'nudes', 'sex', 'sexy', 'boobs', 'horny', 'rape', 'rapist',
  // threats and drugs
  'kill you', 'i will kill', 'murder you', 'bomb', 'yaba', 'ganja', 'heroin', 'phensedyl',
  // Bangla (Latin letters)
  'magi', 'khanki', 'khankir', 'chuda', 'chudi', 'chudbo', 'chodna', 'bokachoda', 'bokachod', 'baal', 'bal chhera', 'haramjada', 'haramzada',
  'kuttar bachcha', 'kuttar baccha', 'shuorer bachcha', 'shuorer baccha', 'tor maire', 'tor mayre', 'madarchod', 'behenchod', 'bainchod', 'gandu', 'randi',
  // Bangla script
  'মাগি', 'খানকি', 'চুদা', 'চুদি', 'বোকাচোদা', 'হারামজাদা', 'কুত্তার বাচ্চা', 'শুয়োরের বাচ্চা', 'মাদারচোদ', 'রেন্ডি',
];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
function normalise(text) {
  return String(text || '').toLowerCase()
    .replace(/[0134578@$!]/g, (c) => LEET[c] || c)
    .replace(/(\p{L})[.\-_*]+(?=\p{L})/gu, '$1') // f.u.c.k -> fuck
    .replace(/(^|\s)((?:\p{L}\s){2,}\p{L})(?=\s|$)/gu, (m, a, b) => a + b.replace(/\s/g, '')) // f u c k -> fuck
    .replace(/(\p{L})\1{2,}/gu, '$1$1') // fuuuuck -> fuuck
    .replace(/\s+/g, ' ');
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WORD_RE = new RegExp(`(^|[^\\p{L}])(${WORDS.map(esc).join('|')})(?=$|[^\\p{L}])`, 'iu');
// Also catch stretched letters ("fuuuck"): squeeze doubles and test again.
const squeeze = (s) => s.replace(/(\p{L})\1+/gu, '$1');

// Returns null when the text is fine, otherwise { kind: 'link' | 'word', match }.
function checkMessage(text) {
  const raw = String(text || '');
  const noEmails = raw.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ');
  const link = noEmails.match(URL_RE) || noEmails.match(DOMAIN_RE);
  if (link) return { kind: 'link', match: link[0].trim() };
  const n = normalise(raw);
  const w = n.match(WORD_RE) || squeeze(n).match(WORD_RE);
  if (w) return { kind: 'word', match: w[2] };
  return null;
}

module.exports = { checkMessage };
