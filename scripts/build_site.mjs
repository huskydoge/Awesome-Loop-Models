#!/usr/bin/env node
/**
 * Compile the site that GitHub Pages serves.
 *
 *   web/index.html + assets/*.{js,css}  →  assets/dist/  (minified, unused rules removed)
 *   assets/dist/ + papers.json          →  index.html    (styles inlined, first papers already in the page)
 *                                       →  sw.js         (offline cache for repeat visits)
 *
 * scripts/build.py runs this after every catalog build. Compiling needs `npm ci --prefix web`, but only
 * after a source file changed: assets/dist/ is committed with a hash of its sources and reused otherwise,
 * so adding papers needs nothing beyond Node itself.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = 'assets/dist';
// Files are written together at the end, so a failed build leaves the old site whole.
const pending = new Map();
// A Windows checkout may hold CRLF; hashes and patterns below expect \n.
const read = (file) => pending.get(file) ?? readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

const write = (file, text) => pending.set(file, text);

/** Write only real changes, so an unchanged build leaves file times and git alone. */
function writePending() {
  for (const [file, text] of pending) {
    const target = path.join(ROOT, file);
    if (existsSync(target) && readFileSync(target, 'utf8') === text) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

/** Replace exactly one occurrence; a source edit that breaks an assumption fails here, not in the browser. */
function replaceOnce(text, search, replacement) {
  const pattern = typeof search === 'string' ? search : new RegExp(search.source, 'g');
  const count = typeof search === 'string' ? text.split(search).length - 1 : [...text.matchAll(pattern)].length;
  if (count !== 1) throw new Error(`Expected one match, found ${count}: ${String(search).slice(0, 90)}`);
  return text.replace(search, replacement);
}

// ── Sources ─────────────────────────────────────────────────────────────────
const SOURCE_FILES = [
  'web/index.html', 'assets/reading-desk.js', 'assets/reading-desk.css', 'assets/repo-meta.js',
  'assets/daily-watch-countdown.js', 'assets/paper-graph.js', 'assets/paper-graph.css', 'scripts/build_site.mjs',
];
const page = read('web/index.html');
const inlineStyle = /<style>([\s\S]*?)<\/style>/.exec(page)[1];
const APP_START = '<script src="assets/repo-meta.js?v=2"></script>';
const APP_TAGS = page.slice(page.indexOf(APP_START), page.indexOf('</body>'));
const appScripts = [...APP_TAGS.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
if (appScripts.length !== 2) throw new Error('web/index.html should end with two inline scripts: the app and the compact shell');
const [appScript, shellScript] = appScripts;
const scriptParts = [
  read('assets/reading-desk.js'), read('assets/repo-meta.js'), read('assets/daily-watch-countdown.js'), appScript,
];

// ── Compile (only when a source changed) ────────────────────────────────────
/** Drop rules for classes and ids that no markup or script mentions; keep everything in doubt. */
function removeUnusedRules(css, usage, postcss, selectorParser) {
  const words = new Set(usage.match(/[A-Za-z][\w-]*/g));
  // Class names assembled in script: 'link-' + type and friends.
  const prefixes = [...usage.matchAll(/['" ]([a-z][\w-]*-)['"]\s*\+/g)].map((match) => match[1]);
  const isUsed = (name) => words.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
  let missing = false;
  const processor = selectorParser((selectors) => {
    selectors.each((selector) => {
      let unused = false;
      selector.each(function check(node) {
        // A name inside :not() or :is() does not decide whether the whole selector can match.
        if ((node.type === 'class' || node.type === 'id') && !isUsed(node.value)) unused = true;
      });
      if (unused) { selector.remove(); missing = true; }
    });
  });
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
    missing = false;
    const selector = processor.processSync(rule.selector);
    if (!missing) return;
    if (selector.trim()) rule.selector = selector;
    else rule.remove();
  });
  const animations = new Set();
  root.walkDecls(/^animation/, (decl) => decl.value.split(/[\s,]+/).forEach((word) => animations.add(word)));
  root.walkAtRules(/keyframes$/, (rule) => { if (!animations.has(rule.params)) rule.remove(); });
  // Removing a rule can empty its wrapper.
  let emptied = true;
  while (emptied) {
    emptied = false;
    root.walkAtRules((rule) => { if (rule.nodes && !rule.nodes.length) { rule.remove(); emptied = true; } });
  }
  root.walkComments((comment) => comment.remove());
  return root.toString();
}

async function compile() {
  const sourceHash = hash(SOURCE_FILES.map(read).join('\0'));
  const stampFile = `${DIST}/build.json`;
  if (existsSync(path.join(ROOT, stampFile)) && JSON.parse(read(stampFile)).sources === sourceHash) return;

  const require = createRequire(path.join(ROOT, 'web/package.json'));
  let tools;
  try {
    tools = { esbuild: require('esbuild'), postcss: require('postcss'), selectorParser: require('postcss-selector-parser') };
  } catch {
    throw new Error('The site sources changed since assets/dist/ was compiled. Run `npm ci --prefix web`, then build again.');
  }
  const { esbuild, postcss, selectorParser } = tools;
  // Matches the features the sources already rely on (dialog, :modal, container queries).
  const target = ['chrome111', 'safari16.4', 'firefox121'];
  const minify = (code, loader) => esbuild.transformSync(code, { loader, minify: true, target, legalComments: 'none' }).code;

  const graphScript = read('assets/paper-graph.js');
  const usage = [page.replace(/<style>[\s\S]*?<\/style>/, ''), ...scriptParts, graphScript].join('\n');
  const site = removeUnusedRules(`${inlineStyle}\n${read('assets/reading-desk.css')}`, usage, postcss, selectorParser);
  write(`${DIST}/site.css`, minify(site, 'css'));
  write(`${DIST}/graph.css`, minify(read('assets/paper-graph.css'), 'css'));
  // No bundling: the scripts share one global scope, as they do in the source page.
  write(`${DIST}/app.js`, minify([...scriptParts, shellScript].join('\n;\n'), 'js'));
  write(`${DIST}/graph.js`, minify(graphScript, 'js'));
  write(stampFile, `${JSON.stringify({ sources: sourceHash, files: SOURCE_FILES })}\n`);
  console.log('✓ assets/dist — compiled');
}

// ── First rows ──────────────────────────────────────────────────────────────
/** Run the site's own renderers outside a browser and return the opening view as HTML. */
function renderOpeningView(manifest) {
  const nothing = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === 'then' || key === Symbol.iterator ? undefined : nothing),
    set: () => true,
    apply: () => nothing,
    construct: () => nothing,
  });
  const captured = { innerHTML: '', dataset: {}, scrollTop: 0 };
  const documentStub = new Proxy({}, {
    get: (_, key) => (key === 'getElementById' ? (id) => (id === 'paper-detail-content' ? captured : nothing) : nothing),
    set: () => true,
  });
  const location = { hash: '', search: '', pathname: '/', hostname: '', href: 'https://example.test/' };
  const windowStub = {
    document: documentStub, location, localStorage: { getItem: () => null, setItem() {} }, history: nothing,
    matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {}, innerWidth: 1440, innerHeight: 900,
    setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, clearInterval() {}, fetch: () => new Promise(() => {}),
    URL, URLSearchParams, console, performance,
  };
  windowStub.window = windowStub;
  const context = vm.createContext(windowStub);
  vm.runInContext(scriptParts.join('\n;\n'), context, { filename: 'site-sources.js' });
  context.CATALOG = {
    ...manifest,
    papers: manifest.paper_chunks.flatMap((chunk) => JSON.parse(read(chunk.path)).papers),
  };
  const view = vm.runInContext(`(function() {
    setCatalogData(CATALOG);
    const papers = sortPapers(ALL_PAPERS, 'date');
    const list = renderSurveyListHtml(papers, '', FIRST_LIST_ROWS, function() {});
    const firstId = /data-id="([^"]+)"/.exec(list)[1];
    renderReadingDeskDetail(ALL_PAPERS.find(function(paper) { return escapeHtml(paper.id) === firstId; }));
    return { list: list, shell: LIST_SHELL_HTML, firstId: firstId, key: CATALOG_KEY, total: papers.length };
  })()`, context);
  return { ...view, detail: captured.innerHTML };
}

// ── Pages ───────────────────────────────────────────────────────────────────
function buildPage() {
  const manifest = JSON.parse(read('papers.json'));
  const view = renderOpeningView(manifest);
  const versioned = (file) => `${file}?v=${hash(read(file))}`;
  const app = versioned(`${DIST}/app.js`);
  const graphJs = versioned(`${DIST}/graph.js`);
  const graphCss = versioned(`${DIST}/graph.css`);

  let html = page;
  html = replaceOnce(html, '  <base href="../" />\n  <meta name="robots" content="noindex" />\n', '');
  html = replaceOnce(html, /  <!-- This page is the source\.[\s\S]*?-->\n  <script src="assets\/reading-desk\.js\?v=\d+"><\/script>\n/, '');
  html = replaceOnce(html, /<style>[\s\S]*?<\/style>\n(?:\s*<link rel="stylesheet"[^>]*>\n)+/, () => `<style>${read(`${DIST}/site.css`).trim()}</style>\n`);
  html = replaceOnce(html, APP_TAGS, () => `<script>window.SITE_ASSETS=${JSON.stringify({ graphJs, graphCss })}</script>\n<script src="${app}" defer></script>\n`);
  html = replaceOnce(html, 'var knownChunks = [];', () => `var knownChunks = ${JSON.stringify(manifest.paper_chunks.map((chunk) => `${chunk.path}?v=${chunk.version}`))};`);

  const firstRow = `<article class="paper-card paper-row" data-id="${view.firstId}">`;
  const list = replaceOnce(view.list, firstRow, () => firstRow.replace('paper-row"', 'paper-row is-selected"'))
    // Rows in the first screenful should not wait for the lazy-loading check.
    .replace(/loading="lazy" /g, (match, offset, text) => (text.slice(0, offset).split('<img ').length <= 7 ? '' : match));
  const shell = replaceOnce(view.shell, '<div class="survey-list" id="papers-grid"></div>',
    () => `<div class="survey-list" id="papers-grid" data-catalog="${view.key}">${list}</div>`);
  html = replaceOnce(html, /<div id="sections-container" aria-busy="true">[\s\S]*?<\/p><\/div>/, () => `<div id="sections-container">${shell}</div>`);
  html = replaceOnce(html, /<div id="paper-detail-content">[\s\S]*?<\/p><\/div><\/div>/, () => `<div id="paper-detail-content" data-paper="${view.firstId}" data-catalog="${view.key}">${view.detail}</div>`);
  html = replaceOnce(html, 'id="search-count" aria-live="polite"></span>', () => `id="search-count" aria-live="polite">${view.total} results</span>`);
  // Comments and indentation outside scripts and preformatted text carry nothing for readers.
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\n\s+(?=<)/g, '\n').replace(/\n{2,}/g, '\n');
  write('index.html', html);

  const shellFiles = ['./', app, graphJs, graphCss, 'assets/favicon.png'];
  const worker = read('scripts/sw.template.js');
  write('sw.js', worker
    .replace('__VERSION__', () => hash(worker + shellFiles.join()))
    .replace('__SHELL__', () => JSON.stringify(shellFiles)));
  console.log(`✓ index.html   — ${view.total} papers, first rows included; ${Math.round(html.length / 1024)} KB`);
}

await compile();
buildPage();
writePending();
