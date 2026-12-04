<div align="center">

<img src="build/icon.png" width="128" alt="Magpie icon" />

# Magpie

**Rich notes + an encrypted password vault for macOS. Local-first, offline, yours.**

<sub>Formerly NoteVault. Like a magpie, it collects your precious things and hides them well.</sub>

Word-level formatting · Confluence-style blocks · real Markdown · AES-256 password vault — in one fast native-feeling app.

![macOS](https://img.shields.io/badge/macOS-11%2B-000?logo=apple&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-47848F?logo=electron&logoColor=white)
![TipTap](https://img.shields.io/badge/editor-TipTap%20%2F%20ProseMirror-6a5cff)
![Local](https://img.shields.io/badge/data-stays%20on%20your%20Mac-success)
![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-a855f7)
![Encryption](https://img.shields.io/badge/vault-AES--256--GCM%20%2B%20scrypt-blue)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

<a href="https://github.com/pucksaeroi-beep/magpie/releases/latest/download/Magpie-mac-arm64.dmg"><img src="https://img.shields.io/badge/Download%20for%20macOS-Apple%20Silicon-000?style=for-the-badge&logo=apple&logoColor=white" alt="Download Magpie for macOS" height="40" /></a>

<sub>No build needed · free · <a href="#%EF%B8%8F-download">first-launch steps</a> · <a href="https://github.com/pucksaeroi-beep/magpie/releases">all releases</a></sub>

[Download](#%EF%B8%8F-download) · [Features](#-features) · [AI access (MCP)](#-ai-access-mcp) · [Install](#-install) · [Shortcuts](#%EF%B8%8F-keyboard-shortcuts) · [Security](#-security-model) · [ภาษาไทย](#-ภาษาไทย)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png" />
  <img src="docs/screenshots/hero.png" alt="Magpie — notes view" width="100%" />
</picture>

</div>

---

## ⬇️ Download

1. **[Download Magpie-mac-arm64.dmg](https://github.com/pucksaeroi-beep/magpie/releases/latest/download/Magpie-mac-arm64.dmg)** for Macs with Apple Silicon (M1 or newer). On an Intel Mac, [build it from source](#-install).
2. Open the DMG and drag **Magpie** into **Applications**.
3. The first time you open it, macOS blocks it because the app is not notarized by Apple. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. You only do this once.
   Or run this in Terminal: `xattr -dr com.apple.quarantine /Applications/Magpie.app`

## Why Magpie?

Apple Notes is lovely but hard to customise. Notion and Confluence are powerful but live in the cloud. Magpie gives you the **editing power of Word + Confluence + Markdown** and a **built-in password manager**, while keeping every byte on your own disk.

- 🖥️ **A real Mac app.** Vibrancy sidebar, native menus, traffic lights, light and dark mode.
- 🔌 **No cloud, no account.** It never phones home. The optional MCP server for AI listens only on `127.0.0.1` and is off until you turn it on.
- 🤖 **AI access you control.** Let Claude Code (or any MCP client) read or edit your notes and vault, with per-folder and per-category scope, and passwords shared only if you say so.
- 🧑‍💻 **No Apple Developer account and no Xcode.** Build it yourself with Node.
- 📁 **Plain files.** One JSON file per note, so a folder in iCloud Drive syncs it between Macs.

## ✨ Features

### ✍️ An editor that does everything

| | |
|---|---|
| <img src="docs/screenshots/bubble.png" alt="Formatting bubble" /> | **Format like Word**<br/>Fonts (including macOS Thai fonts), font size, text colour, **multi-colour highlight**, bold / italic / underline / strike, super- and subscript, headings 1–4, alignment, line spacing and indentation.<br/><br/>Select text to get a floating format bar with one-click highlight colours. |
| <img src="docs/screenshots/image-table.png" alt="Images" /> | **Images you can actually lay out**<br/>Drag and drop, paste (⌘V) or pick a file. **Drag any corner to resize**, or use 25 / 50 / 75 / 100 %. Float an image left or right so text wraps around it, and add a caption. |
| <img src="docs/screenshots/table.png" alt="Tables" /> | **Real tables**<br/>Pick the size from a grid. Add or remove rows and columns, **merge and split cells**, drag column borders, toggle header rows and **colour cells**. A table toolbar appears when your cursor is inside one. |
| <img src="docs/screenshots/slash.png" alt="Slash menu" /> | **Type `/` for anything**<br/>Headings, lists, checklists, tables, images, links, dividers, today's date, quotes, code blocks, and six Confluence-style **callout panels** (info, success, warning, danger, note, idea). |
| <img src="docs/screenshots/markdown.png" alt="Markdown source mode" /> | **Markdown, both ways**<br/>Markdown shortcuts while you type (`#`, `-`, `1.`, `[]`, `>`, ```` ``` ````, `**bold**`). Paste a Markdown document and it converts itself. Press **⌘⇧M** to edit the raw Markdown source. Export to `.md`, `.html` or `.pdf`. |

Also included:
- Code blocks with syntax highlighting for 24 languages
- Find & replace inside a note
- Zoom from 50 to 250 %
- Focus mode
- Adjustable page width
- Word count
- Spell check

### 🗂️ Organise

- **Folders** with an icon and a colour. Drag notes onto a folder to move them.
- **Tags**, **pins**, and an emoji icon per note.
- **Search across all notes**, with matches highlighted in the list.
- **Trash** with restore. Empty notes you leave behind are discarded, like Apple Notes.
- **Autosave.** There is no save button.

### 🔐 A password vault built in

| | |
|---|---|
| <img src="docs/screenshots/vault.png" alt="Vault item" /> | **Everything in one place**<br/>Item types: logins, cards, bank accounts, Wi-Fi, ID documents, secure notes and custom items, each with as many fields as you need.<br/><br/>**Built-in 2FA (TOTP)** codes with a countdown. Click any field to copy it. Copied secrets are wiped from the clipboard after 30 s. |
| <img src="docs/screenshots/generator.png" alt="Password generator" /> | **Generator and health check**<br/>Random passwords, word passphrases or PINs, with a strength meter. The sidebar lists **weak** and **reused** passwords so you know what to fix. |
| <img src="docs/screenshots/locked-dark.png" alt="Locked note" /> | **Lock individual notes**<br/>Any note can be encrypted with the same master password. A locked note's body is ciphertext on disk, and its text disappears from the list and from search. |

- **Your own types and categories.** Press **+** next to *Types* to make one (e.g. Insurance, Server) with its own icon and starting fields, or next to *Categories* to add one. Right-click either to rename or delete it; items are never deleted with it.
- **Unlock with Touch ID.**
- **Auto-lock** after inactivity, on screen lock and on sleep.
- A **large-type view** for reading long passwords.
- **Import** from JSON and **export** an encrypted copy.

### 🤖 AI access (MCP)

| | |
|---|---|
| <img src="docs/screenshots/mcp.png" alt="AI access settings" /> | **Let AI use your notes and vault, on your terms**<br/>Settings → **AI (MCP)** (or Vault menu → *AI access (MCP)…*) runs an MCP server on `127.0.0.1` with a bearer token. Copy the one-line `claude mcp add …` command, or the JSON for other clients.<br/><br/>Notes and the vault each get their own level: **off**, **read only** or **read & write**. Limit notes to some **folders** and the vault to some **categories**. **Passwords** (and PINs, card numbers, 2FA seeds and item notes) stay hidden unless you switch on *Show passwords*; then AI also gets the current 2FA code. Locked notes are a separate switch. |

- **No pop-ups in Magpie: questions go through MCP.** Magpie asks through the AI client with [MCP elicitation](https://modelcontextprotocol.io/specification/2025-06-18/client/elicitation): your client (e.g. Claude Code) shows a small form and your answer goes straight back to Magpie, not to the model.
- **Unlock from the AI client.** When the vault is locked, the form asks for the master password / PIN. A right answer unlocks the vault in the app too; three wrong answers end the call, and the usual slow-down after failed tries applies. The `unlock_vault` tool does only this.
- Or turn on **Works while the vault is locked** to let AI open it on its own: Magpie then keeps the vault key in the macOS Keychain (`safeStorage`, as Touch ID does) and uses it only inside the main process for each AI call. Anyone with the token can then reach the vault while Magpie runs, so keep the approval prompts on.
- Magpie can **ask before** every change and before showing a password, the same way (with an *allow for 10 minutes* checkbox). A client without elicitation support gets a refusal for anything that needs an answer.
- Notes go in and out as **Markdown** (checklists, `> [!WARNING]` callouts, `==highlight==`, tables). The list on screen refreshes when AI changes something.
- Tools: `magpie_access`, `unlock_vault`, `list_folders`, `list_notes`, `read_note`, `create_note`, `update_note`, `trash_note`, `list_vault_items`, `get_vault_item`, `list_vault_categories`, `create_vault_item`, `update_vault_item`, `delete_vault_item`. Only the tools your settings allow are listed.
- **Recent activity** in the same panel shows what AI did. Secret values are never logged.

## 📦 Install

Requires **Node.js 20+** (`brew install node`).

```bash
git clone https://github.com/pucksaeroi-beep/magpie.git
cd magpie
npm install
npm run install-app        # builds Magpie.app and copies it to /Applications
```

Open it from Spotlight or Launchpad. You build it on your own machine, so Gatekeeper doesn't block it and you don't need code signing.

| Command | What it does |
|---|---|
| `npm run dev` | Development mode with hot reload |
| `npm start` | Build, then run from the repo |
| `npm run dist` | Build `release/mac-arm64/Magpie.app` |
| `npm run install-app` | `dist` + copy to `/Applications` |
| `npm test` | Crypto, storage and MCP tests |

## ⌨️ Keyboard shortcuts

| Action | Keys | | Action | Keys |
|---|---|---|---|---|
| New note | <kbd>⌘</kbd><kbd>N</kbd> | | Insert menu | <kbd>/</kbd> |
| New folder | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>N</kbd> | | Link | <kbd>⌘</kbd><kbd>K</kbd> |
| New password item | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>N</kbd> | | Highlight | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>H</kbd> |
| Notes / Passwords | <kbd>⌘</kbd><kbd>1</kbd> / <kbd>⌘</kbd><kbd>2</kbd> | | Heading 1–4 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>1</kbd>…<kbd>4</kbd> |
| Search all notes | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> | | Numbered / bullet / checklist | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>7</kbd> <kbd>8</kbd> <kbd>9</kbd> |
| Find / replace in note | <kbd>⌘</kbd><kbd>F</kbd> / <kbd>⌘</kbd><kbd>⌥</kbd><kbd>F</kbd> | | Align centre / left / right | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>E</kbd> <kbd>L</kbd> <kbd>R</kbd> |
| Raw Markdown | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>M</kbd> | | Indent / outdent | <kbd>Tab</kbd> / <kbd>⇧</kbd><kbd>Tab</kbd> |
| Zoom in / out / reset | <kbd>⌘</kbd><kbd>=</kbd> <kbd>⌘</kbd><kbd>-</kbd> <kbd>⌘</kbd><kbd>0</kbd> | | Export PDF | <kbd>⌘</kbd><kbd>P</kbd> |
| Focus mode | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>\\</kbd> | | Lock vault | <kbd>⌘</kbd><kbd>L</kbd> |
| Toggle sidebar | <kbd>⌘</kbd><kbd>\\</kbd> | | Password generator | <kbd>⌘</kbd><kbd>G</kbd> |

## 📝 Markdown example

Paste this into any note. It becomes headings, a checklist, a callout, a highlight and a table:

```markdown
## Release checklist

- [x] Write changelog
- [ ] Tag the release

> [!WARNING]
> Don't forget to bump the version number.

Ship it ==this Friday==.

| Platform | Status |
|----------|--------|
| macOS    | ✅     |
```

GitHub-style alerts (`> [!NOTE]`, `[!TIP]`, `[!WARNING]`, `[!CAUTION]` …) become callout panels, and `==text==` becomes a highlight. Export goes back the same way.

## 🔑 Importing passwords

Settings → Vault → **Import JSON** accepts:

```json
{
  "items": [
    {
      "type": "login",
      "title": "Example account",
      "category": "Email",
      "fields": [
        { "label": "Username", "value": "me@example.com" },
        { "label": "Password", "value": "correct-horse-battery", "secret": true },
        { "label": "2FA", "value": "JBSWY3DPEHPK3PXP", "kind": "totp" }
      ],
      "notes": "Recovery codes are in the safe."
    }
  ]
}
```

- `type` is one of `login`, `card`, `bank`, `wifi`, `identity`, `note` or `other`.
- `kind` is one of `text`, `password`, `pin`, `email`, `url`, `phone`, `totp` or `multiline`.

> Delete the plaintext JSON file once it is imported.

## 🛡 Security model

| | |
|---|---|
| Key derivation | `scrypt` (N = 2¹⁷, r = 8, p = 1) from your master password |
| Encryption | AES-256-GCM. A random data key is wrapped by the password key, so changing the password only re-wraps it |
| At rest | `vault.json` holds only ciphertext. Locked notes are encrypted with the same data key |
| In memory | The key lives only in the main process. It is wiped on lock, screen lock, sleep and quit |
| Touch ID | Stores the data key with macOS `safeStorage` (Keychain) behind `promptTouchID` |
| Backups | The last 30 encrypted versions are kept automatically in `backups/` |
| Renderer | Sandboxed, context-isolated, strict CSP, no Node access, all data rendered through `textContent` |
| AI (MCP) | Off by default. `127.0.0.1` only, bearer token, browser origins rejected. Secrets hidden unless allowed, approvals and the unlock password asked through the client (MCP elicitation), never shown to the model. *Works while locked* stores the data key in the Keychain (`safeStorage`) |

> ⚠️ **If you forget the master password, no one can recover the vault.** There is no backdoor.

## 💾 Where data lives

Your data is stored in `~/Library/Application Support/Magpie/Library/` (or `…/Magpie/Library/` if you used the app before it was renamed; Magpie keeps using that folder). You can change this under Settings → Data, for example to an iCloud Drive folder to share it between Macs.

```
notes/<id>.json   one note per file (locked notes are encrypted)
folders.json
assets/           images
vault.json        password vault (encrypted)
backups/          automatic encrypted vault backups
```

This repository contains **only code and fake demo data** (`electron/mock.cjs`). Your notes and passwords never live in the repo.

## 🧱 Project structure

```
electron/
  main.cjs        window, menus, IPC, nv:// protocol
  vault.cjs       vault crypto
  library.cjs     notes / folders / images on disk
  mcp.cjs         MCP server for AI clients, with access levels and scope
  notefmt.cjs     note HTML ⇄ Markdown for the MCP server
  mock.cjs        demo content (fake)
src/
  main.js         app shell: sidebar, note list, settings
  mcp.js          Settings → AI (MCP)
  editor/         TipTap editor, toolbar, slash menu, Markdown ⇄ HTML
  vault/          vault UI, generator, TOTP, strength meter
test/             node:test suite for crypto, storage and MCP
```

Built with [Electron](https://www.electronjs.org/), [TipTap](https://tiptap.dev/) / ProseMirror, [lowlight](https://github.com/wooorm/lowlight), [marked](https://marked.js.org/), [turndown](https://github.com/mixmark-io/turndown) and [Vite](https://vitejs.dev/).

## 📄 License

[MIT](LICENSE) © 2026 pucksaeroi-beep

---

## 🇹🇭 ภาษาไทย

**ดาวน์โหลดไปใช้ได้เลย ไม่ต้อง build เอง:** [Magpie-mac-arm64.dmg](https://github.com/pucksaeroi-beep/magpie/releases/latest/download/Magpie-mac-arm64.dmg) (สำหรับ Mac ชิป M1 ขึ้นไป) เปิดไฟล์แล้วลาก Magpie ไปไว้ใน Applications ตอนเปิดครั้งแรก macOS จะไม่ยอมให้เปิด ให้ไปที่ **System Settings → Privacy & Security** แล้วกด **Open Anyway** (ทำแค่ครั้งเดียว)

**Magpie** (ชื่อเดิม NoteVault) คือแอปจดโน้ตพร้อมตู้เซฟรหัสผ่านสำหรับ Mac ทำงานในเครื่องเท่านั้น ไม่ต้องต่ออินเทอร์เน็ต ไม่ต้องมีบัญชี Apple Developer และไม่ต้องลง Xcode

**ติดตั้ง**

```bash
git clone https://github.com/pucksaeroi-beep/magpie.git && cd magpie
npm install && npm run install-app
```

**ทำอะไรได้บ้าง**

- **แก้ไขแบบ Word:** ฟอนต์, ขนาด, สี, ไฮไลต์, จัดหน้า, ระยะบรรทัด
- **ตาราง:** รวม/แยกเซลล์ และใส่สีพื้นเซลล์
- **รูปภาพ:** ลากมุมเพื่อย่อ/ขยาย และวางลอยให้ข้อความล้อมรอบ
- **กล่องข้อความแบบ Confluence**
- **เมนูแทรก:** พิมพ์ `/` เพื่อแทรกหัวข้อ ตาราง รูป และอื่นๆ
- **Markdown:** ใช้ได้ทั้งตอนพิมพ์ ตอนวาง และแก้ไฟล์ดิบ (⌘⇧M)
- **จัดระเบียบ:** โฟลเดอร์, แท็ก, ปักหมุด, ค้นหาทุกโน้ต, ถังขยะ
- **ตู้เซฟรหัสผ่าน:**
  - เข้ารหัสแบบ AES-256 และปลดล็อกด้วย Touch ID ได้
  - แสดงรหัส 2FA และมีตัวสร้างรหัสผ่าน
  - แจ้งรหัสที่อ่อนหรือใช้ซ้ำ
  - **สร้างชนิดและหมวดหมู่เองได้:** กด **+** ข้าง “ชนิด” เพื่อสร้างชนิดใหม่ (เช่น ประกัน, เซิร์ฟเวอร์) พร้อมไอคอนและช่องเริ่มต้น หรือข้าง “หมวดหมู่” เพื่อเพิ่มหมวด คลิกขวาเพื่อเปลี่ยนชื่อหรือลบ (รายการข้างในไม่ถูกลบ)
  - ล้างคลิปบอร์ดเองหลังคัดลอก
- **ล็อกโน้ต:** โน้ตแต่ละอันเข้ารหัสได้ด้วยรหัสผ่านหลักเดียวกัน
- **ให้ AI ใช้ได้ (MCP):** ไปที่ ตั้งค่า → **AI (MCP)** เปิดสวิตช์ แล้วกด “คัดลอก” คำสั่ง `claude mcp add …` ไปวางใน Terminal
  - ตั้งสิทธิ์โน้ตกับตู้เซฟแยกกัน: **ปิด / อ่านอย่างเดียว / อ่านและแก้ไข**
  - เลือกได้ว่าให้เห็นเฉพาะ **บางโฟลเดอร์** หรือ **บางหมวดของตู้เซฟ**
  - **รหัสผ่าน** (รวม PIN, เลขบัตร, 2FA และบันทึกในรายการ) จะซ่อนไว้ จนกว่าจะเปิด “ให้เห็นรหัสผ่าน”
  - Magpie ไม่เด้งอะไรขึ้นมาเลย ทุกคำถามไปทางแอป AI ผ่าน MCP (elicitation) เช่น Claude Code จะขึ้นฟอร์มให้ตอบ และคำตอบส่งตรงถึง Magpie ไม่ผ่านโมเดล
  - ถ้าตู้เซฟล็อกอยู่ ฟอร์มจะขอรหัสผ่านหลัก / PIN ใส่ถูกแล้วตู้เซฟในแอปก็ปลดล็อกด้วย
  - หรือถ้าเปิด **“ใช้ได้แม้ตู้เซฟล็อกอยู่”** แอปจะเก็บกุญแจตู้เซฟไว้ใน Keychain ของ Mac ให้ AI เปิดได้เอง (ใครมีโทเคนก็เข้าได้ขณะแอปเปิดอยู่ จึงควรเปิด “ถามก่อน” ไว้)
  - ให้ถามก่อนแก้ไขและก่อนดูรหัสผ่านได้ (ผ่าน MCP เช่นกัน มีช่องติ๊ก “อนุญาตต่อเนื่อง 10 นาที”)
  - เซิร์ฟเวอร์ฟังเฉพาะในเครื่อง (127.0.0.1) และต้องใช้โทเคน

**ใช้หลายเครื่อง:** ตั้งโฟลเดอร์ข้อมูลไว้ใน iCloud Drive ที่ ตั้งค่า → ข้อมูล ทุกเครื่อง แต่อย่าเปิดแอปพร้อมกันสองเครื่อง

> ⚠️ ถ้าลืมรหัสผ่านหลัก จะเปิดตู้เซฟไม่ได้อีกเลย
