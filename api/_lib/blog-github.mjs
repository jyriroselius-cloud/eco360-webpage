// GitHub helpers shared by the blog endpoints (api/blog-approve.mjs, api/blog-notify.mjs). Env: GITHUB_BLOG_TOKEN, optional BLOG_GITHUB_REPO.
export const REPO = 'jyriroselius-cloud/eco360-webpage';
const API = 'https://api.github.com';

export async function gh(method, path, body) {
  const r = await fetch(`${API}/repos/${process.env.BLOG_GITHUB_REPO || REPO}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.GITHUB_BLOG_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'eco360-blog', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}
export const decode = (j) => Buffer.from(String(j.content || ''), 'base64').toString('utf8');
export const refPath = (branch) => branch.split('/').map(encodeURIComponent).join('/');

/** Frontmatter facts of a post file. */
export function postFacts(md) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  if (!fm) return null;
  const get = (k) => { const m = new RegExp(`^${k}:[ \\t]*(.*?)[ \\t]*$`, 'm').exec(fm[1]); return m ? m[1].replace(/^(["'])(.*)\1$/, '$2') : ''; };
  return { title: get('title'), status: get('status').toLowerCase(), description: get('description') };
}

/** The lead of the approval mail: the description, else the first plain paragraph (max 160 characters). */
export function ingressOf(md) {
  const facts = postFacts(md);
  if (facts && facts.description) return facts.description;
  const body = md.replace(/^---\r?\n[\s\S]*?\r?\n---/, '');
  const first = body.split(/\n\s*\n/).map((b) => b.trim()).find((b) => b && !/^(#|[-*+]\s|\d+\.\s|\||>|```)/.test(b)) || '';
  const text = first.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`>#]+/g, '').replace(/\s+/g, ' ').trim();
  return text.length <= 160 ? text : `${text.slice(0, 159).replace(/\s+\S*$/, '').replace(/[\s,;:.\-–—]+$/, '')}…`;
}
