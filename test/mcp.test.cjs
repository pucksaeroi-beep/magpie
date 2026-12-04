'use strict';
// The MCP server against a throwaway library with mock notes and a mock vault: token, access levels,
// folder / category scope, hidden secrets, approvals and locked notes.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { McpServer, normalize, totp } = require('../electron/mcp.cjs');
const { Library } = require('../electron/library.cjs');
const vault = require('../electron/vault.cjs');
const fmt = require('../electron/notefmt.cjs');
const mock = require('../electron/mock.cjs');

const PORT = 7499;

test('Markdown round trip keeps checklists, callouts, highlights and tables', () => {
  const md = '# T\n\n- [x] done\n- [ ] todo **b**\n\n> [!WARNING]\n> careful\n\nsome ==hi== text\n\n| a | b |\n| --- | --- |\n| 1 | 2 |';
  const html = fmt.markdownToHtml(md);
  assert.match(html, /<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done<\/p>/);
  assert.match(html, /<div data-callout="warning">/);
  assert.match(html, /<mark>hi<\/mark>/);
  assert.strictEqual(fmt.htmlToMarkdown(html), md);
});

test('TOTP matches the RFC 6238 test vector', () => {
  // RFC 6238 SHA-1 secret "12345678901234567890" in base32, T = 59 s → 94287082 (8 digits)
  const r = totp('otpauth://totp/x?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8', 59 * 1000);
  assert.strictEqual(r.code, '94287082');
});

