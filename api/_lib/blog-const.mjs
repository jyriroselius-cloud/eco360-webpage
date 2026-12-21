// Constants shared by the approval endpoint (api/blog-approve.mjs), the notify endpoint and scripts/blog-notify.mjs.

// What a post branch may change when its post `slug` is published: the post's markdown file and the files of its own asset folder
// content/posts/<slug>/ (images). Generated blog pages are not committed in this repo (public/blog/ is built on every Vercel build).
// Merging through the GitHub API does not pass any local hook, so this list is the guard: code, tests, config, other posts or pages stop the publish.
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export function isPostBranchFile(file, { slug }) {
  if (file === `content/posts/${slug}.md`) return true;
  const prefix = `content/posts/${slug}/`;
  if (!String(file).startsWith(prefix)) return false;
  const rest = String(file).slice(prefix.length).split('/');
  return rest.length >= 1 && rest.every((s) => SEGMENT.test(s) && !s.startsWith('.')); // no '..', no empty or hidden segments
}

// Preview hosts a notification may link to: this project's own Vercel previews (https origin only: no path, no port, no credentials).
// Nothing else can be put into the mail.
const PREVIEW_HOST = /^eco360-webpage-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-jyriroselius-clouds-projects\.vercel\.app$/;
export function isAllowedPreviewUrl(u) {
  const m = /^https:\/\/([a-z0-9.-]+)$/.exec(String(u));
  return !!m && PREVIEW_HOST.test(m[1]);
}
