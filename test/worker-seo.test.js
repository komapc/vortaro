/**
 * @jest-environment node
 *
 * Regression coverage for the "ASSETS.fetch(new Request(new URL(...), request))
 * returns 404" class of bug (fixed in commit 220228942 for the pretty-URL
 * handler; the same broken pattern also existed, unfixed, in the SPA-fallback
 * and catch-all branches further down in _worker.js).
 *
 * _worker.js is an ES module (`export default { fetch }`) but this repo has
 * no Babel/ESM transform configured for Jest, so we load it by rewriting the
 * one `export default` into a global assignment and evaluating it. This
 * requires real Fetch API globals (Request/Response/URL/Headers), which the
 * "node" test environment provides natively (Node >= 18) — hence the pragma
 * above overriding this project's default jsdom environment.
 */

const fs = require('fs');
const path = require('path');

function loadWorker() {
  const code = fs
    .readFileSync(path.join(__dirname, '../_worker.js'), 'utf8')
    .replace('export default', 'globalThis.__vortaroWorker =');
  // Indirect eval => runs in global scope, so the assignment above lands on
  // the real globalThis and all Node fetch-API globals are already in scope.
  (0, eval)(code);
  return globalThis.__vortaroWorker;
}

const worker = loadWorker();

const GENERIC_TITLE = '<title>Ido-Esperanto Vortaro</title>';
const INDEX_HTML = `<!doctype html><html><head>
    ${GENERIC_TITLE}
    <meta name="description" content="GENERIC DESCRIPTION">
    <meta property="og:title" content="GENERIC OG TITLE">
    <meta property="og:description" content="GENERIC OG DESCRIPTION">
    <meta property="og:url" content="https://vortaro.lipu.dev/">
    <meta property="og:type" content="website">
    <meta property="og:image" content="https://vortaro.lipu.dev/og-image.png">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="GENERIC TW TITLE">
    <meta name="twitter:description" content="GENERIC TW DESCRIPTION">
    <link rel="canonical" href="https://vortaro.lipu.dev/">
  </head><body><header><h1>📖 Vortaro</h1></header><input id="searchInput"><div id="results" class="results"></div>
        <!-- home-intro: static homepage content -->
        <section id="home-intro">HOME INTRO TEXT</section>
        <!-- /home-intro -->
</body></html>`;

const HUNDO_SHARD = {
  hundo: { e: ['hundo'], m: ['o__n'], s: ['perro', 'can'], k: 1 },
  Hamburg: { e: ['Hamburgo'], m: ['o__n'] },
  hundeto: { e: ['hundeto'], m: ['o__n'] },
  hunda: { e: ['hunda'], m: ['a__adj'] },
  hundar: { e: ['hundi'], m: ['ar__vblex'] },
  'hundo-ludo': { e: ['hundludo'], m: ['o__n'] },
};
// Flags set by generate_seo.js: t = thin (noindex), r = glosses that have an
// eo-io page, x = the same string is also an eo-io headword, k = Google core
// (the only word pages Googlebot may index, #192; here hundo and eo domo).
const Z_SHARD = {
  'Zed Zulu': { e: ['Zed Zulu'], m: [], t: 1 },
  zom: { e: ['domo', 'homo'], m: [], r: ['domo'], x: 'zom' },
  zz: { e: ['zz'], m: [], r: ['zz'], x: 'zz' },
};

// eo -> io shards. 'domo' is only reachable as eo (no io lemma 'domo'); 'hundo'
// is intentionally absent (identical-string entry, redirected to io-eo).
// Diacritic words shard under the stripped letter (ĉ -> c).
const EO_D_SHARD = {
  domo: { i: ['hundo', 'hundeto'], m: ['o__n'], k: 1 },
  'dua vorto': { i: ['hundeto'], m: [], t: 1 },
  doma: { i: ['hunda'], m: ['a__adj'] },
};
const EO_C_SHARD = { 'ĉevalo': { i: ['hundo'], m: ['o__n'] } };

