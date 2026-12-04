'use strict';
// Magpie's MCP server (Streamable HTTP, JSON responses) on 127.0.0.1, for AI clients such as Claude Code.
//
// Closed until the user turns it on. Notes and the password vault each get their own access level:
//   notes   access off | read | write    scope all | custom (ticked folders)    locked notes: off unless allowed
//   vault   access off | read | write    scope all | custom (ticked categories)
//           secrets: off = passwords, PINs, card numbers, 2FA seeds and item notes stay hidden (and can't be set)
// The vault must be unlocked in the app, unless the user turned on "works while locked": then the main process
// keeps the vault key in the macOS Keychain (safeStorage) and opens the vault just for AI calls. The key never leaves the main process. Optional native prompts before
// every change and before any secret is shown, with "allow for 10 minutes".
const http = require('http');
const crypto = require('crypto');
const fmt = require('./notefmt.cjs');
const vault = require('./vault.cjs');

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PORT = 7437;
const GRANT_MS = 10 * 60 * 1000;
const BUILTIN_TYPES = ['login', 'card', 'bank', 'wifi', 'identity', 'note', 'other'];
const KINDS = ['text', 'password', 'pin', 'email', 'url', 'phone', 'totp', 'multiline'];

/** Fill in defaults for config.mcp (also used by the settings UI). */
function normalize(m = {}) {
  const n = m.notes || {}; const v = m.vault || {};
  return {
    enabled: !!m.enabled,
    port: Math.max(1024, Math.min(65535, +m.port || DEFAULT_PORT)),
    token: m.token || crypto.randomBytes(18).toString('base64url'),
    confirmWrites: m.confirmWrites !== false,
    confirmSecrets: m.confirmSecrets !== false,
    notes: { access: ['read', 'write'].includes(n.access) ? n.access : 'off', scope: n.scope === 'custom' ? 'custom' : 'all',
      folders: Array.isArray(n.folders) ? n.folders.map(String) : [], locked: !!n.locked },
    vault: { access: ['read', 'write'].includes(v.access) ? v.access : 'off', scope: v.scope === 'custom' ? 'custom' : 'all',
      categories: Array.isArray(v.categories) ? v.categories.map(String) : [], secrets: !!v.secrets, whenLocked: !!v.whenLocked },
  };
}

class UserError extends Error {}
const denied = (msg) => { const e = new UserError(msg); e.denied = true; return e; };
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const nid = () => 'n' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');

// ---- TOTP (RFC 6238), same as src/vault/tools.js ----
function totp(value, now = Date.now()) {
  let secret = String(value || '').trim(); let digits = 6; let period = 30; let algo = 'sha1';
  if (secret.startsWith('otpauth://')) {
    try {
      const u = new URL(secret);
      secret = u.searchParams.get('secret') || ''; digits = +u.searchParams.get('digits') || 6; period = +u.searchParams.get('period') || 30;
      algo = (u.searchParams.get('algorithm') || 'SHA1').toLowerCase();
    } catch { /* raw secret */ }
  }
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += alpha.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < key.length; i++) key[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  if (!key.length) return null;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / period)));
  const sig = crypto.createHmac(['sha1', 'sha256', 'sha512'].includes(algo) ? algo : 'sha1', key).update(msg).digest();
  const off = sig[sig.length - 1] & 0xf;
  const bin = ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
  return { code: String(bin % 10 ** digits).padStart(digits, '0'), seconds_left: period - (Math.floor(now / 1000) % period) };
}

class McpServer {
  /**
   * deps: {
   *   settings() → config.mcp (normalized)        lib() → Library
   *   vault() → { dek, doc } | null (locked)       saveVault(st)  (persist st.doc after a change)
   *   confirm({ kind: 'write'|'secret', message, detail }) → Promise<'once'|'grant'|false>
   *   activity(entry)   changed(kind, id)   needUnlock()   version
   * }
   */
  constructor(deps) { this.deps = deps; this.server = null; this.grants = {}; }

  get s() { return normalize(this.deps.settings()); }

