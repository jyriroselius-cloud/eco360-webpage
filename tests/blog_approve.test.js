// Blog approval pipeline with a fake GitHub and a fake Resend (no network):
// signing, 14-day expiry, branch pattern, GET never merges, POST changes one file and merges, merge failure paths,
// the notify endpoint (signature, 10-minute window, preview-URL allow-list), the draft gate and the CSP the approve page needs.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import handler, { approveMarkdown, postFacts } from '../api/blog-approve.mjs';
import notify from '../api/blog-notify.mjs';
import { signToken, verifyToken, TTL_SECONDS, signNotify, verifyNotify, BRANCH_RE } from '../api/_lib/blog-sign.mjs';
import { composeMail, recipients } from '../api/_lib/blog-mail.mjs';
import { isPostBranchFile, isAllowedPreviewUrl } from '../api/_lib/blog-const.mjs';
import { draftsAllowed } from '../scripts/build-blog.mjs';

const SECRET = 'test-secret-0123456789abcdef';
const BRANCH = 'blog/2026-12-21-testi';
const SLUG = 'testi-post';
const SHA = 'a'.repeat(40);
const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);
const DAY = 86400e3;
const PREVIEW = 'https://eco360-webpage-abc123-jyriroselius-clouds-projects.vercel.app';
const MD = `---\ntitle: "[TESTI] Post"\nslug: ${SLUG}\ndate: 2026-12-21\ndescription: "The lead of the test post."\nstatus: draft\n---\n\nBody with status: draft in the text.\n`;
const tok = signToken({ branch: BRANCH, slug: SLUG, sha: SHA }, SECRET, NOW);

describe('signed links', () => {
  it('round trip', () => expect({ ...verifyToken(tok, SECRET, NOW + 1000), exp: 0 }).toEqual({ ok: true, branch: BRANCH, slug: SLUG, sha: SHA, exp: 0 }));
  it('expires after 14 days, exactly', () => {
    expect(TTL_SECONDS).toBe(14 * 24 * 3600);
    expect(verifyToken(tok, SECRET, NOW + 13 * DAY).ok).toBe(true);
    expect(verifyToken(tok, SECRET, NOW + 14 * DAY - 1000).ok).toBe(true);
    expect(verifyToken(tok, SECRET, NOW + 14 * DAY)).toEqual({ ok: false, reason: 'expired' });
    expect(verifyToken(tok, SECRET, NOW + 15 * DAY).reason).toBe('expired');
  });
  it('wrong secret, tampered payload, tampered signature, garbage', () => {
    expect(verifyToken(tok, 'another-secret-0123456789', NOW).reason).toBe('signature');
    const forged = Buffer.from(JSON.stringify({ b: 'blog/other', s: SLUG, c: SHA, e: Math.floor(NOW / 1000) + 99999 })).toString('base64url');
    expect(verifyToken(`${forged}.${tok.split('.')[1]}`, SECRET, NOW).reason).toBe('signature');
    expect(verifyToken(`${tok.slice(0, -2)}AA`, SECRET, NOW).reason).toBe('signature');
    for (const g of [undefined, '', 'x', 'a.b', `${tok}.x`, '../..']) expect(verifyToken(g, SECRET, NOW).ok).toBe(false);
  });
  it('the previewed commit is part of the signature', () => {
    const other = JSON.stringify({ b: BRANCH, s: SLUG, c: 'b'.repeat(40), e: Math.floor(NOW / 1000) + 99999 });
    expect(verifyToken(`${Buffer.from(other).toString('base64url')}.${tok.split('.')[1]}`, SECRET, NOW).reason).toBe('signature');
  });
  it('no or short secret', () => {
    expect(verifyToken(tok, '', NOW).reason).toBe('secret');
    expect(() => signToken({ branch: BRANCH, slug: SLUG, sha: SHA }, 'short')).toThrow();
  });
});

