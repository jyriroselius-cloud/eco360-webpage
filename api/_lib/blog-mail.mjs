// The approval mail of the blog pipeline: "Blog draft for approval: <title>" with the lead, the preview link and a Publish button.
// Pure composition (no network): scripts/blog-notify.mjs sends it through Resend.
export const DEFAULT_FROM = 'Eco360 <noreply@eco360.ai>'; // eco360.ai is verified in Resend; env BLOG_NOTIFY_FROM overrides
// No default recipient: the address lives in the Vercel variable BLOG_NOTIFY_TO (required), so no personal address is committed to the repo.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);

export function recipients(env = process.env) {
  const to = list(env.BLOG_NOTIFY_TO);
  const seen = new Set(to.map((x) => x.toLowerCase()));
  const cc = list(env.BLOG_NOTIFY_CC).filter((x) => !seen.has(x.toLowerCase())); // the same address twice is one mail
  return { to, cc };
}

export function composeMail({ title, ingress, previewUrl, approveUrl, expiresOn }, env = process.env) {
  const { to, cc } = recipients(env);
  const subject = `Blog draft for approval: ${String(title).replace(/[\r\n]+/g, ' ')}`;
  const text = [
    `A blog draft is ready for approval: ${title}`, '', ingress, '',
    `Preview: ${previewUrl}`, '',
    `Publish (opens a confirmation page, nothing is published before you press the button there): ${approveUrl}`, '',
    `The Publish link works until ${expiresOn}. Do not forward this mail: whoever has the link can publish the post.`,
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;max-width:36rem;line-height:1.5;color:#111">
<p style="margin:0 0 4px;color:#555;font-size:13px">Blog draft for approval</p>
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
<p>${esc(ingress)}</p>
<p><a href="${esc(previewUrl)}">Open the preview</a></p>
<p style="margin:24px 0"><a href="${esc(approveUrl)}" style="background:#0B6E4F;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:700;display:inline-block">Publish</a></p>
<p style="color:#555;font-size:13px">Publish opens a confirmation page; nothing is published before you press the button there. The link works until ${esc(expiresOn)}. Do not forward this mail: whoever has the link can publish the post.</p>
</body></html>`;
  return { from: env.BLOG_NOTIFY_FROM || DEFAULT_FROM, to, ...(cc.length ? { cc } : {}), subject, text, html };
}

/** The copy of the approver's feedback for the owner. Pure composition; the text is escaped in the HTML part. */
export function composeFeedbackMail({ title, slug, branch, sha, text, issueUrl }, env = process.env) {
  const { to, cc } = recipients(env);
  const subject = `Blog feedback: ${String(title).replace(/[\r\n]+/g, ' ')}`;
  const where = issueUrl ? `GitHub issue: ${issueUrl}` : 'The GitHub issue could not be created: this mail is the only copy.';
  const plain = [`The approver asked for changes to a blog draft: ${title}`, '', `Branch: ${branch}`, `Slug: ${slug}`, `Previewed commit: ${sha}`, where, '', 'Feedback:', '', text].join('\n');
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;max-width:36rem;line-height:1.5;color:#111">
<p style="margin:0 0 4px;color:#555;font-size:13px">Blog feedback</p>
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
<p style="font-size:13px;color:#555">Branch ${esc(branch)} · slug ${esc(slug)} · commit ${esc(sha.slice(0, 7))}<br>${issueUrl ? `<a href="${esc(issueUrl)}">GitHub issue</a>` : 'The GitHub issue could not be created: this mail is the only copy.'}</p>
<pre style="white-space:pre-wrap;font:inherit;background:#f4f4f5;padding:12px;border-radius:6px">${esc(text)}</pre>
</body></html>`;
  return { from: env.BLOG_NOTIFY_FROM || DEFAULT_FROM, to, ...(cc.length ? { cc } : {}), subject, text: plain, html };
}

/** "Blog publish failed: <title>": the production deploy of a publish merge did not finish. Pure composition. */
export function composeFailedMail({ title, slug, sha, deploymentUrl }, env = process.env) {
  const { to, cc } = recipients(env);
  const subject = `Blog publish failed: ${String(title).replace(/[\r\n]+/g, ' ')}`;
  const text = [
    `The post "${title}" was approved and merged into main, but the production deploy failed, so it is NOT live on eco360.ai yet.`, '',
    `Commit: ${sha}`, `Failed deployment: ${deploymentUrl}`, '',
    'The site keeps serving the previous version. Ask Simo to look at the build log and fix it; the post itself is already on main.',
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;max-width:36rem;line-height:1.5;color:#111">
<p style="margin:0 0 4px;color:#b00020;font-size:13px">Blog publish failed</p>
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
<p>The post was approved and merged into main, but the production deploy failed, so it is <strong>not live</strong> on eco360.ai yet. The site keeps serving the previous version.</p>
<p style="font-size:13px;color:#555">Commit ${esc(sha.slice(0, 7))} · slug ${esc(slug)}<br>Failed deployment: ${esc(deploymentUrl)}</p>
<p>Ask Simo to look at the build log and fix it; the post itself is already on main.</p>
</body></html>`;
  return { from: env.BLOG_NOTIFY_FROM || DEFAULT_FROM, to, ...(cc.length ? { cc } : {}), subject, text, html };
}
