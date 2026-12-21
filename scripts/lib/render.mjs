// HTML, Atom and sitemap rendering for the blog. Pure string builders.
import { esc, toIso, renderMarkdown } from './posts.mjs';

export const SITE = 'https://eco360.ai';
const ORG = { '@id': `${SITE}/#org` };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const postUrl = (p) => `${SITE}/blog/${p.slug}`;
export const DEFAULT_IMAGE = `${SITE}/og-image-1200x630.png`;
/** SVG cannot be an og:image (social sites do not show it): the generator writes a PNG copy next to it. */
export const socialName = (image) => (image.toLowerCase().endsWith('.svg') ? image.replace(/\.svg$/i, '.png') : image);
export const imageUrl = (p) => (p.image ? `${SITE}/blog/${p.slug}/${socialName(p.image)}` : DEFAULT_IMAGE);
export function humanDate(date) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
const jsonLd = (obj) => `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')}\n  </script>`;
const isDraft = (p) => p.status !== 'approved';

function shell({ title, description, canonical, robots, ogType, body, ld, bannerNote, image = DEFAULT_IMAGE }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta name="robots" content="${robots}">
  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="alternate" type="application/atom+xml" title="ECO360 blog" href="/blog/feed.xml">
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="ECO360">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(image)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${esc(image)}">
  <link rel="stylesheet" href="/blog/blog.css">
  ${jsonLd(ld)}
</head>
<body>
<div class="wrap">
  <div class="top"><a href="/">← ECO360</a><a href="/blog">Blog</a></div>
  <main>
${bannerNote ? `  <p class="draft-banner">${esc(bannerNote)}</p>\n` : ''}${body}
  </main>
  <footer><a href="/about">About</a> · <a href="/claim-methodology">Claim methodology</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/blog/feed.xml">Feed</a></footer>
</div>
</body>
</html>
`;
}

export function renderPost(p) {
  const url = postUrl(p);
  const iso = toIso(p.date);
  const sources = p.sources.length
    ? `\n    <section class="sources">\n      <h2>Sources</h2>\n      <ul>\n${p.sources.map((s) => `        <li><a href="${esc(s)}" rel="noopener">${esc(s)}</a></li>`).join('\n')}\n      </ul>\n    </section>`
    : '';
  const body = `    <article>
      <h1>${esc(p.title)}</h1>
      <p class="meta"><time datetime="${iso}">${humanDate(p.date)}</time> · Eco360 Oy</p>
      <p class="lede">${esc(p.description)}</p>
${renderMarkdown(p.body, p.slug)}${sources}
    </article>
    <aside class="cta"><p>Questions about your product data? <a href="/#contact">Talk to us</a>.</p></aside>`;
  const article = {
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: p.title,
    description: p.description,
    url,
    mainEntityOfPage: url,
    datePublished: iso,
    dateModified: iso,
    inLanguage: 'en',
    author: ORG,
    publisher: ORG,
    isPartOf: { '@id': `${SITE}/#site` },
    image: imageUrl(p),
  };
  if (p.sources.length) article.citation = p.sources;
  return shell({
    title: `${p.title} · ECO360`,
    description: p.description,
    canonical: url,
    robots: isDraft(p) ? 'noindex,nofollow' : 'index,follow',
    ogType: 'article',
    image: imageUrl(p),
    body,
    ld: { '@context': 'https://schema.org', '@graph': [article] },
    bannerNote: isDraft(p) ? 'Draft preview. This post is not published and is not on the live site.' : '',
  });
}

export function renderIndex(posts) {
  const items = posts
    .map(
      (p) => `      <li>
        ${p.image ? `<a class="thumb" href="/blog/${p.slug}" tabindex="-1" aria-hidden="true"><img src="/blog/${p.slug}/${esc(p.image)}" alt="" loading="lazy"></a>\n        ` : ''}<h2><a href="/blog/${p.slug}">${esc(p.title)}</a>${isDraft(p) ? '<span class="draft-tag">Draft</span>' : ''}</h2>
        <div class="meta"><time datetime="${toIso(p.date)}">${humanDate(p.date)}</time></div>
        <p>${esc(p.description)}</p>
      </li>`,
    )
    .join('\n');
  const description = 'Articles from ECO360 on compliance and carbon data for physical products.';
  const body = `    <h1>Blog</h1>
    <p class="lede">${esc(description)}</p>
    <ul class="posts">
${items}
    </ul>`;
  return shell({
    title: 'Blog · ECO360',
    description,
    canonical: `${SITE}/blog`,
    robots: 'index,follow',
    ogType: 'website',
    body,
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Blog',
          '@id': `${SITE}/blog#blog`,
          url: `${SITE}/blog`,
          name: 'ECO360 blog',
          inLanguage: 'en',
          publisher: ORG,
          blogPost: posts.filter((p) => !isDraft(p)).map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: postUrl(p), datePublished: toIso(p.date) })),
        },
      ],
    },
  });
}

