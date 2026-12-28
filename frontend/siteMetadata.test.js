import { describe, expect, it } from 'vitest';
import { publicSiteOrigin, siteMetadata } from './siteMetadata.js';

describe('public site metadata', () => {
  it('requires an HTTPS origin for production links', () => {
    expect(publicSiteOrigin('https://example.com/')).toBe('https://example.com');
    expect(publicSiteOrigin()).toBe('');
    for (const value of ['http://example.com', 'https://example.com/path', 'https://user@example.com', 'https://example.com/?x=1']) {
      expect(() => publicSiteOrigin(value)).toThrow();
    }
  });
  it('generates a sitemap for public pages only when the origin is configured', () => {
    const emitted = [];
    const plugin = siteMetadata('https://example.com');
    plugin.generateBundle.call({ emitFile: asset => emitted.push(asset) });
    expect(emitted.find(asset => asset.fileName === 'sitemap.xml').source).toContain('https://example.com/privacy');
    expect(emitted.find(asset => asset.fileName === 'robots.txt').source).toContain('Sitemap: https://example.com/sitemap.xml');
    expect(plugin.transformIndexHtml('__PUBLIC_SITE_ORIGIN__/og-preview.png')).toBe('https://example.com/og-preview.png');
    const local = [];
    siteMetadata('').generateBundle.call({ emitFile: asset => local.push(asset) });
    expect(local.map(asset => asset.fileName)).toEqual(['robots.txt']);
  });
});
