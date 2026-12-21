#!/usr/bin/env node
// Asks production to send the approval mail of a blog draft. Run by .github/workflows/blog-notify.yml when the preview of a blog/* branch is Ready.
// For every draft post that the deployed commit added or changed it POSTs a signed request to /api/blog-notify (api/blog-notify.mjs), which
// reads the post from GitHub and sends the mail with the Vercel project's RESEND_API_KEY. GitHub holds only BLOG_APPROVE_SECRET.
// Env: BLOG_BRANCH, PREVIEW_URL, BLOG_APPROVE_SECRET; optional BLOG_NOTIFY_URL (default https://eco360.ai/api/blog-notify),
// BLOG_NOTIFY_BASE (default: the merge base with origin/main; the revision the commit is compared with). --dry-run sends nothing.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signNotify, BRANCH_RE, SHA_RE } from '../api/_lib/blog-sign.mjs';
import { isAllowedPreviewUrl } from '../api/_lib/blog-const.mjs';
import { postFacts } from '../api/_lib/blog-github.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dry = process.argv.includes('--dry-run');
const die = (m) => { console.error(`blog-notify: ${m}`); process.exit(1); };

const branch = process.env.BLOG_BRANCH || '';
if (!BRANCH_RE.test(branch)) die(`BLOG_BRANCH "${branch}" is not a blog/* branch`);
let preview = '';
try { preview = new URL(process.env.PREVIEW_URL || '').origin; } catch { /* checked below */ }
if (!isAllowedPreviewUrl(preview)) die(`PREVIEW_URL "${process.env.PREVIEW_URL}" is not an allowed preview host (eco360-webpage-*-jyriroselius-clouds-projects.vercel.app)`);
const url = process.env.BLOG_NOTIFY_URL || 'https://eco360.ai/api/blog-notify';

const sha = process.env.BLOG_SHA || execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!SHA_RE.test(sha)) die(`BLOG_SHA "${sha}" is not a commit id`);
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' });
// Posts the branch adds or changes compared with main (not just the last commit: the last commit may be a merge of main into the branch).
const mergeBase = () => { try { return git('merge-base', 'origin/main', sha).trim(); } catch { return `${sha}~1`; } };
const changed = git('diff', '--name-only', '--diff-filter=AM', process.env.BLOG_NOTIFY_BASE || mergeBase(), sha, '--', 'content/posts').split('\n').filter((f) => /^content\/posts\/[a-z0-9-]+\.md$/.test(f));
const drafts = changed.filter((file) => postFacts(git('show', `${sha}:${file}`))?.status === 'draft'); // approved or removed posts need no approval
if (drafts.length && !dry && !process.env.BLOG_APPROVE_SECRET) die('BLOG_APPROVE_SECRET is not set (GitHub secret). No mail requested.'); // only a commit that carries a draft needs it: a branch without a draft must not turn red

let sent = 0;
for (const file of drafts) {
  const slug = path.basename(file, '.md');
  if (dry) { console.log(`dry run: would ask ${url} to mail "${slug}" (${sha.slice(0, 7)}, branch ${branch}), preview ${preview}/blog/${slug}`); sent++; continue; }
  const fields = { ts: String(Date.now()), branch, sha, slug, previewUrl: preview };
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, sig: signNotify(fields, process.env.BLOG_APPROVE_SECRET) }), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) die(`${url} answered ${r.status} ${j.error || ''}${r.status === 503 ? ' (production is missing BLOG_APPROVE_SECRET, GITHUB_BLOG_TOKEN or RESEND_API_KEY)' : ''}${r.status === 404 && !j.error ? ' (the endpoint is not deployed on production yet)' : ''}`);
  console.log(`blog-notify: mail for "${slug}" sent`);
  sent++;
}
console.log(sent ? `blog-notify: ${sent} request(s)${dry ? ' (dry run)' : ''}` : 'blog-notify: no draft post in this commit, nothing to send');
