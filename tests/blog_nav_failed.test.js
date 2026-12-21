// Visitor links to /blog (main nav desktop + mobile, footer Company column) exist only while a post is approved; and the "publish failed" mail.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { addLinks, stripLinks, NAV_LINKS, LINK_MARK } from '../scripts/lib/render.mjs';
import { buildBlog } from '../scripts/build-blog.mjs';
import handler from '../api/blog-publish-failed.mjs';
import { signFailed, verifyFailed } from '../api/_lib/blog-sign.mjs';
import { composeFailedMail } from '../api/_lib/blog-mail.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const home = () => readFileSync(join(ROOT, 'public/index.html'), 'utf8').replace(new RegExp(`${LINK_MARK.start}[\\s\\S]*?${LINK_MARK.end}`, 'g'), '');
const count = (s, re) => (s.match(re) || []).length;

describe('Blog links on the home page', () => {
  const base = home();
  it('every anchor exists exactly once in the real page', () => {
    for (const { anchor } of NAV_LINKS) expect(base.split(anchor).length, anchor).toBe(2);
  });
  it('with a published post: Blog sits after DPP and before Book a demo in the desktop nav, in the mobile menu, and in the footer Company column', () => {
    const h = addLinks(base);
    const nav = h.slice(h.indexOf('<nav class="vh-nav"'), h.indexOf('id="menuBtn"'));
    expect(nav.indexOf('>DPP</a>')).toBeLessThan(nav.indexOf('href="/blog">Blog</a>'));
    expect(nav.indexOf('href="/blog">Blog</a>')).toBeLessThan(nav.indexOf('Book a demo'));
    const panel = h.slice(h.indexOf('id="vhPanel"'), h.indexOf('<!-- ambient sound'));
    expect(panel.indexOf('>DPP</a>')).toBeLessThan(panel.indexOf('href="/blog">Blog</a>'));
    expect(panel.indexOf('href="/blog">Blog</a>')).toBeLessThan(panel.indexOf('Book a demo'));
    const company = h.slice(h.indexOf('<h3>Company</h3>'), h.indexOf('<h3>Legal</h3>'));
    expect(company).toContain('<li><a href="/blog">Blog</a></li>');
    expect(count(h, /href="\/blog">Blog</g)).toBe(3);
  });
  it('without a post: no Blog link anywhere, and stripLinks restores the page byte for byte', () => {
    expect(base).not.toMatch(/href="\/blog"/);
    expect(stripLinks(addLinks(base))).toBe(base);
    expect(addLinks(addLinks(base))).toBe(addLinks(base)); // idempotent
  });
  it('a missing or doubled anchor throws instead of silently dropping the links', () => {
    expect(() => addLinks(base.replace('<a class="vh-l4" href="#dpp">DPP</a>', ''))).toThrow(/exactly once/);
    expect(() => addLinks(`${base}<li><a href="#team">Team</a></li>`)).toThrow(/exactly once/);
  });
  it('the build adds the links only when a post is approved and removes them again when the last one goes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'navtest-'));
    try {
      mkdirSync(join(dir, 'public'), { recursive: true });
      writeFileSync(join(dir, 'public/index.html'), base);
      const post = (status) => `---\ntitle: "T"\nslug: t-post\ndate: 2026-12-21\ndescription: "D."\nstatus: ${status}\n---\n\nBody.\n`;
      const run = (status) => {
        rmSync(join(dir, 'content'), { recursive: true, force: true });
        mkdirSync(join(dir, 'content/posts'), { recursive: true });
        if (status) writeFileSync(join(dir, 'content/posts/t-post.md'), post(status));
        return buildBlog({ postsDir: join(dir, 'content/posts'), publicDir: join(dir, 'public'), templatesDir: join(ROOT, 'templates'), fontsDir: join(ROOT, 'templates/fonts'), manifestPath: join(dir, 'm.json'), includeDrafts: false });
      };
      run(null);
      expect(readFileSync(join(dir, 'public/index.html'), 'utf8')).toBe(base);
      run('draft');
      expect(readFileSync(join(dir, 'public/index.html'), 'utf8')).toBe(base); // a draft never shows a link
      run('approved');
      expect(count(readFileSync(join(dir, 'public/index.html'), 'utf8'), /href="\/blog">Blog</g)).toBe(3);
      run(null);
      expect(readFileSync(join(dir, 'public/index.html'), 'utf8')).toBe(base);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('/api/blog-publish-failed', () => {
  const SECRET = 'test-secret-0123456789abcdef';
  const SHA = 'd'.repeat(40);
  const DEP = 'https://eco360-webpage-28pzlib5u-jyriroselius-clouds-projects.vercel.app';
  const realFetch = globalThis.fetch;
  let calls;
  function fake({ message = 'Publish blog post imds-request (approved by link)', commit = 200, resend = 200 } = {}) {
    calls = [];
    globalThis.fetch = vi.fn(async (url, o = {}) => {
      const u = new URL(url);
      calls.push({ host: u.host, path: u.pathname, headers: o.headers, body: o.body ? JSON.parse(o.body) : null });
      const reply = (s, j) => ({ ok: s < 300, status: s, json: async () => j });
      if (u.host === 'api.resend.com') return reply(resend, { id: 'em_f1' });
      if (u.pathname.endsWith(`/commits/${SHA}`)) return reply(commit, { commit: { message } });
      if (u.pathname.includes('/contents/content/posts/')) return reply(200, { content: Buffer.from('---\ntitle: "A <b> title"\nslug: imds-request\ndate: 2026-12-21\ndescription: "D."\nstatus: approved\n---\n').toString('base64') });
      return reply(404, {});
    });
  }
  const send = async (over = {}, { sign = true } = {}) => {
    const f = { ts: String(Date.now()), sha: SHA, deploymentUrl: DEP, ...over };
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
    await handler({ method: 'POST', headers: {}, body: { ...f, sig: sign ? signFailed(f, SECRET) : 'a'.repeat(64) } }, res);
    return res;
  };
  beforeEach(() => {
    Object.assign(process.env, { BLOG_APPROVE_SECRET: SECRET, GITHUB_BLOG_TOKEN: 'gh', RESEND_API_KEY: 're', BLOG_NOTIFY_TO: 'to@example.com' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fake();
  });
  afterEach(() => { vi.restoreAllMocks(); globalThis.fetch = realFetch; for (const k of ['BLOG_APPROVE_SECRET', 'GITHUB_BLOG_TOKEN', 'RESEND_API_KEY', 'BLOG_NOTIFY_TO']) delete process.env[k]; });

  it('mails "Blog publish failed: <title>" for a failed publish commit, once per commit (idempotency key), without addresses in the answer', async () => {
    const r = await send();
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ ok: true, id: 'em_f1' });
    const m = calls.find((c) => c.host === 'api.resend.com');
    expect(m.body.subject).toBe('Blog publish failed: A <b> title');
    expect(m.body.to).toEqual(['to@example.com']);
    expect(m.body.html).toContain('A &lt;b&gt; title');
    expect(m.body.text).toContain(DEP);
    expect(m.headers['Idempotency-Key']).toBe(`blog-failed-${SHA}`);
    expect(r.body).not.toContain('example.com');
  });
  it('a failed deploy of any other commit sends nothing (409)', async () => {
    for (const message of ['Fix tests', 'Merge pull request #1', 'Publish blog post (approved by link)', 'x\nPublish blog post a (approved by link)']) {
      fake({ message });
      expect((await send()).statusCode, message).toBe(409);
      expect(calls.some((c) => c.host === 'api.resend.com')).toBe(false);
    }
  });
  it('bad or old signature, other label, bad fields: refused before GitHub or Resend is called', async () => {
    expect((await send({}, { sign: false })).statusCode).toBe(403);
    const f = { ts: String(Date.now() - 20 * 60 * 1000), sha: SHA, deploymentUrl: DEP };
    const res = { headers: {}, setHeader() {}, end(s) { this.body = s; } };
    await handler({ method: 'POST', body: { ...f, sig: signFailed(f, SECRET) } }, res);
    expect(res.statusCode).toBe(403);
    expect(verifyFailed({ ts: String(Date.now()), sha: SHA, deploymentUrl: DEP }, 'z'.repeat(64), SECRET).ok).toBe(false);
    expect((await send({ sha: 'nope' })).statusCode).toBe(400);
    expect((await send({ deploymentUrl: 'https://evil.example' })).statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });
  it('GET is refused; missing secret = 503; Resend failing = 502', async () => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; } };
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    fake({ resend: 500 });
    expect((await send()).statusCode).toBe(502);
    delete process.env.BLOG_APPROVE_SECRET;
    expect((await send({}, { sign: false })).statusCode).toBe(503);
  });
  it('a notify signature cannot be replayed as a failed-publish signature (the label is part of what is signed)', () => {
    const f = { ts: String(Date.now()), sha: SHA, deploymentUrl: DEP };
    const hmac = (label) => crypto.createHmac('sha256', SECRET).update([label, f.ts, f.sha, f.deploymentUrl].join('\n')).digest('hex');
    expect(verifyFailed(f, hmac('blog-publish-failed'), SECRET).ok).toBe(true);
    for (const other of ['blog-notify', 'blog-approve', '']) expect(verifyFailed(f, hmac(other), SECRET).ok, other).toBe(false);
    expect(composeFailedMail({ title: 'T', slug: 's', sha: SHA, deploymentUrl: DEP }, { BLOG_NOTIFY_TO: 'a@b.c' }).subject).toBe('Blog publish failed: T');
    expect(signFailed(f, SECRET)).toMatch(/^[0-9a-f]{64}$/);
  });
});
