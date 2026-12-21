#!/usr/bin/env node
// Blog generator. Runs at build time (npm run test:build / npm test), before the tests.
//
//   content/posts/<slug>.md  ->  public/blog/index.html, public/blog/<slug>.html,
//                                public/blog/blog.css, public/blog/feed.xml
//   plus: the blog block in public/sitemap.xml and public/llms.txt (between
//   <!-- blog:start --> and <!-- blog:end -->; removed again when no post is approved).
//
// Draft gate: drafts are rendered only when drafts are allowed (--drafts, or a Vercel
// preview build of a branch other than main). Everywhere else (main, production, local
// default) only status: approved is rendered, listed, put in the sitemap or the feed.
// No rendered post => no /blog index at all (404).
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, readdirSync, rmdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPosts, svgText } from './lib/posts.mjs';
import { renderPost, renderIndex, renderFeed, sitemapBlock, llmsBlock, MARKS, socialName, addLinks, stripLinks } from './lib/render.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Drafts only on explicit request or on a Vercel preview of a non-main branch. */
export function draftsAllowed({ flag = false, env = process.env } = {}) {
  if (flag) return true;
  if (env.VERCEL_ENV === 'production') return false;
  const ref = env.VERCEL_GIT_COMMIT_REF;
  return Boolean(ref) && ref !== 'main';
}

const stripBlock = (text) => text.replace(new RegExp(`[ \\t]*${MARKS.start}[\\s\\S]*?${MARKS.end}\\n?`), '');
// llms.txt: the block is appended after one blank line, so that line goes with it.
const stripLlms = (text) => text.replace(new RegExp(`\\n${MARKS.start}[\\s\\S]*?${MARKS.end}\\n?`), '');
const writeIfChanged = (path, text) => {
  if (!existsSync(path) || readFileSync(path, 'utf8') !== text) writeFileSync(path, text);
};

/** Removes empty folders below dir (and dir itself when nothing is left). */
function pruneEmpty(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmpty(join(dir, e.name));
  if (readdirSync(dir).length === 0) rmdirSync(dir);
}

/** content/posts/<slug>/* -> public/blog/<slug>/*. An SVG also gets a PNG copy (1200 px wide) because social sites do not show SVG. Returns the manifest paths. */
function copyAssets(p, { postsDir, blogDir, fontsDir }) {
  if (!p.assets.length) return [];
  const out = join(blogDir, p.slug);
  mkdirSync(out, { recursive: true });
  const written = [];
  for (const a of p.assets) {
    copyFileSync(join(postsDir, p.slug, a), join(out, a));
    written.push(`blog/${p.slug}/${a}`);
  }
  if (p.image && p.image.toLowerCase().endsWith('.svg')) {
    // build-time only (devDependency, no runtime code): resvg draws the SVG with the site's own fonts from templates/fonts (system fonts are off, so the build machine does not matter)
    const { Resvg } = createRequire(import.meta.url)('@resvg/resvg-js');
    const fontFiles = existsSync(fontsDir) ? readdirSync(fontsDir).filter((f) => f.endsWith('.ttf')).map((f) => join(fontsDir, f)) : [];
    const svg = svgText(readFileSync(join(postsDir, p.slug, p.image)));
    if (svg.problem) throw new Error(`${p.file}: ${p.image}: ${svg.problem}`);
    const png = new Resvg(svg.text, { // the text that was checked is the text that is drawn
      fitTo: { mode: 'width', value: 1200 },
      background: '#0A111A',
      font: { loadSystemFonts: false, fontFiles, defaultFontFamily: 'IBM Plex Mono' },
    }).render().asPng();
    if (png.length > 500 * 1024) throw new Error(`${p.file}: the PNG copy of ${p.image} is ${Math.ceil(png.length / 1024)} KB (max 500 KB)`);
    const name = socialName(p.image);
    if (p.assets.includes(name)) throw new Error(`${p.file}: ${name} already exists next to ${p.image}; the PNG copy of the SVG would overwrite it`);
    writeFileSync(join(out, name), png);
    if (!written.includes(`blog/${p.slug}/${name}`)) written.push(`blog/${p.slug}/${name}`);
  }
  return written;
}