describe('wrong branch pattern is never signed, merged or mailed', () => {
  it('only blog/* branches and clean slugs/commits are signed', () => {
    for (const b of ['main', 'master', 'blog/', 'blog/../x', 'feature/x', 'feature/blog-approve-pipeline', 'blog/a b', 'refs/heads/blog/x', 'Blog/x']) {
      expect(BRANCH_RE.test(b), b).toBe(false);
      expect(() => signToken({ branch: b, slug: SLUG, sha: SHA }, SECRET), b).toThrow();
    }
    expect(() => signToken({ branch: BRANCH, slug: '../x', sha: SHA }, SECRET)).toThrow();
    expect(() => signToken({ branch: BRANCH, slug: SLUG, sha: 'main' }, SECRET)).toThrow();
  });
  it('the draft gate: a draft never renders on main, production or an unknown ref; it does on a branch preview', () => {
    for (const env of [{}, { VERCEL_GIT_COMMIT_REF: 'main' }, { VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: BRANCH }, { VERCEL_ENV: 'production' }]) expect(draftsAllowed({ env }), JSON.stringify(env)).toBe(false);
    expect(draftsAllowed({ env: { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: BRANCH } })).toBe(true);
  });
  it('allow-list: the post file and its own asset folder only', () => {
    expect(isPostBranchFile(`content/posts/${SLUG}.md`, { slug: SLUG })).toBe(true);
    for (const f of [`content/posts/${SLUG}/diagram.svg`, `content/posts/${SLUG}/a-b_c.1.png`, `content/posts/${SLUG}/x.webp`]) expect(isPostBranchFile(f, { slug: SLUG }), f).toBe(true);
    for (const f of [`content/posts/${SLUG}/../other/x.svg`, `content/posts/${SLUG}/..`, `content/posts/${SLUG}//x.svg`, `content/posts/${SLUG}/.hidden`, `content/posts/${SLUG}/`, `content/posts/${SLUG}x/x.svg`, `content/posts/other/x.svg`, `content/posts/${SLUG}/../../../api/x.mjs`, `content/${SLUG}/x.svg`, `public/blog/${SLUG}/x.svg`]) expect(isPostBranchFile(f, { slug: SLUG }), f).toBe(false);
    for (const f of ['api/blog-approve.mjs', 'tests/blog.test.js', 'vercel.json', 'public/index.html', 'content/claims-rules.json', 'content/posts/other.md', `content/posts/../${SLUG}.md`, '.github/workflows/blog-notify.yml', 'package.json']) expect(isPostBranchFile(f, { slug: SLUG }), f).toBe(false);
  });
});

describe('helpers', () => {
  it('approveMarkdown changes only the front matter status, and only a single draft line', () => {
    expect(approveMarkdown(MD)).toBe(MD.replace('status: draft\n---', 'status: approved\n---'));
    expect(approveMarkdown(MD)).toContain('Body with status: draft in the text.');
    expect(approveMarkdown(MD.replace('draft\n---', 'approved\n---'))).toBeNull();
    expect(approveMarkdown(MD.replace('---\n\nBody', 'status: draft\n---\n\nBody'))).toBeNull();
  });
  it('approveMarkdown keeps replacement patterns literal ($&, $1, $\') in the front matter', () => {
    const tricky = MD.replace('"The lead of the test post."', () => '"Costs $& and $1 and $\' and $` here"');
    const a = approveMarkdown(tricky);
    expect(a).toBe(tricky.replace('status: draft\n---', () => 'status: approved\n---'));
    expect(a).toContain('Costs $& and $1 and $\' and $` here');
  });
  it('postFacts', () => expect(postFacts(MD)).toEqual({ title: '[TESTI] Post', status: 'draft', description: 'The lead of the test post.' }));
  it('mail: subject, lead, preview link, Publish button, escaping, recipients from env only', () => {
    const env = { BLOG_NOTIFY_TO: 'to@example.com', BLOG_NOTIFY_CC: 'cc@example.com, TO@example.com' };
    const m = composeMail({ title: 'T <b>', ingress: 'Lead', previewUrl: `${PREVIEW}/blog/x`, approveUrl: 'https://eco360.ai/api/blog-approve?t=abc', expiresOn: '2027-01-04' }, env);
    expect(m.subject).toBe('Blog draft for approval: T <b>');
    expect(m.from).toBe('Eco360 <noreply@eco360.ai>');
    expect(m.to).toEqual(['to@example.com']);
    expect(m.cc).toEqual(['cc@example.com']); // the same address as "to" is not repeated
    for (const s of ['Lead', `${PREVIEW}/blog/x`, '?t=abc']) expect(m.html.includes(s) && m.text.includes(s), s).toBe(true);
    expect(m.html).toContain('>Publish</a>');
    expect(m.html).toContain('T &lt;b&gt;');
    expect(m.html).not.toContain('<b>');
    expect(recipients({})).toEqual({ to: [], cc: [] });
  });
});