  start() {
    const { port } = this.s;
    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => this.handle(req, res).catch((e) => { try { res.writeHead(500); res.end(String(e.message)); } catch { /* closed */ } }));
      srv.once('error', reject);
      srv.listen(port, '127.0.0.1', () => { this.server = srv; this.port = port; resolve(port); });
    });
  }
  stop() { return new Promise((r) => { if (!this.server) return r(); this.server.close(() => r()); this.server.closeAllConnections?.(); this.server = null; }); }
  get running() { return !!this.server; }

  async handle(req, res) {
    const send = (code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(body == null ? '' : JSON.stringify(body)); };
    // this machine only, and never a web page in a browser (DNS rebinding / CSRF)
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return send(403, { error: 'forbidden host' });
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(403, { error: 'forbidden origin' });
    if (new URL(req.url, 'http://localhost').pathname !== '/mcp') return send(404, { error: 'not found — the endpoint is /mcp' });
    const got = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    const want = Buffer.from(this.s.token);
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return send(401, { error: 'missing or wrong token (Authorization: Bearer …)' }, { 'WWW-Authenticate': 'Bearer' });
    if (req.method === 'DELETE') return send(200, null);
    if (req.method !== 'POST') return send(405, null, { Allow: 'POST' });

    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 5e6) return send(413, { error: 'too large' }); }
    let msg;
    try { msg = JSON.parse(body); } catch { return send(400, rpcError(null, -32700, 'Parse error')); }
    const batch = Array.isArray(msg);
    const replies = [];
    for (const m of batch ? msg : [msg]) { const r = await this.rpc(m); if (r) replies.push(r); }
    if (!replies.length) return send(202, null);
    return send(200, batch ? replies : replies[0]);
  }

  async rpc(m) {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m && m.id != null ? rpcError(m.id, -32600, 'Invalid request') : null;
    const isNote = m.id === undefined || m.id === null;
    try {
      let result;
      switch (m.method) {
        case 'initialize': {
          const want = m.params?.protocolVersion;
          result = { protocolVersion: VERSIONS.includes(want) ? want : VERSIONS[1], capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'magpie', title: 'Magpie notes & password vault', version: this.deps.version || '0' }, instructions: INSTRUCTIONS };
          break;
        }
        case 'ping': result = {}; break;
        case 'tools/list': result = { tools: this.tools() }; break;
        case 'tools/call': result = await this.call(m.params?.name, m.params?.arguments || {}); break;
        case 'resources/list': result = { resources: [] }; break;
        case 'prompts/list': result = { prompts: [] }; break;
        default:
          if (m.method.startsWith('notifications/')) return null;
          return isNote ? null : rpcError(m.id, -32601, `Method not found: ${m.method}`);
      }
      return isNote ? null : { jsonrpc: '2.0', id: m.id, result };
    } catch (e) {
      return isNote ? null : rpcError(m.id, -32603, e.message);
    }
  }

  tools() {
    const { notes, vault: v } = this.s;
    const ro = { readOnlyHint: true }; const rw = { destructiveHint: false }; const del = { destructiveHint: true };
    const t = [{ name: 'magpie_access', title: 'What Magpie shares', description: 'What the user lets you do in Magpie: notes and vault access levels, scope, whether passwords are shared, and whether the vault is unlocked right now.', inputSchema: { type: 'object', properties: {} }, annotations: ro }];
    const folder = { type: 'string', description: 'Folder id or name. "" or "none" = notes without a folder.' };
    if (notes.access !== 'off') {
      t.push(
        { name: 'list_folders', title: 'List note folders', description: 'Note folders you may use, with how many notes each holds.', inputSchema: { type: 'object', properties: {} }, annotations: ro },
        { name: 'list_notes', title: 'List or search notes', description: 'Notes (newest first) with id, title, folder, tags and a snippet. query searches titles and text.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, folder, tag: { type: 'string' }, include_trash: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Default 50.' } } }, annotations: ro },
        { name: 'read_note', title: 'Read a note', description: 'The full note as Markdown (GFM; "> [!WARNING]" blocks are callouts, ==text== is a highlight). format "html" gives the stored HTML.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, format: { type: 'string', enum: ['markdown', 'html'] } }, required: ['id'] }, annotations: ro },
      );
      if (notes.access === 'write') {
        t.push(
          { name: 'create_note', title: 'Create a note', description: 'Create a note from Markdown.', inputSchema: { type: 'object', properties: { title: { type: 'string' }, markdown: { type: 'string' }, folder, tags: { type: 'array', items: { type: 'string' } }, pinned: { type: 'boolean' }, icon: { type: 'string', description: 'One emoji.' } }, required: ['title'] }, annotations: rw },
          { name: 'update_note', title: 'Update a note', description: 'Change a note. markdown replaces the whole body; append_markdown adds to the end. Other fields change only when given.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, markdown: { type: 'string' }, append_markdown: { type: 'string' }, folder, tags: { type: 'array', items: { type: 'string' } }, pinned: { type: 'boolean' }, icon: { type: 'string' } }, required: ['id'] }, annotations: rw },
          { name: 'trash_note', title: 'Move a note to the trash', description: 'Move a note to Magpie\'s trash (the user can restore it).', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: del },
        );
      }
    }
    if (v.access !== 'off') {
      const fields = { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'Existing field id (update only).' }, label: { type: 'string' }, value: { type: 'string' }, kind: { type: 'string', enum: KINDS }, new_label: { type: 'string', description: 'Rename (update only).' } } } };
      t.push(
        { name: 'unlock_vault', title: 'Ask the user to unlock the vault', description: 'Shows Magpie\'s unlock screen with a note that you are asking; the user types the master password or uses Touch ID in the app (never ask for it in chat). Waits up to 2 minutes. Other vault tools do this by themselves when the vault is locked.', inputSchema: { type: 'object', properties: { reason: { type: 'string', description: 'Short reason shown to the user.' } } }, annotations: ro },
        { name: 'list_vault_items', title: 'List password vault items', description: 'Vault items with id, title, type, category and their fields. Secret values (passwords, PINs, 2FA) are never in this list; use get_vault_item.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string' }, type: { type: 'string' } } }, annotations: ro },
        { name: 'get_vault_item', title: 'Get one vault item', description: v.secrets ? 'One vault item with all field values, including passwords, and the current 2FA code. The user may be asked to approve first.' : 'One vault item. The user does not share secret values (passwords, PINs, 2FA, item notes), so they come back hidden.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: ro },
        { name: 'list_vault_categories', title: 'List vault categories and types', description: 'Vault categories and item types (built-in and the user\'s own, with their default fields).', inputSchema: { type: 'object', properties: {} }, annotations: ro },
      );
      if (v.access === 'write') {
        t.push(
          { name: 'create_vault_item', title: 'Add a vault item', description: `Add an item to the password vault. type: ${BUILTIN_TYPES.join(', ')} or a user type id. Field kinds: ${KINDS.join(', ')}.${v.secrets ? '' : ' Secret kinds (password, pin, totp) are not allowed: the user does not share secrets.'}`, inputSchema: { type: 'object', properties: { title: { type: 'string' }, type: { type: 'string' }, category: { type: 'string' }, icon: { type: 'string' }, fields, notes: { type: 'string' }, favorite: { type: 'boolean' } }, required: ['title'] }, annotations: rw },
          { name: 'update_vault_item', title: 'Change a vault item', description: 'Change an item. fields are matched by id, then by label; unknown labels are added. remove_fields takes ids or labels. Other fields change only when given.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, type: { type: 'string' }, category: { type: 'string' }, icon: { type: 'string' }, fields, remove_fields: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' }, favorite: { type: 'boolean' } }, required: ['id'] }, annotations: rw },
          { name: 'delete_vault_item', title: 'Delete a vault item', description: 'Delete an item from the vault (a backup of the encrypted vault is kept on disk).', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: del },
        );
      }
    }
    return t;
  }

  async call(name, a) {
    const started = Date.now();
    const entry = { time: new Date().toISOString(), tool: name, target: '', ok: true };
    try {
      const out = await this.dispatch(name, a, entry);
      entry.ms = Date.now() - started;
      this.deps.activity?.(entry);
      return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] };
    } catch (e) {
      Object.assign(entry, { ok: false, error: e.message, denied: !!e.denied, ms: Date.now() - started });
      this.deps.activity?.(entry);
      return { content: [{ type: 'text', text: e.message }], isError: true };
    }
  }

  async ask(kind, message, detail) {
    const s = this.s;
    if (kind === 'write' && !s.confirmWrites) return;
    if (kind === 'secret' && !s.confirmSecrets) return;
    if ((this.grants[kind] || 0) > Date.now()) return;
    const r = await this.deps.confirm({ kind, message, detail });
    if (r === 'grant') this.grants[kind] = Date.now() + GRANT_MS;
    else if (!r) throw denied('The user declined this request.');
  }

  async dispatch(name, a, entry) {
    const s = this.s;
    if (name === 'magpie_access') {
      const st = this.deps.vault();
      return {
        notes: { access: s.notes.access, scope: s.notes.scope === 'custom' ? this.folderNames(s.notes.folders) : 'all folders', locked_notes: s.notes.locked },
        vault: { access: s.vault.access, scope: s.vault.scope === 'custom' ? s.vault.categories.map((c) => c || '(no category)') : 'all categories', passwords_shared: s.vault.secrets, unlocked_in_app: !!(st && !st.background), usable_now: !!st, works_while_locked: s.vault.whenLocked },
        approvals: { before_changes: s.confirmWrites, before_showing_passwords: s.confirmSecrets },
      };
    }
    if (['list_folders', 'list_notes', 'read_note', 'create_note', 'update_note', 'trash_note'].includes(name)) return this.notes(name, a, entry, s.notes);
    if (['unlock_vault', 'list_vault_items', 'get_vault_item', 'list_vault_categories', 'create_vault_item', 'update_vault_item', 'delete_vault_item'].includes(name)) return this.vault(name, a, entry, s.vault);
    throw new UserError(`Unknown tool: ${name}`);
  }

  /** The vault session; when locked, ask the user to unlock it in Magpie and wait (they type the password there, never here). */
  async session(why) {
    let st = this.deps.vault();
    if (st) return st;
    if (this.deps.requestUnlock && await this.deps.requestUnlock(why)) st = this.deps.vault();
    if (st) return st;
    this.deps.needUnlock?.();
    throw denied('The Magpie vault is locked and the user did not unlock it. Ask them to unlock it in Magpie (or call unlock_vault again when they are ready). Never ask for the master password in chat.');
  }

  // ---------------- notes ----------------
  folderNames(ids) {
    const fs = this.deps.lib().getFolders();
    return ids.map((id) => (id === '' ? '(no folder)' : fs.find((f) => f.id === id)?.name || id));
  }
  folderOk(p, folderId) { return p.scope !== 'custom' || p.folders.includes(folderId || ''); }
  noteOk(p, n) { return this.folderOk(p, n.folderId) && (!n.locked || p.locked); }
  resolveFolder(p, f) {
    if (f == null) return undefined;
    const key = String(f).trim();
    if (key === '' || key.toLowerCase() === 'none') { if (!this.folderOk(p, '')) throw denied('Notes without a folder are not shared.'); return null; }
    const all = this.deps.lib().getFolders();
    const hit = all.find((x) => x.id === key) || all.find((x) => x.name === key) || all.find((x) => x.name.toLowerCase() === key.toLowerCase());
    if (!hit) throw new UserError(`No folder "${key}". Use list_folders.`);
    if (!this.folderOk(p, hit.id)) throw denied(`Folder "${hit.name}" is not shared with AI clients.`);
    return hit.id;
  }
  getNote(p, id) {
    const n = this.deps.lib().getNote(String(id || ''));
    if (!n || !this.noteOk(p, n)) throw new UserError(`No note "${id}" (or it is not shared). Use list_notes.`);
    return n;
  }
  /** Body of a note, decrypting a locked one with the session key. */
  async body(n) {
    if (!n.locked) return { html: n.html || '', text: n.text || '' };
    const st = await this.session(`เปิดโน้ตที่ล็อก “${n.title || n.id}”`);
    return vault.openJson(st.dek, n.enc);
  }
  async saveNote(n, html, text) {
    if (n.locked) {
      const st = await this.session(`แก้โน้ตที่ล็อก “${n.title || n.id}”`);
      const { html: _h, ...meta } = n;
      return this.deps.lib().saveNote({ ...meta, text: '', enc: vault.sealJson(st.dek, { html, text }) });
    }
    const { enc, ...meta } = n;
    return this.deps.lib().saveNote({ ...meta, html, text });
  }

  async notes(name, a, entry, p) {
    if (p.access === 'off') throw denied('The user does not share notes.');
    const lib = this.deps.lib();
    const folders = lib.getFolders();
    const fname = (id) => (id ? folders.find((f) => f.id === id)?.name || id : null);
    if (name === 'list_folders') {
      const notes = lib.listNotes().filter((n) => !n.trashedAt && this.noteOk(p, n));
      const out = folders.filter((f) => this.folderOk(p, f.id)).map((f) => ({ id: f.id, name: f.name, icon: f.icon || undefined, notes: notes.filter((n) => n.folderId === f.id).length }));
      if (this.folderOk(p, '')) out.unshift({ id: '', name: '(no folder)', notes: notes.filter((n) => !n.folderId).length });
      return out;
    }
    if (name === 'list_notes') {
      let list = lib.listNotes().filter((n) => this.noteOk(p, n) && (a.include_trash ? true : !n.trashedAt));
      if (a.folder != null) { const fid = this.resolveFolder(p, a.folder); list = list.filter((n) => (n.folderId || null) === fid); }
      if (a.tag) list = list.filter((n) => (n.tags || []).some((t) => t.toLowerCase() === String(a.tag).toLowerCase()));
      const q = String(a.query || '').trim().toLowerCase();
      if (q) list = list.filter((n) => `${n.title || ''}\n${n.text || ''}\n${(n.tags || []).join(' ')}`.toLowerCase().includes(q));
      list.sort((x, y) => (y.pinned - x.pinned) || (y.updatedAt - x.updatedAt));
      const limit = Math.min(+a.limit || 50, 500);
      const snip = (n) => {
        const t = (n.text || '').replace(/\s+/g, ' ');
        if (!q) return t.slice(0, 160);
        const i = t.toLowerCase().indexOf(q);
        return i < 0 ? t.slice(0, 160) : (i > 60 ? '…' : '') + t.slice(Math.max(0, i - 60), i + 100);
      };
      return { total: list.length, notes: list.slice(0, limit).map((n) => ({ id: n.id, title: n.title || snip(n).slice(0, 60) || '(untitled)', folder: fname(n.folderId), tags: n.tags?.length ? n.tags : undefined, pinned: n.pinned || undefined, locked: n.locked || undefined, trashed: n.trashedAt ? true : undefined, updated: new Date(n.updatedAt).toISOString(), snippet: n.locked ? undefined : snip(n) })) };
    }
    if (name === 'read_note') {
      const n = this.getNote(p, a.id);
      entry.target = n.title || n.id;
      const b = await this.body(n);
      return { id: n.id, title: n.title || '', icon: n.icon || undefined, folder: fname(n.folderId), tags: n.tags || [], pinned: !!n.pinned, locked: !!n.locked, trashed: !!n.trashedAt,
        created: new Date(n.createdAt).toISOString(), updated: new Date(n.updatedAt).toISOString(),
        [a.format === 'html' ? 'html' : 'markdown']: a.format === 'html' ? b.html : fmt.htmlToMarkdown(b.html) };
    }
    if (p.access !== 'write') throw denied('Notes are read-only for AI clients.');
    if (name === 'create_note') {
      const folderId = a.folder != null ? this.resolveFolder(p, a.folder) : (this.folderOk(p, '') ? null : p.folders[0]);
      const html = fmt.markdownToHtml(a.markdown || '');
      const title = String(a.title || '').slice(0, 300);
      entry.target = title;
      await this.ask('write', `AI ต้องการสร้างโน้ต “${title}”`, `โฟลเดอร์: ${fname(folderId) || 'ไม่มีโฟลเดอร์'}\n\n${String(a.markdown || '').slice(0, 800)}`);
      const now = Date.now();
      const n = { id: nid(), title, icon: String(a.icon || '').slice(0, 16), html, text: fmt.htmlToText(html), folderId: folderId || null,
        tags: Array.isArray(a.tags) ? a.tags.map((x) => String(x).slice(0, 60)).slice(0, 30) : [], pinned: !!a.pinned, locked: false, trashedAt: null, createdAt: now, updatedAt: now };
      lib.saveNote(n);
      this.deps.changed?.('notes', n.id);
      return { id: n.id, title: n.title, folder: fname(n.folderId) };
    }
    const n = this.getNote(p, a.id);
    entry.target = n.title || n.id;
    if (name === 'trash_note') {
      await this.ask('write', `AI ต้องการย้ายโน้ต “${n.title || n.id}” ไปถังขยะ`, 'กู้คืนได้จากถังขยะใน Magpie');
      const b = await this.body(n);
      await this.saveNote({ ...n, trashedAt: Date.now(), pinned: false }, b.html, b.text);
      this.deps.changed?.('notes', n.id);
      return { id: n.id, trashed: true };
    }
    // update_note
    const patch = {};
    if (a.title != null) patch.title = String(a.title).slice(0, 300);
    if (a.icon != null) patch.icon = String(a.icon).slice(0, 16);
    if (a.folder !== undefined) patch.folderId = this.resolveFolder(p, a.folder) || null;
    if (Array.isArray(a.tags)) patch.tags = a.tags.map((x) => String(x).slice(0, 60)).slice(0, 30);
    if (a.pinned != null) patch.pinned = !!a.pinned;
    const old = await this.body(n);
    let html = old.html;
    if (a.markdown != null) html = fmt.markdownToHtml(a.markdown);
    if (a.append_markdown) html = (html || '') + fmt.markdownToHtml(a.append_markdown);
    const what = [patch.title != null && `ชื่อ → “${patch.title}”`, patch.folderId !== undefined && `ย้ายไป ${fname(patch.folderId) || 'ไม่มีโฟลเดอร์'}`,
      patch.tags && `แท็ก: ${patch.tags.join(', ')}`, patch.pinned != null && (patch.pinned ? 'ปักหมุด' : 'เลิกปักหมุด'),
      a.markdown != null && `เขียนเนื้อหาใหม่ทั้งหมด:\n${String(a.markdown).slice(0, 600)}`, a.append_markdown && `ต่อท้าย:\n${String(a.append_markdown).slice(0, 600)}`].filter(Boolean);
    await this.ask('write', `AI ต้องการแก้โน้ต “${n.title || n.id}”`, what.join('\n') || '(ไม่มีการเปลี่ยนแปลง)');
    const meta = await this.saveNote({ ...n, ...patch, updatedAt: Date.now() }, html, fmt.htmlToText(html));
    this.deps.changed?.('notes', n.id);
    return { id: n.id, title: meta.title, folder: fname(meta.folderId), updated: true };
  }

  // ---------------- vault ----------------
  async vault(name, a, entry, p) {
    if (p.access === 'off') throw denied('The user does not share the password vault.');
    if (name === 'unlock_vault') {
      if (this.deps.vault() && !this.deps.vault().background) return { unlocked: true, note: 'Already unlocked.' };
      if (!this.deps.requestUnlock || !(await this.deps.requestUnlock(String(a.reason || '').slice(0, 200)))) throw denied('The user did not unlock the vault (cancelled or timed out).');
      return { unlocked: true };
    }
    const st = await this.session(name === 'get_vault_item' ? 'ดูรายการในตู้เซฟ' : 'ใช้ตู้เซฟ');
    const doc = st.doc;
    const userTypes = doc.types || [];
    const typeLabel = (id) => userTypes.find((t) => t.id === id)?.label || id;
    const inScope = (it) => p.scope !== 'custom' || p.categories.includes(it.category || '');
    const find = (id) => { const it = doc.items.find((x) => x.id === id); if (!it || !inScope(it)) throw new UserError(`No vault item "${id}" (or it is not shared). Use list_vault_items.`); return it; };
    const shape = (it, reveal) => ({
      id: it.id, title: it.title, type: typeLabel(it.type), type_id: it.type, category: it.category || '', icon: it.icon || undefined, favorite: it.favorite || undefined,
      fields: it.fields.map((f) => {
        const o = { id: f.id, label: f.label, kind: f.kind };
        if (!f.secret) o.value = f.value;
        else if (reveal) { o.value = f.value; if (f.kind === 'totp' && f.value) o.current_code = totp(f.value); }
        else o.value = f.value ? '(hidden)' : '';
        return o;
      }),
      notes: reveal ? it.notes : (it.notes ? '(hidden)' : ''),
      updated: new Date(it.updatedAt).toISOString(),
    });

    if (name === 'list_vault_categories') {
      const cats = [...new Set([...(doc.categories || []), ...doc.items.map((i) => i.category || '')])].filter((c) => p.scope !== 'custom' || p.categories.includes(c));
      return { categories: cats.map((c) => ({ name: c || '(no category)', items: doc.items.filter((i) => (i.category || '') === c).length })),
        types: [...BUILTIN_TYPES.map((id) => ({ id, builtin: true })), ...userTypes.map((t) => ({ id: t.id, label: t.label, icon: t.icon, fields: t.fields.map(([label, kind]) => ({ label, kind })) }))] };
    }
    if (name === 'list_vault_items') {
      let list = doc.items.filter(inScope);
      if (a.category != null) list = list.filter((i) => (i.category || '') === String(a.category).replace(/^\(no category\)$/, ''));
      if (a.type) list = list.filter((i) => i.type === a.type || typeLabel(i.type) === a.type);
      const q = String(a.query || '').trim().toLowerCase();
      if (q) list = list.filter((i) => `${i.title}\n${i.category}\n${i.fields.filter((f) => !f.secret).map((f) => f.value).join('\n')}`.toLowerCase().includes(q));
      return { total: list.length, items: list.map((i) => shape(i, false)) };
    }
    if (name === 'get_vault_item') {
      const it = find(a.id);
      entry.target = it.title;
      const secrets = it.fields.filter((f) => f.secret && f.value);
      let reveal = false;
      if (p.secrets && (secrets.length || it.notes)) {
        await this.ask('secret', `AI ขอดูรหัสผ่านของ “${it.title}”`, `ช่องลับ: ${secrets.map((f) => f.label).join(', ') || '-'}${it.notes ? '\nรวมบันทึกของรายการนี้' : ''}`);
        reveal = true;
        entry.secrets = true;
      }
      return { ...shape(it, reveal), ...(p.secrets ? {} : { note: 'The user does not share secret values with AI clients.' }) };
    }
    if (p.access !== 'write') throw denied('The vault is read-only for AI clients.');
    const typeIds = userTypes.map((t) => t.id);
    const checkCategory = (c) => { if (p.scope === 'custom' && !p.categories.includes(c || '')) throw denied(`Category "${c || '(no category)'}" is not shared with AI clients.`); };
    const secretKind = (k) => ['password', 'pin', 'totp'].includes(k);

    if (name === 'create_vault_item') {
      const fields = (Array.isArray(a.fields) ? a.fields : []).map((f) => ({ label: String(f.label || ''), value: String(f.value ?? ''), kind: KINDS.includes(f.kind) ? f.kind : 'text' }));
      if (!p.secrets && (fields.some((f) => secretKind(f.kind)) || a.notes)) throw denied('The user does not share secrets, so you cannot set passwords, PINs, 2FA seeds or item notes.');
      checkCategory(a.category || '');
      const it = vault.sanitizeItem({ type: a.type, title: a.title, category: a.category, icon: a.icon, fields, notes: a.notes, favorite: a.favorite }, typeIds);
      entry.target = it.title;
      await this.ask('write', `AI ต้องการเพิ่ม “${it.title}” ในตู้เซฟ`, `หมวด: ${it.category || '-'}\nช่อง: ${it.fields.map((f) => f.label + (f.secret ? ' (ลับ)' : '')).join(', ') || '-'}`);
      doc.items.unshift(it);
      this.deps.saveVault(st);
      this.deps.changed?.('vault', it.id);
      return { id: it.id, title: it.title, created: true };
    }
    const it = find(a.id);
    entry.target = it.title;
    if (name === 'delete_vault_item') {
      await this.ask('write', `AI ต้องการลบ “${it.title}” ออกจากตู้เซฟ`, 'ลบแล้วกู้คืนจากในแอปไม่ได้ (มีไฟล์สำรองแบบเข้ารหัสในโฟลเดอร์ข้อมูล)');
      doc.items = doc.items.filter((x) => x.id !== it.id);
      this.deps.saveVault(st);
      this.deps.changed?.('vault', it.id);
      return { id: it.id, deleted: true };
    }
    // update_vault_item
    const next = JSON.parse(JSON.stringify(it));
    const changes = [];
    for (const k of ['title', 'category', 'icon', 'type']) if (a[k] != null) { next[k] = String(a[k]); changes.push(`${k}: ${k === 'type' ? typeLabel(a[k]) : a[k]}`); }
    if (a.favorite != null) next.favorite = !!a.favorite;
    if (a.notes != null) {
      if (!p.secrets) throw denied('The user does not share secrets, so you cannot change item notes.');
      next.notes = String(a.notes); changes.push('บันทึก');
    }
    const match = (key) => next.fields.find((f) => f.id === key) || next.fields.find((f) => f.label === key) || next.fields.find((f) => f.label.toLowerCase() === String(key).toLowerCase());
    for (const f of Array.isArray(a.fields) ? a.fields : []) {
      const cur = match(f.id || f.label);
      const kind = KINDS.includes(f.kind) ? f.kind : cur?.kind || 'text';
      const secret = secretKind(kind) || cur?.secret;
      if (secret && !p.secrets && (f.value != null || !cur)) throw denied(`The user does not share secrets, so you cannot set "${f.label || cur?.label}".`);
      if (cur) {
        if (f.value != null) cur.value = String(f.value);
        if (f.kind) cur.kind = kind;
        if (f.new_label) cur.label = String(f.new_label);
        changes.push(`ช่อง ${cur.label}${secret ? ' (ลับ)' : ''}`);
      } else {
        next.fields.push({ label: String(f.label || ''), value: String(f.value ?? ''), kind });
        changes.push(`เพิ่มช่อง ${f.label}${secret ? ' (ลับ)' : ''}`);
      }
    }
    for (const key of Array.isArray(a.remove_fields) ? a.remove_fields : []) {
      const cur = match(key);
      if (!cur) continue;
      if (cur.secret && !p.secrets) throw denied(`The user does not share secrets, so you cannot remove "${cur.label}".`);
      next.fields = next.fields.filter((f) => f !== cur);
      changes.push(`ลบช่อง ${cur.label}`);
    }
    checkCategory(next.category || '');
    await this.ask('write', `AI ต้องการแก้ “${it.title}” ในตู้เซฟ`, changes.join('\n') || '(ไม่มีการเปลี่ยนแปลง)');
    const clean = vault.sanitizeItem(next, typeIds);
    clean.createdAt = it.createdAt;
    doc.items[doc.items.indexOf(it)] = clean;
    this.deps.saveVault(st);
    this.deps.changed?.('vault', clean.id);
    return { id: clean.id, title: clean.title, updated: true };
  }
}

const INSTRUCTIONS = `Magpie is the user's local notes app with an encrypted password vault. The user decides what you may see: notes and the vault each are off, read-only or read & write, possibly limited to some folders or categories; passwords are shared only if the user allowed it.
Call magpie_access first to see what is shared. Notes come and go as Markdown (GFM, "> [!INFO]" callouts, ==highlight==, "- [ ]" checklists). Vault tools need the vault unlocked: when it is locked, Magpie shows its unlock screen and waits for the user to type the master password or use Touch ID there (unlock_vault does only that). Never ask for the master password in chat. Some calls may wait for the user to approve them in Magpie. If a call is denied, tell the user what you needed rather than working around it. Never repeat passwords back to the user unless they asked for them.`;

module.exports = { McpServer, normalize, totp, DEFAULT_PORT };
