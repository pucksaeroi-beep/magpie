// Render build/icon.svg to build/icon.png (1024) and build/icon.icns. Run: npx electron scripts/render-icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {}); // keep running between renders

async function render(svg, size, out) {
  const w = new BrowserWindow({ width: size, height: size, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`)}</body></html>`));
  await new Promise((r) => setTimeout(r, 400));
  const img = (await w.webContents.capturePage({ x: 0, y: 0, width: size, height: size })).resize({ width: size, height: size });
  if (out) fs.writeFileSync(out, img.toPNG());
  w.destroy();
  return img;
}

app.whenReady().then(async () => {
  const root = path.join(__dirname, '..');
  const png = await render(fs.readFileSync(path.join(root, 'build/icon.svg'), 'utf8'), 1024, path.join(root, 'build/icon.png'));
  const set = path.join(require('os').tmpdir(), 'magpie.iconset');
  fs.rmSync(set, { recursive: true, force: true });
  fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(path.join(set, `icon_${s}x${s}.png`), png.resize({ width: s, height: s, quality: 'best' }).toPNG());
    fs.writeFileSync(path.join(set, `icon_${s}x${s}@2x.png`), png.resize({ width: s * 2, height: s * 2, quality: 'best' }).toPNG());
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(root, 'build/icon.icns')]);
  console.log('icons written');
  app.quit();
});
