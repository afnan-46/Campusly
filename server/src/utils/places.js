// Institution suggestions for the application form: schools, colleges and universities only, in the chosen country.
// First a built-in list of well-known universities, then OpenStreetMap (Nominatim, free) for everything else.
// OpenStreetMap asks for at most one request a second and a clear name, so answers are cached
// and calls are spaced out. If it cannot be reached, only the built-in list is used.

// [name, area, city]
const KNOWN = [
  ['BRAC University', 'Merul Badda', 'Dhaka'],
  ['East West University', 'Aftabnagar', 'Dhaka'],
  ['North South University', 'Bashundhara R/A', 'Dhaka'],
  ['Independent University, Bangladesh', 'Bashundhara R/A', 'Dhaka'],
  ['American International University-Bangladesh', 'Kuratoli, Kuril', 'Dhaka'],
  ['United International University', 'United City, Madani Avenue, Badda', 'Dhaka'],
  ['Ahsanullah University of Science and Technology', 'Tejgaon Industrial Area', 'Dhaka'],
  ['University of Liberal Arts Bangladesh', 'Mohammadpur', 'Dhaka'],
  ['Daffodil International University', 'Daffodil Smart City, Ashulia', 'Savar, Dhaka'],
  ['University of Dhaka', 'Nilkhet Road', 'Dhaka'],
  ['Bangladesh University of Engineering and Technology', 'Palashi', 'Dhaka'],
  ['Jagannath University', 'Chittaranjan Avenue, Sadarghat', 'Dhaka'],
  ['Jahangirnagar University', 'Savar', 'Dhaka'],
  ['University of Chittagong', 'Hathazari', 'Chattogram'],
  ['Chittagong University of Engineering and Technology', 'Raozan', 'Chattogram'],
  ['University of Rajshahi', 'Motihar', 'Rajshahi'],
  ['Rajshahi University of Engineering and Technology', 'Kazla', 'Rajshahi'],
  ['Shahjalal University of Science and Technology', 'Kumargaon', 'Sylhet'],
  ['Khulna University', 'Gollamari', 'Khulna'],
  ['Khulna University of Engineering and Technology', 'Fulbarigate', 'Khulna'],
  ['Bangladesh Agricultural University', 'Mymensingh Sadar', 'Mymensingh'],
  ['Notre Dame College', 'Motijheel', 'Dhaka'],
  ['Dhaka College', 'New Market', 'Dhaka'],
  ['Holy Cross College', 'Tejgaon', 'Dhaka'],
  ['Viqarunnisa Noon School and College', 'Bailey Road', 'Dhaka'],
  ['Ideal School and College', 'Motijheel', 'Dhaka'],
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const cache = new Map();
let lastCall = 0;

function fromList(q) {
  const n = norm(q);
  const words = n.split(' ').filter((w) => w.length > 1);
  return KNOWN.filter(([name]) => {
    const nn = norm(name);
    const initials = nn.split(' ').filter((w) => !['of', 'and'].includes(w)).map((w) => w[0]).join('');
    return nn.includes(n) || initials === n.replace(/ /g, '') || (words.length > 1 && words.every((w) => nn.includes(w)));
  }).map(([name, area, city]) => ({ name, address: `${area}, ${city}`, city: city.split(',').pop().trim(), kind: 'university', source: 'list' }));
}

// Only places that OpenStreetMap marks as a school, college or university (or kindergarten) are kept.
const EDU = { school: 'school', college: 'college', university: 'university', kindergarten: 'school' };

async function fromMap(q, country = 'bd') {
  const key = `${country}:${norm(q)}`;
  if (cache.has(key)) return cache.get(key);
  const wait = 1100 - (Date.now() - lastCall);
  if (wait > 0) return []; // asked too quickly: the next keystroke will try again
  lastCall = Date.now();
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=${country}&limit=15&q=${encodeURIComponent(q)}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Campusly/1.0 (institution application form)', 'Accept-Language': 'en' } });
    clearTimeout(t);
    if (!r.ok) return [];
    const list = (await r.json()).filter((p) => (p.category === 'amenity' || p.class === 'amenity') && EDU[p.type]).map((p) => {
      const a = p.address || {};
      const area = a.suburb || a.neighbourhood || a.quarter || a.road || a.village || a.town || '';
      const city = a.city || a.town || a.state_district || a.county || a.state || '';
      return { name: p.name || String(p.display_name).split(',')[0], address: [area, city].filter(Boolean).join(', '), city: city.replace(/ (City|District|Division)$/, ''), kind: EDU[p.type], source: 'map' };
    }).filter((p) => p.name && p.address);
    cache.set(key, list);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return list;
  } catch {
    return [];
  }
}

async function search(q, country = 'bd') {
  const text = String(q || '').trim().slice(0, 80);
  const cc = /^[a-z]{2}$/.test(String(country).toLowerCase()) ? String(country).toLowerCase() : 'bd';
  if (text.length < 3) return [];
  const known = cc === 'bd' ? fromList(text) : [];
  const map = known.length >= 3 || process.env.PLACES_OFFLINE === 'true' ? [] : await fromMap(text, cc);
  const seen = new Set();
  return [...known, ...map].filter((p) => {
    const k = norm(p.name);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

module.exports = { search, fromList };