// Minimal env.ASSETS mock. `behavior` lets each test steer what the "origin"
// static-asset fetch (first call, made with the real request) does, while
// /index.html and /seo/*.json are served from fixtures. `spaFallback` mirrors
// production Cloudflare Pages SPA mode: a MISSING asset comes back as
// index.html + 200, never a 404.
function makeEnv({ throwOnOrigin = false, originStatus = 404, indexStatus = 200, spaFallback = false } = {}) {
  const fetch = jest.fn(async (input) => {
    const reqUrl = new URL(input instanceof Request ? input.url : input);

    if (reqUrl.pathname === '/index.html') {
      return indexStatus === 200
        ? new Response(INDEX_HTML, { status: 200, headers: { 'content-type': 'text/html' } })
        : new Response('server error', { status: indexStatus });
    }
    if (reqUrl.pathname === '/seo/eo-d.json') {
      return new Response(JSON.stringify(EO_D_SHARD), { status: 200 });
    }
    if (reqUrl.pathname === '/seo/eo-c.json') {
      return new Response(JSON.stringify(EO_C_SHARD), { status: 200 });
    }
    if (reqUrl.pathname === '/seo/eo-h.json') {
      return new Response(JSON.stringify({
        Hamburgo: { i: ['Hamburg'], m: ['o__n'] },
      }), { status: 200 });
    }
    if (reqUrl.pathname === '/seo/z.json') {
      return new Response(JSON.stringify(Z_SHARD), { status: 200 });
    }
    if (reqUrl.pathname === '/seo/eo-z.json') {
      return new Response(JSON.stringify({ zom: { i: ['hundo'], m: [], x: 'zom' } }), { status: 200 });
    }
    if (reqUrl.pathname === '/seo/h.json') {
      return new Response(JSON.stringify(HUNDO_SHARD), { status: 200 });
    }
    if (reqUrl.pathname === '/favicon.png') {
      return new Response('PNGBYTES', { status: 200, headers: { 'content-type': 'image/png' } });
    }
    if (reqUrl.pathname === '/about-en.html') {
      return new Response('<html>about</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (throwOnOrigin) throw new TypeError('network error');
    if (spaFallback) {
      return new Response(INDEX_HTML, { status: 200, headers: { 'content-type': 'text/html' } });
    }
    return new Response('not found', { status: originStatus });
  });
  return { ASSETS: { fetch } };
}

describe('_worker.js fetch handler — ASSETS.fetch call sites', () => {
  test('(a) valid per-word pretty URL: injects real title/body, not the generic shell', async () => {
    const env = makeEnv();
    const request = new Request('https://vortaro.lipu.dev/io-eo/hundo');

    const res = await worker.fetch(request, env);
    expect(res.status).toBe(200);

    const html = await res.text();
    expect(html).toContain('<title>hundo — traduko en Esperanto: hundo | Ido-Esperanto Vortaro</title>');
    expect(html).toContain('<div id="results" class="results"><div class="result-item">');
    expect(html).not.toContain(GENERIC_TITLE);

    // The /index.html fetch must be a clean URL/GET, never a rehomed Request
    // carrying the original /io-eo/hundo request as init (that construction
    // is what made ASSETS 404 pre-fix).
    const indexCall = env.ASSETS.fetch.mock.calls.find(
      ([arg]) => new URL(arg instanceof Request ? arg.url : arg).pathname === '/index.html'
    );
    expect(indexCall[0]).not.toBeInstanceOf(Request);
  });

  test('(b) unknown extensionless route is a real 404 page, whether ASSETS 404s or SPA-falls back', async () => {
    for (const env of [makeEnv({ originStatus: 404 }), makeEnv({ spaFallback: true })]) {
      const res = await worker.fetch(new Request('https://vortaro.lipu.dev/zz-garbage-path-123'), env);
      expect(res.status).toBe(404);
      expect(res.headers.get('content-type')).toBe('text/html;charset=UTF-8');
      const html = await res.text();
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).toContain('<a href="/">');
      expect(html).not.toContain('id="searchInput"');
    }
  });

  test('homepage is served as-is (200, with its static intro)', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/'), makeEnv({ spaFallback: true }));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('HOME INTRO TEXT');
    expect(html).not.toContain('name="googlebot"'); // the Google noindex is for word pages only (#192)
  });

  test('(c) exception during the static-asset fetch is caught and falls back cleanly', async () => {
    const env = makeEnv({ throwOnOrigin: true });
    const request = new Request('https://vortaro.lipu.dev/some-route-that-throws');

    const res = await worker.fetch(request, env);
    expect(res.status).toBe(200);

    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(2);
    const secondArg = env.ASSETS.fetch.mock.calls[1][0];
    expect(secondArg).not.toBeInstanceOf(Request);
    expect(new URL(secondArg).pathname).toBe('/index.html');
  });

  test('unknown .html path is a real 404 page, whether ASSETS 404s or SPA-falls back', async () => {
    for (const env of [makeEnv({ originStatus: 404 }), makeEnv({ spaFallback: true })]) {
      const res = await worker.fetch(new Request('https://vortaro.lipu.dev/pri.html'), env);
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).not.toContain('id="searchInput"');
    }
  });

  test('real .html file is still served', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/about-en.html'), makeEnv({ spaFallback: true }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>about</html>');
  });

  test('genuine index.html failure on the pretty-URL path is passed through, not faked as 200', async () => {
    const env = makeEnv({ indexStatus: 500 });
    const request = new Request('https://vortaro.lipu.dev/io-eo/hundo');

    const res = await worker.fetch(request, env);
    expect(res.status).toBe(500);
  });
});

