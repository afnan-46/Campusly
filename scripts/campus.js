// npm run campus: builds the site if it was never built, then starts the server in campus-server mode.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const has = (...p) => fs.existsSync(path.join(root, ...p));

if (!has('server', 'node_modules')) {
  console.error('Campusly is not installed yet. With internet on, run this once in the project folder: npm run install-all');
  process.exit(1);
}
if (!has('client', 'dist', 'index.html')) {
  if (!has('client', 'node_modules')) {
    console.error('The site is not built yet. With internet on, run this once in the project folder: npm run install-all');
    process.exit(1);
  }
  console.log('Building the site (only needed once)...');
  const build = spawnSync('npm run build', { cwd: path.join(root, 'client'), stdio: 'inherit', shell: true });
  if (build.status !== 0) process.exit(build.status || 1);
}
const server = spawnSync(process.execPath, ['src/index.js'], {
  cwd: path.join(root, 'server'), stdio: 'inherit', env: { ...process.env, CAMPUS_MODE: 'true' },
});
process.exit(server.status || 0);
