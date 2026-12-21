// Loads and validates content/posts/*.md. Pure functions, no writes.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { marked, Marked } from 'marked';

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(['index', 'feed', 'blog']);
const ALLOWED_KEYS = ['title', 'slug', 'date', 'description', 'status', 'sources', 'image'];
export const ASSET_EXTS = ['.svg', '.png', '.webp'];
export const ASSET_MAX_BYTES = 500 * 1024;
const ASSET_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?$/;

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** ISO 8601 with an explicit zone; a bare date or a datetime without zone is read as UTC. */
export function toIso(date) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return `${date}T00:00:00Z`;
  if (/(Z|[+-]\d{2}:\d{2})$/.test(date)) return date;
  return date.length === 16 ? `${date}:00Z` : `${date}Z`;
}

export function splitFrontMatter(raw) {
  const m = raw.replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return m ? { yaml: m[1], body: m[2] } : null;
}

export function parsePost(raw, file) {
  const errors = [];
  const err = (msg) => errors.push(`${file}: ${msg}`);
  const parts = splitFrontMatter(raw);
  if (!parts) return { errors: [`${file}: missing front matter (--- block at the top)`] };
  let data;
  try {
    data = parseYaml(parts.yaml);
  } catch (e) {
    return { errors: [`${file}: front matter is not valid YAML (${e.message.split('\n')[0]})`] };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errors: [`${file}: front matter must be a mapping`] };
  for (const k of Object.keys(data)) if (!ALLOWED_KEYS.includes(k)) err(`unknown front matter key "${k}"`);
  for (const k of ['title', 'slug', 'date', 'description', 'status']) {
    if (data[k] === undefined || data[k] === null || String(data[k]).trim() === '') err(`missing ${k}`);
  }
  const title = String(data.title ?? '').trim();
  const slug = String(data.slug ?? '').trim();
  const date = String(data.date ?? '').trim();
  const description = String(data.description ?? '').trim();
  const status = String(data.status ?? '').trim();
  if (slug && !SLUG_RE.test(slug)) err(`slug "${slug}" must be lowercase letters, digits and hyphens`);
  if (slug && RESERVED_SLUGS.has(slug)) err(`slug "${slug}" is reserved`);
  if (slug && basename(file, '.md') !== slug) err(`slug "${slug}" must match the file name`);
  if (date && (!DATE_RE.test(date) || Number.isNaN(Date.parse(toIso(date))))) err(`date "${date}" is not a valid ISO date`);
  if (description.length > 160) err(`description is ${description.length} characters (max 160)`);
  if (status && !['draft', 'approved'].includes(status)) err(`status "${status}" must be draft or approved`);
  let sources = data.sources ?? [];
  if (!Array.isArray(sources)) {
    err('sources must be a list of URLs');
    sources = [];
  }
  for (const s of sources) {
    let ok = typeof s === 'string';
    if (ok) {
      try {
        ok = new URL(s).protocol === 'https:';
      } catch {
        ok = false;
      }
    }
    if (!ok) err(`source "${s}" is not an https URL`);
  }
  const image = data.image === undefined || data.image === null ? '' : String(data.image).trim();
  if (image && !ASSET_NAME_RE.test(image)) err(`image "${image}" must be a plain file name in content/posts/${slug || '<slug>'}/`);
  if (!parts.body.trim()) err('body is empty');
  if (marked.lexer(parts.body).some((t) => t.type === 'heading' && t.depth === 1)) {
    err('body must not contain a level-1 heading (the title is the h1); start at ##');
  }
  if (errors.length) return { errors };
  return { post: { file, title, slug, date, description, status, sources: [...sources], image, assets: [], body: parts.body } };
}

/** Is this src a path inside the post's own folder (not a URL, not absolute, not a parent path)? */
export const isRelativeAsset = (src) => !/^([a-z][a-z0-9+.-]*:|\/|#|\/\/)/i.test(src ?? '');
/** './x.svg' or 'x.svg' -> 'x.svg'; anything with a folder or '..' -> null. */
export const assetName = (src) => {
  const s = String(src).replace(/^\.\//, '');
  return ASSET_NAME_RE.test(s) ? s : null;
};

/** The text of an SVG as the renderer will read it: plain UTF-8 only (no gzip, no UTF-16, no NUL bytes). Returns { text } or { problem }. */
export function svgText(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'utf8');
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return { problem: 'compressed SVG (svgz) is not allowed' };
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return { problem: 'not valid UTF-8 text' }; }
  text = text.replace(/^\uFEFF/, '');
  if (text.includes('\u0000')) return { problem: 'contains NUL bytes (UTF-16?)' };
  if (!/^\s*(<\?xml|<!--|<!DOCTYPE|<svg)/i.test(text)) return { problem: 'does not start like an SVG file' };
  return { text };
}
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', sol: '/', period: '.', Tab: '\t', NewLine: '\n' };
/** Character references resolved the way an XML/HTML parser would, so that "&#x66;ile:" is checked as "file:". */
const decodeRefs = (s) => s
  .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
  .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Math.min(parseInt(d, 10), 0x10ffff)))
  .replace(/&([A-Za-z]+);/g, (m, n) => NAMED[n] ?? m);

