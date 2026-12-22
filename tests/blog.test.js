// Blog engine (phase 1): rendering, draft gate, sitemap/llms/feed, empty blog, loader errors.
// Everything runs on fixtures in a temp dir; the real public/ and content/posts are never written.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HtmlValidate } from 'html-validate';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildBlog, draftsAllowed } from '../scripts/build-blog.mjs';
import { loadPosts } from '../scripts/lib/posts.mjs';

const ROOT = process.cwd();
const FIX = resolve(ROOT, 'tests/fixtures/blog');
// The build that runs before the tests may already have written the blog block (once a real post is approved), so the baseline is the hand-written file without it.
const realSitemap = readFileSync(resolve(ROOT, 'public/sitemap.xml'), 'utf8').replace(/[ \t]*<!-- blog:start -->[\s\S]*?<!-- blog:end -->\n?/, '');
const realLlms = readFileSync(resolve(ROOT, 'public/llms.txt'), 'utf8').replace(/\n<!-- blog:start -->[\s\S]*?<!-- blog:end -->\n?/, '');
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const FIVE = ['https://eco360.ai/', 'https://eco360.ai/about', 'https://eco360.ai/claim-methodology', 'https://eco360.ai/privacy', 'https://eco360.ai/terms'];

let tmp, postsDir, publicDir, manifestPath;
const opts = (extra = {}) => ({ postsDir, publicDir, manifestPath, includeDrafts: false, ...extra });
const withFixtures = (...names) => names.forEach((n) => copyFileSync(join(FIX, `${n}.md`), join(postsDir, `${n}.md`)));
const walk = (d) => (existsSync(d) ? readdirSync(d, { recursive: true }).filter((f) => statSync(join(d, f)).isFile()).sort() : []);
const read = (rel) => readFileSync(join(publicDir, rel), 'utf8');

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'blogtest-'));
  postsDir = join(tmp, 'posts');
  publicDir = join(tmp, 'public');
  manifestPath = join(tmp, 'manifest.json');
  mkdirSync(postsDir);
  mkdirSync(publicDir);
  writeFileSync(join(publicDir, 'sitemap.xml'), realSitemap);
  writeFileSync(join(publicDir, 'llms.txt'), realLlms);
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe('draft gate: draftsAllowed()', () => {
  it('blocks drafts locally, on main and in production', () => {
    expect(draftsAllowed({ env: {} })).toBe(false);
    expect(draftsAllowed({ env: { VERCEL_GIT_COMMIT_REF: 'main' } })).toBe(false);
    expect(draftsAllowed({ env: { VERCEL_GIT_COMMIT_REF: 'blog/x', VERCEL_ENV: 'production' } })).toBe(false);
  });
  it('allows drafts on a non-main preview branch or with the flag', () => {
    expect(draftsAllowed({ env: { VERCEL_GIT_COMMIT_REF: 'blog/2026-12-20-x', VERCEL_ENV: 'preview' } })).toBe(true);
    expect(draftsAllowed({ flag: true, env: {} })).toBe(true);
  });
});