export function renderFeed(approved) {
  const list = approved.slice(0, 20);
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>ECO360 blog</title>
  <subtitle>Compliance and carbon data for physical products</subtitle>
  <link rel="self" type="application/atom+xml" href="${SITE}/blog/feed.xml"/>
  <link rel="alternate" type="text/html" href="${SITE}/blog"/>
  <id>${SITE}/blog</id>
  <updated>${toIso(list[0].date)}</updated>
  <author><name>Eco360 Oy</name></author>
${list
  .map(
    (p) => `  <entry>
    <title>${esc(p.title)}</title>
    <link rel="alternate" type="text/html" href="${postUrl(p)}"/>
    <id>${postUrl(p)}</id>
    <published>${toIso(p.date)}</published>
    <updated>${toIso(p.date)}</updated>
    <summary>${esc(p.description)}</summary>
  </entry>`,
  )
  .join('\n')}
</feed>
`;
}

export const MARKS = { start: '<!-- blog:start -->', end: '<!-- blog:end -->' };

// Visitor links to /blog on the home page: main nav (desktop + mobile menu) and footer Company column. Each is inserted after a fixed anchor and wrapped in
// <!-- blog:link -->...<!-- /blog:link --> so the generator can remove them again; they exist only while at least one post is approved.
export const LINK_MARK = { start: '<!-- blog:link -->', end: '<!-- /blog:link -->' };
export const NAV_LINKS = [
  { anchor: '<a class="vh-l4" href="#dpp">DPP</a>', html: '<a class="vh-l5" href="/blog">Blog</a>' },
  { anchor: '<a href="#dpp">DPP</a>', html: '<a href="/blog">Blog</a>' },
  { anchor: '<li><a href="#team">Team</a></li>', html: '<li><a href="/blog">Blog</a></li>' },
  // The desktop nav pill has no free slot between DPP and the Book a demo button: with the Blog link it grows by 60 units to the left (all sizes are in --u units). Between 650 and 860 px the pill already sits close to the logo, so there the nav link is left out (the footer link stays).
  { anchor: '</head>', before: true, html: '<style>@media (min-width:860px){.vh-nav{width:calc(502*var(--u))}.vh-nav .vh-l5{left:calc(308*var(--u))}}@media (min-width:650px) and (max-width:859.98px){.vh-nav .vh-l5{display:none}}</style>' },
];
export const stripLinks = (html) => html.replace(new RegExp(`${LINK_MARK.start}[\\s\\S]*?${LINK_MARK.end}`, 'g'), '');
/** The home page with the Blog links added. Throws when an anchor is missing or not unique, so a redesign cannot silently drop the links. */
export function addLinks(html) {
  let out = stripLinks(html);
  for (const { anchor, html: link, before } of NAV_LINKS) {
    if (out.split(anchor).length !== 2) throw new Error(`blog nav: anchor ${anchor} must appear exactly once in public/index.html`);
    out = out.replace(anchor, () => (before ? `${LINK_MARK.start}${link}${LINK_MARK.end}${anchor}` : `${anchor}${LINK_MARK.start}${link}${LINK_MARK.end}`));
  }
  return out;
}

export function sitemapBlock(approved) {
  const url = (loc, lastmod, freq, prio) =>
    `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${prio}</priority>\n  </url>`;
  return [
    `  ${MARKS.start}`,
    url(`${SITE}/blog`, toIso(approved[0].date).slice(0, 10), 'weekly', '0.6'),
    ...approved.map((p) => url(postUrl(p), toIso(p.date).slice(0, 10), 'yearly', '0.5')),
    `  ${MARKS.end}`,
  ].join('\n');
}

export function llmsBlock(approved) {
  const lines = approved.slice(0, 10).map((p) => `- [${p.title}](${postUrl(p)}): ${p.description}`);
  return `${MARKS.start}\n## Blog\n- All articles: ${SITE}/blog (feed: ${SITE}/blog/feed.xml)\n${lines.join('\n')}\n${MARKS.end}\n`;
}
