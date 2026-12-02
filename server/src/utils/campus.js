// Campus-server mode (CAMPUS_MODE=true): Campusly runs on one computer inside the campus, without internet.
const os = require('os');

const isCampus = () => String(process.env.CAMPUS_MODE).toLowerCase() === 'true';

// This computer's addresses on local networks. 169.254.x.x means "not connected", so it is left out.
function localAddresses(interfaces = os.networkInterfaces()) {
  return Object.entries(interfaces).flatMap(([name, list]) => (list || [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => ({ name, address: a.address })));
}

// Removes the web fonts from the page: without internet, phones would wait for them. The built-in fonts are used instead.
const withoutWebFonts = (html) => html.replace(/\s*<link[^>]+https:\/\/fonts\.(googleapis|gstatic)\.com[^>]*>/g, '');

function printAddresses(port) {
  const list = localAddresses();
  console.log('\nCampus-server mode is on. No internet is needed.');
  if (!list.length) {
    console.log('This computer is not on any network yet. Join the campus Wi-Fi, then start Campusly again.\n');
    return;
  }
  console.log('Phones on the same Wi-Fi open this address in their browser:\n');
  list.forEach((a) => console.log(`  http://${a.address}:${port}   (${a.name})`));
  console.log('\nMore than one address? Use the one for the Wi-Fi the phones have joined. Help: docs/CAMPUS_SERVER.md\n');
}

module.exports = { isCampus, localAddresses, withoutWebFonts, printAddresses };
