// Claims check for blog posts. Rules: content/claims-rules.json (proposal until Jyri approves them).
// Runs on every real post in content/posts, drafts included, plus fixtures that prove the mechanism.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { loadPosts, parsePost } from '../scripts/lib/posts.mjs';
import { checkPost, loadRules, formatViolations } from '../scripts/lib/claims.mjs';

const ROOT = process.cwd();
const rules = loadRules();
const fixture = (name) => {
  const r = parsePost(readFileSync(resolve(ROOT, `tests/fixtures/blog/${name}.md`), 'utf8'), `${name}.md`);
  if (r.errors) throw new Error(r.errors.join('\n'));
  return r.post;
};
const sample = (body, sources = [], extra = {}) => ({ file: 'x.md', title: 'T', description: 'D', body, sources, ...extra });
const ruleIds = (post) => checkPost(post, rules).map((v) => v.rule);

describe('claims rules config', () => {
  it('approved regulations are the same names compliance_copy.test.js approves', () => {
    const src = readFileSync(resolve(ROOT, 'tests/compliance_copy.test.js'), 'utf8');
    for (const reg of rules.approvedRegulations) expect(src, `${reg} missing from compliance_copy.test.js`).toContain(`'${reg}'`);
    expect(rules.approvedRegulations).toHaveLength(7);
  });
  it('bare REACH is a blog-only exception: allowed here, still banned on the homepage', () => {
    expect(rules.blogOnlyRegulations).toEqual(['REACH']);
    expect(rules.approvedRegulations).not.toContain('REACH');
    const src = readFileSync(resolve(ROOT, 'tests/compliance_copy.test.js'), 'utf8');
    expect(src).not.toContain("'REACH'"); // not in the homepage approved list
    expect(rules.sourceRequired.map((r) => r.id)).toContain('reach'); // and it needs a source
  });
  it('rules are marked approved', () => {
    expect(rules.approved_by).toBe('Jyri');
    expect(rules.approved_on).toBe('2026-12-19');
  });
  it('bans the agreed words', () => {
    expect(rules.bannedWords).toEqual(expect.arrayContaining(['certified', 'compliant with', 'approved', 'guaranteed']));
  });
});

describe('every real post passes the claims check (drafts included)', () => {
  const dir = resolve(ROOT, 'content/posts');
  const posts = loadPosts(dir);
  it('content/posts is readable', () => expect(existsSync(dir) || posts.length === 0).toBe(true));
  for (const p of posts) {
    it(`${p.file} (${p.status})`, () => {
      expect(formatViolations(p, checkPost(p, rules))).toBe('');
    });
  }
});

describe('fixtures prove the mechanism', () => {
  it('approved fixture passes: percentage and CSRD are backed by a source', () => {
    expect(checkPost(fixture('approved-post'), rules)).toEqual([]);
  });
  it('draft fixture passes', () => {
    expect(checkPost(fixture('draft-post'), rules)).toEqual([]);
  });
  it('REACH with a source passes', () => {
    expect(checkPost(fixture('reach-with-source'), rules)).toEqual([]);
  });
  it('REACH without a source fails', () => {
    const v = checkPost(fixture('reach-without-source'), rules);
    expect(v.length).toBeGreaterThan(0);
    expect(new Set(v.map((x) => x.rule))).toEqual(new Set(['source-required:reach']));
    expect(v.every((x) => x.match === 'REACH')).toBe(true);
  });
  it('breaker fixture fails on every rule it breaks, with line numbers', () => {
    const v = checkPost(fixture('claims-breaker'), rules);
    const ids = new Set(v.map((x) => x.rule));
    expect(ids).toEqual(new Set(['banned-word', 'regulation-not-approved', 'source-required:reach', 'source-required:percentage', 'source-required:co2-figure', 'source-required:regulatory-statement']));
    expect(v.filter((x) => x.rule === 'banned-word').map((x) => x.match.toLowerCase()).sort()).toEqual(['certified', 'guaranteed']);
    expect(v.filter((x) => x.rule === 'regulation-not-approved').map((x) => x.match).sort()).toEqual(['UK REACH']);
    expect(v.every((x) => x.line > 0)).toBe(true);
    expect(formatViolations(fixture('claims-breaker'), v)).toContain('claims-breaker.md:');
  });
});

describe('rule details', () => {
  it('REACH SVHC is approved; bare REACH needs a source; UK REACH stays banned', () => {
    expect(ruleIds(sample('We screen for REACH SVHC.'))).toEqual([]);
    expect(ruleIds(sample('We screen for REACH.'))).toEqual(['source-required:reach']);
    expect(ruleIds(sample('We screen for REACH.', ['https://example.com/s']))).toEqual([]);
    expect(ruleIds(sample('Rules in UK REACH.', ['https://example.com/s']))).toEqual(['regulation-not-approved']);
  });
  it('banned words are matched as words, case-insensitively', () => {
    expect(ruleIds(sample('This is Certified.'))).toEqual(['banned-word']);
    expect(ruleIds(sample('Fully compliant with the rules.'))).toEqual(['banned-word']);
    expect(ruleIds(sample('A decertification process.'))).toEqual([]);
  });
  it('figures and named regulations need a source; a source clears them', () => {
    for (const text of ['It emits 12 kg CO₂e.', 'About 40% of cases.', 'Emissions of 3 tonnes of greenhouse gas.', 'The ESPR applies.', 'Under Regulation (EU) 2023/1542.', 'The Omnibus package.', 'The PPWR and EmpCo.']) {
      expect(ruleIds(sample(text)), text).not.toEqual([]);
      expect(ruleIds(sample(text, ['https://example.com/s'])), `${text} with source`).toEqual([]);
    }
  });
  it('text without figures or named laws needs no source', () => {
    expect(ruleIds(sample('Product data should carry its proof.'))).toEqual([]);
  });
  it('title and description are checked too; fenced code is not', () => {
    expect(ruleIds(sample('Plain.', [], { title: 'Certified data' }))).toEqual(['banned-word']);
    expect(ruleIds(sample('Plain.', [], { description: 'Cuts 20 % overnight' }))).toEqual(['source-required:percentage']);
    expect(ruleIds(sample('```\n40 % certified\n```\n'))).toEqual([]);
  });
});
