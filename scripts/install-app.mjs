// Copy the built Magpie.app into /Applications (no signing / developer account needed).
// Magpie was called NoteVault before 1.1, so the old NoteVault.app is removed (its data folder is kept and reused).
import { cpSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const rel = 'release';
const dir = readdirSync(rel).find((d) => d.startsWith('mac') && existsSync(join(rel, d, 'Magpie.app')));
if (!dir) { console.error('Magpie.app not found — run `npm run dist` first'); process.exit(1); }
const src = join(rel, dir, 'Magpie.app');
const dest = '/Applications/Magpie.app';
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
rmSync('/Applications/NoteVault.app', { recursive: true, force: true });
console.log('Installed →', dest);