// ---- fake GitHub ----
const b64 = (t) => Buffer.from(t).toString('base64');
function fakeGithub({ mainStatus = null, status = 'draft', files = [`content/posts/${SLUG}.md`], ahead = 1, mergeStatus = 201, head = SHA, entryStatus = 'modified', previous, deleteStatus = 204 } = {}) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const method = o.method || 'GET';
    const u = new URL(url); const p = u.pathname.replace('/repos/jyriroselius-cloud/eco360-webpage', ''); const ref = u.searchParams.get('ref');
    calls.push({ method, p, body: o.body ? JSON.parse(o.body) : null });
    const reply = (s, j) => ({ ok: s < 300, status: s, json: async () => j });
    if (method === 'GET' && p === `/git/ref/heads/${BRANCH}`) return reply(200, { object: { sha: head } });
    if (method === 'GET' && p === `/compare/main...${SHA}`) return reply(200, { ahead_by: ahead, files: files.map((filename) => ({ filename, status: entryStatus, ...(previous ? { previous_filename: previous } : {}) })) });
    if (method === 'GET' && p === `/contents/content/posts/${SLUG}.md` && ref === 'main') return mainStatus ? reply(200, { sha: 'msha', content: b64(MD.replace('status: draft\n---', `status: ${mainStatus}\n---`)) }) : reply(404, {});
    if (method === 'GET' && p === `/contents/content/posts/${SLUG}.md`) return reply(200, { sha: 'mdsha', content: b64(MD.replace('status: draft\n---', `status: ${status}\n---`)) });
    if (method === 'GET' && p === `/git/commits/${SHA}`) return reply(200, { tree: { sha: 'tree0' } });
    if (method === 'POST' && p === '/git/blobs') return reply(201, { sha: 'blob1' });
    if (method === 'POST' && p === '/git/trees') return reply(201, { sha: 'tree1' });
    if (method === 'POST' && p === '/git/commits') return reply(201, { sha: 'commit1' });
    if (method === 'PATCH' && p === `/git/refs/heads/${BRANCH}`) return reply(200, {});
    if (method === 'POST' && p === '/merges') return reply(mergeStatus, {});
    if (method === 'DELETE' && p === `/git/refs/heads/${BRANCH}`) return reply(deleteStatus, {});
    return reply(404, {});
  });
  return calls;
}
async function call(method, { t = tok, query = true } = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
  const req = method === 'GET' ? { method, url: `/api/blog-approve${query ? `?t=${t}` : ''}`, headers: {} } : { method, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: { t } };
  await handler(req, res);
  return res;
}
const writes = (calls) => calls.filter((c) => c.method !== 'GET');
const realFetch = globalThis.fetch;

beforeEach(() => {
  process.env.BLOG_APPROVE_SECRET = SECRET;
  process.env.GITHUB_BLOG_TOKEN = 'gh-test';
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = realFetch;
  for (const k of ['BLOG_APPROVE_SECRET', 'GITHUB_BLOG_TOKEN', 'RESEND_API_KEY', 'BLOG_NOTIFY_TO', 'BLOG_NOTIFY_CC']) delete process.env[k];
});