describe('_worker.js SEO meta handling', () => {
  test('word pages strip ALL replaced static tags (description/og/twitter/canonical), keep og:type/og:image', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv());
    const html = await res.text();

    // No duplicates of anything the worker re-injects — OG parsers take the
    // first occurrence, so a surviving generic tag wins over the injected one.
    expect(html).not.toContain('GENERIC DESCRIPTION');
    expect(html).not.toContain('GENERIC OG TITLE');
    expect(html).not.toContain('GENERIC OG DESCRIPTION');
    expect(html).not.toContain('GENERIC TW TITLE');
    expect(html).not.toContain('GENERIC TW DESCRIPTION');
    expect(html.match(/<meta name="description"/g)).toHaveLength(1);
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html.match(/rel="canonical"/g)).toHaveLength(1);
    expect(html).toContain('href="https://vortaro.lipu.dev/io-eo/hundo"');
    // Tags the worker does NOT re-inject survive.
    expect(html).toContain('property="og:type"');
    expect(html).toContain('property="og:image"');
  });

  test('unknown io-eo word returns 404 (rendered SPA, honest status — no soft-404s)', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/zzznotaword'), makeEnv());
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('<div id="results" class="results">'); // page still works for humans
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('application/ld+json');
    expect(html).toContain('<meta name="description" content="„zzznotaword“ ne trovesas en la vortaro.');
    expect(html).not.toContain('HOME INTRO TEXT');
  });

  test('blank or malformed word is a 404, not an empty title or a crash', async () => {
    for (const [p, title] of [['/io-eo/%20', 'Ido-Esperanto Vortaro'], ['/io-eo/%E0', 'Ido-Esperanto Vortaro'], ['/eo-io/%20', 'Esperanto-Ido Vortaro']]) {
      const res = await worker.fetch(new Request('https://vortaro.lipu.dev' + p), makeEnv());
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toContain(`<title>${title}</title>`);
      expect(html).toContain('<meta name="robots" content="noindex">');
    }
  });

  test('description attribute is never cut short by a literal quote', async () => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv())).text();
    const desc = html.match(/<meta name="description" content="([^"]*)">/);
    expect(desc).not.toBeNull();
    expect(desc[1]).toContain('Trovez „hundo“ en la senpaga');
  });

  test('word pages drop the homepage intro block and keep a single twitter:card', async () => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv())).text();
    expect(html).not.toContain('HOME INTRO TEXT');
    expect(html).not.toContain('home-intro');
    expect(html.match(/name="twitter:card"/g)).toHaveLength(1);
    expect(html.match(/twitter:title/g)).toHaveLength(1);
    expect(html).toContain('<meta name="twitter:title" content="hundo — traduko en Esperanto: hundo | Ido-Esperanto Vortaro">');
  });

  test('thin entries (t:1) are working 200 pages marked noindex,follow without canonical', async () => {
    for (const p of ['/io-eo/' + encodeURIComponent('Zed Zulu'), '/eo-io/' + encodeURIComponent('dua vorto')]) {
      const res = await worker.fetch(new Request('https://vortaro.lipu.dev' + p), makeEnv());
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<meta name="robots" content="noindex,follow">');
      expect(html).not.toContain('rel="canonical"');
      expect(html).toContain('class="result-item"');
    }
    const normal = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv())).text();
    expect(normal).not.toContain('name="robots"');
  });

  describe('Google core (k:1, #192)', () => {
    const GOOGLEBOT_NOINDEX = '<meta name="googlebot" content="noindex,follow">';
    const page = async (p) => {
      const res = await worker.fetch(new Request('https://vortaro.lipu.dev' + p), makeEnv());
      return { status: res.status, html: await res.text() };
    };

    test.each([
      ['/io-eo/hundo', 'https://vortaro.lipu.dev/io-eo/hundo'],
      ['/eo-io/domo', 'https://vortaro.lipu.dev/eo-io/domo'],
      ['/io-eo/Hundo', 'https://vortaro.lipu.dev/io-eo/hundo'], // case variant of a core word
    ])('core page %s is indexable for every engine', async (p, canonical) => {
      const { status, html } = await page(p);
      expect(status).toBe(200);
      expect(html).toContain(`<link rel="canonical" href="${canonical}">`);
      expect(html).not.toContain('name="googlebot"');
      expect(html).not.toContain('name="robots"');
    });

    test.each([
      ['/io-eo/hundeto', 'https://vortaro.lipu.dev/io-eo/hundeto'],
      ['/eo-io/doma', 'https://vortaro.lipu.dev/eo-io/doma'],
      ['/io-eo/hamburg', 'https://vortaro.lipu.dev/io-eo/Hamburg'], // case variant of a non-core word
    ])('non-core page %s keeps its canonical and is noindex for Googlebot only', async (p, canonical) => {
      const { status, html } = await page(p);
      expect(status).toBe(200);
      expect(html).toContain(`<link rel="canonical" href="${canonical}">`);
      expect(html.split(GOOGLEBOT_NOINDEX)).toHaveLength(2);
      expect(html).not.toContain('name="robots"');
      expect(html).toContain('class="result-item"');
    });

    test.each([
      '/io-eo/' + encodeURIComponent('Zed Zulu'),
      '/eo-io/' + encodeURIComponent('dua vorto'),
    ])('thin page %s keeps the robots noindex and gets no googlebot tag', async (p) => {
      const { html } = await page(p);
      expect(html).toContain('<meta name="robots" content="noindex,follow">');
      expect(html).not.toContain('name="googlebot"');
    });

    test.each(['/io-eo/nekonata', '/eo-io/nekonatajxo'])('unknown word %s stays a robots-noindex 404 with no googlebot tag', async (p) => {
      const { status, html } = await page(p);
      expect(status).toBe(404);
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).not.toContain('name="googlebot"');
    });
  });

  test('io-eo and eo-io pages of the same string cross-link; glosses with an eo page are linked', async () => {
    const io = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/zom'), makeEnv())).text();
    expect(io).toContain('<p class="cross-link">Anke en Esperanto: <a href="/eo-io/zom">zom</a>');
    expect(io).toContain('→ <a href="/eo-io/domo">domo</a>, homo</div>');
    const eo = await (await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/zom'), makeEnv())).text();
    expect(eo).toContain('<p class="cross-link">Ankaŭ en Ido: <a href="/io-eo/zom">zom</a>');
    const plain = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv())).text();
    expect(plain).not.toContain('class="cross-link"');
    // same-string page already linked as a gloss: no second, redundant link
    const dup = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/zz'), makeEnv())).text();
    expect(dup).toContain('→ <a href="/eo-io/zz">zz</a></div>');
    expect(dup).not.toContain('class="cross-link"');
  });

  test('io-eo page keeps Spanish out (it has its own io-es direction)', async () => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv())).text();
    expect(html).not.toContain('perro');
  });

  test('es-io serves the app shell, noindex; bare /es-io redirects', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/es-io/perro'), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('id="searchInput"');
    expect(html).toContain('<meta name="robots" content="noindex,follow">');
    const bare = await worker.fetch(new Request('https://vortaro.lipu.dev/es-io'), makeEnv());
    expect(bare.status).toBe(301);
    expect(bare.headers.get('location')).toBe('https://vortaro.lipu.dev/es-io/');
  });

  test('io-es serves the app shell, noindex; bare /io-es redirects', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-es/hundo'), makeEnv());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<meta name="robots" content="noindex,follow">');
    const bare = await worker.fetch(new Request('https://vortaro.lipu.dev/io-es'), makeEnv());
    expect(bare.status).toBe(301);
    expect(bare.headers.get('location')).toBe('https://vortaro.lipu.dev/io-es/');
  });

  test('capitalized lemma is found from a lowercase URL', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hamburg'), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Hamburgo');
  });

  test('unknown eo-io word is an honest 404, noindexed, with no canonical', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/neekzistas'), makeEnv());
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toContain('rel="canonical"');
  });

  test('known eo-io word is an indexable page with Ido translations linked back to io-eo', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/domo'), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain('name="robots"');
    expect(html).toContain('<link rel="canonical" href="https://vortaro.lipu.dev/eo-io/domo">');
    expect(html).toContain('<title>domo — traduko en Ido: hundo, hundeto | Esperanto-Ido Vortaro</title>');
    expect(html).toContain('<meta name="description" content="«domo» (Esperanto) → hundo, hundeto (Ido), substantivo. Trovu la Idan tradukon en la senpaga Esperanto-Ido vortaro.">');
    expect(html).toContain('<h3>Aliaj vortoj</h3>');
    expect(html).toContain('<h1 class="source-word">domo</h1>');
    expect(html).toContain('<a href="/io-eo/hundo">hundo</a>');
    expect(html).toContain('<a href="/eo-io/doma">doma</a>'); // eo neighbor
    expect(html).toContain('<a href="/browse/eo-d-1">');
    expect(html).toContain('"inLanguage":"eo"');
  });

  test('eo-io lookup is case- and diacritic-shard-aware, canonical uses the real key', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/' + encodeURIComponent('ĉevalo')), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('rel="canonical" href="https://vortaro.lipu.dev/eo-io/%C4%89evalo"');
    const upper = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/Domo'), makeEnv());
    expect(await upper.text()).toContain('rel="canonical" href="https://vortaro.lipu.dev/eo-io/domo"');
  });

  test('eo word whose Ido counterpart is the identical string 301s to the io-eo page', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/hundo'), makeEnv());
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://vortaro.lipu.dev/io-eo/hundo');
  });

  test('rendered pages carry a single content-type header (no "a, b" duplicate)', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv());
    expect(res.headers.get('content-type')).toBe('text/html;charset=UTF-8');
  });

  test('word pages SSR internal links: alphabetical neighbors + exact browse page', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv());
    const html = await res.text();
    expect(html).toContain('class="related-words"');
    expect(html).toContain('<a href="/io-eo/Hamburg">Hamburg</a>'); // shard neighbor
    expect(html).toContain('<a href="/browse/h-1">'); // idx 1, page size 500 -> page 1
  });

  test('word pages have exactly one <h1> and it is the word, not the generic site title', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv());
    const html = await res.text();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('<h1 class="source-word">hundo</h1>');
    expect(html).toContain('<p class="site-title">📖 Vortaro</p>');
  });

  test('case-variant URL canonicalises to the real lemma path (no self-canonical duplicates)', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hamburg'), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<link rel="canonical" href="https://vortaro.lipu.dev/io-eo/Hamburg">');
    expect(html).toContain('<meta property="og:url" content="https://vortaro.lipu.dev/io-eo/Hamburg">');
    expect(html).toContain('"item":"https://vortaro.lipu.dev/io-eo/Hamburg"');
    expect(html).not.toContain('/io-eo/hamburg"');
  });

  test('noun page renders a regular forms table and a same-stem word family', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo'), makeEnv());
    const html = await res.text();
    expect(html).toContain('<section class="forms">');
    expect(html).toContain('<th scope="row">Pluralo</th><td>hundi</td>');
    expect(html).toContain('hundon, hundin');
    expect(html).toContain('<section class="word-family">');
    expect(html).toContain('<a href="/io-eo/hundeto">hundeto</a>');
    expect(html).toContain('<a href="/io-eo/hundar">hundar</a>');
    // the page itself is not listed in its own family
    expect(html).not.toMatch(/<section class="word-family">.*<a href="\/io-eo\/hundo">/s);
  });

  test('verb page renders tense forms, adjective page renders adverb form', async () => {
    const verb = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundar'), makeEnv())).text();
    expect(verb).toContain('<th scope="row">Prezento</th><td>hundas</td>');
    expect(verb).toContain('<th scope="row">Futuro</th><td>hundos</td>');
    expect(verb).toContain('hundanta, hundinta, hundonta');
    const adj = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hunda'), makeEnv())).text();
    expect(adj).toContain('<th scope="row">Adverbo</th><td>hunde</td>');
  });

  test('multi-word and proper-noun lemmas get no forms table (no wrong inflection)', async () => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/hundo-ludo'), makeEnv())).text();
    expect(html).not.toContain('<section class="forms">');
    const ham = await (await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/Hamburg'), makeEnv())).text();
    expect(ham).not.toContain('<section class="forms">');
  });

  test('/favicon.ico serves the PNG bytes as an image, not the SPA shell', async () => {
    const res = await worker.fetch(
      new Request('https://vortaro.lipu.dev/favicon.ico'),
      makeEnv({ spaFallback: true })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(await res.text()).toBe('PNGBYTES');
  });

  test('missing file-like asset returns 404 even when Pages SPA mode answers 200 + index.html', async () => {
    const res = await worker.fetch(
      new Request('https://vortaro.lipu.dev/no-such-file.xyz'),
      makeEnv({ spaFallback: true })
    );
    expect(res.status).toBe(404);
  });

  test('real .html asset is passed through untouched', async () => {
    const res = await worker.fetch(
      new Request('https://vortaro.lipu.dev/about-en.html'),
      makeEnv({ spaFallback: true })
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('about');
  });

  test('/eo-io/ is an indexable Esperanto→Ido landing page with its own title and canonical', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/eo-io/'), makeEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<title>Esperanto-Ido Vortaro — senpaga reta vortaro de Esperanto al Ido</title>');
    expect(html).toMatch(/<html lang="eo">/);
    expect(html).toContain('<link rel="canonical" href="https://vortaro.lipu.dev/eo-io/">');
    expect(html).not.toContain(GENERIC_TITLE);
    expect(html).not.toContain('<link rel="canonical" href="https://vortaro.lipu.dev/">');
    expect(html).not.toContain('name="googlebot"');
  });

  test('/eo-io 301s to /eo-io/, /io-eo and /io-eo/ 301 to the home page', async () => {
    const cases = [
      ['https://vortaro.lipu.dev/eo-io', 'https://vortaro.lipu.dev/eo-io/'],
      ['https://vortaro.lipu.dev/io-eo', 'https://vortaro.lipu.dev/'],
      ['https://vortaro.lipu.dev/io-eo/', 'https://vortaro.lipu.dev/'],
    ];
    for (const [from, to] of cases) {
      const res = await worker.fetch(new Request(from), makeEnv());
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(to);
    }
  });

  test('legacy /?q= URLs 301-redirect to the pretty path', async () => {
    const res = await worker.fetch(
      new Request('https://vortaro.lipu.dev/?q=hundo&dir=eo-io'),
      makeEnv()
    );
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://vortaro.lipu.dev/eo-io/hundo');
  });
});

