// POST /api/blog-publish-failed : mails "Blog publish failed: <title>" when the production deploy of a "Publish blog post ..." merge fails.
// Called by .github/workflows/blog-publish-failed.yml (through scripts/blog-publish-failed.mjs). Body (JSON): { ts, sha, deploymentUrl, sig }, signed with
// BLOG_APPROVE_SECRET (10 minutes). The commit is read from GitHub: only a commit whose message is "Publish blog post <slug> (approved by link)" is mailed,
// and the title comes from the post file at that commit, never from the request. No addresses in logs or answers.
import { verifyFailed, SLUG_RE, SHA_RE } from './_lib/blog-sign.mjs';
import { isAllowedPreviewUrl } from './_lib/blog-const.mjs';
import { composeFailedMail } from './_lib/blog-mail.mjs';
import { gh, decode, postFacts } from './_lib/blog-github.mjs';

const reply = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(JSON.stringify(body));
};

async function handle(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return reply(res, 405, { ok: false, error: 'method' }); }
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); else if (Buffer.isBuffer(b)) b = JSON.parse(b.toString('utf8')); } catch { return reply(res, 400, { ok: false, error: 'body' }); }
  if (!b || typeof b !== 'object') return reply(res, 400, { ok: false, error: 'body' });
  const f = { ts: String(b.ts ?? ''), sha: String(b.sha ?? ''), deploymentUrl: String(b.deploymentUrl ?? '') };
  const v = verifyFailed(f, b.sig, process.env.BLOG_APPROVE_SECRET);
  if (!v.ok && v.reason === 'secret') return reply(res, 503, { ok: false, error: 'config' });
  if (!v.ok) return reply(res, 403, { ok: false, error: v.reason });
  if (!process.env.GITHUB_BLOG_TOKEN || !process.env.RESEND_API_KEY || !String(process.env.BLOG_NOTIFY_TO || '').trim()) return reply(res, 503, { ok: false, error: 'config' });
  if (!SHA_RE.test(f.sha)) return reply(res, 400, { ok: false, error: 'fields' });
  let host = '';
  try { host = new URL(f.deploymentUrl).origin; } catch { /* checked below */ }
  if (!isAllowedPreviewUrl(host)) return reply(res, 400, { ok: false, error: 'deployment_url' });

  const c = await gh('GET', `/commits/${f.sha}`);
  if (c.status === 404) return reply(res, 404, { ok: false, error: 'commit' });
  if (c.status !== 200) return reply(res, 502, { ok: false, error: 'github' });
  const m = /^Publish blog post ([a-z0-9-]+) \(approved by link\)/.exec(String(c.json.commit?.message || ''));
  if (!m || !SLUG_RE.test(m[1])) return reply(res, 409, { ok: false, error: 'not_a_publish_commit' });
  const slug = m[1];
  const file = await gh('GET', `/contents/content/posts/${slug}.md?ref=${f.sha}`);
  const title = file.status === 200 ? postFacts(decode(file.json))?.title : '';
  const mail = composeFailedMail({ title: title || slug, slug, sha: f.sha, deploymentUrl: host });
  let r;
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `blog-failed-${f.sha}` },
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) { console.error(`blog-publish-failed: ${e.name}`); return reply(res, 502, { ok: false, error: 'send' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`blog-publish-failed: Resend answered ${r.status}: ${j.name || '?'}`); return reply(res, 502, { ok: false, error: 'send' }); }
  console.log(`blog-publish-failed: sent for ${slug} (${f.sha.slice(0, 7)}), Resend id ${j.id || '?'}`);
  return reply(res, 200, { ok: true, id: j.id || null });
}

export default async function handler(req, res) {
  try { return await handle(req, res); } catch (e) { console.error(`blog-publish-failed: ${e.name}`); return reply(res, 502, { ok: false, error: 'github' }); }
}
