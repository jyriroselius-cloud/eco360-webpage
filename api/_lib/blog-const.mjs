// Constants shared by the approval endpoint (api/blog-approve.mjs), the notify endpoint and scripts/blog-notify.mjs.

// The only file a post branch may change when its post `slug` is published. Generated blog pages are not committed in this repo
// (public/blog/ is built on every Vercel build), so publishing is one line in one markdown file. Merging through the GitHub API
// does not pass any local hook, so this list is the guard: code, tests, config, other posts or pages stop the publish.
export function isPostBranchFile(file, { slug }) {
  return file === `content/posts/${slug}.md`;
}

// Preview hosts a notification may link to: this project's own Vercel previews (https origin only: no path, no port, no credentials).
// Nothing else can be put into the mail.
const PREVIEW_HOST = /^eco360-webpage-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-jyriroselius-clouds-projects\.vercel\.app$/;
export function isAllowedPreviewUrl(u) {
  const m = /^https:\/\/([a-z0-9.-]+)$/.exec(String(u));
  return !!m && PREVIEW_HOST.test(m[1]);
}
