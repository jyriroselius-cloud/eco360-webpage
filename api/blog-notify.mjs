// POST /api/blog-notify : sends the approval mail of a blog draft. Called by .github/workflows/blog-notify.yml (through scripts/blog-notify.mjs)
// when the preview of a blog/* branch is Ready. The mail goes out with this project's own RESEND_API_KEY, so GitHub holds only BLOG_APPROVE_SECRET.
// Body (JSON): { ts, branch, sha, slug, previewUrl, sig }; sig = HMAC-SHA256 (env BLOG_APPROVE_SECRET) over those fields, ts within 10 minutes.
// Wrong signature or old timestamp = 403. The post is read from GitHub at that commit (title, lead, status must be draft); the mail text is never taken from the request.
// previewUrl must be an https origin eco360-webpage-*-jyriroselius-clouds-projects.vercel.app (this project's previews).
// Env: BLOG_APPROVE_SECRET, GITHUB_BLOG_TOKEN, RESEND_API_KEY, BLOG_NOTIFY_TO; optional BLOG_NOTIFY_CC, BLOG_NOTIFY_FROM, BLOG_APPROVE_BASE (default https://eco360.ai).
import { verifyNotify, signToken, TTL_SECONDS, BRANCH_RE, SLUG_RE, SHA_RE } from './_lib/blog-sign.mjs';
import { isAllowedPreviewUrl } from './_lib/blog-const.mjs';
import { composeMail } from './_lib/blog-mail.mjs';
import { gh, decode, postFacts, ingressOf } from './_lib/blog-github.mjs';

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(JSON.stringify(body));
}

async function handle(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return reply(res, 405, { ok: false, error: 'method' }); }
  const secret = process.env.BLOG_APPROVE_SECRET;
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); else if (Buffer.isBuffer(b)) b = JSON.parse(b.toString('utf8')); } catch { return reply(res, 400, { ok: false, error: 'body' }); }
  if (!b || typeof b !== 'object') return reply(res, 400, { ok: false, error: 'body' });
  const f = { ts: String(b.ts ?? ''), branch: String(b.branch ?? ''), sha: String(b.sha ?? ''), slug: String(b.slug ?? ''), previewUrl: String(b.previewUrl ?? '') };

  const v = verifyNotify(f, b.sig, secret);
  if (!v.ok && v.reason === 'secret') return reply(res, 503, { ok: false, error: 'config' });
  if (!v.ok) return reply(res, 403, { ok: false, error: v.reason });
  if (!process.env.GITHUB_BLOG_TOKEN || !process.env.RESEND_API_KEY || !String(process.env.BLOG_NOTIFY_TO || '').trim()) return reply(res, 503, { ok: false, error: 'config' });
  if (!BRANCH_RE.test(f.branch) || !SLUG_RE.test(f.slug) || !SHA_RE.test(f.sha)) return reply(res, 400, { ok: false, error: 'fields' });
  if (!isAllowedPreviewUrl(f.previewUrl)) return reply(res, 400, { ok: false, error: 'preview_url' });

  const file = await gh('GET', `/contents/content/posts/${f.slug}.md?ref=${f.sha}`);
  if (file.status === 404) return reply(res, 404, { ok: false, error: 'post' });
  if (file.status !== 200) return reply(res, 502, { ok: false, error: 'github' });
  const md = decode(file.json);
  const facts = postFacts(md);
  if (!facts || !facts.title) return reply(res, 422, { ok: false, error: 'post' });
  if (facts.status !== 'draft') return reply(res, 409, { ok: false, error: 'not_draft' });

  const base = String(process.env.BLOG_APPROVE_BASE || 'https://eco360.ai').replace(/\/+$/, '');
  const mail = composeMail({
    title: facts.title,
    ingress: ingressOf(md),
    previewUrl: `${f.previewUrl}/blog/${f.slug}`,
    approveUrl: `${base}/api/blog-approve?t=${signToken({ branch: f.branch, slug: f.slug, sha: f.sha }, secret)}`,
    expiresOn: new Date(Date.now() + TTL_SECONDS * 1000).toISOString().slice(0, 10),
  });
  let r;
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `blog-${f.sha}-${f.slug}` }, // a replayed request does not send twice
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) { console.error(`blog-notify: ${e.name}`); return reply(res, 502, { ok: false, error: 'send' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`blog-notify: Resend answered ${r.status}: ${j.name || '?'} ${String(j.message || '').slice(0, 200)}`); return reply(res, 502, { ok: false, error: 'send' }); }
  console.log(`blog-notify: sent for ${f.slug} (${f.sha.slice(0, 7)}), ${mail.to.length + (mail.cc ? mail.cc.length : 0)} recipient(s), Resend id ${j.id || '?'}`); // no addresses in logs or in the answer
  return reply(res, 200, { ok: true, id: j.id || null });
}

export default async function handler(req, res) {
  try {
    return await handle(req, res);
  } catch (e) {
    console.error(`blog-notify: ${e.name}`);
    return reply(res, 502, { ok: false, error: 'github' });
  }
}
