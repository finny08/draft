// Renders scripts/icon.html to build/icon.png (1024²) and build/icon.icns.
// Run with: npx electron scripts/make-icon.cjs [ellipseColor] [outName]
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const color = process.argv[2] || '#f4f4f2';
const out = path.join(__dirname, '..', 'build', process.argv[3] || 'icon');

app.whenReady().then(async () => {
  const html = fs.readFileSync(path.join(__dirname, 'icon.html'), 'utf8').replace('stroke="ELL"', `stroke="${color}"`);
  const tmp = path.join(__dirname, '.icon-render.html');
  fs.writeFileSync(tmp, html);
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  win.webContents.setZoomFactor(1);
  await win.loadFile(tmp);
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 300)))');
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(`${out}.png`, img.resize({ width: 1024, height: 1024, quality: 'best' }).toPNG());
  fs.unlinkSync(tmp);
  if (process.argv[4] !== 'png-only') {
    const set = `${out}.iconset`;
    fs.rmSync(set, { recursive: true, force: true }); fs.mkdirSync(set);
    for (const s of [16, 32, 128, 256, 512]) {
      execFileSync('sips', ['-z', String(s), String(s), `${out}.png`, '--out', path.join(set, `icon_${s}x${s}.png`)], { stdio: 'ignore' });
      execFileSync('sips', ['-z', String(s * 2), String(s * 2), `${out}.png`, '--out', path.join(set, `icon_${s}x${s}@2x.png`)], { stdio: 'ignore' });
    }
    execFileSync('iconutil', ['-c', 'icns', set, '-o', `${out}.icns`]);
    fs.rmSync(set, { recursive: true, force: true });
  }
  console.log('wrote', `${out}.png`);
  app.quit();
});
