// Copy the built Magpie.app into /Applications (no signing / developer account needed).
// Magpie was called NoteVault before 1.1, so the old NoteVault.app is removed (its data folder is kept and reused).
import { cpSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const rel = 'release';
const dir = readdirSync(rel).find((d) => d.startsWith('mac') && existsSync(join(rel, d, 'Magpie.app')));
if (!dir) { console.error('Magpie.app not found — run `npm run dist` first'); process.exit(1); }
const src = join(rel, dir, 'Magpie.app');
const dest = '/Applications/Magpie.app';
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
// Sign with the owner's self-signed identity when it is there: the signature then stays the same across builds,
// so the Keychain items (Touch ID key, AI access while locked) keep working without a password prompt after updates.
const ID = 'Local Mac Apps Code Signing';
let haveId = false;
try { haveId = execFileSync('security', ['find-identity', '-p', 'codesigning'], { encoding: 'utf8' }).includes(ID); } catch { /* no keychain access */ }
execFileSync('codesign', ['--force', '--deep', '--sign', haveId ? ID : '-', dest], { stdio: 'inherit' });
console.log('Signed with', haveId ? ID : 'an ad-hoc signature');
rmSync('/Applications/NoteVault.app', { recursive: true, force: true });
console.log('Installed →', dest);