describe('legacy pages.dev host', () => {
  test('language landing pages redirect to the canonical domain', async () => {
    for (const l of ['io', 'eo', 'ru', 'de', 'fr', 'es']) {
      const res = await worker.fetch(new Request(`https://ido-vortaro.pages.dev/${l}/`), makeEnv());
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`https://vortaro.lipu.dev/${l}/`);
    }
  });

  test('301-redirects to vortaro.lipu.dev keeping path and query', async () => {
    const res = await worker.fetch(new Request('https://ido-vortaro.pages.dev/io-eo/hundo?x=1'), makeEnv());
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://vortaro.lipu.dev/io-eo/hundo?x=1');
  });

  test('serves the Search Console verification file with a 200 instead of redirecting', async () => {
    const res = await worker.fetch(new Request('https://ido-vortaro.pages.dev/googled1d667f41fecd0d0.html'), makeEnv());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('google-site-verification: googled1d667f41fecd0d0.html');
  });

  test('the verification file is only special on the legacy host', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/googled1d667f41fecd0d0.html'), makeEnv());
    expect(await res.text()).not.toContain('google-site-verification');
  });
});

describe('failed shard reads', () => {
  const shardResponses = (word, first) => {
    let calls = 0;
    return {
      ASSETS: {
        fetch: async (input) => {
          const pathname = new URL(input.url || input).pathname;
          if (pathname === '/index.html' || pathname === '/') {
            return new Response(INDEX_HTML, { headers: { 'content-type': 'text/html' } });
          }
          calls += 1;
          if (calls === 1) return first();
          return new Response(JSON.stringify({ [word]: { e: ['vorto'], m: ['o__n'] } }), {
            headers: { 'content-type': 'application/json' },
          });
        },
      },
    };
  };

  test.each([
    // Different first letters, so each case reads its own shard: the cache outlives a test.
    ['an error status', 'qretry', () => new Response('', { status: 503 })],
    ['a network error', 'wretry', () => { throw new Error('down'); }],
    ['broken JSON', 'xretry', () => new Response('{', { headers: { 'content-type': 'application/json' } })],
  ])('%s gives a 503 that is not cached, not a 404', async (_, word, first) => {
    const env = shardResponses(word, first);
    const url = `https://vortaro.lipu.dev/io-eo/${word}`;
    const failed = await worker.fetch(new Request(url), env);
    expect(failed.status).toBe(503);
    expect(failed.headers.get('retry-after')).toBeTruthy();
    const recovered = await worker.fetch(new Request(url), env);
    expect(recovered.status).toBe(200);
    expect(await recovered.text()).toContain(word);
  });
});

