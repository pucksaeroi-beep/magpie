// Note HTML ⇄ Markdown in the main process (for the MCP server). Mirrors src/editor/markdown.js,
// which uses the browser's DOMParser; here the DOM comes from domino (turndown's own parser).
'use strict';
const TurndownService = require('turndown');
const { gfm } = require('turndown-plugin-gfm');
const { marked } = require('marked');
const domino = require('@mixmark-io/domino');

const qsa = (root, sel) => Array.from(root.querySelectorAll(sel));
// domino has only DOM level 2 methods (no append / prepend / replaceWith / remove)
const append = (el, ...nodes) => { for (const n of nodes) el.appendChild(typeof n === 'string' ? el.ownerDocument.createTextNode(n) : n); };
const replaceWith = (old, ...nodes) => { for (const n of nodes) old.parentNode.insertBefore(typeof n === 'string' ? old.ownerDocument.createTextNode(n) : n, old); old.parentNode.removeChild(old); };
const remove = (n) => n.parentNode?.removeChild(n);
const CALLOUT_KINDS = new Set(['info', 'note', 'success', 'warning', 'danger', 'idea']);

const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', hr: '---' });
td.use(gfm);
const inTask = (n) => { for (let p = n.parentNode; p; p = p.parentNode) if (p.nodeName === 'LI' && p.getAttribute?.('data-type') === 'taskItem') return true; return false; };
td.addRule('listParagraph', {
  filter: (n) => n.nodeName === 'P' && n.parentNode?.nodeName === 'LI',
  replacement: (c, node) => (node.nextElementSibling ? c + '\n' : c),
});
td.addRule('listItem', {
  filter: 'li',
  replacement: (content, node, options) => {
    const parent = node.parentNode;
    let prefix = options.bulletListMarker + ' ';
    if (parent.nodeName === 'OL') {
      const start = Number(parent.getAttribute('start')) || 1;
      prefix = start + Array.prototype.indexOf.call(parent.children, node) + '. ';
    }
    if (node.getAttribute('data-type') === 'taskItem') prefix += `[${node.getAttribute('data-checked') === 'true' ? 'x' : ' '}] `;
    const pad = ' '.repeat(Math.min(prefix.length, 4));
    content = content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/g, '\n' + pad);
    return prefix + content + '\n';
  },
});
td.addRule('taskCheckbox', { filter: (n) => (n.nodeName === 'LABEL' || n.nodeName === 'INPUT') && inTask(n), replacement: () => '' });
td.addRule('callout', {
  filter: (n) => n.nodeName === 'DIV' && n.hasAttribute('data-callout'),
  replacement: (content, node) => {
    const type = (node.getAttribute('data-callout') || 'info').toUpperCase();
    return `\n\n> [!${type}]\n${content.trim().split('\n').map((l) => '> ' + l).join('\n')}\n\n`;
  },
});
td.addRule('highlight', { filter: 'mark', replacement: (c) => `==${c}==` });
td.addRule('underline', { filter: 'u', replacement: (c) => `<u>${c}</u>` });
td.addRule('cellParagraph', {
  filter: (n) => n.nodeName === 'P' && (n.parentNode?.nodeName === 'TD' || n.parentNode?.nodeName === 'TH'),
  replacement: (c, node) => (node.nextElementSibling ? c + '<br>' : c),
});

function htmlToMarkdown(html) {
  const doc = domino.createDocument(`<div id="r">${html || ''}</div>`);
  const root = doc.getElementById('r');
  qsa(root, 'colgroup').forEach(remove);
  qsa(root, 'li').forEach((li) => {
    if (li.getAttribute('data-type') !== 'taskItem') return;
    for (const d of Array.from(li.children)) if (d.nodeName === 'DIV') replaceWith(d, ...Array.from(d.childNodes));
  });
  qsa(root, 'table').forEach((t) => {
    const first = t.querySelector('tr');
    if (first && !first.querySelector('th')) qsa(first, 'td').forEach((c) => { const th = doc.createElement('th'); th.innerHTML = c.innerHTML; replaceWith(c, th); });
  });
  return td.turndown(root.innerHTML).replace(/\n{3,}/g, '\n\n').trim();
}

function markdownToHtml(md) {
  const doc = domino.createDocument(`<div id="r">${marked.parse(String(md || ''), { gfm: true, breaks: false })}</div>`);
  const root = doc.getElementById('r');
  // [ ] / [x] list items → TipTap task lists
  qsa(root, 'li').forEach((li) => {
    const host = li.firstElementChild?.nodeName === 'P' ? li.firstElementChild : li;
    const box = Array.from(host.children).find((c) => c.nodeName === 'INPUT' && c.getAttribute('type') === 'checkbox');
    if (!box) return;
    li.parentNode.setAttribute('data-type', 'taskList');
    li.setAttribute('data-type', 'taskItem');
    li.setAttribute('data-checked', box.hasAttribute('checked') ? 'true' : 'false');
    remove(box);
    if (host === li) { // TipTap wants a paragraph inside every task item
      const p = doc.createElement('p');
      while (li.firstChild && !['UL', 'OL'].includes(li.firstChild.nodeName)) p.appendChild(li.firstChild);
      p.innerHTML = p.innerHTML.trim();
      li.insertBefore(p, li.firstChild);
    } else host.innerHTML = host.innerHTML.replace(/^\s+/, '');
  });
  // > [!NOTE] blockquotes → callouts
  qsa(root, 'blockquote').forEach((bq) => {
    const p = bq.querySelector('p');
    const m = p && p.textContent.match(/^\s*\[!(\w+)\]\s*/);
    if (!m) return;
    const type = m[1].toLowerCase();
    const map = { tip: 'success', important: 'idea', caution: 'danger' };
    const kind = CALLOUT_KINDS.has(type) ? type : map[type] || 'info';
    p.innerHTML = p.innerHTML.replace(/^\s*\[!\w+\]\s*(<br>)?\s*/, '');
    if (!p.textContent.trim() && !p.querySelector('img')) remove(p);
    const div = doc.createElement('div');
    div.setAttribute('data-callout', kind);
    append(div, ...Array.from(bq.childNodes));
    if (!div.children.length) append(div, doc.createElement('p'));
    replaceWith(bq, div);
  });
  // ==highlight== outside code
  const texts = [];
  (function walk(n) {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) texts.push(c);
      else if (c.nodeType === 1 && c.nodeName !== 'CODE' && c.nodeName !== 'PRE') walk(c);
    }
  })(root);
  for (const t of texts) {
    if (!t.nodeValue.includes('==')) continue;
    const parts = t.nodeValue.split(/==([^=\n]+)==/);
    if (parts.length < 3) continue;
    const frag = doc.createDocumentFragment();
    parts.forEach((p, i) => { if (i % 2) { const mk = doc.createElement('mark'); mk.textContent = p; append(frag, mk); } else if (p) append(frag, p); });
    replaceWith(t, frag);
  }
  return root.innerHTML.replace(/>\n+</g, '><').trim() || '<p></p>';
}

function htmlToText(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

module.exports = { htmlToMarkdown, markdownToHtml, htmlToText };