describe('/api/blog-approve: wrong or expired link = 403', () => {
  for (const method of ['GET', 'POST']) {
    it(`${method}: bad signature, garbage, no token, expired: 403 and no GitHub call`, async () => {
      const calls = fakeGithub();
      for (const bad of [`${tok.slice(0, -3)}AAA`, 'nonsense', '']) {
        expect((await call(method, { t: bad })).statusCode, bad).toBe(403);
      }
      expect((await call('GET', { query: false })).statusCode).toBe(403);
      vi.useFakeTimers({ now: NOW + 14 * DAY + 5000 });
      const r = await call(method, { t: tok });
      expect(r.statusCode).toBe(403);
      expect(r.body).toMatch(/expired/);
      expect(calls).toHaveLength(0);
    });
  }
  it('other methods 405; missing config 503; nothing is called', async () => {
    const calls = fakeGithub();
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
    await handler({ method: 'PUT', url: '/', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    delete process.env.GITHUB_BLOG_TOKEN;
    expect((await call('GET')).statusCode).toBe(503);
    process.env.GITHUB_BLOG_TOKEN = 'gh-test';
    delete process.env.BLOG_APPROVE_SECRET;
    expect((await call('GET')).statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });
});

describe('/api/blog-approve: GET never merges', () => {
  it('shows "Publish <title>?" with a POST form and writes nothing', async () => {
    const calls = fakeGithub();
    const r = await call('GET');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/Publish \[TESTI\] Post\?/);
    expect(r.body).toMatch(/<form method="post" action="\/api\/blog-approve"/);
    expect(r.body).toMatch(/name="t"/);
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect(writes(calls)).toHaveLength(0);
  });
  it('already approved, moved branch, nothing ahead: still writes nothing', async () => {
    let calls = fakeGithub({ status: 'approved' });
    expect((await call('GET')).body).toMatch(/already marked approved/);
    expect(writes(calls)).toHaveLength(0);
    calls = fakeGithub({ head: 'c'.repeat(40) });
    const r = await call('GET');
    expect(r.statusCode).toBe(409);
    expect(r.body).not.toMatch(/<form/);
    expect(writes(calls)).toHaveLength(0);
  });
});

describe('/api/blog-approve: POST publishes', () => {
  it('one commit that changes only the post file, then the merge into main', async () => {
    const calls = fakeGithub();
    const r = await call('POST');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/Published/);
    expect(calls.find((c) => c.p === '/git/blobs').body.content).toBe(MD.replace('status: draft\n---', 'status: approved\n---'));
    expect(calls.find((c) => c.p === '/git/trees').body.tree.map((t) => t.path)).toEqual([`content/posts/${SLUG}.md`]);
    expect(calls.find((c) => c.method === 'PATCH').body.force).toBe(false);
    expect(calls.find((c) => c.p === '/git/commits').body.parents).toEqual([SHA]);
    const merges = calls.filter((c) => c.p === '/merges');
    expect(merges).toHaveLength(1);
    expect(merges[0].body).toEqual({ base: 'main', head: 'commit1', commit_message: `Publish blog post ${SLUG} (approved by link)` });
    expect(calls.findIndex((c) => c.p === '/merges')).toBeGreaterThan(calls.findIndex((c) => c.method === 'PATCH'));
  });
  it('a branch that adds the post and its images is published; only the markdown file is rewritten', async () => {
    const calls = fakeGithub({ files: [`content/posts/${SLUG}.md`, `content/posts/${SLUG}/d.svg`], entryStatus: 'added' });
    expect((await call('POST')).statusCode).toBe(200);
    expect(calls.find((c) => c.p === '/git/trees').body.tree.map((t) => t.path)).toEqual([`content/posts/${SLUG}.md`]);
    expect(calls.filter((c) => c.p === '/merges')).toHaveLength(1);
  });
  it('already approved on the branch: no new commit, only the merge', async () => {
    const calls = fakeGithub({ status: 'approved' });
    expect((await call('POST')).statusCode).toBe(200);
    expect(writes(calls).map((c) => c.p)).toEqual(['/merges', `/git/refs/heads/${BRANCH}`]);
  });
  it('after a successful merge the blog branch is deleted (and only then)', async () => {
    const calls = fakeGithub();
    expect((await call('POST')).statusCode).toBe(200);
    const del = calls.filter((c) => c.method === 'DELETE');
    expect(del.map((c) => c.p)).toEqual([`/git/refs/heads/${BRANCH}`]);
    expect(calls.findIndex((c) => c.method === 'DELETE')).toBeGreaterThan(calls.findIndex((c) => c.p === '/merges'));
    for (const over of [{ mergeStatus: 409 }, { mergeStatus: 204 }, { mergeStatus: 500 }, { ahead: 0 }, { head: 'f'.repeat(40) }]) {
      const c = fakeGithub(over);
      await call('POST');
      expect(c.some((x) => x.method === 'DELETE'), JSON.stringify(over)).toBe(false);
    }
  });
  it('a branch that cannot be deleted does not turn the publish into a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeGithub({ deleteStatus: 403 });
    const r = await call('POST');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/Published/);
  });
  it('the branch name is a blog/* name by construction: the delete path is the signed branch only', () => {
    expect(BRANCH_RE.test('main')).toBe(false);
    expect(BRANCH_RE.test('blog/../main')).toBe(false);
  });
});

// A stateful fake: the branch, the ref and main move as the calls arrive (two clicks on Publish racing each other).
function racyGithub({ branchGone = false, merged = false } = {}) {
  const st = { head: SHA, branch: !branchGone, merged, calls: [] };
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const method = o.method || 'GET'; const u = new URL(url); const p = u.pathname.replace('/repos/jyriroselius-cloud/eco360-webpage', ''); const ref = u.searchParams.get('ref');
    st.calls.push({ method, p });
    const reply = (s, j) => ({ ok: s < 300, status: s, json: async () => j });
    const md = (stt) => b64(MD.replace('status: draft\n---', `status: ${stt}\n---`));
    if (method === 'GET' && p === `/git/ref/heads/${BRANCH}`) return st.branch ? reply(200, { object: { sha: st.head } }) : reply(404, {});
    if (method === 'GET' && p === `/compare/main...${SHA}`) return reply(200, { ahead_by: st.merged ? 0 : 1, files: [{ filename: `content/posts/${SLUG}.md`, status: 'modified' }] });
    if (method === 'GET' && p === `/contents/content/posts/${SLUG}.md`) {
      if (ref === 'main') return st.merged ? reply(200, { sha: 'm', content: md('approved') }) : reply(404, {});
      return reply(200, { sha: 'b', content: md(ref === 'commit1' ? 'approved' : 'draft') });
    }
    if (method === 'GET' && p === `/git/commits/${SHA}`) return reply(200, { tree: { sha: 'tree0' } });
    if (method === 'POST' && p === '/git/blobs') return reply(201, { sha: 'blob1' });
    if (method === 'POST' && p === '/git/trees') return reply(201, { sha: 'tree1' });
    if (method === 'POST' && p === '/git/commits') return reply(201, { sha: 'commit1' });
    if (method === 'PATCH' && p === `/git/refs/heads/${BRANCH}`) { if (st.head !== SHA) return reply(422, {}); st.head = 'commit1'; return reply(200, {}); }
    if (method === 'POST' && p === '/merges') { await new Promise((r) => setTimeout(r, 3)); if (st.merged) return reply(204, {}); st.merged = true; return reply(201, {}); }
    if (method === 'DELETE' && p === `/git/refs/heads/${BRANCH}`) { st.branch = false; return reply(204, {}); }
    return reply(404, {});
  });
  return st;
}