/** An SVG is drawn at build time (PNG copy) and shown to visitors: it must be self-contained. Nothing may point at another file or URL.
 *  Checked on the raw text and on the text with character references resolved; any reference that survives is refused. */
export function svgProblems(svg) {
  const out = [];
  for (const s of [svg, decodeRefs(svg)]) {
    if (/<\s*script|<\s*foreignObject|<!ENTITY|@import/i.test(s)) out.push('script, foreignObject, entity and @import are not allowed');
    for (const m of s.matchAll(/\b(?:xlink:)?href\s*=\s*["']?\s*([^"'>\s]*)/gi)) if (!/^(#|data:)/i.test(m[1].trim())) out.push(`external reference href="${m[1].slice(0, 40)}"`);
    for (const m of s.matchAll(/url\(\s*["']?\s*([^)"']*)/gi)) if (!/^(#|data:)/i.test(m[1].trim())) out.push(`external reference url(${m[1].slice(0, 40)})`);
  }
  return [...new Set(out)];
}

/** Images of a post: every relative markdown image needs alt text and an existing file in content/posts/<slug>/; assets are svg/png/webp up to 500 KB. */
export function checkAssets(post, dir) {
  const errors = [];
  const err = (m) => errors.push(`${post.file}: ${m}`);
  const folder = join(dir, post.slug);
  const files = existsSync(folder) ? readdirSync(folder, { withFileTypes: true }) : [];
  for (const f of files) {
    if (!f.isFile()) { err(`content/posts/${post.slug}/${f.name} is not a plain file (no sub-folders)`); continue; }
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    if (!ASSET_NAME_RE.test(f.name) || !ASSET_EXTS.includes(ext)) { err(`asset "${f.name}" must be svg, png or webp with a plain file name`); continue; }
    const size = statSync(join(folder, f.name)).size;
    if (size > ASSET_MAX_BYTES) err(`asset "${f.name}" is ${Math.ceil(size / 1024)} KB (max 500 KB)`);
    post.assets.push(f.name);
    if (ext === '.svg') {
      const s = svgText(readFileSync(join(folder, f.name)));
      for (const m of s.problem ? [s.problem] : svgProblems(s.text)) err(`asset "${f.name}": ${m}`);
    }
  }
  const have = new Set(post.assets);
  if (post.image && !have.has(post.image)) err(`front matter image "${post.image}" is not a file in content/posts/${post.slug}/`);
  const walk = (tokens) => {
    for (const t of tokens ?? []) {
      if (t.type === 'image') {
        if (!String(t.text ?? '').trim()) err(`image "${t.href}" has no alt text`);
        if (isRelativeAsset(t.href)) {
          const n = assetName(t.href);
          if (!n) err(`image "${t.href}" must be a plain file name in content/posts/${post.slug}/ (no folders, no "..")`);
          else if (!have.has(n)) err(`image "${t.href}" is not a file in content/posts/${post.slug}/`);
        }
      }
      walk(t.tokens);
      if (t.items) for (const it of t.items) walk(it.tokens);
    }
  };
  walk(marked.lexer(post.body));
  return errors;
}

export function loadPosts(dir) {
  if (!existsSync(dir)) return [];
  const errors = [];
  const posts = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    const r = parsePost(readFileSync(join(dir, f), 'utf8'), f);
    if (r.errors) errors.push(...r.errors);
    else {
      errors.push(...checkAssets(r.post, dir));
      posts.push(r.post);
    }
  }
  const seen = new Map();
  for (const p of posts) {
    if (seen.has(p.slug)) errors.push(`${p.file}: duplicate slug "${p.slug}" (also ${seen.get(p.slug)})`);
    seen.set(p.slug, p.file);
  }
  if (errors.length) throw new Error(`Blog posts invalid:\n  ${errors.join('\n  ')}`);
  return posts.sort((a, b) => Date.parse(toIso(b.date)) - Date.parse(toIso(a.date)) || a.slug.localeCompare(b.slug));
}

const safeUrl = (href) => /^(https?:\/\/|mailto:|\/|#)/i.test(href ?? '');
const md = new Marked({
  renderer: {
    // Raw HTML in a post is shown as text, never executed.
    html(token) {
      return token.block ? `<p>${esc(token.text.trim())}</p>\n` : esc(token.text);
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!safeUrl(href)) return inner;
      const ext = /^https?:\/\//i.test(href) ? ' rel="noopener"' : '';
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}${ext}>${inner}</a>`;
    },
    image({ href, text }) {
      if (isRelativeAsset(href)) {
        // a file of the post's own folder: copied to /blog/<slug>/ by the generator
        const n = assetName(href);
        return n && currentSlug ? `<img src="/blog/${esc(currentSlug)}/${esc(n)}" alt="${esc(text)}" loading="lazy">` : esc(text);
      }
      return safeUrl(href) && !href.startsWith('mailto:') ? `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy">` : esc(text);
    },
  },
});
let currentSlug = '';
export const renderMarkdown = (body, slug = '') => {
  currentSlug = slug;
  return md.parse(body);
};