describe('$ patterns in the URL', () => {
  test('are not expanded in the page', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/zz%24%60yy'), makeEnv());
    const html = await res.text();
    // $` would paste the start of the page back into the head.
    expect((html.match(/<head>/g) || []).length).toBe(1);
  });
});

describe('dictionary data in the JSON-LD', () => {
  const EVIL = '</script><img src=x onerror=alert(1)>';
  // Shards k and eo-k are read only here: the worker's shard cache outlives a test.
  const env = () => ({
    ASSETS: {
      fetch: async (input) => {
        const pathname = new URL(input.url || input).pathname;
        if (pathname === '/index.html' || pathname === '/') {
          return new Response(INDEX_HTML, { headers: { 'content-type': 'text/html' } });
        }
        if (pathname === '/seo/k.json') {
          return new Response(JSON.stringify({ kato: { e: ['kato', EVIL], m: ['o__n'] } }));
        }
        if (pathname === '/seo/eo-k.json') {
          return new Response(JSON.stringify({ kato: { i: ['kato', EVIL], m: ['o__n'] } }));
        }
        return new Response('not found', { status: 404 });
      },
    },
  });
  const ldBlocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]));

  test.each(['io-eo', 'eo-io'])('cannot close the <script> element (%s)', async (dir) => {
    const res = await worker.fetch(new Request(`https://vortaro.lipu.dev/${dir}/kato`), env());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain('<img src=x');
    // The fixture shell has no scripts: every </script> closes one of the two JSON-LD blocks.
    expect((html.match(/<\/script>/g) || []).length).toBe(2);
    // The escaping is JSON-level, so the structured data still holds the exact strings.
    const ld = ldBlocks(html);
    expect(ld.map((d) => d['@type'])).toEqual(['BreadcrumbList', 'DefinedTerm']);
    expect(ld[1].description).toBe(`${dir === 'io-eo' ? 'Esperanto' : 'Ido'}: kato, ${EVIL}`);
    expect(ld[0].itemListElement[1].name).toBe('kato');
  });

  test('a <script> in the URL comes out escaped', async () => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev/io-eo/%3Cscript%3Ealert(1)%3C%2Fscript%3E'), makeEnv());
    const html = await res.text();
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

// The fixture shell above is synthetic (bare <html>, attribute-free <h1>); run
// the real index.html through the worker too, so the lang/hreflang/intro
// rewrites are checked against the markup that actually ships.
describe('_worker.js with the real index.html shell', () => {
  const REAL_INDEX = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const realEnv = () => {
    const base = makeEnv();
    const fetch = jest.fn(async (input) => {
      const reqUrl = new URL(input instanceof Request ? input.url : input);
      if (reqUrl.pathname === '/index.html' || reqUrl.pathname === '/') {
        return new Response(REAL_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      return base.ASSETS.fetch(input);
    });
    return { ASSETS: { fetch } };
  };

  test('homepage is English and carries the language-landing hreflang cluster', () => {
    expect(REAL_INDEX).toMatch(/<html lang="en">/);
    for (const [lang, href] of [['en', '/'], ['io', '/io/'], ['eo', '/eo/'], ['ru', '/ru/'],
      ['de', '/de/'], ['fr', '/fr/'], ['es', '/es/'], ['x-default', '/']]) {
      expect(REAL_INDEX).toContain(`<link rel="alternate" hreflang="${lang}" href="https://vortaro.lipu.dev${href}">`);
    }
  });

  test.each([
    ['/io-eo/hundo', 'io'],
    ['/eo-io/domo', 'eo'],
    ['/eo-io/', 'eo'],
  ])('%s: lang="%s", no homepage hreflang/intro, one description and h1', async (p, lang) => {
    const res = await worker.fetch(new Request('https://vortaro.lipu.dev' + p), realEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toMatch(new RegExp(`<html lang="${lang}">`));
    expect(html).not.toContain('<link rel="alternate"');
    expect(html).not.toContain('id="home-intro"');
    expect(html.match(/<meta name="description"/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  test('es-io shell (noindex) drops the homepage hreflang cluster', async () => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev/es-io/perro'), realEnv())).text();
    expect(html).toContain('<meta name="robots" content="noindex,follow">');
    expect(html).not.toContain('<link rel="alternate"');
  });

  test('homepage has og:site_name, og:image:alt and og:locale en_US', () => {
    expect(REAL_INDEX).toContain('<meta property="og:site_name" content="Ido-Esperanto Vortaro">');
    expect(REAL_INDEX).toMatch(/<meta property="og:image:alt" content="[^"]+">/);
    expect(REAL_INDEX).toContain('<meta property="og:locale" content="en_US">');
  });

  // og:locale follows the page language: eo_EO on Esperanto pages, none on Ido
  // pages (there is no valid OG locale for Ido) — never the homepage's en_US.
  test.each([
    ['/io-eo/hundo', null],
    ['/io-eo/zzznotaword', null],
    ['/eo-io/domo', 'eo_EO'],
    ['/eo-io/', 'eo_EO'],
  ])('%s: og:locale %s, keeps one og:site_name and og:image:alt', async (p, locale) => {
    const html = await (await worker.fetch(new Request('https://vortaro.lipu.dev' + p), realEnv())).text();
    const locales = html.match(/<meta property="og:locale" content="([^"]*)">/g) || [];
    expect(locales).toEqual(locale ? [`<meta property="og:locale" content="${locale}">`] : []);
    expect(html.match(/property="og:site_name"/g)).toHaveLength(1);
    expect(html.match(/property="og:image:alt"/g)).toHaveLength(1);
  });

  test.each([
    ['io', null], ['eo', 'eo_EO'], ['ru', 'ru_RU'], ['de', 'de_DE'], ['fr', 'fr_FR'], ['es', 'es_ES'],
  ])('/%s/ landing page: og:locale %s, og:site_name, og:image:alt', (lang, locale) => {
    const html = fs.readFileSync(path.join(__dirname, `../${lang}/index.html`), 'utf8');
    expect(html).toMatch(new RegExp(`<html lang="${lang}">`));
    const locales = html.match(/<meta property="og:locale" content="([^"]*)">/g) || [];
    expect(locales).toEqual(locale ? [`<meta property="og:locale" content="${locale}">`] : []);
    expect(html).toContain('<meta property="og:site_name" content="Ido-Esperanto Vortaro">');
    expect(html).toMatch(/<meta property="og:image:alt" content="[^"]+">/);
  });

  // og:title/og:description/og:url mirror the page's own <title>, description and canonical.
  test.each([
    ['en', 'en_US'], ['eo', 'eo_EO'], ['io', null],
  ])('/about-%s: full OG set, og:locale %s', (lang, locale) => {
    const html = fs.readFileSync(path.join(__dirname, `../about-${lang}.html`), 'utf8');
    expect(html).toMatch(new RegExp(`<html lang="${lang}">`));
    const one = (re) => { const m = html.match(new RegExp(re, 'g')) || []; expect(m).toHaveLength(1); return html.match(re)[1]; };
    expect(one('<meta property="og:title" content="([^"]*)">')).toBe(one('<title>([^<]*)</title>'));
    expect(one('<meta property="og:description" content="([^"]*)">')).toBe(one('<meta name="description" content="([^"]*)">'));
    expect(one('<meta property="og:url" content="([^"]*)">')).toBe(one('<link rel="canonical" href="([^"]*)">'));
    expect(html).toContain('<meta property="og:type" content="website">');
    expect(html).toContain('<meta property="og:image" content="https://vortaro.lipu.dev/og-image.png">');
    expect(html).toContain('<meta property="og:site_name" content="Ido-Esperanto Vortaro">');
    expect(html).toMatch(/<meta property="og:image:alt" content="[^"]+">/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    const locales = html.match(/<meta property="og:locale" content="([^"]*)">/g) || [];
    expect(locales).toEqual(locale ? [`<meta property="og:locale" content="${locale}">`] : []);
  });
});

describe('_routes.json', () => {
  const routes = JSON.parse(fs.readFileSync(path.join(__dirname, '../_routes.json'), 'utf8'));

  // Landing pages go through the worker so the legacy pages.dev host can
  // redirect them; excluded paths are served on any host with a 200.
  test('language landing pages exist and are routed through the worker', () => {
    for (const l of ['io', 'eo', 'ru', 'de', 'fr', 'es']) {
      expect(routes.exclude).not.toContain(`/${l}/`);
      expect(routes.exclude).not.toContain(`/${l}`);
      expect(fs.existsSync(path.join(__dirname, '..', l, 'index.html'))).toBe(true);
    }
  });

  test('no exclude rule swallows the worker-rendered direction pages', () => {
    const matches = (rule, p) => new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(p);
    for (const p of ['/', '/io-eo/hundo', '/eo-io/', '/eo-io/domo', '/es-io/perro', '/io-es/', '/about-en', '/browse/a-1']) {
      expect(routes.exclude.filter((r) => matches(r, p))).toEqual([]);
    }
  });
});
