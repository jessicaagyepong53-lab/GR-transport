// Run from your project folder:   node check-files.js
// Lists every file your server code requires that does not exist on disk.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'server');
if (!fs.existsSync(root)) { console.log('Run this from the project folder that contains the "server" folder.'); process.exit(1); }

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(dir, e.name)))
                    : (e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
}
function exists(base) {
  return [base, base + '.js', base + '.json', path.join(base, 'index.js')].some(p => fs.existsSync(p) && fs.statSync(p).isFile());
}

const missing = new Map();
for (const file of [path.join(__dirname, 'server.js'), ...walk(root)]) {
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    const target = path.resolve(path.dirname(file), m[1]);
    if (!exists(target)) {
      const rel = path.relative(__dirname, target).replace(/\\/g, '/') + '.js';
      if (!missing.has(rel)) missing.set(rel, []);
      missing.get(rel).push(path.relative(__dirname, file).replace(/\\/g, '/'));
    }
  }
}

if (!missing.size) { console.log('\n  ✓ Every file your server needs is present.\n'); process.exit(0); }
console.log('\n  ✗ MISSING FILES (' + missing.size + '):\n');
for (const [f, users] of missing) console.log('   - ' + f + '\n       needed by: ' + [...new Set(users)].join(', '));
console.log('\n  Restore these from your backup / Recycle Bin / git history, or send this list to Claude.\n');
process.exit(1);
