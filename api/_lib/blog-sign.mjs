// Signed approval links of the blog pipeline (shared by api/blog-approve.mjs and scripts/blog-notify.mjs).
// Token = base64url(JSON {b: branch, s: slug, c: commit sha that was previewed, e: expiry in epoch seconds}) + "." + base64url(HMAC-SHA256(secret, first part)).
// The token names what may be published; it is the only credential of the link. Secret: env BLOG_APPROVE_SECRET.
import crypto from 'node:crypto';

export const TTL_SECONDS = 14 * 24 * 60 * 60;
export const BRANCH_RE = /^blog\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const SHA_RE = /^[0-9a-f]{40}$/;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const mac = (secret, part) => crypto.createHmac('sha256', secret).update(part).digest();

export function signToken({ branch, slug, sha }, secret, now = Date.now(), ttl = TTL_SECONDS) {
  if (!secret || String(secret).length < 16) throw new Error('BLOG_APPROVE_SECRET is missing or shorter than 16 characters');
  if (!BRANCH_RE.test(branch) || !SLUG_RE.test(slug) || !SHA_RE.test(sha)) throw new Error('invalid branch, slug or commit');
  const part = b64(JSON.stringify({ b: branch, s: slug, c: sha, e: Math.floor(now / 1000) + ttl }));
  return `${part}.${b64(mac(secret, part))}`;
}

/** { ok: true, branch, slug, exp } or { ok: false, reason: 'secret' | 'format' | 'signature' | 'expired' }. Never throws. */
export function verifyToken(token, secret, now = Date.now()) {
  if (!secret || String(secret).length < 16) return { ok: false, reason: 'secret' };
  const m = /^([A-Za-z0-9_-]{1,2000})\.([A-Za-z0-9_-]{43})$/.exec(String(token || ''));
  if (!m) return { ok: false, reason: 'format' };
  const want = mac(secret, m[1]);
  const got = Buffer.from(m[2], 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return { ok: false, reason: 'signature' };
  let d;
  try { d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { return { ok: false, reason: 'format' }; }
  if (!d || !BRANCH_RE.test(d.b) || !SLUG_RE.test(d.s) || !SHA_RE.test(d.c) || !Number.isInteger(d.e)) return { ok: false, reason: 'format' };
  if (now / 1000 >= d.e) return { ok: false, reason: 'expired' };
  return { ok: true, branch: d.b, slug: d.s, sha: d.c, exp: d.e };
}

// ---- signature of a notification request (GitHub Action -> /api/blog-notify): HMAC-SHA256 over the fields and a timestamp, valid 10 minutes.
export const NOTIFY_MAX_AGE_MS = 10 * 60 * 1000;
const notifyInput = (f) => ['blog-notify', f.ts, f.branch, f.sha, f.slug, f.previewUrl].join('\n');

export function signNotify(fields, secret) {
  if (!secret || String(secret).length < 16) throw new Error('BLOG_APPROVE_SECRET is missing or shorter than 16 characters');
  return mac(secret, notifyInput(fields)).toString('hex');
}

// ---- signature of a "publish deploy failed" request (GitHub Action -> /api/blog-publish-failed); own label, so it can never stand in for a notify request.
const failedInput = (f) => ['blog-publish-failed', f.ts, f.sha, f.deploymentUrl].join('\n');
export function signFailed(fields, secret) {
  if (!secret || String(secret).length < 16) throw new Error('BLOG_APPROVE_SECRET is missing or shorter than 16 characters');
  return mac(secret, failedInput(fields)).toString('hex');
}
export function verifyFailed(fields, sig, secret, now = Date.now()) {
  if (!secret || String(secret).length < 16) return { ok: false, reason: 'secret' };
  if (!/^[0-9a-f]{64}$/.test(String(sig || ''))) return { ok: false, reason: 'signature' };
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), mac(secret, failedInput(fields)))) return { ok: false, reason: 'signature' };
  if (!/^\d{13}$/.test(String(fields.ts)) || Math.abs(now - Number(fields.ts)) > NOTIFY_MAX_AGE_MS) return { ok: false, reason: 'expired' };
  return { ok: true };
}

/** { ok: true } or { ok: false, reason: 'secret' | 'signature' | 'expired' }. Never throws. */
export function verifyNotify(fields, sig, secret, now = Date.now()) {
  if (!secret || String(secret).length < 16) return { ok: false, reason: 'secret' };
  if (!/^[0-9a-f]{64}$/.test(String(sig || ''))) return { ok: false, reason: 'signature' };
  const want = mac(secret, notifyInput(fields));
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), want)) return { ok: false, reason: 'signature' };
  const ts = Number(fields.ts);
  if (!/^\d{13}$/.test(String(fields.ts)) || Math.abs(now - ts) > NOTIFY_MAX_AGE_MS) return { ok: false, reason: 'expired' };
  return { ok: true };
}
