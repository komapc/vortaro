const fs = require('fs');
const path = require('path');
const { readRecrawlList, recrawlSitemapXml } = require('../scripts/google-recrawl');

describe('readRecrawlList', () => {
  test('skips comments and blank lines, drops duplicates', () => {
    const text = '# note\n\nhttps://vortaro.lipu.dev/io-eo/hundo\nhttps://vortaro.lipu.dev/io-eo/hundo\n'
      + 'https://vortaro.lipu.dev/eo-io/%C4%89aro\n';
    expect(readRecrawlList(text)).toEqual([
      'https://vortaro.lipu.dev/io-eo/hundo',
      'https://vortaro.lipu.dev/eo-io/%C4%89aro',
    ]);
  });

  test.each([
    'https://vortaro.lipu.dev/io-eo/Emily Blunt',
    'https://vortaro.lipu.dev/browse/a-1',
    'https://nachalim.lipu.dev/io-eo/hundo',
    'https://vortaro.lipu.dev/io-eo/a&b',
  ])('rejects %s', (url) => {
    expect(() => readRecrawlList(url)).toThrow('not a word URL');
  });
});

describe('recrawlSitemapXml', () => {
  test('one <url> per entry with the given lastmod', () => {
    const xml = recrawlSitemapXml(['https://vortaro.lipu.dev/io-eo/hundo'], '2026-12-03');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<url><loc>https://vortaro.lipu.dev/io-eo/hundo</loc><lastmod>2026-12-03</lastmod></url>');
  });
});

// The list is temporary: once it is deleted (see README), there is nothing to check.
const listFile = path.join(__dirname, '..', 'scripts', 'google-recrawl.txt');
(fs.existsSync(listFile) ? describe : describe.skip)('scripts/google-recrawl.txt', () => {
  test('parses, and lists no Google core word', () => {
    const urls = readRecrawlList(fs.readFileSync(listFile, 'utf8'));
    expect(urls.length).toBeGreaterThan(0);
    const core = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'google-core-io.json'), 'utf8')).words;
    const listed = new Set(urls.filter((u) => u.includes('/io-eo/'))
      .map((u) => decodeURIComponent(u.split('/io-eo/')[1])));
    expect(core.filter((w) => listed.has(w))).toEqual([]);
  });
});
