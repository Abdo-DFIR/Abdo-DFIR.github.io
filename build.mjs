// Static site build: reads Markdown from content/, settings from site.config.json,
// writes plain HTML to dist/. Run with `npm run build`, or `npm run preview` to serve it.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import hljs from 'highlight.js';
import { marked } from 'marked';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const CONTENT = path.join(ROOT, 'content');
const DIST = path.join(ROOT, 'dist');
let cfg;

// Public address of the site, e.g. https://username.github.io/ (set in site.config.json, or with the SITE_URL environment variable).
// Needed for the sitemap, canonical links and the share image. Empty means those are skipped.
let SITE;
let HAS_OG;
let PHOTO_PATH;
let PHOTO_SRC;
let PHOTO_BASENAME;
function loadSettings() {
  cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
  const siteUrl = (process.env.SITE_URL || cfg.siteUrl || '').trim();
  SITE = siteUrl ? siteUrl.replace(/\/*$/, '/') : '';
  HAS_OG = fs.existsSync(path.join(CONTENT, 'assets', 'og-image.png'));
  PHOTO_PATH = cfg.photo ? cfg.photo.replace(/^\/+/, '') : '';
  PHOTO_SRC = PHOTO_PATH ? path.join(SRC, PHOTO_PATH) : '';
  PHOTO_BASENAME = PHOTO_PATH ? path.basename(PHOTO_PATH) : '';
}
// Allow Cloudflare Web Analytics while keeping other third-party sources blocked.
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://static.cloudflareinsights.com; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'none'; form-action 'none';";
const RESPONSE_CSP = `${CSP} frame-ancestors 'none';`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtDate = (iso) => { const [y, m] = iso.split('-'); return MONTHS[+m - 1] + ' ' + y; };
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';

/* ---------- front matter ---------- */
function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  const data = {};
  m[1].split('\n').forEach((line) => {
    if (!line.trim() || line.trim().startsWith('#')) return;
    const i = line.indexOf(':');
    if (i < 1) return;
    const key = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    const unq = (s) => s.trim().replace(/^["']|["']$/g, '');
    if (v.startsWith('[') && v.endsWith(']')) data[key] = v.slice(1, -1).split(',').map(unq).filter(Boolean);
    else if (v === 'true') data[key] = true;
    else if (v === 'false') data[key] = false;
    else data[key] = unq(v);
  });
  return { data, body: m[2] };
}

/* ---------- Markdown ---------- */
let ctx = { base: '', heads: [], used: new Set() };
const fixUrl = (h) => {
  if (/^(https?:|mailto:|#|data:)/.test(h)) return h;
  if (h.startsWith('/')) return ctx.base + h.slice(1);
  return h.startsWith('assets/') ? ctx.base + h : h;
};
function imageSizeAttributes(href) {
  if (!href.startsWith('assets/')) return '';
  const file = path.resolve(CONTENT, href);
  if (!file.startsWith(CONTENT + path.sep) || !fs.existsSync(file)) return '';
  const image = fs.readFileSync(file);
  if (image.length < 24 || !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return '';
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  return width && height ? ` width="${width}" height="${height}"` : '';
}
function registerQueryLanguage(name, commands, operators, functions) {
  hljs.registerLanguage(name, (hljsCore) => ({
    name,
    case_insensitive: true,
    keywords: {
      keyword: `${commands} ${operators}`,
      literal: 'true false null',
      built_in: functions,
    },
    contains: [
      name === 'kql' ? hljsCore.COMMENT('//', '$') : hljsCore.COMMENT('#', '$'),
      hljsCore.QUOTE_STRING_MODE,
      hljsCore.APOS_STRING_MODE,
      hljsCore.C_NUMBER_MODE,
      { scope: 'operator', match: /(?:\||!=|>=|<=|=|>|<|\+|-|\*|\/)/ },
    ],
  }));
}
registerQueryLanguage(
  'spl',
  'search stats table sort where eval fields head tail dedup rename rex extract makeresults eventstats streamstats chart timechart top rare lookup join append inputlookup outputlookup transaction bin fillnull format return mvexpand foreach addtotals collect metadata rest tstats from loadjob savedsearch datamodel pivot',
  'and or not in like as by over',
  'if case coalesce isnull isnotnull len lower upper match replace tonumber tostring round mvcount mvindex mvjoin mvfind now relative_time strftime'
);
registerQueryLanguage(
  'kql',
  'where project project-away project-keep project-rename extend summarize sort order by take limit count distinct join union let set render parse make-series mv-expand evaluate',
  'and or not in contains has startswith endswith matches between on asc desc',
  'ago now datetime todatetime tostring toint tolong todouble todynamic parse_json bin iff case coalesce strcat count dcount sum avg min max'
);
const CODE_LANGUAGE_ALIASES = {
  bat: 'dos', batch: 'dos', cmd: 'dos', console: 'bash', ps1: 'powershell', pwsh: 'powershell',
  sh: 'bash', shell: 'bash', zsh: 'bash', splunk: 'spl', kusto: 'kql',
};
marked.use({
  gfm: true,
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens);
      if (depth === 2 || depth === 3) {
        let id = slugify(html), n = 2;
        const root = id;
        while (ctx.used.has(id)) id = root + '-' + n++;
        ctx.used.add(id);
        if (depth === 2) ctx.heads.push({ id, text: html.replace(/<[^>]+>/g, '') });
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      }
      return `<h${depth}>${html}</h${depth}>\n`;
    },
    code({ text, lang }) {
      const l = (lang || '').split(/\s+/)[0];
      const requestedLanguage = l.toLowerCase();
      const language = CODE_LANGUAGE_ALIASES[requestedLanguage] || requestedLanguage;
      const highlighted = hljs.getLanguage(language)
        ? hljs.highlight(text, { language, ignoreIllegals: true }).value
        : esc(text);
      const highlightedClass = hljs.getLanguage(language) ? ' code-highlighted' : '';
      return `<div class="code${highlightedClass}"><div class="cap"><span class="code-language">${esc(l || 'text')}</span><button type="button" class="copy">Copy</button></div><pre tabindex="0"><code>${highlighted}</code></pre></div>\n`;
    },
    image({ href, title, text }) {
      const caption = title || text;
      ctx.figure = (ctx.figure || 0) + 1;
      const cap = caption ? `<figcaption>Figure ${ctx.figure}: ${esc(caption)}</figcaption>` : '';
      return `<figure><img src="${esc(fixUrl(href))}" alt="${esc(text)}" loading="lazy"${imageSizeAttributes(href)}>${cap}</figure>`;
    },
    paragraph({ tokens }) {
      const inner = this.parser.parseInline(tokens);
      return tokens.length === 1 && tokens[0].type === 'image' ? inner + '\n' : `<p>${inner}</p>\n`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const ext = /^https?:/.test(href);
      const newTab = ext || href.startsWith('/investigations/');
      return `<a href="${esc(fixUrl(href))}"${title ? ` title="${esc(title)}"` : ''}${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
    },
  },
});

function renderBlock(b) {
  if (b.type === 'callout') {
    const label = b.arg || 'Note';
    return `<div class="callout"><span class="callout-label">${esc(label)}</span>${marked.parse(b.inner)}</div>`;
  }
  if (b.type === 'timeline') {
    const items = b.inner.split('\n').filter((l) => l.trim()).map((l) => {
      const [t, title, ...rest] = l.split('|').map((s) => s.trim());
      const detail = rest.join(' | ');
      return `<li><span class="when">${esc(t)}</span><b>${marked.parseInline(title || '')}</b>${detail ? `<span>${marked.parseInline(detail)}</span>` : ''}</li>`;
    });
    return `<ol class="timeline">${items.join('')}</ol>`;
  }
  throw new Error(`Unknown block ":::${b.type}". Use callout or timeline.`);
}

function renderMarkdown(md, base) {
  const blocks = [];
  md = md.replace(/^:::(\w+)[ \t]*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (_, type, arg, inner) => {
    blocks.push({ type, arg: arg.trim(), inner });
    return `\n\n<!--BLOCK:${blocks.length - 1}-->\n\n`;
  });
  ctx = { base, heads: [], used: new Set(), figure: 0 };
  let html = marked.parse(md);
  const heads = ctx.heads;
  html = html.replace(/<!--BLOCK:(\d+)-->/g, (_, i) => renderBlock(blocks[+i]));
  html = html.replace(/<table>/g, '<div class="tablewrap" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>');
  return { html, heads };
}

/* ---------- content ---------- */
function loadCollection(dir, urlDir) {
  const d = path.join(CONTENT, dir);
  if (!fs.existsSync(d)) return [];
  const out = [];
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.md') && !x.startsWith('_'))) {
    const raw = fs.readFileSync(path.join(d, f), 'utf8').replace(/\r\n/g, '\n');
    const { data, body } = parseFrontmatter(raw);
    if (data.draft) continue;
    if (!data.title) throw new Error(`${dir}/${f}: front matter needs a title`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) throw new Error(`${dir}/${f}: date must look like 2026-10-12`);
    if (!data.summary) console.warn(`warning: ${dir}/${f} has no summary`);
    const labSourceUrl = data.labSourceUrl || '';
    if (labSourceUrl) {
      let parsedLabSourceUrl;
      try { parsedLabSourceUrl = new URL(labSourceUrl); }
      catch { throw new Error(`${dir}/${f}: labSourceUrl must be a valid HTTPS URL`); }
      if (parsedLabSourceUrl.protocol !== 'https:') throw new Error(`${dir}/${f}: labSourceUrl must be a valid HTTPS URL`);
    }
    const slug = data.slug || f.replace(/\.md$/, '');
    const words = body.split(/\s+/).filter(Boolean).length;
    const categories = (Array.isArray(data.category) ? data.category : [data.category || 'General'])
      .map((category) => String(category).trim())
      .filter(Boolean);
    out.push({
      title: data.title, date: data.date, category: categories[0] || 'General', categories, summary: data.summary || '',
      tags: data.topics || data.tags || [], tools: data.tools || [], attack: data.attack || [], labSource: data.labSource || '', labSourceUrl,
      sample: !!data.sample, source: data.source || '', body, slug, url: `${urlDir}/${slug}/`, readMin: Math.max(1, Math.round(words / 200)),
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/* ---------- shared HTML pieces ---------- */
const NAV = [
  { key: 'home', label: 'Home', href: 'index.html' },
  { key: 'cases', label: 'Investigations', href: 'investigations/index.html' },
  { key: 'notes', label: 'Notes', href: 'notes/index.html' },
  /* { key: 'skills', label: 'Skills', href: 'skills.html' },
  { key: 'certs', label: 'Certifications', href: 'certifications.html' }, */
  { key: 'about', label: 'About', href: 'about.html' },
  { key: 'contact', label: 'Contact', href: 'contact.html' },
];
const ICON_THEME = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor"/></svg>';
const ICON_MENU = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

function layout({ title, desc, base, active, body, home, file, article, noindex }) {
  const [brandA, brandB] = cfg.brand.split('@');
  const full = home ? `${brandA} | ${cfg.role}` : `${title} | ${cfg.name}`;
  const nav = NAV.map((n) => `<a href="${base}${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${n.label}</a>`).join('');
  const description = desc || cfg.description;
  const abs = SITE && file ? (file === 'index.html' ? SITE : SITE + file) : '';
  const share = abs
    ? `
<link rel="canonical" href="${abs}">
<meta property="og:type" content="${article ? 'article' : 'website'}">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:url" content="${abs}">
<meta name="twitter:card" content="${HAS_OG ? 'summary_large_image' : 'summary'}">${HAS_OG ? `
<meta property="og:image" content="${SITE}assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:image" content="${SITE}assets/og-image.png">` : ''}`
    : '';
  return `<!doctype html>
<html lang="${esc(cfg.lang || 'en')}" class="no-js">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(full)}">
<meta property="og:description" content="${esc(description)}">
<meta name="theme-color" content="#0d1117">${noindex ? '\n<meta name="robots" content="noindex">' : ''}${share}
<link rel="icon" href="${base}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${base}fonts/inter-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${base}fonts/jetbrains-mono-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<script src="${base}theme.js"></script>
<link rel="stylesheet" href="${base}style.css">
</head>
<body>${article ? '\n<div class="scroll-progress" aria-hidden="true"><span></span></div>' : ''}
<a class="skip" href="#main">Skip to content</a>
<header class="bar">
  <div class="wrap bar-in">
    <a class="logo" href="${base}index.html"><img class="logo-icon" src="${base}favicon.svg" alt="">${esc(brandA)}<span>@</span>${esc(brandB || '')}</a>
    <nav id="nav" aria-label="Main">${nav}</nav>
    <div class="tools">
      <button class="icon-btn" id="theme" type="button" aria-label="Switch light or dark theme">${ICON_THEME}</button>
      <button class="icon-btn menu-btn" id="menu" type="button" aria-label="Menu" aria-expanded="false" aria-controls="nav">${ICON_MENU}</button>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <span>© ${new Date().getFullYear()} ${esc(cfg.name)} · ${esc(cfg.role)}</span>
  </div>
</footer>
<script src="${base}site.js" defer></script>
</body>
</html>
`;
}

const sampleBadge = (e) => (cfg.showSampleNotes && e.sample ? '<span class="sample-badge">Sample</span>' : '');
const categoryLabel = (e) => e.categories.join(' / ');
const categoryData = (e) => e.categories.join('|');
const searchText = (e) => esc([e.title, e.summary, ...e.categories, ...e.tags, ...e.tools, ...e.attack, ...(e.labSource ? [e.labSource] : [])].join(' ').toLowerCase());
const labSourceLine = (e, clickable = true) => {
  if (!e.labSource) return '';
  const linked = clickable && e.labSourceUrl;
  const tag = linked ? 'a' : 'span';
  const link = linked ? ` href="${esc(e.labSourceUrl)}" target="_blank" rel="noopener noreferrer"` : '';
  return `<${tag} class="lab-source"${link}><span class="lab-source-label">Source:</span><span class="lab-source-value">${esc(e.labSource)}</span></${tag}>`;
};

function caseCard(e, base, showTopics = false) {
  const ids = e.attack.map((a) => a.split(' ')[0]);
  const badges = showTopics
    ? e.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')
    : `${e.tools.map((tool) => `<span class="tag">${esc(tool)}</span>`).join('')}${ids.map((id) => `<span class="tag att">${esc(id)}</span>`).join('')}`;
  return `<article class="case" data-category="${esc(categoryData(e))}" data-tags="${esc(e.tags.join(','))}" data-tools="${esc(e.tools.map((t) => t.toLowerCase()).join(','))}" data-text="${searchText(e)}">
  <div class="meta"><span>${esc(categoryLabel(e))}</span><span>${sampleBadge(e)}${fmtDate(e.date)}</span></div>
  <h3><a href="${base}${e.url}">${esc(e.title)}</a></h3>
  <p>${esc(e.summary)}</p>
  ${labSourceLine(e, false)}
  <div class="tags">${badges}</div>
</article>`;
}
function noteCard(e, base) {
  return `<article class="note-card" data-category="${esc(categoryData(e))}" data-tags="${esc(e.tags.join(','))}" data-tools="${esc(e.tools.map((t) => t.toLowerCase()).join(','))}" data-text="${searchText(e)}">
  <div class="note-card-top"><span class="note-category">${esc(categoryLabel(e))}</span><span class="note-date">${sampleBadge(e)}${fmtDate(e.date)}</span></div>
  <h3><a href="${base}${e.url}">${esc(e.title)}</a></h3>
  <p>${esc(e.summary)}</p>
  <div class="note-card-bottom">
    <div class="tags">${e.tags.slice(0, 3).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
    <span class="note-read-link">${e.readMin} min read <span aria-hidden="true">→</span></span>
  </div>
</article>`;
}
function entryRow(e, base) {
  return `<a class="row" href="${base}${e.url}" data-category="${esc(categoryData(e))}" data-tags="${esc(e.tags.join(','))}" data-tools="${esc(e.tools.map((t) => t.toLowerCase()).join(','))}" data-text="${searchText(e)}">
  <time datetime="${e.date}">${fmtDate(e.date)}</time>
  <span class="t"><strong>${esc(e.title)}</strong><span>${esc(e.summary)}</span></span>
  <span class="cat">${esc(categoryLabel(e))}</span>
</a>`;
}
function filterUI(entries, label, stacked = false) {
  const counts = new Map();
  entries.forEach((e) => e.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const chips = [['All', entries.length], ...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))];
  return `<div class="toolbar${stacked ? ' note-toolbar' : ''}">
  <label class="sr-only" for="q">Search ${esc(label)}</label>
  <input class="search" id="q" type="search" placeholder="Search ${esc(label)}" data-search autocomplete="off">
  <div class="filter" data-filter role="group" aria-label="Filter by tag">${chips.map(([t, n]) => `<button type="button" class="chip" data-tag="${esc(t)}" aria-pressed="${t === 'All'}">${esc(t)}<span class="n">${n}</span></button>`).join('')}</div>
  <button type="button" class="btn sm reset-filter" data-reset-filter disabled>Reset filters</button>
</div>
<p class="count" data-count aria-live="polite"></p>`;
}
function topicFilterUI(entries, collectionName = 'notes') {
  const counts = new Map();
  entries.forEach((e) => e.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const chips = [['All', entries.length], ...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))];
  return `<aside class="note-topic-group"><div class="note-topic-heading"><h2>Topics</h2><span>Filter ${esc(collectionName)}</span></div><div class="note-topic-list" data-filter role="group" aria-label="Filter by topic">${chips.map(([t, n]) => `<button type="button" class="note-topic-button chip" data-tag="${esc(t)}" aria-pressed="${t === 'All'}"><span class="note-topic-box" aria-hidden="true"></span><span>${t === 'All' ? 'All topics' : esc(t)}</span><span class="n">${n}</span></button>`).join('')}</div></aside>`;
}
function categoryCounts(entries) {
  const counts = new Map();
  entries.forEach((e) => {
    e.categories.forEach((category) => counts.set(category, (counts.get(category) || 0) + 1));
  });
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function noteSearchUI(entries, collectionName = 'notes') {
  const categories = categoryCounts(entries);
  return `<div class="notes-searchbar">
  <label class="sr-only" for="note-category-select">Search within category</label>
  <select id="note-category-select" class="note-category-select" data-category-select aria-label="Search within category"><option value="All">All categories</option>${categories.map(([category, count]) => `<option value="${esc(category)}">${esc(category)} (${count})</option>`).join('')}</select>
  <label class="sr-only" for="q">Search ${esc(collectionName)}, tools, or artifacts</label><span class="note-search-icon" aria-hidden="true">⌕</span>
  <input class="note-search-input" id="q" type="search" placeholder="Search ${esc(collectionName)}, tools, or artifacts..." data-search autocomplete="off">
</div>`;
}
function categoryUI(entries, collectionName = 'notes') {
  const categories = categoryCounts(entries);
  const iconFor = (category) => {
    if (/threat hunting/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.8"/><circle cx="10" cy="10" r="2.5" stroke="currentColor" stroke-width="1.8"/><path d="m14.8 14.8 5 5M10 1.8v2M10 16.2v2M18.2 10h-2M3.8 10h-2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    if (/malware/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 8V6.8a3 3 0 0 1 6 0V8m-8 3h10v5a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4v-5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 12H4m3 3H4m13-3h3m-3 3h3M9 8 7.5 6m7.5 2L16.5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="10.5" r=".7" fill="currentColor"/><circle cx="14" cy="10.5" r=".7" fill="currentColor"/></svg>';
    if (/windows/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 5.2 8-1.1v7.4H3V5.2Zm10-1.4 8-1.1v8.8h-8V3.8ZM3 13h8v7.4l-8-1.1V13Zm10 0h8v8.8l-8-1.1V13Z" fill="currentColor"/></svg>';
    if (/cheat/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5.5h5.5A2.5 2.5 0 0 1 12 8v11a2.5 2.5 0 0 0-2.5-2.5H4v-11Zm16 0h-5.5A2.5 2.5 0 0 0 12 8v11a2.5 2.5 0 0 1 2.5-2.5H20v-11Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M6.5 9h2m-2 3h2m7-3h2m-2 3h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    if (/linux/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.8c-3.3 0-5.2 2.9-5.2 7v4.8a5.2 5.2 0 0 0 10.4 0V9.8c0-4.1-1.9-7-5.2-7Z" stroke="currentColor" stroke-width="1.8"/><path d="M8.1 13.2c1.2-1 2.5-1.5 3.9-1.5s2.7.5 3.9 1.5v1.4a3.9 3.9 0 0 1-7.8 0v-1.4Zm1.7 7.1-1.5 1m7.2-1 1.5 1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="9" r=".8" fill="currentColor"/><circle cx="14" cy="9" r=".8" fill="currentColor"/><path d="m10.5 10.6 1.5.8 1.5-.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (/log|analysis/i.test(category)) return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5.5h11M4 9.5h9M4 13.5h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16" cy="15" r="4" stroke="currentColor" stroke-width="1.8"/><path d="m19 18 2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4.5h12a2 2 0 0 1 2 2v13H8a2 2 0 0 0-2 2v-17Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M6 7.5h11M10 11h6m-6 3h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  };
  const tile = (category, count, value) => `<button type="button" class="note-category-tile" data-category="${esc(value)}" aria-pressed="${value === 'All'}"><span class="note-category-icon">${iconFor(category)}</span><span class="note-category-name">${esc(category)} <span class="note-category-count">(${count})</span></span></button>`;
  return `<section class="note-categories" aria-label="Browse ${esc(collectionName)} categories"><h2 class="note-section-label">Categories</h2><div class="note-category-grid" data-category-filter>${tile(`All ${collectionName}`, entries.length, 'All')}${categories.map(([category, count]) => tile(category, count, category)).join('')}</div></section>`;
}
function toolFilterUI(entries) {
  const counts = new Map();
  entries.forEach((entry) => {
    [...new Set(entry.tools.map((tool) => tool.toLowerCase()))].forEach((key) => {
      const current = counts.get(key) || { label: entry.tools.find((tool) => tool.toLowerCase() === key), count: 0 };
      current.count++;
      counts.set(key, current);
    });
  });
  const tools = [...counts].sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label));
  const options = [['All', 'All tools', entries.length], ...tools.map(([key, value]) => [key, value.label, value.count])];
  return `<aside class="note-topic-group"><div class="note-topic-heading"><h2>Tools</h2><span>Used in investigations</span></div><div class="note-topic-list investigation-tool-list" data-tool-filter role="group" aria-label="Filter by tool">${options.map(([key, label, count]) => `<button type="button" class="note-topic-button tool-filter-button" data-tool="${esc(key)}" aria-pressed="${key === 'All'}"><span class="note-topic-box" aria-hidden="true"></span><span>${esc(label)}</span><span class="n">${count}</span></button>`).join('')}</div></aside>`;
}
function collectionPagehead(title, lede) {
  return `<section class="collection-hero"><div class="wrap">
  <div class="collection-hero-copy"><h1>${esc(title)}</h1>
    <p class="lede">${esc(lede)}</p>
  </div>
</div></section>`;
}
const pagehead = (title, lede) => `<section class="pagehead"><div class="wrap"><h1>${esc(title)}</h1>${lede ? `<p class="lede">${esc(lede)}</p>` : ''}</div></section>`;
const sampleNote = (entries) => (cfg.showSampleNotes && entries.some((e) => e.sample) ? '<p></p>' : '');

function skillsRows(limit) {
  return cfg.skills.slice(0, limit || cfg.skills.length).map((g) => `<div class="skill-row"><dt>${esc(g.group)}</dt><dd>${g.items.map((i) => `<span class="tag">${esc(i)}</span>`).join('')}</dd></div>`).join('');
}
function certItem(c) {
  const done = /earned|completed/i.test(c.status);
  const sub = [c.issuer, c.year].filter(Boolean).join(' · ');
  return `<div class="cert"><div><strong>${esc(c.name)}</strong><span class="sub">${esc(sub)}</span></div><span class="pill${done ? '' : ' progress'}">${esc(c.status)}</span></div>`;
}
function contactBlock() {
  const links = cfg.links.map((l) => `<div><span>${esc(l.label.toLowerCase())}</span><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.text)}</a></div>`).join('');
  return `<section class="contact" id="contact"><div class="wrap">
  <div><h2 class="sec-title">Contact</h2><p>Open to SOC & DFIR work. Write to me about a role, a project, or one of the investigations on this site.</p></div>
  <div class="links"><div><span>email</span><a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a></div>${links}</div>
</div></section>`;
}

/* ---------- pages ---------- */
const pages = []; // { file, html, url }
const add = (file, html, url = file) => pages.push({ file, html, url });

let cases = [];
let notes = [];
function homePage() {
  const base = '';
  const featured = cases.slice(0, 3);
  const activity = [
    ...cases.map((e) => ({ ...e, activityType: 'INVESTIGATION' })),
    ...notes.map((e) => ({ ...e, activityType: 'NOTE' })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const activityDate = (iso) => {
    const [year, month, day] = iso.split('-');
    return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
  };
  const activityRows = activity.map((e) => `<li class="activity-item">
    <a href="${base}${e.url}">
      <span class="activity-meta"><span class="activity-type">${e.activityType}</span><time datetime="${e.date}">${activityDate(e.date)}</time></span>
      <strong>${esc(e.title)}</strong>
      <span class="activity-summary">${esc(e.summary)}</span>
    </a>
  </li>`).join('');
  const body = `<section class="hero"><div class="wrap">
  <div class="hero-text">
    <div class="hero-identity">
      ${cfg.photo ? `<img class="hero-avatar" src="${esc(cfg.photo)}" alt="Portrait of ${esc(cfg.name)}" width="104" height="116">` : ''}
      <h1>${esc(cfg.name)}<br><span class="hero-role">${esc(cfg.role)}</span></h1>
    </div>
    <p class="lede hero-intro" aria-label="${esc(cfg.intro)}"><span data-typewriter aria-hidden="true">${esc(cfg.intro)}</span></p>
    <div class="actions"><a class="btn primary" href="investigations/index.html">View investigations</a><a class="btn" href="contact.html">Contact me</a></div>
  </div>
  <aside class="activity-terminal" aria-label="Latest site activity">
    <div class="activity-titlebar">
      <span class="terminal-lights" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="activity-label">LATEST 4</span>
      <span class="activity-filename"><span class="activity-shell-prompt" aria-hidden="true">$</span> cat activity.log</span>
    </div>
    <div class="activity-screen">
      ${activityRows ? `<ol class="activity-list">${activityRows}</ol>` : '<p class="activity-empty">No activity has been published yet.</p>'}
    </div>
  </aside>
</div></section>
${featured.length ? `<section><div class="wrap">
  <div class="head"><h2 class="sec-title">Investigations</h2><a class="more-link" href="investigations/index.html">All investigations →</a></div>
  <p class="lede">In-depth investigations, evidence analysis, timelines, and findings.</p>
  ${sampleNote(featured)}
  <div class="cases">${featured.map((e) => caseCard(e, base)).join('')}</div>
</div></section>` : ''}
${notes.length ? `<section class="home-notes"><div class="wrap">
  <div class="head"><h2 class="sec-title">Notes</h2><a class="more-link" href="notes/index.html">All notes →</a></div>
  <p class="lede">Technical documentation, forensic artifacts, cheat sheets, tools, and research notes.</p>
  ${sampleNote(notes.slice(0, 3))}
  <div class="cases">${notes.slice(0, 3).map((e) => caseCard(e, base, true)).join('')}</div>
</div></section>` : ''}
${false ? `<section><div class="wrap"><div class="cols">
  <div><div class="head"><h2 class="sec-title">Skills &amp; tools</h2><a class="more-link" href="skills.html">Details →</a></div><dl class="skills">${skillsRows(5)}</dl></div>
  <div><div class="head"><h2 class="sec-title">Certifications</h2><a class="more-link" href="certifications.html">Details →</a></div><div class="certs">${cfg.certifications.map(certItem).join('')}</div></div>
</div></div></section>` : ''} 

${contactBlock()}`;
  add('index.html', layout({ title: 'Home', base, active: 'home', body, home: true, file: 'index.html' }));
}

function indexPage({ dir, active, title, lede, entries, label, render }) {
  const base = '../';
  const isNote = dir === 'notes';
  const isInvestigation = dir === 'investigations';
  const listing = entries.length
    ? `${isNote || isInvestigation ? '' : sampleNote(entries)}
  <h2 class="sr-only">All ${esc(label)}</h2>
  ${isNote
    ? `<div class="notes-browser">${noteSearchUI(entries)}${categoryUI(entries)}<div class="notes-results-layout">${topicFilterUI(entries)}<section class="notes-results"><div class="notes-results-heading"><h2>Notes</h2><div class="results-actions"><p class="count" data-count aria-live="polite"></p><button type="button" class="btn sm reset-filter" data-reset-filter disabled>Reset filters</button></div></div><div class="note-grid" data-items>${entries.map((e) => noteCard(e, base)).join('')}</div><p class="empty" data-empty hidden>Nothing matches. Clear the search or adjust your filters.</p></section></div></div>`
    : isInvestigation
      ? `<div class="notes-browser">${noteSearchUI(entries, 'investigations')}${categoryUI(entries, 'investigations')}<div class="notes-results-layout"><div class="investigation-filters">${topicFilterUI(entries, 'investigations')}${toolFilterUI(entries)}</div><section class="notes-results"><div class="notes-results-heading"><h2>Investigations</h2><div class="results-actions"><p class="count" data-count aria-live="polite"></p><button type="button" class="btn sm reset-filter" data-reset-filter disabled>Reset filters</button></div></div><div class="cases" data-items>${entries.map((e) => caseCard(e, base)).join('')}</div><p class="empty" data-empty hidden>Nothing matches. Clear the search or adjust your filters.</p></section></div></div>`
      : `${filterUI(entries, label)}<div class="${render === 'card' ? 'cases' : 'list'}" data-items>${entries.map((e) => (render === 'card' ? caseCard(e, base) : entryRow(e, base))).join('')}</div><p class="empty" data-empty hidden>Nothing matches. Clear the search or pick another tag.</p>`}`
    : `<p class="empty">Nothing published here yet.</p>`;
  const hero = isNote
    ? collectionPagehead('Explore Defensive Security Notes', lede)
    : dir === 'investigations'
      ? collectionPagehead(title, lede)
      : pagehead(title, lede);
  const body = `${hero}
<section class="${isNote || isInvestigation ? 'notes-section' : ''}"><div class="wrap">
  ${listing}
</div></section>`;
  add(`${dir}/index.html`, layout({ title, desc: lede, base, active, body, file: `${dir}/index.html` }));
}

function articlePage(e, { dir, active, indexLabel, all }) {
  const base = '../../';
  const { html, heads } = renderMarkdown(e.body, base);
  const tocHeads = heads;
  const toc = tocHeads.length >= 2
    ? `<aside class="toc" aria-label="On this page"><p class="toc-title">On this page</p><ol>${tocHeads.map((h, i) => `<li><a href="#${h.id}"${i === 0 ? ' class="on"' : ''}>${h.text}</a></li>`).join('')}</ol></aside>`
    : '';
  const topics = dir === 'notes'
    ? e.tags.map((tag) => `<span class="tag att">${esc(tag)}</span>`).join('')
    : '';
  const tools = e.tools.map((t) => `<span class="tag">${esc(t)}</span>`).join('') + e.attack.map((a) => `<span class="tag att">${esc(a)}</span>`).join('');
  const headerTags = topics || tools ? `<div class="tags art-tags">${topics}${tools}</div>` : '';
  const more = all.filter((x) => x !== e).slice(0, 3);
  const kicker = [`<span class="cat">${esc(categoryLabel(e))}</span>`, `<time datetime="${e.date}">${fmtDate(e.date)}</time>`, `<span>${e.readMin} min read</span>`, e.source && !e.labSource ? `<span>${esc(e.source)}</span>` : '', sampleBadge(e)].filter(Boolean).join('');
  const body = `<article>
<section class="arthead"><div class="wrap">
  <a class="crumb" href="${base}${dir}/index.html">← ${esc(indexLabel)}</a>
  <div class="kicker">${kicker}</div>
  <h1>${esc(e.title)}</h1>
  <p class="summary">${esc(e.summary)}</p>
  ${labSourceLine(e)}
  ${headerTags}
</div></section>
<div class="layout${toc ? '' : ' no-toc'}"><div class="wrap">
  ${toc}
  <div class="prose">${html}</div>
</div></div>
</article>
${more.length ? `<section class="more"><div class="wrap">
  <div class="head"><h2 class="sec-title">More ${esc(indexLabel.toLowerCase())}</h2><a class="more-link" href="${base}${dir}/index.html">See all →</a></div>
  <div class="list">${more.map((x) => entryRow(x, base)).join('')}</div>
</div></section>` : ''}`;
  add(`${e.url}index.html`, layout({ title: e.title, desc: e.summary, base, active, body, file: e.url, article: true }), e.url);
}

function simplePages() {
  // Skills
  /*
  add('skills.html', layout({
    title: 'Skills', file: 'skills.html', base: '', active: 'skills', desc: 'Tools and techniques, grouped by area.',
    body: `${pagehead('Skills & tools', 'Tools and techniques I use in investigations, grouped by area.')}
<section><div class="wrap">
  <h2 class="sr-only">Skill groups</h2>
  <div class="groups">${cfg.skills.map((g) => `<div class="group"><h3>${esc(g.group)}</h3><div class="tags">${g.items.map((i) => `<span class="tag">${esc(i)}</span>`).join('')}</div></div>`).join('')}</div>
</div></section>
<section><div class="wrap">
  <div class="head"><h2 class="sec-title">Currently learning</h2></div>
  <ul class="bullets">${cfg.learning.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
</div></section>`,
  }));
  // Certifications
  add('certifications.html', layout({
    title: 'Certifications', file: 'certifications.html', base: '', active: 'certs', desc: 'Certifications and training.',
    body: `${pagehead('Certifications & training', 'Credentials I hold and the training I am doing now.')}
<section><div class="wrap"><div class="cols">
  <div><div class="head"><h2 class="sec-title">Certifications</h2></div><div class="certs">${cfg.certifications.map(certItem).join('')}</div></div>
  <div><div class="head"><h2 class="sec-title">Training and labs</h2></div><div class="certs">${cfg.training.map(certItem).join('')}</div></div>
</div></div></section>`,
  })); */
  
  // About
  const aboutRaw = fs.existsSync(path.join(CONTENT, 'about.md')) ? fs.readFileSync(path.join(CONTENT, 'about.md'), 'utf8').replace(/\r\n/g, '\n') : '';
  const about = parseFrontmatter(aboutRaw);
  const { html } = renderMarkdown(about.body, '');
  add('about.html', layout({
    title: 'About', file: 'about.html', base: '', active: 'about', desc: about.data.summary || 'About me.',
    body: `${pagehead(about.data.title || 'About', about.data.summary)}
<section class="about-editorial"><div class="wrap">
  <article class="about-article">
    <div class="prose">${html}</div>
    <p class="about-contact">Interested in working together? <a href="contact.html">Get in touch.</a></p>
  </article>
  <aside class="about-profile">
    ${cfg.photo ? `<img class="about-portrait" src="${esc(cfg.photo)}" alt="Portrait of ${esc(cfg.name)}" width="180" height="180">` : ''}
    <h2>${esc(cfg.name)}</h2>
    <p class="about-role">${esc(cfg.role)}</p>
    <blockquote class="about-quote">“Digital evidence doesn't tell the whole story until you know where to look.”</blockquote>
    ${cfg.cv ? `<div class="about-resume"><a class="btn primary" href="${esc(cfg.cv)}" download>Download CV (PDF)</a></div>` : ''}
  </aside>
</div></section>`,
  }));
  // Contact
  const rows = cfg.links.map((l) => `<a class="contact-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="contact-link-label">${esc(l.label)}</span><span class="contact-link-text">${esc(l.text)}</span><span class="contact-link-arrow" aria-hidden="true">↗</span></a>`).join('');
  add('contact.html', layout({
    title: 'Contact', file: 'contact.html', base: '', active: 'contact', desc: 'How to reach me.',
    body: `${pagehead('Get in touch', 'For professional inquiries, collaboration, or questions about my investigations, LinkedIn is the best way to reach me.')}
<section class="contact-page"><div class="wrap"><div class="contact-grid">
  <div class="contact-panel">
    <div class="contact-email">
      <span class="contact-label">EMAIL</span>
      <a class="contact-address" href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a>
      <div class="actions">
        <a class="btn primary" href="mailto:${esc(cfg.email)}">Send an email</a>
        <button class="btn" type="button" data-copy="${esc(cfg.email)}">Copy address</button>
      </div>
    </div>
    ${rows ? `<div class="contact-profiles"><h3>Professional profiles</h3><div class="contact-links">${rows}</div></div>` : ''}
    ${cfg.cv ? `<a class="btn contact-cv" href="${esc(cfg.cv)}" download>Download CV (PDF)</a>` : ''}
    ${cfg.pgp ? `<div class="contact-pgp"><h3>PGP public key</h3><pre class="pgp">${esc(cfg.pgp)}</pre></div>` : ''}
  </div>
</div></div></section>`,
  }));
  // 404
  const root = cfg.basePath || '/';
  add('404.html', layout({
    title: 'Page not found', desc: 'This page could not be found. Return to the homepage or browse DFIR investigations.', base: root, active: '', noindex: true,
    body: `<section class="error-page" aria-labelledby="error-title"><div class="wrap">
  <div class="error-card">
    <div class="error-copy">
      <p class="eyebrow">PAGE NOT FOUND <span aria-hidden="true">/</span> HTTP 404</p>
      <h1 id="error-title">We lost this trail.</h1>
      <p class="lede">That address doesn't lead to a page here. It may be outdated, or the page may have moved.</p>
      <p class="error-prompt">Pick up the investigation somewhere else:</p>
      <div class="actions">
        <a class="btn primary" href="${root}index.html">Return home</a>
        <a class="btn" href="${root}investigations/index.html">Browse investigations</a>
      </div>
    </div>
    <div class="error-signal" aria-hidden="true">
      <div class="error-signal-head"><span><i></i> ROUTE DIAGNOSTICS</span> <span>LOOKUP FAILED</span></div>
      <div class="error-number"><span>ERR_</span> <strong>404</strong></div>
      <div class="error-trace">
        <svg viewBox="0 0 320 56" preserveAspectRatio="none">
          <path d="M4 38h76l16-18h50" />
          <path d="M178 20h42l18 18h78" />
          <circle cx="4" cy="38" r="3" />
          <circle cx="316" cy="38" r="3" />
          <path class="error-trace-break" d="m151 13 8 14m5-14 8 14" />
        </svg>
        <span>REQUESTED ROUTE <b>UNRESOLVED</b></span>
      </div>
      <div class="error-log">
        <span><b>01</b> requested page</span> <span class="error-log-value">not found</span>
        <span><b>02</b> site index</span> <span class="error-log-value">online</span>
      </div>
      <div class="error-signal-foot"><span></span> END OF TRACE <span class="error-trace-time">STATUS 404</span></div>
    </div>
  </div>
</div></section>`,
  }));
}

/* ---------- build ---------- */
function build() {
  loadSettings();
  pages.length = 0;
  cases = loadCollection('investigations', 'investigations');
  notes = loadCollection('notes', 'notes');
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  homePage();
  indexPage({ dir: 'investigations', active: 'cases', title: 'Investigations', lede: 'In-depth investigations, evidence analysis, timelines, and findings.', entries: cases, label: 'investigations', render: 'card' });
  indexPage({ dir: 'notes', active: 'notes', title: 'Notes', lede: 'Technical documentation, forensic artifacts, cheat sheets, tools, and research notes.', entries: notes, label: 'Notes', render: 'card' });
  cases.forEach((e) => articlePage(e, { dir: 'investigations', active: 'cases', indexLabel: 'Investigations', all: cases }));
  notes.forEach((e) => articlePage(e, { dir: 'notes', active: 'notes', indexLabel: 'Notes', all: notes }));
  simplePages();
  for (const p of pages) {
    const out = path.join(DIST, p.file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, p.html);
  }
  // One stylesheet: the font faces first, then the site styles. Fonts and theme.js are served from this site.
  fs.writeFileSync(path.join(DIST, 'style.css'), fs.readFileSync(path.join(SRC, 'fonts.css'), 'utf8') + '\n' + fs.readFileSync(path.join(SRC, 'style.css'), 'utf8'));
  for (const f of ['site.js', 'theme.js', 'favicon.svg']) fs.copyFileSync(path.join(SRC, f), path.join(DIST, f));
  if (PHOTO_BASENAME) {
    const resolvedPhoto = fs.existsSync(PHOTO_SRC) ? PHOTO_SRC : (fs.existsSync(path.join(SRC, 'me.jpg')) ? path.join(SRC, 'me.jpg') : '');
    if (resolvedPhoto) fs.copyFileSync(resolvedPhoto, path.join(DIST, path.basename(resolvedPhoto)));
  }
  fs.cpSync(path.join(SRC, 'fonts'), path.join(DIST, 'fonts'), { recursive: true });
  // robots.txt always; sitemap.xml only when the public address is known (siteUrl or SITE_URL).
  fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n${SITE ? `\nSitemap: ${SITE}sitemap.xml\n` : ''}`);
  fs.writeFileSync(path.join(DIST, '_headers'), `/*
  Content-Security-Policy: ${RESPONSE_CSP}
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Access-Control-Allow-Origin: https://abdo-mo.pages.dev

/robots.txt
  Cache-Control: no-store
`);
  if (SITE) {
    const dates = new Map([...cases, ...notes].map((e) => [e.url, e.date]));
    const urls = pages.filter((p) => p.file !== '404.html').map((p) => `  <url><loc>${esc(p.url === 'index.html' ? SITE : SITE + p.url)}</loc>${dates.has(p.url) ? `<lastmod>${dates.get(p.url)}</lastmod>` : ''}</url>`);
    fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  }
  const assets = path.join(CONTENT, 'assets');
  if (fs.existsSync(assets)) fs.cpSync(assets, path.join(DIST, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  console.log(`Built ${pages.length} pages (${cases.length} investigations, ${notes.length} Notes) into dist/`);
}

build();

if (process.argv.includes('--serve')) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
  const liveReloadScript = "const events=new EventSource('/__events');events.addEventListener('reload',()=>location.reload());";
  const clients = new Set();
  const notifyReload = () => {
    for (const client of clients) client.write('event: reload\ndata: changed\n\n');
  };
  const portArg = process.argv.find((arg) => arg.startsWith('--port='));
  const portIndex = process.argv.indexOf('--port');
  const requestedPort = portArg ? portArg.slice('--port='.length) : (portIndex >= 0 ? process.argv[portIndex + 1] : '4173');
  const startPort = Number(requestedPort);
  if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535) {
    console.error(`Invalid preview port: ${requestedPort}`);
    process.exitCode = 1;
  } else {
    const server = http.createServer((req, res) => {
      if (req.url === '/__live-reload.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(liveReloadScript);
        return;
      }
      if (req.url === '/__events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write('\n');
        clients.add(res);
        res.on('close', () => clients.delete(res));
        return;
      }
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      let file = path.join(DIST, path.normalize(p));
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(path.join(DIST, '404.html')).pipe(res);
        return;
      }
      if (path.extname(file) === '.html') {
        const html = fs.readFileSync(file, 'utf8').replace('</body>', '<script src="/__live-reload.js"></script></body>');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return;
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    const rebuild = () => {
      try {
        build();
        notifyReload();
      } catch (error) {
        console.error(`Unable to rebuild preview: ${error.message}`);
      }
    };
    const watchTargets = [CONTENT, SRC, path.join(ROOT, 'site.config.json')];
    let rebuildTimer;
    for (const target of watchTargets) {
      const watcher = fs.watch(target, { recursive: fs.statSync(target).isDirectory() }, () => {
        clearTimeout(rebuildTimer);
        rebuildTimer = setTimeout(rebuild, 300);
      });
      watcher.on('error', (error) => console.error(`Preview watcher error for ${target}: ${error.message}`));
    }
    let port = startPort;
    const listen = () => {
      const onError = (error) => {
        if (error.code === 'EADDRINUSE' && port < Math.min(startPort + 20, 65535)) {
          port += 1;
          listen();
          return;
        }
        console.error(error.code === 'EADDRINUSE'
          ? `Preview ports ${startPort}-${port} are already in use. Try --port with another starting port.`
          : `Unable to start preview server: ${error.message}`);
        process.exitCode = 1;
      };
      server.once('error', onError);
      server.listen(port, () => {
        server.removeListener('error', onError);
        console.log(`Preview at http://localhost:${port}`);
      });
    };
    listen();
  }
}