describe('no approved post = no blog', () => {
  it('real repo: a main build never renders a draft, and with no approved post generates nothing', () => {
    const real = loadPosts(resolve(ROOT, 'content/posts'));
    const drafts = real.filter((p) => p.status !== 'approved');
    const out = mkdtempSync(join(tmpdir(), 'real-main-'));
    try {
      writeFileSync(join(out, 'sitemap.xml'), '<urlset>\n</urlset>\n');
      const r = buildBlog({ postsDir: resolve(ROOT, 'content/posts'), publicDir: out, templatesDir: resolve(ROOT, 'templates'), manifestPath: join(out, 'm.json'), includeDrafts: false });
      expect(r.rendered).toBe(real.length - drafts.length);
      for (const d of drafts) expect(existsSync(join(out, 'blog', `${d.slug}.html`)), `${d.slug} must not render on main`).toBe(false);
      if (real.every((p) => p.status !== 'approved')) expect(existsSync(join(out, 'blog'))).toBe(false);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
  it('zero posts: no /blog output, sitemap and llms.txt byte-identical', () => {
    const r = buildBlog(opts());
    expect(r.files).toEqual([]);
    expect(existsSync(join(publicDir, 'blog'))).toBe(false);
    expect(read('sitemap.xml')).toBe(realSitemap);
    expect(read('llms.txt')).toBe(realLlms);
  });
  it('only a draft on main: still no /blog, no feed, sitemap unchanged', () => {
    withFixtures('draft-post');
    buildBlog(opts());
    expect(existsSync(join(publicDir, 'blog'))).toBe(false);
    expect(read('sitemap.xml')).toBe(realSitemap);
    expect(read('llms.txt')).toBe(realLlms);
  });
});

describe('main output with one approved post and one draft', () => {
  beforeEach(() => {
    withFixtures('approved-post', 'draft-post');
    buildBlog(opts());
  });

  it('renders index, the approved post, css and feed; never the draft', () => {
    expect(walk(join(publicDir, 'blog'))).toEqual(['approved-post.html', 'approved-post/social-card.png', 'blog.css', 'feed.xml', 'index.html']);
  });
  it('a draft never appears anywhere in main output', () => {
    for (const rel of [...walk(join(publicDir, 'blog')).map((f) => `blog/${f}`), 'sitemap.xml', 'llms.txt']) {
      const text = read(rel);
      expect(text, rel).not.toContain('draft-post');
      expect(text, rel).not.toContain('a draft post');
    }
  });
  it('sitemap keeps the five existing URLs in order and adds /blog and the post', () => {
    expect(locs(read('sitemap.xml'))).toEqual([...FIVE, 'https://eco360.ai/blog', 'https://eco360.ai/blog/approved-post']);
    expect(read('sitemap.xml').startsWith(realSitemap.slice(0, realSitemap.indexOf('</urlset>')))).toBe(true);
  });
  it('llms.txt gets a Blog section, nothing else changes', () => {
    const t = read('llms.txt');
    expect(t.startsWith(realLlms)).toBe(true);
    expect(t).toContain('## Blog');
    expect(t).toContain('https://eco360.ai/blog/approved-post');
  });
  it('post page: canonical, robots, Article JSON-LD referencing the Organization', () => {
    const html = read('blog/approved-post.html');
    expect(html).toContain('<link rel="canonical" href="https://eco360.ai/blog/approved-post">');
    expect(html).toContain('<meta name="robots" content="index,follow">');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const a = ld['@graph'][0];
    expect(a['@type']).toBe('Article');
    expect(a.datePublished).toBe('2026-12-01T00:00:00Z');
    expect(a.author).toEqual({ '@id': 'https://eco360.ai/#org' });
    expect(a.publisher).toEqual({ '@id': 'https://eco360.ai/#org' });
    expect(a.citation).toEqual(['https://eur-lex.europa.eu/eli/dir/2022/2464/oj']);
    // the referenced Organization exists on the home page with the legal name
    const home = readFileSync(resolve(ROOT, 'public/index.html'), 'utf8');
    const graph = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
    const org = graph.find((n) => n['@id'] === 'https://eco360.ai/#org');
    expect(org.legalName).toBe('Eco360 Oy');
  });
  it('lists sources and escapes raw HTML from the post body', () => {
    const html = read('blog/approved-post.html');
    expect(html).toContain('<h2>Sources</h2>');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;alert');
    expect(html).toContain('<a href="https://example.com/page" rel="noopener">link</a>');
  });
  it('feed is Atom with the approved post only', () => {
    const f = read('blog/feed.xml');
    expect(f).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(f.match(/<entry>/g)).toHaveLength(1);
    expect(f).toContain('<id>https://eco360.ai/blog/approved-post</id>');
  });
  it('generated pages pass html-validate', async () => {
    const v = new HtmlValidate({ extends: ['html-validate:recommended'], rules: { 'no-inline-style': 'off', 'long-title': 'off', 'require-sri': 'off', 'void-style': 'off', 'attr-quotes': 'off' } });
    for (const f of ['index.html', 'approved-post.html']) {
      const r = await v.validateString(read(`blog/${f}`));
      expect(r.results.flatMap((x) => x.messages.map((m) => `${f}: ${m.ruleId} ${m.message}`))).toEqual([]);
    }
  });
});

describe('preview (drafts allowed)', () => {
  it('renders the draft with noindex and a banner, but keeps it out of sitemap, feed and llms.txt', () => {
    withFixtures('approved-post', 'draft-post');
    buildBlog(opts({ includeDrafts: true }));
    const d = read('blog/draft-post.html');
    expect(d).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(d).toContain('Draft preview');
    expect(read('blog/index.html')).toContain('draft-post');
    for (const rel of ['sitemap.xml', 'blog/feed.xml', 'llms.txt']) expect(read(rel), rel).not.toContain('draft-post');
  });
});

describe('idempotence and cleanup', () => {
  it('a second run changes nothing', () => {
    withFixtures('approved-post', 'draft-post');
    buildBlog(opts());
    const snap = () => Object.fromEntries(['sitemap.xml', 'llms.txt', ...walk(join(publicDir, 'blog')).map((f) => `blog/${f}`)].map((r) => [r, read(r)]));
    const a = snap();
    buildBlog(opts());
    expect(snap()).toEqual(a);
  });
  it('removing the last approved post restores sitemap and llms.txt byte for byte and removes /blog', () => {
    withFixtures('approved-post');
    buildBlog(opts());
    rmSync(join(postsDir, 'approved-post.md'));
    buildBlog(opts());
    expect(existsSync(join(publicDir, 'blog'))).toBe(false);
    expect(read('sitemap.xml')).toBe(realSitemap);
    expect(read('llms.txt')).toBe(realLlms);
  });
  it('feed holds the 20 newest posts', () => {
    for (let i = 1; i <= 25; i++) {
      const slug = `p${String(i).padStart(2, '0')}`;
      writeFileSync(join(postsDir, `${slug}.md`), `---\ntitle: Post ${i}\nslug: ${slug}\ndate: 2026-11-${String(i).padStart(2, '0')}\ndescription: Post ${i}.\nstatus: approved\n---\n\nBody ${i}.\n`);
    }
    buildBlog(opts());
    const f = read('blog/feed.xml');
    expect(f.match(/<entry>/g)).toHaveLength(20);
    expect(f).toContain('/blog/p25<');
    expect(f).not.toContain('/blog/p05<');
    expect(f.indexOf('/blog/p25<')).toBeLessThan(f.indexOf('/blog/p24<'));
  });
});

describe('loader rejects bad posts', () => {
  const post = (fm, body = 'Body.\n') => `---\n${fm}\n---\n\n${body}`;
  const good = 'title: T\nslug: a-post\ndate: 2026-12-01\ndescription: D.\nstatus: approved';
  const attempt = (name, text) => {
    writeFileSync(join(postsDir, name), text);
    return () => loadPosts(postsDir);
  };
  it('accepts a minimal valid post', () => {
    attempt('a-post.md', post(good))();
  });
  it('missing field, bad status, unknown key, long description', () => {
    expect(attempt('a-post.md', post(good.replace('\nstatus: approved', '')))).toThrow(/missing status/);
    expect(attempt('a-post.md', post(good.replace('approved', 'published')))).toThrow(/draft or approved/);
    expect(attempt('a-post.md', post(`${good}\nlanguage: en`))).toThrow(/unknown front matter key "language"/);
    expect(attempt('a-post.md', post(good.replace('D.', 'x'.repeat(161))))).toThrow(/max 160/);
  });
  it('slug must match the file name and not be reserved', () => {
    expect(attempt('other.md', post(good))).toThrow(/must match the file name/);
    rmSync(join(postsDir, 'other.md'));
    expect(attempt('index.md', post(good.replace('a-post', 'index')))).toThrow(/reserved/);
  });
  it('sources must be https URLs; body must not have an h1', () => {
    expect(attempt('a-post.md', post(`${good}\nsources:\n  - http://example.com`))).toThrow(/not an https URL/);
    expect(attempt('a-post.md', post(good, '# Title\n'))).toThrow(/level-1 heading/);
  });
});

describe('build wiring', () => {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  it('npm test and test:build run the generator first', () => {
    expect(pkg.scripts['test:build']).toMatch(/^node scripts\/build-blog\.mjs && vitest run/);
    expect(pkg.scripts.test).toMatch(/^node scripts\/build-blog\.mjs && vitest run/);
  });
  it('public/blog and the manifest are gitignored', () => {
    const gi = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
    expect(gi).toContain('public/blog/');
    expect(gi).toContain('scripts/.blog-manifest.json');
  });
});