test('MCP over HTTP', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magpie-mcp-'));
  const lib = new Library(dir);
  for (const n of mock.sampleNotes()) lib.saveNote({ ...n, text: fmt.htmlToText(n.html), trashedAt: null, locked: false });
  lib.saveFolders(mock.sampleFolders());
  const items = mock.sampleVaultItems().map((x) => vault.sanitizeItem(x));
  const dek = await vault.create(dir, 'test-master', items);
  let session = { dek, doc: vault.load(dir, dek) };
  // a locked note in the work folder
  lib.saveNote({ id: 'n-secret', title: 'โน้ตลับ', folderId: 'f-work', tags: [], locked: true, text: '', trashedAt: null, createdAt: 1, updatedAt: 1,
    enc: vault.sealJson(dek, { html: '<p>ข้อความลับ</p>', text: 'ข้อความลับ' }) });

  const settings = normalize({ enabled: true, port: PORT, token: 'tok' });
  const asked = [];             // approval prompts the client was shown
  const pwAsked = [];           // password prompts
  let unlockAnswer = () => null; // what the user types in the password prompt (null = cancel)
  let answer = 'once';          // how the user answers approval prompts: 'once' | 'grant' | false
  const changed = [];
  const server = new McpServer({
    settings: () => settings, lib: () => lib, vault: () => session,
    saveVault: (st) => vault.save(dir, st.dek, st.doc),
    unlock: async (pw) => (pw === 'test-master' ? ((session = { dek, doc: vault.load(dir, dek) }), { ok: true }) : { ok: false }),
    changed: (k, id) => changed.push([k, id]), activity: () => {},
  });
  await server.start();
  t.after(async () => { await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  const rpc = async (method, params, token = 'tok', extra = {}) => {
    const r = await fetch(`http://127.0.0.1:${PORT}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    return { status: r.status, body: r.status === 200 ? await r.json() : null };
  };
  const names = async () => (await rpc('tools/list')).body.result.tools.map((x) => x.name);

  // A client like Claude Code: a session that supports elicitation, tool calls answered as SSE.
  const H = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer tok' };
  let sid = null;
  const openSession = async (elicitation = true) => {
    const r = await fetch(`http://127.0.0.1:${PORT}/mcp`, { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: elicitation ? { elicitation: {} } : {} } }) });
    await r.text();
    return r.headers.get('mcp-session-id');
  };
  const call = async (name, args = {}, session = sid) => {
    sid ||= await openSession();
    session ||= sid;
    const r = await fetch(`http://127.0.0.1:${PORT}/mcp`, { method: 'POST', headers: { ...H, 'Mcp-Session-Id': session }, body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } }) });
    assert.match(r.headers.get('content-type'), /text\/event-stream/);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = ''; let result = null;
    while (!result) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const ev = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = ev.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('');
        if (!data) continue;
        const m = JSON.parse(data);
        if (m.method === 'elicitation/create') {
          let reply;
          if (m.params.requestedSchema.properties.password) {
            pwAsked.push(m.params.message);
            const pw = unlockAnswer();
            reply = pw == null ? { action: 'cancel' } : { action: 'accept', content: { password: pw } };
          } else {
            asked.push(m.params.message);
            reply = answer ? { action: 'accept', content: { allow_10_min: answer === 'grant' } } : { action: 'decline' };
          }
          await fetch(`http://127.0.0.1:${PORT}/mcp`, { method: 'POST', headers: { ...H, 'Mcp-Session-Id': session }, body: JSON.stringify({ jsonrpc: '2.0', id: m.id, result: reply }) });
        } else if (m.id === 9) result = m.result;
      }
    }
    return { error: !!result.isError, text: result.content[0].text, json: (() => { try { return JSON.parse(result.content[0].text); } catch { return null; } })() };
  };

  await t.test('token and origin', async () => {
    assert.strictEqual((await rpc('initialize', {}, null)).status, 401);
    assert.strictEqual((await rpc('initialize', {}, 'nope')).status, 401);
    assert.strictEqual((await rpc('initialize', {}, 'tok', { Origin: 'https://evil.example' })).status, 403);
    assert.strictEqual((await rpc('initialize', { protocolVersion: '2025-06-18' })).body.result.serverInfo.name, 'magpie');
  });

  await t.test('everything off by default', async () => {
    assert.deepStrictEqual(await names(), ['magpie_access']);
    assert.ok((await call('list_notes')).error);
    assert.ok((await call('list_vault_items')).error);
  });

  await t.test('notes read-only, limited to folders', async () => {
    settings.notes = { access: 'read', scope: 'custom', folders: ['f-work'], locked: false };
    const n = await names();
    assert.ok(n.includes('read_note') && !n.includes('create_note'));
    const list = (await call('list_notes')).json;
    assert.deepStrictEqual(list.notes.map((x) => x.id), ['n-meeting'], 'only the work folder, without the locked note');
    const note = (await call('read_note', { id: 'n-meeting' })).json;
    assert.match(note.markdown, /- \[x\] บี — ออกแบบหน้าใหม่/);
    assert.ok((await call('read_note', { id: 'n-welcome' })).error, 'note outside the folder scope');
    assert.ok((await call('read_note', { id: 'n-secret' })).error, 'locked notes are off');
    assert.ok((await call('create_note', { title: 'x' })).error, 'no writes on read-only');
  });

  await t.test('locked notes need the option and an unlocked vault', async () => {
    settings.notes.locked = true;
    assert.match((await call('read_note', { id: 'n-secret' })).json.markdown, /ข้อความลับ/);
    const keep = session; session = null;
    const r = await call('read_note', { id: 'n-secret' });
    assert.ok(r.error && /locked/.test(r.text));
    // the client asks the user for the master password (wrong first, then right)
    const tries = ['wrong-pass', 'test-master'];
    pwAsked.length = 0;
    unlockAnswer = () => tries.shift();
    assert.match((await call('read_note', { id: 'n-secret' })).json.markdown, /ข้อความลับ/);
    assert.strictEqual(pwAsked.length, 2);
    assert.match(pwAsked[1], /ไม่ถูกต้อง/);
    unlockAnswer = () => null;
    session = keep;
  });

  await t.test('notes write with approval', async () => {
    settings.notes = { access: 'write', scope: 'all', folders: [], locked: false };
    asked.length = 0;
    const c = (await call('create_note', { title: 'จาก AI', markdown: '- [ ] งานแรก\n\n> [!TIP]\n> ดีมาก', folder: 'ไอเดีย', tags: ['ai'] })).json;
    assert.strictEqual(asked.length, 1);
    const saved = lib.getNote(c.id);
    assert.strictEqual(saved.folderId, 'f-ideas');
    assert.match(saved.html, /data-type="taskItem"/);
    assert.match(saved.html, /data-callout="success"/);
    assert.match(saved.text, /งานแรก/);
    await call('update_note', { id: c.id, append_markdown: 'บรรทัดใหม่', title: 'จาก AI (แก้)' });
    assert.strictEqual(lib.getNote(c.id).title, 'จาก AI (แก้)');
    assert.match(lib.getNote(c.id).html, /บรรทัดใหม่/);
    answer = false;
    const d = await call('trash_note', { id: c.id });
    assert.ok(d.error && /declined/.test(d.text));
    assert.ok(!lib.getNote(c.id).trashedAt);
    answer = 'grant';
    await call('trash_note', { id: c.id });
    assert.ok(lib.getNote(c.id).trashedAt);
    answer = false; // granted for 10 minutes: no new prompt
    const n = asked.length;
    await call('update_note', { id: 'n-trip', pinned: true });
    assert.strictEqual(asked.length, n);
    assert.ok(lib.getNote('n-trip').pinned);
    assert.ok(changed.some(([k]) => k === 'notes'));
    server.grants = {};
  });

  await t.test('vault read without secrets', async () => {
    settings.vault = { access: 'read', scope: 'all', categories: [], secrets: false };
    const list = (await call('list_vault_items')).json;
    assert.strictEqual(list.total, items.length);
    assert.ok(!JSON.stringify(list).includes('Demo-Pass-1234!'), 'no password in the list');
    const gmail = list.items.find((x) => x.title.startsWith('Gmail'));
    const one = (await call('get_vault_item', { id: gmail.id })).json;
    assert.ok(!JSON.stringify(one).includes('Demo-Pass-1234!'));
    assert.ok(!JSON.stringify(one).includes('1111-2222'), 'item notes hidden too');
    assert.strictEqual(one.fields.find((f) => f.kind === 'email').value, 'demo.user@example.com');
    assert.ok(!(await names()).includes('create_vault_item'));
  });

  await t.test('vault secrets with approval, category scope', async () => {
    settings.vault = { access: 'read', scope: 'custom', categories: ['อีเมล'], secrets: true };
    const list = (await call('list_vault_items')).json;
    assert.deepStrictEqual(list.items.map((x) => x.category), ['อีเมล']);
    answer = false;
    assert.ok((await call('get_vault_item', { id: list.items[0].id })).error, 'declined');
    answer = 'once';
    const one = (await call('get_vault_item', { id: list.items[0].id })).json;
    assert.strictEqual(one.fields.find((f) => f.kind === 'password').value, 'Demo-Pass-1234!');
    assert.match(one.fields.find((f) => f.kind === 'totp').current_code.code, /^\d{6}$/);
    const bank = session.doc.items.find((x) => x.category === 'ธนาคาร');
    assert.ok((await call('get_vault_item', { id: bank.id })).error, 'outside the category scope');
  });

  await t.test('vault write', async () => {
    settings.vault = { access: 'write', scope: 'all', categories: [], secrets: false };
    const r = await call('create_vault_item', { title: 'Router', category: 'บ้าน', fields: [{ label: 'รหัสผ่าน', value: 'x', kind: 'password' }] });
    assert.ok(r.error, 'cannot set secrets without the secrets option');
    const ok = (await call('create_vault_item', { title: 'Router', category: 'บ้าน', fields: [{ label: 'IP', value: '192.168.1.1' }] })).json;
    settings.vault.secrets = true;
    await call('update_vault_item', { id: ok.id, fields: [{ label: 'รหัสผ่าน', value: 'n3w-pass', kind: 'password' }, { label: 'IP', value: '10.0.0.1' }] });
    const reloaded = vault.load(dir, dek).items.find((x) => x.id === ok.id);
    assert.deepStrictEqual(reloaded.fields.map((f) => [f.label, f.value, f.secret]), [['IP', '10.0.0.1', false], ['รหัสผ่าน', 'n3w-pass', true]]);
    await call('delete_vault_item', { id: ok.id });
    assert.ok(!vault.load(dir, dek).items.some((x) => x.id === ok.id));
  });

  await t.test('works while locked: a background session from the Keychain key', async () => {
    const keep = session;
    session = { dek, doc: vault.load(dir, dek), background: true };
    const acc = (await call('magpie_access')).json.vault;
    assert.strictEqual(acc.usable_now, true);
    assert.strictEqual(acc.unlocked_in_app, false);
    settings.vault = { access: 'write', scope: 'all', categories: [], secrets: true, whenLocked: true };
    const gmail = session.doc.items.find((x) => x.title.startsWith('Gmail'));
    assert.strictEqual((await call('get_vault_item', { id: gmail.id })).json.fields.find((f) => f.kind === 'password').value, 'Demo-Pass-1234!');
    const c = (await call('create_vault_item', { title: 'ตอนล็อก', fields: [{ label: 'PIN', value: '1234', kind: 'pin' }] })).json;
    assert.ok(vault.load(dir, dek).items.some((x) => x.id === c.id), 'saved with the background key');
    session = keep;
  });

  await t.test('a client without elicitation cannot pass an approval', async () => {
    settings.notes = { access: 'write', scope: 'all', folders: [], locked: false };
    const plain = await openSession(false);
    const r = await call('update_note', { id: 'n-trip', title: 'x' }, plain);
    assert.ok(r.error && /elicitation/.test(r.text));
    assert.notStrictEqual(lib.getNote('n-trip').title, 'x');
  });

  await t.test('locked vault', async () => {
    session = null;
    const r = await call('list_vault_items');
    assert.ok(r.error && /locked/.test(r.text));
    assert.strictEqual((await call('magpie_access')).json.vault.usable_now, false);
  });
});
