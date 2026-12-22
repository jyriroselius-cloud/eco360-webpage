// Post images: assets in content/posts/<slug>/ are validated, copied to public/blog/<slug>/, relative paths are rewritten,
// the front matter "image" drives og:image / twitter:image / JSON-LD / the index card, and an SVG gets a PNG copy for social sites.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildBlog } from '../scripts/build-blog.mjs';
import { loadPosts } from '../scripts/lib/posts.mjs';

const ROOT = process.cwd();
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#0A111A"/><circle cx="600" cy="315" r="100" fill="#5BD469"/></svg>';
let tmp, postsDir, publicDir, manifestPath;
const opts = (extra = {}) => ({ postsDir, publicDir, manifestPath, includeDrafts: true, ...extra });
const post = ({ slug = 'with-image', status = 'draft', image = 'd.svg', body = '## Section\n\n![A diagram of the loop](d.svg)\n' } = {}) =>
  `---\ntitle: "T ${slug}"\nslug: ${slug}\ndate: 2026-12-21\ndescription: "A description."\nstatus: ${status}\n${image ? `image: ${image}\n` : ''}---\n\n${body}`;
const put = (slug, md, assets = { 'd.svg': SVG }) => {
  writeFileSync(join(postsDir, `${slug}.md`), md);
  if (assets) mkdirSync(join(postsDir, slug), { recursive: true });
  for (const [n, c] of Object.entries(assets ?? {})) writeFileSync(join(postsDir, slug, n), c);
};
const pub = (rel) => readFileSync(join(publicDir, rel), 'utf8');
const walk = (d) => (existsSync(d) ? readdirSync(d, { recursive: true }).sort() : []);

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'blogimg-'));
  postsDir = join(tmp, 'posts');
  publicDir = join(tmp, 'public');
  manifestPath = join(tmp, 'm.json');
  mkdirSync(postsDir);
  mkdirSync(publicDir);
  writeFileSync(join(publicDir, 'sitemap.xml'), '<urlset>\n</urlset>\n');
  writeFileSync(join(publicDir, 'llms.txt'), '# x\n');
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe('build output', () => {
  it('copies the assets, rewrites the relative path; the diagram stays the index card, og:image / twitter:image / JSON-LD use the generated title card', () => {
    put('with-image', post());
    const r = buildBlog(opts());
    expect(r.files).toEqual(expect.arrayContaining(['blog/with-image/d.svg', 'blog/with-image/social-card.png']));
    expect(r.files).not.toContain('blog/with-image/d.png'); // no PNG copy of the diagram any more
    const html = pub('blog/with-image.html');
    expect(html).toContain('<img src="/blog/with-image/d.svg" alt="A diagram of the loop" loading="lazy">');
    expect(html).toContain('<meta property="og:image" content="https://eco360.ai/blog/with-image/social-card.png">');
    expect(html).toContain('<meta name="twitter:image" content="https://eco360.ai/blog/with-image/social-card.png">');
    expect(html).toContain('"image": "https://eco360.ai/blog/with-image/social-card.png"');
    expect(pub('blog/index.html')).toContain('<img src="/blog/with-image/d.svg" alt="" loading="lazy">'); // the index card shows the diagram
    const png = readFileSync(join(publicDir, 'blog/with-image/social-card.png'));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(1200); // IHDR width
    expect(png.readUInt32BE(20)).toBe(630); // IHDR height
    expect(png.length).toBeLessThan(500 * 1024);
  });
  it('every post gets its own title card, with or without a front matter image; the card shows the title (different titles give different cards)', () => {
    put('plain', post({ slug: 'plain', image: '', body: '## S\n\nText.\n' }), null);
    put('other', post({ slug: 'other', image: '', body: '## S\n\nText.\n' }).replace('title: "T other"', 'title: "A much longer title that has to wrap over several lines on the card, because it is long"'), null);
    buildBlog(opts());
    const a = readFileSync(join(publicDir, 'blog/plain/social-card.png'));
    const b = readFileSync(join(publicDir, 'blog/other/social-card.png'));
    expect(a.equals(b)).toBe(false);
    for (const png of [a, b]) { expect(png.readUInt32BE(16)).toBe(1200); expect(png.length).toBeGreaterThan(8 * 1024); } // drawn, not an empty canvas
    expect(pub('blog/plain.html')).toContain('property="og:image" content="https://eco360.ai/blog/plain/social-card.png"');
    expect(pub('blog/plain.html')).toContain('name="twitter:image" content="https://eco360.ai/blog/plain/social-card.png"');
    expect(pub('blog/index.html').match(/class="thumb"/g) ?? []).toHaveLength(0); // no front matter image: no card image on the index
  });
  it('a post file named social-card.png is refused (the name belongs to the generated card)', () => {
    put('with-image', post(), { 'd.svg': SVG, 'social-card.png': Buffer.from('x') });
    expect(() => buildBlog(opts())).toThrow(/social-card\.png is generated/);
  });
  it('a PNG image is used as it is (no copy) and shown on the index card; the card is the og:image', () => {
    const png = readFileSync(resolve(ROOT, 'public/apple-touch-icon.png'));
    put('png-post', post({ slug: 'png-post', image: 'p.png', body: '## S\n\n![Alt](./p.png)\n' }), { 'p.png': png });
    buildBlog(opts());
    expect(walk(join(publicDir, 'blog/png-post'))).toEqual(['p.png', 'social-card.png']);
    expect(pub('blog/png-post.html')).toContain('content="https://eco360.ai/blog/png-post/social-card.png"');
    expect(pub('blog/index.html')).toContain('<img src="/blog/png-post/p.png" alt="" loading="lazy">');
  });
  it('a second build removes the files of a post that is gone, including its folder', () => {
    put('with-image', post());
    buildBlog(opts());
    expect(existsSync(join(publicDir, 'blog/with-image/social-card.png'))).toBe(true);
    rmSync(join(postsDir, 'with-image.md'));
    rmSync(join(postsDir, 'with-image'), { recursive: true });
    buildBlog(opts());
    expect(existsSync(join(publicDir, 'blog'))).toBe(false);
  });
  it('a draft with images on a main build: no page, no assets', () => {
    put('with-image', post());
    buildBlog(opts({ includeDrafts: false }));
    expect(existsSync(join(publicDir, 'blog'))).toBe(false);
  });
  it('an approved post: assets are published and og:image is indexable', () => {
    put('with-image', post({ status: 'approved' }));
    buildBlog(opts({ includeDrafts: false }));
    expect(existsSync(join(publicDir, 'blog/with-image/d.svg'))).toBe(true);
    expect(pub('blog/with-image.html')).toContain('index,follow');
  });
});