describe('/api/blog-approve: publishing is idempotent (a double click is not an error)', () => {
  beforeEach(() => { process.env.BLOG_SETTLE_MS = '5'; });
  afterEach(() => { delete process.env.BLOG_SETTLE_MS; });
  it('two concurrent POSTs: one merge, both answers say published', async () => {
    const st = racyGithub();
    const [a, b] = await Promise.all([call('POST'), call('POST')]);
    expect(st.calls.filter((c) => c.p === '/merges' && c.method === 'POST')).toHaveLength(1);
    for (const r of [a, b]) { expect(r.statusCode).toBe(200); expect(r.body).toMatch(/published/i); expect(r.body).not.toMatch(/Not published|branch changed/i); }
    expect([a, b].filter((r) => /<title>Published</.test(r.body))).toHaveLength(1);          // the first click
    expect([a, b].filter((r) => /<title>Already published</.test(r.body))).toHaveLength(1);  // the one that lost the race
  });
  it('three concurrent POSTs: still one merge, nobody sees an error', async () => {
    const st = racyGithub();
    const rs = await Promise.all([call('POST'), call('POST'), call('POST')]);
    expect(st.calls.filter((c) => c.p === '/merges' && c.method === 'POST')).toHaveLength(1);
    for (const r of rs) { expect(r.statusCode).toBe(200); expect(r.body).toMatch(/published/i); }
  });
  it('a POST after the publish (the branch is gone, main has the approved post): "Already published", nothing written', async () => {
    const st = racyGithub({ branchGone: true, merged: true });
    const r = await call('POST');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/<title>Already published</);
    expect(st.calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });
  it('a POST after the publish while the branch still exists (delete failed): "Already published", no second merge', async () => {
    const st = racyGithub({ merged: true });
    const r = await call('POST');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/<title>Already published</);
    expect(st.calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });
  it('merge says 204 (main already has it) and main has the approved post: "Already published"', async () => {
    fakeGithub({ mergeStatus: 204, mainStatus: 'approved' });
    const r = await call('POST');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/Already published/);
  });
  it('the same answers are NOT given when main does not have the post: the errors stay errors', async () => {
    for (const [over, status] of [[{ mergeStatus: 204 }, 409], [{ head: 'c'.repeat(40) }, 409], [{ ahead: 0, files: [] }, 409], [{ mergeStatus: 409 }, 409]]) {
      fakeGithub({ ...over, mainStatus: 'draft' });
      const r = await call('POST');
      expect(r.statusCode, JSON.stringify(over)).toBe(status);
      expect(r.body).toMatch(/Not published/);
    }
  });
  it('a lost race whose winner never finishes the merge is reported as the original error, not as success', async () => {
    const st = racyGithub();
    st.head = 'other'; // the ref moved (a parallel click) but main never gets the post
    const r = await call('POST');
    expect(r.body).not.toMatch(/Already published/);
  });
  it('GET after the publish: the link says the post is already published', async () => {
    racyGithub({ branchGone: true, merged: true });
    const r = await call('GET');
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatch(/Already published/);
  });
});
describe('/api/blog-approve: the page cannot be submitted twice', () => {
  it('the guard script disables every submit button after the first submit and ignores a second one', async () => {
    fakeGithub();
    const r = await call('GET');
    const src = /<script>([\s\S]*?)<\/script>/.exec(r.body)[1];
    const listeners = {}; const buttons = [{ disabled: false }, { disabled: false }];
    const env = { document: { addEventListener: (n, f) => { listeners[n] = f; }, querySelectorAll: () => buttons }, window: { addEventListener: () => {} }, location: {}, setTimeout: (f) => f() };
    new Function('document', 'window', 'location', 'setTimeout', src)(env.document, env.window, env.location, env.setTimeout);
    let prevented = 0; const ev = { preventDefault: () => { prevented++; } };
    listeners.submit(ev);
    expect(buttons.map((b) => b.disabled)).toEqual([true, true]);
    expect(prevented).toBe(0); // the first submit goes through
    listeners.submit(ev);
    expect(prevented).toBe(1); // a second one is stopped
  });
  it('without JavaScript the buttons are ordinary submit buttons (the markup does not depend on the script)', async () => {
    fakeGithub();
    const r = await call('GET');
    const noScript = r.body.replace(/<script>[\s\S]*?<\/script>/, '');
    expect((noScript.match(/<form method="post" action="\/api\/blog-approve">/g) || []).length).toBe(2);
    expect(noScript).toMatch(/name="action" value="publish"/);
    expect(noScript).toMatch(/name="action" value="changes"/);
  });
});

