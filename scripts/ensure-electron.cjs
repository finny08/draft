// Electron's installer can download its zip but fail to extract it on newer
// Node versions, leaving an app without its framework. Re-extract with ditto.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

if (process.platform !== 'darwin') process.exit(0);
const dir = path.join(__dirname, '..', 'node_modules', 'electron');
const framework = path.join(dir, 'dist', 'Electron.app', 'Contents', 'Frameworks', 'Electron Framework.framework');
if (fs.existsSync(framework) && fs.existsSync(path.join(dir, 'path.txt'))) process.exit(0);
const version = require(path.join(dir, 'package.json')).version;
const cache = path.join(os.homedir(), 'Library', 'Caches', 'electron');
const zip = fs.existsSync(cache) && fs.readdirSync(cache).map((d) => path.join(cache, d, `electron-v${version}-darwin-${process.arch}.zip`)).find((p) => fs.existsSync(p));
if (!zip) { console.warn('[draft] Electron zip not found in cache; run `node node_modules/electron/install.js` first.'); process.exit(0); }
fs.rmSync(path.join(dir, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'dist'));
execFileSync('ditto', ['-x', '-k', zip, path.join(dir, 'dist')]);
fs.writeFileSync(path.join(dir, 'path.txt'), 'Electron.app/Contents/MacOS/Electron');
console.log('[draft] Re-extracted Electron', version);
