// A temporary sitemap that asks Google to recrawl word pages it indexed before
// they became noindex (issue #192 follow-up).
//
// On 2026-12-21 Search Console showed about 1.4k lipu.dev pages as indexed.
// Of the 904 vortaro pages in its 999-row example export, only 17 were in the
// Google core: the rest carry noindex (googlebot-only, or for every engine on
// thin pages) or are gone, and all were last crawled in October, before the
// noindex. Google judges a site by the pages it has indexed, so those pages
// keep counting until Googlebot comes back and sees the noindex.
//
// scripts/google-recrawl.txt lists them. generate_seo.js writes them to
// sitemap-google-recrawl.xml, which stays out of sitemap.xml: robots.txt and
// the index serve every engine, and this list is for Google only. It is
// submitted in Search Console by hand. lastmod is the dictionary build date,
// as in the other sitemaps: every listed page has changed since its last crawl.

// Exactly the shape generate_seo.js gives word URLs (encodeURIComponent), so
// nothing in a <loc> needs XML escaping.
const WORD_URL = /^https:\/\/vortaro\.lipu\.dev\/(io-eo|eo-io)\/[A-Za-z0-9%\-_.!~*'()]+$/;

function readRecrawlList(text) {
  const urls = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const bad = urls.filter((u) => !WORD_URL.test(u));
  if (bad.length) {
    throw new Error(`google-recrawl.txt: not a word URL: ${bad.slice(0, 3).join(', ')}`);
  }
  return [...new Set(urls)];
}

function recrawlSitemapXml(urls, lastmod) {
  const body = urls.map((u) => `  <url><loc>${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

module.exports = { readRecrawlList, recrawlSitemapXml, WORD_URL };
