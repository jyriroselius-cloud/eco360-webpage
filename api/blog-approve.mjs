// /api/blog-approve : publish a blog draft from the approval mail.
//   GET  ?t=<signed token>  shows a confirmation page ("Publish <title>?") with a POST button. A GET never changes anything
//                           (mail scanners and link previews open links; they must not be able to publish).
//   POST t=<token> action=changes feedback=<text>   "Request changes": the text (1 to 2,000 characters) becomes one GitHub issue labelled blog-feedback
//                           (one per previewed commit) and a copy goes to BLOG_NOTIFY_TO by e-mail. Nothing is committed to the post branch.
//   POST t=<signed token>   sets "status: approved" in content/posts/<slug>.md on the branch (one commit) and merges the branch
//                           into main through the GitHub API (env GITHUB_BLOG_TOKEN). Vercel then builds and deploys main.
// Token: HMAC-SHA256 (env BLOG_APPROVE_SECRET), valid 14 days, bound to the commit that was previewed; wrong or expired = 403.
// The branch must be blog/* and may change the post's own markdown file and the files of its own asset folder content/posts/<slug>/, nothing else (generated pages are not in git here).
import { verifyToken } from './_lib/blog-sign.mjs';
import { isPostBranchFile } from './_lib/blog-const.mjs';
import { gh, decode, refPath, postFacts, cleanFeedback, saveFeedback, MAX_FEEDBACK } from './_lib/blog-github.mjs';
import { composeFeedbackMail } from './_lib/blog-mail.mjs';
import crypto from 'node:crypto';

export { postFacts };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// No double submit: after the first submit every button on the page is disabled (the forms still work without JavaScript; the script only stops a second click).
const ONCE = `<style>button:disabled{opacity:.5;cursor:wait}</style><script>(function(){var sent=false;document.addEventListener('submit',function(e){if(sent){e.preventDefault();return}sent=true;setTimeout(function(){var b=document.querySelectorAll('button[type=submit]');for(var i=0;i<b.length;i++){b[i].disabled=true}},0)});window.addEventListener('pageshow',function(e){if(e.persisted){location.reload()}})})()</script>`;

const changesForm = (t, text) => `<h2 style="font-size:1.1rem;margin-top:2.5rem">Not ready? Request changes</h2><p>Say what should change. A revised draft and a new approval mail will follow. Nothing is published.</p><form method="post" action="/api/blog-approve"><input type="hidden" name="t" value="${esc(t)}"><input type="hidden" name="action" value="changes"><textarea name="feedback" rows="8" maxlength="${MAX_FEEDBACK}" required style="width:100%;box-sizing:border-box;font:inherit;padding:.6rem;border:1px solid #999;border-radius:6px">${esc(text)}</textarea><p style="font-size:.85rem;color:#555">At most ${MAX_FEEDBACK} characters.</p><button type="submit" style="font:inherit;font-weight:700;padding:.7rem 1.4rem;border:1px solid #333;border-radius:6px;background:#fff;color:#111;cursor:pointer">Request changes</button></form>`;

function page(res, status, title, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.4rem">${esc(title)}</h1>${body}</body></html>`);
}

/** md with "status: draft" turned into "status: approved" (only inside the front matter, exactly one such line), or null. */
export function approveMarkdown(md) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
  if (!fm) return null;
  const lines = fm[1].match(/^status:[ \t]*draft[ \t]*$/gm) || [];
  if (lines.length !== 1) return null;
  const block = fm[1].replace(/^status:[ \t]*draft[ \t]*$/m, 'status: approved');
  const start = fm.index + fm[0].indexOf(fm[1]); // by position, not by pattern: '$&' or '$1' in the front matter must stay literal
  return md.slice(0, start) + block + md.slice(start + fm[1].length);
}

async function readPost({ ref, slug }) {
  const r = await gh('GET', `/contents/content/posts/${slug}.md?ref=${encodeURIComponent(ref)}`);
  if (r.status === 404) return { gone: true };
  if (r.status !== 200) return { error: `GitHub answered ${r.status}.` };
  const md = decode(r.json);
  const facts = postFacts(md);
  return facts ? { md, ...facts } : { error: 'The post file has no front matter.' };
}

