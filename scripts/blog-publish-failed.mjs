#!/usr/bin/env node
// Asks production to mail "Blog publish failed: <title>". Run by .github/workflows/blog-publish-failed.yml when a Production deployment fails.
// Env: BLOG_SHA (the commit that failed to deploy), DEPLOYMENT_URL, BLOG_APPROVE_SECRET; optional BLOG_FAILED_URL (default https://eco360.ai/api/blog-publish-failed).
// The endpoint decides whether the commit is a publish commit; for any other failed deploy it answers 409 and this script exits 0 (nothing to report).
import { signFailed, SHA_RE } from '../api/_lib/blog-sign.mjs';

const die = (m) => { console.error(`blog-publish-failed: ${m}`); process.exit(1); };
const sha = process.env.BLOG_SHA || '';
if (!SHA_RE.test(sha)) die(`BLOG_SHA "${sha}" is not a commit id`);
let host = '';
try { host = new URL(process.env.DEPLOYMENT_URL || '').origin; } catch { /* checked below */ }
if (!host) die('DEPLOYMENT_URL is not a URL');
if (!process.env.BLOG_APPROVE_SECRET) die('BLOG_APPROVE_SECRET is not set (GitHub secret)');
const url = process.env.BLOG_FAILED_URL || 'https://eco360.ai/api/blog-publish-failed';
const fields = { ts: String(Date.now()), sha, deploymentUrl: host };
const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, sig: signFailed(fields, process.env.BLOG_APPROVE_SECRET) }), signal: AbortSignal.timeout(30000) });
const j = await r.json().catch(() => ({}));
if (r.status === 409 && j.error === 'not_a_publish_commit') { console.log(`blog-publish-failed: ${sha.slice(0, 7)} is not a publish commit, nothing to report`); process.exit(0); }
if (!r.ok) die(`production answered ${r.status} ${j.error || ''}`);
console.log(`blog-publish-failed: mail requested for ${sha.slice(0, 7)}, Resend id ${j.id || '?'}`);
