export function publicSiteOrigin(value) {
  if (!value) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('TESTFORGE_PUBLIC_SITE_URL must be an HTTPS origin without credentials, path, query or fragment.');
  }
  return url.origin;
}

export function siteMetadata(origin) {
  return {
    name: 'testforge-public-metadata',
    transformIndexHtml(html) {
      return html.replaceAll('__PUBLIC_SITE_ORIGIN__', origin);
    },
    generateBundle() {
      const robots = 'User-agent: *\nDisallow: /projects\nDisallow: /dashboard\nDisallow: /settings\nDisallow: /api/\n';
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots + (origin ? 'Sitemap: ' + origin + '/sitemap.xml\n' : '') });
      if (origin) {
        const urls = ['/', '/privacy', '/terms'].map(path => '<url><loc>' + origin + path + '</loc></url>').join('');
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml',
          source: '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + '</urlset>' });
      }
    },
  };
}