describe('/api/blog-approve: failure paths give a clear message and write nothing', () => {
  const stray = /changes more than this post's file/;
  for (const [name, opts, status, re] of [
    ['code in the branch', { files: [`content/posts/${SLUG}.md`, 'api/blog-approve.mjs'] }, 409, stray],
    ['a file outside the post folder next to an image', { files: [`content/posts/${SLUG}.md`, `content/posts/${SLUG}/d.svg`, 'public/index.html'] }, 409, stray],
    ['an image that escapes its folder', { files: [`content/posts/${SLUG}.md`, `content/posts/${SLUG}/../other/d.svg`] }, 409, stray],
    ['a test file in the branch', { files: [`content/posts/${SLUG}.md`, 'tests/blog.test.js'] }, 409, stray],
    ['vercel.json in the branch', { files: [`content/posts/${SLUG}.md`, 'vercel.json'] }, 409, stray],
    ['another post source', { files: [`content/posts/${SLUG}.md`, 'content/posts/other.md'] }, 409, stray],
    ['a rename out of the list', { entryStatus: 'renamed', previous: 'api/lead.mjs' }, 409, stray],
    ['a removal', { entryStatus: 'removed' }, 409, stray],
    ['nothing ahead of main (already published)', { ahead: 0, files: [] }, 409, /already on main/],
    ['the post file untouched', { files: ['public/index.html'] }, 409, /changes more than|does not change/],
    ['branch moved after the preview (stale link)', { head: 'c'.repeat(40) }, 409, /new commits since the preview/],
  ]) {
    it(name, async () => {
      const calls = fakeGithub(opts);
      const r = await call('POST');
      expect(r.statusCode).toBe(status);
      expect(r.body).toMatch(re);
      expect(writes(calls)).toHaveLength(0);
    });
  }
  it('merge conflict: no crash, 409 with a clear message, nothing else changed after the approval commit', async () => {
    const calls = fakeGithub({ mergeStatus: 409 });
    const r = await call('POST');
    expect(r.statusCode).toBe(409);
    expect(r.body).toMatch(/conflict/);
    expect(r.body).toMatch(/updated from main by hand/);
    expect(writes(calls).filter((c) => c.p === '/merges')).toHaveLength(1);
  });
  it('merge refused with another status (GitHub error): 502, no crash', async () => {
    fakeGithub({ mergeStatus: 500 });
    const r = await call('POST');
    expect(r.statusCode).toBe(502);
    expect(r.body).toMatch(/merge failed/);
  });
  it('main already has everything (204)', async () => {
    fakeGithub({ mergeStatus: 204 });
    expect((await call('POST')).statusCode).toBe(409);
  });
  it('branch deleted: 404 with a message', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    const r = await call('POST');
    expect(r.statusCode).toBe(404);
    expect(r.body).toMatch(/no longer exists/);
  });
  it('GitHub unreachable: a clear 502 page, no crash, nothing written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    globalThis.fetch = vi.fn(async () => { throw new Error('network down'); });
    const r = await call('POST');
    expect(r.statusCode).toBe(502);
    expect(r.body).toMatch(/GitHub could not be reached/);
    expect(r.body).toMatch(/Nothing was merged/);
  });
});

