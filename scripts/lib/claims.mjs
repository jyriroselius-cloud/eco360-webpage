// Claims check for blog posts. Rules live in content/claims-rules.json.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RULES_PATH = resolve(here, '../../content/claims-rules.json');
export const loadRules = (path = DEFAULT_RULES_PATH) => JSON.parse(readFileSync(path, 'utf8'));

/** Text a reader sees: title, description and body without fenced code. Returns [{line, text}]. */
function visibleLines(post) {
  const out = [{ line: 0, text: post.title }, { line: 0, text: post.description }];
  let fenced = false;
  post.body.split('\n').forEach((text, i) => {
    if (/^\s*(```|~~~)/.test(text)) {
      fenced = !fenced;
      return;
    }
    if (!fenced) out.push({ line: i + 1, text });
  });
  return out;
}

/** @returns {{rule:string, line:number, match:string, message:string}[]} empty = clean */
export function checkPost(post, rules = loadRules()) {
  const v = [];
  const lines = visibleLines(post);
  const approved = new Set([...rules.approvedRegulations, ...(rules.blogOnlyRegulations ?? [])]);
  const regRe = new RegExp(rules.regulationPattern, 'g');
  const bannedRe = new RegExp(`\\b(${rules.bannedWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
  const hasSource = (post.sources ?? []).length > 0;

  for (const { line, text } of lines) {
    for (const m of text.matchAll(regRe)) {
      const name = m[0].replace(/\s+/g, ' ');
      if (!approved.has(name)) {
        v.push({ rule: 'regulation-not-approved', line, match: name, message: `"${name}" is not an approved regulation name` });
      }
    }
    for (const m of text.matchAll(bannedRe)) {
      v.push({ rule: 'banned-word', line, match: m[0], message: `banned wording "${m[0]}"` });
    }
  }
  if (!hasSource) {
    for (const r of rules.sourceRequired) {
      const re = new RegExp(r.pattern, r.flags.includes('g') ? r.flags : `${r.flags}g`);
      for (const { line, text } of lines) {
        for (const m of text.matchAll(re)) {
          v.push({
            rule: `source-required:${r.id}`,
            line,
            match: m[0].trim(),
            message: `${r.description} ("${m[0].trim()}") needs a URL in sources`,
          });
        }
      }
    }
  }
  return v;
}

export const formatViolations = (post, violations) =>
  violations.map((x) => `${post.file}${x.line ? `:${x.line}` : ''} [${x.rule}] ${x.message}`).join('\n');