describe('validation fails the build', () => {
  const fails = (re) => expect(() => loadPosts(postsDir)).toThrow(re);
  it('an image without alt text', () => { put('with-image', post({ body: '## S\n\n![](d.svg)\n' })); fails(/has no alt text/); });
  it('an image whose file is missing', () => { put('with-image', post({ body: '## S\n\n![Alt](gone.svg)\n' })); fails(/is not a file in content\/posts\/with-image\//); });
  it('an image path with folders or ..', () => {
    for (const src of ['../other/d.svg', 'sub/d.svg', '../../api/x.svg']) { put('with-image', post({ body: `## S\n\n![Alt](${src})\n` })); fails(/plain file name/); }
  });
  it('front matter image that is not an asset, or not a plain name', () => {
    put('with-image', post({ image: 'nope.svg' })); fails(/front matter image "nope.svg" is not a file/);
    put('with-image', post({ image: '../x.svg' })); fails(/plain file name/);
  });
  it('an asset over 500 KB, a wrong type, a sub-folder', () => {
    put('with-image', post(), { 'd.svg': SVG, 'big.png': Buffer.alloc(500 * 1024 + 1) }); fails(/big\.png" is 501 KB \(max 500 KB\)/);
    put('with-image', post(), { 'd.svg': SVG, 'x.gif': 'GIF89a' }); fails(/must be svg, png or webp/);
    put('with-image', post(), { 'd.svg': SVG }); mkdirSync(join(postsDir, 'with-image', 'sub')); fails(/not a plain file/);
  });
  it('exactly 500 KB is fine', () => {
    put('with-image', post(), { 'd.svg': SVG, 'ok.png': Buffer.alloc(500 * 1024) });
    expect(() => loadPosts(postsDir)).not.toThrow();
  });
  it('an SVG that points at another file or URL, or carries script', () => {
    for (const bad of ['<image href="file:///etc/passwd" width="10" height="10"/>', '<image xlink:href="/etc/hosts"/>', '<image href="https://example.com/x.png"/>', '<rect style="fill:url(https://example.com/x)"/>', '<style>@import url(x.css);</style>', '<script>alert(1)</script>', '<foreignObject/>', '<image href="  ../x.png"/>']) {
      put('with-image', post(), { 'd.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${bad}</svg>` });
      expect(() => loadPosts(postsDir), bad).toThrow(/asset "d\.svg"/);
    }
  });
  it('the checked text is the drawn text: gzip, UTF-16, NUL bytes and character-reference tricks are refused', () => {
    const body = (h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${h}</svg>`;
    const gz = gzipSync(Buffer.from(body('<image href="file:///etc/passwd"/>')));
    put('with-image', post(), { 'd.svg': gz }); expect(() => loadPosts(postsDir), 'gzip').toThrow(/compressed SVG/);
    put('with-image', post(), { 'd.svg': Buffer.from(body('<rect/>'), 'utf16le') }); expect(() => loadPosts(postsDir), 'utf16').toThrow(/asset "d\.svg"/);
    put('with-image', post(), { 'd.svg': Buffer.from([0xff, 0xfe, 0x3c, 0x00]) }); expect(() => loadPosts(postsDir), 'bad utf8').toThrow(/asset "d\.svg"/);
    put('with-image', post(), { 'd.svg': 'not an svg at all' }); expect(() => loadPosts(postsDir)).toThrow(/does not start like an SVG/);
    for (const bad of ['<image href="&#x66;ile:///etc/passwd"/>', '<image href="&#102;ile:///etc/passwd"/>', '<image href="fil&#101;:///etc/passwd"/>', '<image href="&sol;etc&sol;passwd"/>', '<image href=file:///etc/passwd/>', '<rect style="fill:u&#114;l(file:///x)"/>', '<image x:href="/etc/hosts" xmlns:x="http://www.w3.org/1999/xlink"/>']) {
      put('with-image', post(), { 'd.svg': body(bad) });
      expect(() => loadPosts(postsDir), bad).toThrow(/asset "d\.svg"/);
    }
  });
  it('the builder refuses a compressed SVG even if the loader was skipped', () => {
    put('with-image', post(), { 'd.svg': SVG });
    writeFileSync(join(postsDir, 'with-image', 'd.svg'), gzipSync(Buffer.from(SVG)));
    expect(() => buildBlog(opts())).toThrow(/compressed SVG|asset "d\.svg"/);
  });
  it('an SVG with internal references and embedded data is fine', () => {
    put('with-image', post(), { 'd.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><marker id="a"/><style>@font-face{src:url(data:font/woff2;base64,AAAA)}</style></defs><path marker-end="url(#a)" d="M0 0"/><use href="#a"/><image href="data:image/png;base64,AAAA"/></svg>' });
    expect(() => loadPosts(postsDir)).not.toThrow();
  });
  it('an external image still needs alt text', () => { put('with-image', post({ image: '', body: '## S\n\n![](https://example.com/x.png)\n' }), null); fails(/has no alt text/); });
});

describe('the real repo', () => {
  it('every real post passes the asset checks (alt text, files, sizes)', () => {
    expect(() => loadPosts(resolve(ROOT, 'content/posts'))).not.toThrow();
  });
});