const ALREADY = { ok: true, already: true, status: 200, message: 'Already published: the post is on main and live (or Vercel is building it right now). Nothing more to do.' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Is the post on main with "status: approved"? (a double click, a retry or a second tab may have published it already) */
async function onMain(slug) {
  const r = await gh('GET', `/contents/content/posts/${slug}.md?ref=main`);
  if (r.status !== 200) return false;
  const facts = postFacts(decode(r.json));
  return !!facts && facts.status === 'approved';
}

/** A publish step failed. Before showing an error, check whether main already has the approved post (another click got there first); if \`race\`, give that click a few seconds to finish its merge. Otherwise the original failure stands. */
async function settle(slug, failure, { race = false } = {}) {
  const wait = Number(process.env.BLOG_SETTLE_MS ?? 1200);
  for (let i = 0; i < (race ? 4 : 1); i++) {
    if (await onMain(slug)) return ALREADY;
    if (race && i < 3) await sleep(wait);
  }
  return failure;
}

/** Publish: verify the previewed commit, commit the approval, merge. Returns { ok, status, message }. Idempotent: if main already has the approved post, the answer is "Already published", not an error. */
export async function publish({ branch, slug, sha }) {
  const fail = (status, message) => ({ ok: false, status, message });
  const failOrDone = (status, message, opts) => settle(slug, fail(status, message), opts);
  const head = await gh('GET', `/git/ref/heads/${refPath(branch)}`);
  if (head.status === 404) return failOrDone(404, 'The branch no longer exists. It has probably been published or deleted already.');
  if (head.status !== 200) return fail(502, `GitHub did not answer (${head.status}).`);
  // The link names the commit that was previewed. If the branch moved since, what was reviewed is not what would be published.
  if (head.json.object.sha !== sha) {
    // the branch also moves when a parallel click has just committed the approval: then main will have the post in a moment
    const moved = await readPost({ ref: head.json.object.sha, slug });
    return failOrDone(409, 'The branch has new commits since the preview, so this link no longer applies. Wait for a new approval mail.', { race: moved.status === 'approved' });
  }

  const cmp = await gh('GET', `/compare/main...${sha}`);
  if (cmp.status !== 200) return fail(502, `Comparing the branch with main failed (${cmp.status}).`);
  const entries = cmp.json.files || [];
  if (!cmp.json.ahead_by) return failOrDone(409, 'The branch has nothing to merge: the post is already on main.');
  if (entries.length >= 300) return fail(409, 'The branch has too many changes. Not published.');
  const allowed = (f) => isPostBranchFile(f, { slug });
  // added / modified files only: a rename or a removal could reach a file outside the list through its old name
  const stray = entries.filter((f) => !['added', 'modified', 'changed'].includes(f.status) || !allowed(f.filename) || (f.previous_filename && !allowed(f.previous_filename))).map((f) => f.filename);
  if (stray.length) return fail(409, `The branch changes more than this post's file and its image folder (${stray.slice(0, 3).join(', ')}), so it is not merged automatically. If main moved on, update the branch from main and wait for a new mail.`);
  if (!entries.some((f) => f.filename === `content/posts/${slug}.md`)) return fail(409, 'The branch does not change this post\'s file.');

  const post = await readPost({ ref: sha, slug });
  if (post.gone) return fail(404, 'The post file is not on the branch.');
  if (post.error) return fail(502, post.error);

  let commitSha = sha;
  if (post.status === 'draft') {
    const md = approveMarkdown(post.md);
    if (!md) return fail(409, 'The status line could not be changed (expected exactly one "status: draft" line).');
    const parent = await gh('GET', `/git/commits/${sha}`);
    if (parent.status !== 200) return fail(502, 'Reading the branch commit failed.');
    const blob = await gh('POST', '/git/blobs', { content: md, encoding: 'utf-8' });
    if (blob.status !== 201) return fail(502, `GitHub did not accept the file (${blob.status}).`);
    const tree = await gh('POST', '/git/trees', { base_tree: parent.json.tree.sha, tree: [{ path: `content/posts/${slug}.md`, mode: '100644', type: 'blob', sha: blob.json.sha }] });
    if (tree.status !== 201) return fail(502, `Creating the tree failed (${tree.status}).`);
    const commit = await gh('POST', '/git/commits', { message: `Blog: publish ${slug} (status: approved)`, tree: tree.json.sha, parents: [sha] });
    if (commit.status !== 201) return fail(502, `Creating the commit failed (${commit.status}).`);
    const upd = await gh('PATCH', `/git/refs/heads/${refPath(branch)}`, { sha: commit.json.sha, force: false });
    if (upd.status !== 200) return failOrDone(409, 'The branch changed while publishing. Open the link again.', { race: true });
    commitSha = commit.json.sha;
  } else if (post.status !== 'approved') {
    return fail(409, `The post status is "${post.status}", expected draft.`);
  }

  const merge = await gh('POST', '/merges', { base: 'main', head: commitSha, commit_message: `Publish blog post ${slug} (approved by link)` });
  if (merge.status === 201) {
    // The post is on main: the branch has done its job. Best effort; a leftover branch is harmless (its link says "nothing to merge").
    try { const del = await gh('DELETE', `/git/refs/heads/${refPath(branch)}`); if (del.status !== 204) console.error(`blog-approve: branch ${del.status === 422 ? 'ref refused' : 'not deleted'} (${del.status})`); } catch (e) { console.error(`blog-approve: branch delete ${e.name}`); }
    return { ok: true, status: 200, message: 'Published: the branch is merged into main and Vercel is building the site. The post is live in a minute or two.' };
  }
  if (merge.status === 204) return failOrDone(409, 'Main already contains every change of this branch.');
  if (merge.status === 409) return failOrDone(409, 'The merge has a conflict, so nothing was published. The branch has to be updated from main by hand.');
  return failOrDone(502, `The merge failed (${merge.status}).`, { race: merge.status === 422 });
}

/** "Request changes": issue + e-mail copy. Either one is enough to keep the feedback; if both fail the text is shown back so it is not lost. */
export async function requestChanges({ branch, slug, sha }, rawText) {
  const c = cleanFeedback(rawText);
  if (c.error === 'empty') return { status: 400, title: 'Nothing to send', message: 'Write what should change, then send it.', keep: '' };
  if (c.error === 'too_long') return { status: 400, title: 'Too long', message: `Feedback can be at most ${MAX_FEEDBACK} characters. Shorten it and send again.`, keep: String(rawText).slice(0, 20000) };
  const keep = c.text;
  const head = await gh('GET', `/git/ref/heads/${refPath(branch)}`);
  if (head.status === 404) return { status: 404, title: 'Not sent', message: 'The branch no longer exists. It has probably been published or deleted already.', keep };
  if (head.status !== 200) return { status: 502, title: 'Not sent', message: `GitHub did not answer (${head.status}). Copy your text and try again in a minute.`, keep };
  if (head.json.object.sha !== sha) return { status: 409, title: 'This link is out of date', message: 'The branch has new commits since the preview, so there is a newer approval mail. Use the link in that mail. Your text is below if you want to copy it.', keep };
  const post = await readPost({ ref: sha, slug });
  if (post.gone) return { status: 404, title: 'Not sent', message: 'The post file is not on the branch any more.', keep };
  if (post.error) return { status: 502, title: 'Not sent', message: post.error, keep };
  if (post.status === 'approved') return { status: 409, title: 'Already approved', message: 'This post is already marked approved, so there is nothing to revise.', keep };

  const ctx = { branch, slug, sha, title: post.title };
  let issue = { ok: false };
  try { issue = await saveFeedback(ctx, c.text); } catch (e) { console.error(`blog-approve: issue ${e.name}`); }
  if (!issue.ok) console.error(`blog-approve: the feedback issue was not saved (${issue.status ?? 'error'})`);
  let mailed = false;
  if (process.env.RESEND_API_KEY && String(process.env.BLOG_NOTIFY_TO || '').trim()) {
    try {
      const mail = composeFeedbackMail({ ...ctx, text: c.text, issueUrl: issue.ok ? issue.url : '' });
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `blog-feedback-${sha}-${crypto.createHash('sha256').update(c.text).digest('hex').slice(0, 16)}` },
        body: JSON.stringify(mail),
        signal: AbortSignal.timeout(15000),
      });
      const j = await r.json().catch(() => ({}));
      mailed = r.ok;
      if (r.ok) console.log(`blog-approve: feedback copy sent for ${slug} (${sha.slice(0, 7)}), Resend id ${j.id || '?'}${issue.ok ? `, issue #${issue.number}` : ''}`);
      else console.error(`blog-approve: Resend answered ${r.status}: ${j.name || '?'}`);
    } catch (e) { console.error(`blog-approve: mail ${e.name}`); }
  }
  if (!issue.ok && !mailed) return { status: 502, title: 'Not sent', message: 'The feedback could not be saved. Nothing was lost on your side: copy your text below and try again in a minute.', keep };
  return { status: 200, ok: true, title: 'Thank you', message: 'Thanks — a revised draft and a new approval mail will follow.' };
}