describe('/api/blog-notify: signed request from the GitHub Action', () => {
  const f = { ts: String(NOW), branch: BRANCH, sha: SHA, slug: SLUG, previewUrl: PREVIEW };
  it('signature: round trip, any field changes it, 10-minute window', () => {
    const sig = signNotify(f, SECRET);
    expect(verifyNotify(f, sig, SECRET, NOW + 1000)).toEqual({ ok: true });
    expect(verifyNotify(f, sig, SECRET, NOW + 10 * 60e3)).toEqual({ ok: true });
    expect(verifyNotify(f, sig, SECRET, NOW + 10 * 60e3 + 1).reason).toBe('expired');
    expect(verifyNotify(f, sig, SECRET, NOW - 11 * 60e3).reason).toBe('expired');
    for (const k of Object.keys(f)) expect(verifyNotify({ ...f, [k]: `${f[k]}x` }, sig, SECRET, NOW).reason, k).toBe('signature');
    expect(verifyNotify(f, sig, 'another-secret-0123456789', NOW).reason).toBe('signature');
    expect(verifyNotify(f, 'zz', SECRET, NOW).reason).toBe('signature');
    expect(verifyNotify(f, sig, '', NOW).reason).toBe('secret');
    expect(sig).not.toBe(signToken({ branch: BRANCH, slug: SLUG, sha: SHA }, SECRET, NOW).split('.')[1]);
  });
  it('preview URL allow-list: this project\'s previews only, origin only', () => {
    for (const u of [PREVIEW, 'https://eco360-webpage-git-blog-2026-12-21-testi-jyriroselius-clouds-projects.vercel.app']) expect(isAllowedPreviewUrl(u), u).toBe(true);
    for (const u of ['http://eco360-webpage-abc-jyriroselius-clouds-projects.vercel.app', 'https://evil.example', `${PREVIEW}.evil.example`, 'https://evil.example/eco360-webpage-a-jyriroselius-clouds-projects.vercel.app',
      `${PREVIEW}/path`, `${PREVIEW}/`, `${PREVIEW}:8443`, `https://a@${PREVIEW.slice(8)}`, 'https://scanwai-preview-abc-jyriroselius-clouds-projects.vercel.app', 'https://eco360-webpage-jyriroselius-clouds-projects.vercel.app.evil.example', 'https://eco360.ai', 'https://scanwai-it.vercel.app', '', 'javascript:alert(1)']) expect(isAllowedPreviewUrl(u), u).toBe(false);
  });

  let calls;
  let resend;
  let postStatus;
  const fake = () => {
    calls = [];
    globalThis.fetch = vi.fn(async (url, o = {}) => {
      const u = new URL(url);
      calls.push({ host: u.host, path: u.pathname, method: o.method || 'GET', headers: o.headers, body: o.body ? JSON.parse(o.body) : null });
      const reply = (s, j) => ({ ok: s < 300, status: s, json: async () => j });
      if (u.host === 'api.github.com' && u.pathname.endsWith(`/contents/content/posts/${SLUG}.md`) && u.searchParams.get('ref') === SHA) return reply(200, { content: b64(MD.replace('status: draft\n---', `status: ${postStatus}\n---`)) });
      if (u.host === 'api.github.com') return reply(404, {});
      if (u.host === 'api.resend.com') { const r = resend(); return reply(r.status, r.body); }
      throw new Error(`unexpected fetch ${url}`);
    });
  };
  const send = async (over = {}, { sigOver, method = 'POST', now } = {}) => {
    const fields = { ts: String(now ?? Date.now()), branch: BRANCH, sha: SHA, slug: SLUG, previewUrl: PREVIEW, ...over };
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(x) { this.body = x; } };
    await notify({ method, headers: {}, body: JSON.stringify({ ...fields, sig: sigOver ?? signNotify(fields, SECRET) }) }, res);
    return { status: res.statusCode, json: JSON.parse(res.body) };
  };
  const resendCalls = () => calls.filter((c) => c.host === 'api.resend.com');
  beforeEach(() => {
    process.env.RESEND_API_KEY = 're_test';
    process.env.BLOG_NOTIFY_TO = 'to@example.com';
    resend = () => ({ status: 200, body: { id: 'em_1' } });
    postStatus = 'draft';
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fake();
  });

  it('sends the mail with production\'s own Resend key and a working Publish link', async () => {
    const r = await send();
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, id: 'em_1' }); // no addresses in the answer
    expect(JSON.stringify(r.json)).not.toMatch(/@/);
    expect(resendCalls()).toHaveLength(1);
    const m = resendCalls()[0];
    expect(m.headers.Authorization).toBe('Bearer re_test');
    expect(m.headers['Idempotency-Key']).toBe(`blog-${SHA}-${SLUG}`);
    expect(m.body.subject).toBe('Blog draft for approval: [TESTI] Post');
    expect(m.body.from).toBe('Eco360 <noreply@eco360.ai>');
    expect(m.body.text).toContain('The lead of the test post.');
    expect(m.body.text).toContain(`${PREVIEW}/blog/${SLUG}`);
    const link = /https:\/\/eco360\.ai\/api\/blog-approve\?t=([A-Za-z0-9_.-]+)/.exec(m.body.text);
    expect(link).not.toBeNull();
    expect({ ...verifyToken(link[1], SECRET), exp: 0 }).toEqual({ ok: true, branch: BRANCH, slug: SLUG, sha: SHA, exp: 0 });
  });
  const wrong = { ts: String(Date.now()), branch: BRANCH, sha: SHA, slug: SLUG, previewUrl: PREVIEW };
  for (const [name, args] of [
    ['wrong signature', [{}, { sigOver: 'a'.repeat(64) }]],
    ['signed with another secret', [{}, { sigOver: signNotify(wrong, 'another-secret-0123456789') }]],
    ['missing signature', [{}, { sigOver: '' }]],
    ['11 minutes old timestamp', [{}, { now: Date.now() - 11 * 60e3 }]],
    ['11 minutes in the future', [{}, { now: Date.now() + 11 * 60e3 }]],
    ['no timestamp', [{ ts: '' }]],
    ['tampered slug', [{ slug: 'other' }, { sigOver: signNotify(wrong, SECRET) }]],
  ]) {
    it(`403 and no network call: ${name}`, async () => {
      const r = await send(...args);
      expect(r.status).toBe(403);
      expect(calls).toHaveLength(0);
    });
  }
  it('9 minutes old is still accepted', async () => expect((await send({}, { now: Date.now() - 9 * 60e3 })).status).toBe(200));
  it('a foreign preview URL is refused even with a valid signature', async () => {
    for (const bad of ['https://evil.example', 'http://eco360.ai', `${PREVIEW}/x`, `${PREVIEW}.evil.example`, 'https://scanwai-it.vercel.app']) {
      fake();
      const r = await send({ previewUrl: bad });
      expect(r.status, bad).toBe(400);
      expect(r.json.error).toBe('preview_url');
      expect(calls).toHaveLength(0);
    }
  });
  it('wrong branch pattern, bad commit, bad slug: 400, nothing read or sent', async () => {
    for (const bad of [{ branch: 'main' }, { branch: 'feature/x' }, { branch: 'blog/../x' }, { sha: 'abc' }, { slug: '../x' }]) {
      fake();
      expect((await send(bad)).status, JSON.stringify(bad)).toBe(400);
      expect(calls).toHaveLength(0);
    }
  });
  it('a post that is not a draft gets no mail (409); a missing post 404; Resend failure 502', async () => {
    postStatus = 'approved';
    fake();
    expect((await send()).status).toBe(409);
    expect(resendCalls()).toHaveLength(0);
    postStatus = 'draft';
    fake();
    expect((await send({ slug: 'no-such-post' })).status).toBe(404);
    resend = () => ({ status: 422, body: { name: 'validation_error', message: 'x' } });
    fake();
    expect((await send()).status).toBe(502);
  });
  it('GET is 405; every missing variable is a 503 that sends nothing', async () => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} };
    await notify({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    for (const k of ['BLOG_APPROVE_SECRET', 'RESEND_API_KEY', 'GITHUB_BLOG_TOKEN', 'BLOG_NOTIFY_TO']) {
      const keep = process.env[k];
      delete process.env[k];
      fake();
      expect((await send()).status, k).toBe(503);
      expect(resendCalls()).toHaveLength(0);
      process.env[k] = keep;
    }
  });
  it('recipients: BLOG_NOTIFY_CC adds a copy', async () => {
    process.env.BLOG_NOTIFY_CC = 'cc@example.com';
    await send();
    expect(console.log.mock.calls.flat().join('\n')).not.toMatch(/@/); // no addresses in the log either
    expect([resendCalls()[0].body.to, resendCalls()[0].body.cc]).toEqual([['to@example.com'], ['cc@example.com']]);
  });
});

