// Managed by ai-rules. Do not edit; overwritten on sync.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Files written for tools and AI agents, not for people: they never need an .html page.
const SKIP_NAMES = /^(readme(\..*)?|claude\.md|claude\.local\.md|agents\.md|gemini\.md|skill\.md|memory\.md|rules\.md|prompt\.md|.+\.prompt\.md|known-issues\.md)$/i;
const SKIP_DIRS = new Set(['.claude', 'memory', 'rules', 'skills', 'prompts', '.github', 'node_modules', '.git']);
// The opt-out counts only on a line of its own, so a doc that mentions it is still checked.
const OPT_OUT_LINE = /^\s*<!-- no-html -->\s*$/m;
const MANAGED = 'Managed by ai-rules. Do not edit; overwritten on sync.';
const HUB = 'docs/index.html';

function isHumanDoc(md) {
  if (SKIP_NAMES.test(path.basename(md))) return false;
  if (md.split(/[\\/]+/).slice(0, -1).some((p) => SKIP_DIRS.has(p.toLowerCase()))) return false;
  if (!fs.existsSync(md)) return false;
  const text = fs.readFileSync(md, 'utf8');
  return !OPT_OUT_LINE.test(text) && !text.includes(MANAGED);
}

// The hub links each page by its path relative to docs/, with forward slashes.
function hubProblem(html, projectDir) {
  const root = path.resolve(projectDir);
  if (path.relative(root, html).startsWith('..')) return null;
  const href = path.relative(path.join(root, 'docs'), html).split(path.sep).join('/');
  const hub = path.join(root, HUB);
  if (fs.existsSync(hub) && fs.readFileSync(hub, 'utf8').includes(`href="${href}"`)) return null;
  return `Add it to the hub page ${HUB} (link href="${href}", in the group of documents with the same goal; `
    + 'create the hub from hub-template.html if it does not exist) and link the page back to the hub and its group.';
}

// After a .md or .html file is written: a reminder when the page of a human-facing .md is missing,
// older than the .md, or not listed in the hub; otherwise null.
function checkReadableDoc(filePath, projectDir) {
  if (typeof filePath !== 'string' || !/\.(md|html)$/i.test(filePath)) return null;
  const dir = projectDir || process.cwd();
  const abs = path.resolve(dir, filePath);
  const md = abs.replace(/\.(md|html)$/i, '.md');
  const html = abs.replace(/\.(md|html)$/i, '.html');
  if (!isHumanDoc(md)) return null;
  const mdName = path.basename(md); const name = path.basename(html);
  const hub = hubProblem(html, dir);
  const skill = '`ai-rules-readable-docs`';

  if (/\.html$/i.test(abs)) return hub ? `ai-rules: ${name} is not in the hub yet. ${hub}` : null;
  if (!fs.existsSync(html)) {
    return `ai-rules: ${mdName} is a document for people but has no ${name} beside it. Create it with ${skill} `
      + `now, even for a draft (mark it waiting for approval), before you ask the user to review or approve it `
      + `and before your final report. ${hub || ''} Skip only if ${mdName} is not meant for a person `
      + '(then tell the user, or add a line <!-- no-html --> to it).';
  }
  if (fs.statSync(html).mtimeMs < fs.statSync(md).mtimeMs) {
    return `ai-rules: ${mdName} changed after ${name}. Update ${name} to match (${skill}), and its one-line `
      + `summary in the hub if it changed, before you ask for review and before your final report. ${hub || ''}`.trim();
  }
  return hub ? `ai-rules: ${name} is not in the hub yet. ${hub}` : null;
}

module.exports = { checkReadableDoc };