export function buildBlog({
  postsDir = join(root, 'content/posts'),
  fontsDir = join(root, 'templates/fonts'),
  publicDir = join(root, 'public'),
  templatesDir = join(root, 'templates'),
  manifestPath = join(root, 'scripts/.blog-manifest.json'),
  includeDrafts = false,
} = {}) {
  const all = loadPosts(postsDir);
  const approved = all.filter((p) => p.status === 'approved');
  const rendered = includeDrafts ? all : approved;
  const blogDir = join(publicDir, 'blog');

  // 1. Remove what the previous run generated (only files listed in the manifest).
  if (existsSync(manifestPath)) {
    for (const rel of JSON.parse(readFileSync(manifestPath, 'utf8')).files ?? []) rmSync(join(publicDir, rel), { force: true });
    rmSync(manifestPath, { force: true });
  }
  pruneEmpty(blogDir);

  // 2. Reset sitemap.xml and llms.txt to their hand-written state.
  const sitemapPath = join(publicDir, 'sitemap.xml');
  const llmsPath = join(publicDir, 'llms.txt');
  let sitemap = existsSync(sitemapPath) ? stripBlock(readFileSync(sitemapPath, 'utf8')) : null;
  let llms = existsSync(llmsPath) ? stripLlms(readFileSync(llmsPath, 'utf8')) : null;
  const homePath = join(publicDir, 'index.html');
  let home = existsSync(homePath) ? stripLinks(readFileSync(homePath, 'utf8')) : null;

  // 3. Write the new output.
  const files = [];
  if (rendered.length > 0) {
    mkdirSync(blogDir, { recursive: true });
    copyFileSync(join(templatesDir, 'blog.css'), join(blogDir, 'blog.css'));
    writeFileSync(join(blogDir, 'index.html'), renderIndex(rendered));
    files.push('blog/blog.css', 'blog/index.html');
    for (const p of rendered) {
      writeFileSync(join(blogDir, `${p.slug}.html`), renderPost(p));
      files.push(`blog/${p.slug}.html`);
      files.push(...copyAssets(p, { postsDir, blogDir, fontsDir }));
    }
  }
  if (approved.length > 0) {
    writeFileSync(join(blogDir, 'feed.xml'), renderFeed(approved));
    files.push('blog/feed.xml');
    if (sitemap !== null) sitemap = sitemap.replace(/\n<\/urlset>/, `\n${sitemapBlock(approved)}\n</urlset>`);
    if (llms !== null) llms = `${llms.replace(/\n*$/, '\n')}\n${llmsBlock(approved)}`;
    if (home !== null) home = addLinks(home); // visitors find the blog only while a post is published
  }
  if (sitemap !== null) writeIfChanged(sitemapPath, sitemap);
  if (llms !== null) writeIfChanged(llmsPath, llms);
  if (home !== null) writeIfChanged(homePath, home);

  if (files.length) {
    mkdirSync(dirname(manifestPath), { recursive: true });
    writeFileSync(manifestPath, `${JSON.stringify({ files }, null, 2)}\n`);
  }
  return { posts: all.length, approved: approved.length, rendered: rendered.length, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const drafts = draftsAllowed({ flag: process.argv.includes('--drafts') });
  const r = buildBlog({ includeDrafts: drafts });
  console.log(
    `blog: ${r.posts} post(s), ${r.approved} approved, ${r.rendered} rendered ` +
      `(drafts ${drafts ? 'allowed' : 'blocked'}; ref=${process.env.VERCEL_GIT_COMMIT_REF ?? 'local'}) -> ${r.files.length ? r.files.join(', ') : 'no /blog output'}`,
  );
}