describe('CSP: the approve page needs nothing new', () => {
  const cfg = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
  const csp = Object.fromEntries(cfg.headers[0].headers.map((h) => [h.key, h.value]))['Content-Security-Policy'];
  it('inline styles (the page uses style attributes) and same-origin form posts are already allowed; nothing was loosened', () => {
    expect(csp).toMatch(/style-src [^;]*'unsafe-inline'/);
    expect(csp).toMatch(/img-src [^;]*'self'/); // post images are served from the same origin
    expect(csp).toMatch(/form-action 'self'/);
    expect(csp).toMatch(/default-src 'self'/);
    expect(csp).toMatch(/frame-ancestors 'none'/);
    expect(csp).not.toMatch(/github|resend/); // the browser never talks to them; the function does
  });
  it('the only script is the double-submit guard (inline, no external source); the forms post to the same origin and work without it', async () => {
    fakeGithub();
    const r = await call('GET');
    const scripts = [...r.body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0][1].trim()).toBe(''); // no src, no attributes
    expect(scripts[0][2]).toMatch(/disabled/);
    expect(scripts[0][2]).not.toMatch(/fetch|XMLHttp|src\s*=|innerHTML|eval/);
    expect(r.body).toMatch(/action="\/api\/blog-approve"/);
    expect(r.body).not.toMatch(/onclick|onsubmit/i);
    expect((r.body.match(/<form\b/g) || []).length).toBe(2);
    expect((r.body.match(/<button type="submit"/g) || []).length).toBe(2); // a plain submit button in each form: works with JavaScript off
  });
});
