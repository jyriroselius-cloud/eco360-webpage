// Page structure below the hero (Jyri, 19.12.2026): the page leads with the BoM flow, CO₂ is not the lead
// message, and there is no embeddable widget / product card on the site.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve(process.cwd(), 'public/index.html'), 'utf8');
const llms = readFileSync(resolve(process.cwd(), 'public/llms.txt'), 'utf8');
const ids = [...html.matchAll(/<section id="([a-z0-9-]+)"/g)].map((m) => m[1]);

describe('section order below the hero', () => {
  it('stats strip, then BoM flow first, CO₂ lookup later', () => {
    expect(ids).toEqual(['stats', 'platform', 'bom', 'tiers', 'empco', 'dpp', 'ghg', 'lookup', 'calc', 'problem', 'team', 'contact']);
  });
  it('the "Look up a device" hero CTA and the Data nav link still reach #lookup', () => {
    expect(html).toContain('<a class="vh-tlink" href="#lookup">Look up a device</a>');
    expect(html).toContain('<a class="vh-l1" href="#lookup">Data</a>');
    expect(ids).toContain('lookup');
  });
  it('hero lede third sentence puts screening first', () => {
    expect(html).toContain('<span>Substance screening, part-level CO₂ and digital product passports — with a confidence tier on every figure.</span>');
  });
});

describe('no widget or product card', () => {
  it('no widget section, anchor or copy on the page', () => {
    expect(ids).not.toContain('widget');
    expect(html).not.toMatch(/#widget|Shopfront|embeddable widget|Add a live CO₂ card|verified product card/i);
  });
  it('API card keeps the API and DPP payload, without the product card', () => {
    expect(html).toContain('<h3>API · agent</h3>');
    expect(html).toContain('GS1 Digital Link, EN-aligned DPP payload');
  });
  it('llms.txt does not offer an embeddable product card', () => {
    expect(llms).not.toMatch(/embeddable|product card|widget/i);
    expect(llms).toContain('Delivered as an API, a console, or an agent');
  });
});
