// Settings → "AI (MCP)": turn the MCP server on, connect a client, and choose what AI clients may see.
import { h, icon, add, clear, toast, fmtDate } from './ui/h.js';

const nv = window.nv;
const ACCESS = [['off', 'ปิด'], ['read', 'อ่านอย่างเดียว'], ['write', 'อ่านและแก้ไข']];
const TOOL_TH = {
  magpie_access: 'ดูสิทธิ์', list_folders: 'ดูโฟลเดอร์', list_notes: 'ค้นโน้ต', read_note: 'อ่านโน้ต', create_note: 'สร้างโน้ต', update_note: 'แก้โน้ต', trash_note: 'ทิ้งโน้ต',
  list_vault_items: 'ดูรายการตู้เซฟ', get_vault_item: 'เปิดรายการตู้เซฟ', list_vault_categories: 'ดูหมวดตู้เซฟ', create_vault_item: 'เพิ่มในตู้เซฟ', update_vault_item: 'แก้ในตู้เซฟ', delete_vault_item: 'ลบจากตู้เซฟ',
};

/**
 * @param body  element to draw into
 * @param ctx   { folders: [{id,name,icon}], categories: string[] | null (null = vault locked), row(label, control, hint) }
 */
export async function drawMcp(body, ctx) {
  let m = await nv.mcp.state();
  let showToken = false;
  let client = 'code';
  const { row } = ctx;

  async function set(patch) {
    try { m = await nv.mcp.set(patch); } catch (e) { toast(e.message, 'error'); }
    if (m.error) toast(m.error, 'error');
    draw();
  }
  const select = (value, options, onChange) => {
    const el = h('select', { class: 'input' }, options.map(([v, l]) => h('option', { value: v, selected: value === v }, l)));
    el.addEventListener('change', () => onChange(el.value));
    return el;
  };
  const sw = (checked, onChange, disabled = false) => {
    const c = h('input', { type: 'checkbox', class: 'switch', checked, disabled });
    c.addEventListener('change', () => onChange(c.checked));
    return c;
  };
  const chips = (all, picked, onChange) => h('div', { class: 'mcp-chips' }, all.map(([v, label]) => {
    const on = picked.includes(v);
    return h('button', { class: 'mcp-chip' + (on ? ' on' : ''), onclick: () => onChange(on ? picked.filter((x) => x !== v) : [...picked, v]) }, on ? icon('check') : null, label);
  }));
  const section = (title, ic) => h('div', { class: 'mcp-sec' }, icon(ic), title);

  async function draw() {
    const log = await nv.mcp.activity();
    clear(body);
    const status = m.enabled && m.running
      ? h('span', { class: 'mcp-state on' }, h('i'), 'เปิดอยู่ · ', h('code', {}, m.url))
      : h('span', { class: 'mcp-state' }, h('i'), 'ปิดอยู่ — AI เชื่อมต่อไม่ได้');
    add(body,
      h('p', { class: 'set-hint muted' }, 'ให้ AI อย่าง Claude Code อ่านหรือแก้โน้ตและตู้เซฟผ่าน MCP ได้ เซิร์ฟเวอร์ฟังเฉพาะในเครื่องนี้ (127.0.0.1) และต้องใช้โทเคน'),
      row('เปิดให้ AI เชื่อมต่อ', sw(m.enabled, (v) => set({ enabled: v })), status),
    );
    // connect a client
    const cmd = client === 'code'
      ? `claude mcp add --transport http magpie ${m.url} --header "Authorization: Bearer ${m.token}"`
      : JSON.stringify({ mcpServers: { magpie: { type: 'http', url: m.url, headers: { Authorization: `Bearer ${m.token}` } } } }, null, 2);
    const port = h('input', { class: 'input mcp-port', type: 'number', min: 1024, max: 65535, value: m.port });
    port.addEventListener('change', () => set({ port: +port.value }));
    add(body,
      h('div', { class: 'mcp-connect' },
        h('div', { class: 'mcp-connect-head' },
          h('div', { class: 'seg small' }, [['code', 'Claude Code'], ['json', 'แอปอื่น (JSON)']].map(([k, l]) => h('button', { class: client === k ? 'on' : '', onclick: () => { client = k; draw(); } }, l))),
          h('span', { style: { flex: 1 } }),
          h('label', { class: 'muted mcp-port-l' }, 'พอร์ต', port)),
        h('pre', { class: 'mcp-cmd' }, showToken ? cmd : cmd.split(m.token).join('•'.repeat(12))),
        h('div', { class: 'set-actions' },
          h('button', { class: 'btn small', onclick: () => { nv.clip.copy(cmd, 0); toast(client === 'code' ? 'คัดลอกแล้ว — วางใน Terminal' : 'คัดลอกแล้ว'); } }, icon('copy'), 'คัดลอก'),
          h('button', { class: 'btn small ghost', onclick: () => { showToken = !showToken; draw(); } }, icon(showToken ? 'eyeOff' : 'eye'), showToken ? 'ซ่อนโทเคน' : 'แสดงโทเคน'),
          h('button', { class: 'btn small ghost', title: 'AI ที่ตั้งค่าไว้แล้วต้องเชื่อมใหม่', onclick: () => set({ regenerateToken: true }).then(() => toast('สร้างโทเคนใหม่แล้ว — ตั้งค่า AI ใหม่ด้วย')) }, icon('refresh'), 'สร้างโทเคนใหม่'))),
    );

    // notes
    const n = m.notes;
    const folderList = [['', 'ไม่มีโฟลเดอร์'], ...ctx.folders.map((f) => [f.id, `${f.icon || '📁'} ${f.name}`])];
    add(body, section('โน้ต', 'notes'),
      row('AI ทำอะไรกับโน้ตได้', select(n.access, ACCESS, (v) => set({ notes: { access: v } }))));
    if (n.access !== 'off') {
      add(body,
        row('โฟลเดอร์ที่ให้เห็น', select(n.scope, [['all', 'ทุกโฟลเดอร์'], ['custom', 'เลือกเอง']], (v) => set({ notes: { scope: v } }))),
        n.scope === 'custom' ? chips(folderList, n.folders, (v) => set({ notes: { folders: v } })) : null,
        row('รวมโน้ตที่ล็อกไว้', sw(n.locked, (v) => set({ notes: { locked: v } })), 'อ่านได้เฉพาะตอนตู้เซฟปลดล็อกอยู่'));
    }

    // vault
    const v = m.vault;
    add(body, section('ตู้เซฟรหัสผ่าน', 'vault'),
      row('AI ทำอะไรกับตู้เซฟได้', select(v.access, ACCESS, (x) => set({ vault: { access: x } })), v.whenLocked && m.keyStored ? 'ใช้ได้ตลอด แม้ตู้เซฟล็อกอยู่' : 'ถ้าตู้เซฟล็อกอยู่ AI จะขอรหัสผ่านหลักผ่าน MCP (รหัสส่งตรงถึง Magpie ไม่ผ่าน AI)'));
    if (v.access !== 'off') {
      const cats = ctx.categories;
      const catList = [['', 'ไม่มีหมวด'], ...[...new Set([...(cats || []), ...v.categories.filter(Boolean)])].map((c) => [c, c])];
      add(body,
        row('ใช้ได้แม้ตู้เซฟล็อกอยู่', sw(v.whenLocked && m.keyStored, (x) => set({ vault: { whenLocked: x } }), !(v.whenLocked && m.keyStored) && !ctx.unlocked),
          v.whenLocked && m.keyStored ? 'เก็บกุญแจตู้เซฟไว้ใน Keychain ของ Mac — ใครมีโทเคนก็ใช้ได้ขณะแอปเปิดอยู่' : ctx.unlocked ? 'เก็บกุญแจตู้เซฟไว้ใน Keychain ให้ AI เปิดได้เองโดยไม่ต้องปลดล็อก' : 'ปลดล็อกตู้เซฟก่อนจึงเปิดตัวเลือกนี้ได้'),
        row('ให้เห็นรหัสผ่าน', sw(v.secrets, (x) => set({ vault: { secrets: x } })), 'รหัสผ่าน, PIN, เลขบัตร, 2FA และบันทึกในรายการ — ถ้าปิด AI เห็นแค่ชื่อและช่องทั่วไป'),
        row('หมวดที่ให้เห็น', select(v.scope, [['all', 'ทุกหมวด'], ['custom', 'เลือกเอง']], (x) => set({ vault: { scope: x } }))),
        v.scope === 'custom' ? chips(catList, v.categories, (x) => set({ vault: { categories: x } })) : null,
        v.scope === 'custom' && !cats ? h('p', { class: 'set-hint muted' }, 'ปลดล็อกตู้เซฟเพื่อเลือกจากหมวดทั้งหมด') : null);
    }

    // approvals
    add(body, section('ขออนุญาตก่อน', 'shield'),
      row('ก่อน AI สร้าง แก้ หรือลบ', sw(m.confirmWrites, (x) => set({ confirmWrites: x })), 'AI จะถามคุณผ่าน MCP ในแอป AI (เช่น Claude Code) — ติ๊ก “อนุญาตต่อเนื่อง 10 นาที” ได้'),
      row('ก่อน AI ดูรหัสผ่าน', sw(m.confirmSecrets, (x) => set({ confirmSecrets: x }), !(v.access !== 'off' && v.secrets))));

    // activity
    add(body, section('ล่าสุด', 'refresh'),
      log.length ? h('div', { class: 'mcp-log' }, log.slice(0, 12).map((e) => h('div', { class: 'mcp-log-row' + (e.ok ? '' : e.denied ? ' denied' : ' err'), title: e.error || '' },
        h('span', { class: 'muted' }, fmtDate(new Date(e.time).getTime())),
        h('span', {}, TOOL_TH[e.tool] || e.tool),
        h('span', { class: 'mcp-log-target' }, e.target || ''),
        h('span', { class: 'mcp-log-res' }, e.ok ? (e.secrets ? '🔑 ดูรหัสผ่าน' : '✓') : e.denied ? 'ถูกปฏิเสธ' : 'ผิดพลาด'))))
        : h('p', { class: 'set-hint muted' }, 'ยังไม่มี AI เรียกใช้'));
  }
  await draw();
}
