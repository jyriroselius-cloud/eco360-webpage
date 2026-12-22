// Title card for og:image / twitter:image / JSON-LD: 1200x630 PNG, site style (dark, green accent),
// post title in Instrument Sans + "eco360.ai/blog" in IBM Plex Mono. Drawn at build time with resvg and the repo fonts
// (system fonts are off, so the build machine does not matter). Line breaks are measured with the real font.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const CARD_NAME = 'social-card.png';
const W = 1200;
const H = 630;
const X = 80;
const MAX_W = W - 2 * X;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function resvgFor(svg, fontFiles, extra = {}) {
  const { Resvg } = createRequire(import.meta.url)('@resvg/resvg-js');
  return new Resvg(svg, { font: { loadSystemFonts: false, fontFiles, defaultFontFamily: 'Instrument Sans' }, ...extra });
}

const textSvg = (t, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200"><text x="0" y="100" font-family="Instrument Sans" font-weight="700" font-size="${size}">${esc(t)}</text></svg>`;

/** Greedy line breaking by measured width. Returns lines (a single word wider than the box stays on its own line). */
export function wrapTitle(title, size, fontFiles) {
  const width = (t) => resvgFor(textSvg(t, size), fontFiles).getBBox()?.width ?? 0;
  const lines = [];
  let line = '';
  for (const word of String(title).trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) > MAX_W) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function titleCardSvg(title, fontFiles) {
  let size = 68;
  let lines = wrapTitle(title, size, fontFiles);
  while (lines.length > 4 && size > 44) { size -= 6; lines = wrapTitle(title, size, fontFiles); }
  const lh = Math.round(size * 1.18);
  const block = lines.length * lh;
  const top = Math.round((H - block) / 2) + Math.round(size * 0.82) - 10;
  const text = lines.map((l, i) => `<text x="${X}" y="${top + i * lh}" font-family="Instrument Sans" font-weight="700" font-size="${size}" fill="#F2F7FA">${esc(l)}</text>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#0A111A"/>
<rect x="${X}" y="${Math.round((H - block) / 2) - 52}" width="96" height="8" rx="4" fill="#5BD469"/>
${text}
<text x="${X}" y="${H - 64}" font-family="IBM Plex Mono" font-weight="400" font-size="30" fill="#5BD469">eco360.ai/blog</text>
</svg>`;
}

export function renderTitleCard(title, fontsDir) {
  const fontFiles = existsSync(fontsDir) ? readdirSync(fontsDir).filter((f) => f.endsWith('.ttf')).map((f) => join(fontsDir, f)) : [];
  const svg = titleCardSvg(title, fontFiles);
  return resvgFor(svg, fontFiles, { fitTo: { mode: 'width', value: W }, background: '#0A111A' }).render().asPng();
}
