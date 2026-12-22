// Diagram rule for blog posts (phones): every SVG in content/posts/<slug>/ is portrait-friendly:
// viewBox at most 800 wide (720 is the standard) and at most 1100 tall, and no text under 26 px.
// At 390 px wide a 720 px diagram is shown at ~0.5x, so 26 px text reads as ~14 px.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const POSTS = resolve(process.cwd(), 'content/posts');
export const MAX_WIDTH = 800;
export const MAX_HEIGHT = 1100;
export const MIN_FONT = 26;

/** Problems in one SVG text, [] when it follows the rule. */
export function diagramProblems(svg) {
  const out = [];
  const vb = /viewBox\s*=\s*"\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(svg);
  if (!vb) out.push('no viewBox');
  else {
    if (Number(vb[3]) > MAX_WIDTH) out.push(`viewBox is ${vb[3]} wide (max ${MAX_WIDTH})`);
    if (Number(vb[4]) > MAX_HEIGHT) out.push(`viewBox is ${vb[4]} tall (max ${MAX_HEIGHT})`);
  }
  const stripped = svg.replace(/url\(\s*data:[^)]*\)/gi, 'url()'); // embedded fonts are not text sizes
  const sizes = [...stripped.matchAll(/font-size\s*[=:]\s*["']?\s*([\d.]+)\s*(px|em|rem|%|pt)?/gi)];
  if (!sizes.length) out.push('no font-size found (text must carry an explicit size of at least 26)');
  for (const m of sizes) {
    if (m[2] && m[2] !== 'px') out.push(`font-size ${m[1]}${m[2]}: use px so the size can be checked`);
    else if (Number(m[1]) < MIN_FONT) out.push(`font-size ${m[1]} (min ${MIN_FONT})`);
  }
  return out;
}

const svgs = existsSync(POSTS)
  ? readdirSync(POSTS).filter((d) => statSync(join(POSTS, d)).isDirectory()).flatMap((d) => readdirSync(join(POSTS, d)).filter((f) => f.toLowerCase().endsWith('.svg')).map((f) => join(d, f)))
  : [];

describe('blog diagrams are readable on phones', () => {
  it('there are post diagrams to check', () => expect(svgs.length).toBeGreaterThanOrEqual(2));
  for (const f of svgs) it(`${f}: portrait viewBox, no text under ${MIN_FONT} px`, () => expect(diagramProblems(readFileSync(join(POSTS, f), 'utf8'))).toEqual([]));
  it('the check itself fails a wide viewBox and small text', () => {
    expect(diagramProblems('<svg viewBox="0 0 1200 630"><text font-size="26">a</text></svg>')).toEqual(['viewBox is 1200 wide (max 800)']);
    expect(diagramProblems('<svg viewBox="0 0 720 900"><text font-size="25">a</text></svg>')).toEqual(['font-size 25 (min 26)']);
    expect(diagramProblems('<svg viewBox="0 0 720 900"><style>.m{font-size:18px}</style></svg>')).toEqual(['font-size 18 (min 26)']);
    expect(diagramProblems('<svg viewBox="0 0 720 1500"><text font-size="26">a</text></svg>')).toEqual(['viewBox is 1500 tall (max 1100)']);
    expect(diagramProblems('<svg viewBox="0 0 720 900"><text font-size="26">a</text><text font-size="30">b</text></svg>')).toEqual([]);
  });
});