function formBody(req) {
  const b = req.body;
  if (typeof b === 'string') return Object.fromEntries(new URLSearchParams(b));
  if (Buffer.isBuffer(b)) return Object.fromEntries(new URLSearchParams(b.toString('utf8')));
  return b && typeof b === 'object' ? b : {};
}

async function handle(req, res) {
  const secret = process.env.BLOG_APPROVE_SECRET;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return page(res, 405, 'Method not allowed', ''); }
  const t = req.method === 'GET' ? new URL(req.url, 'https://x').searchParams.get('t') : formBody(req).t;
  const v = verifyToken(t, secret);
  if (!v.ok) return v.reason === 'secret' ? page(res, 503, 'Not available', '<p>The server has no BLOG_APPROVE_SECRET.</p>') : page(res, 403, 'This link is not valid', `<p>The link is invalid or has expired (${v.reason === 'expired' ? 'it was valid for 14 days' : 'the signature does not match'}). Ask for a new approval mail.</p>`);
  if (!process.env.GITHUB_BLOG_TOKEN) return page(res, 503, 'Not available', '<p>The server has no GITHUB_BLOG_TOKEN.</p>');

  if (req.method === 'GET') {
    const head = await gh('GET', `/git/ref/heads/${refPath(v.branch)}`);
    if (head.status === 404) return (await onMain(v.slug)) ? page(res, 200, 'Already published', '<p>This post is already published on eco360.ai. Nothing more to do.</p>') : page(res, 404, 'Post not found', '<p>The branch has already been published or deleted.</p>');
    if (head.status === 200 && head.json.object.sha !== v.sha) return page(res, 409, 'This link is out of date', '<p>The branch has new commits since the preview. Wait for a new approval mail.</p>');
    const post = await readPost({ ref: v.sha, slug: v.slug });
    if (post.gone) return (await onMain(v.slug)) ? page(res, 200, 'Already published', '<p>This post is already published on eco360.ai. Nothing more to do.</p>') : page(res, 404, 'Post not found', '<p>The branch has already been published or deleted.</p>');
    if (post.error) return page(res, 502, 'Error', `<p>${esc(post.error)}</p>`);
    if (post.status === 'approved') return page(res, 200, 'Already approved', `<p>“${esc(post.title)}” is already marked approved.</p>`);
    return page(res, 200, `Publish ${post.title}?`, `<p>The post <strong>${esc(post.title)}</strong> is marked approved and the branch <code>${esc(v.branch)}</code> is merged into main. The page goes live on eco360.ai.</p><form method="post" action="/api/blog-approve"><input type="hidden" name="t" value="${esc(t)}"><input type="hidden" name="action" value="publish"><button type="submit" style="font:inherit;font-weight:700;padding:.7rem 1.4rem;border:0;border-radius:6px;background:#0B6E4F;color:#fff;cursor:pointer">Publish</button></form>${changesForm(t, '')}${ONCE}`);
  }
  if (formBody(req).action === 'changes') {
    const r = await requestChanges(v, formBody(req).feedback);
    if (r.ok) return page(res, 200, r.title, `<p>${esc(r.message)}</p>`);
    return page(res, r.status, r.title, `<p>${esc(r.message)}</p>${changesForm(t, r.keep)}${ONCE}`);
  }
  const r = await publish(v);
  return page(res, r.status, r.ok ? (r.already ? 'Already published' : 'Published') : 'Not published', `<p>${esc(r.message)}</p>`);
}

export default async function handler(req, res) {
  try {
    return await handle(req, res);
  } catch (e) { // GitHub unreachable or timed out: say so; nothing is half-done that a new click cannot finish
    console.error(`blog-approve: ${e.name}`);
    return page(res, 502, 'Not published', '<p>GitHub could not be reached. Nothing was merged. Open the link again in a minute.</p>');
  }
}
