import fs from 'node:fs';

const KNOWN_PROFILES = new Set(['generic', 'article', 'landing', 'ecommerce']);
const DECORATIVE_HINTS = /decorative|divider|spacer|bg-|background|icon-chevron|arrow|caret|separator/i;
const GENERIC_ALT = /^(image|photo|picture|logo|graphic|screenshot|img|banner|thumbnail|产品图片|图片)$/i;

export function parseAttrs(raw = '') {
  const attrs = {};
  const re = /([:@A-Za-z_][:@A-Za-z0-9_.-]*)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>`]+))?/g;
  let m;
  while ((m = re.exec(raw))) {
    const name = m[1].toLowerCase();
    let value = m[2];
    attrs[name] = value === undefined ? true : value.replace(/^['"]|['"]$/g, '');
  }
  return attrs;
}

export function extractImages(html) {
  const text = String(html ?? '');
  const images = [];
  const re = /<picture\b[\s\S]*?<\/picture>|<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(text))) {
    const chunk = m[0];
    if (/^<picture/i.test(chunk)) {
      const sources = [...chunk.matchAll(/<source\b([^>]*)>/gi)].map(x => parseAttrs(x[1]));
      const img = chunk.match(/<img\b([^>]*)>/i);
      if (img) images.push({ index: images.length + 1, attrs: parseAttrs(img[1]), raw: img[0], inPicture: true, sources });
    } else {
      const attrs = chunk.match(/<img\b([^>]*)>/i)?.[1] || '';
      images.push({ index: images.length + 1, attrs: parseAttrs(attrs), raw: chunk, inPicture: false, sources: [] });
    }
  }
  return images;
}

function issue(severity, code, message, fix, image) { return { severity, code, message, fix, image: image?.index, src: image?.attrs?.src || image?.attrs?.['data-src'] || '' }; }
function isDecorative(img) {
  const a = img.attrs;
  return a.alt === '' || a.role === 'presentation' || a.role === 'none' || a['aria-hidden'] === 'true' || DECORATIVE_HINTS.test(`${a.class || ''} ${a.src || ''}`);
}
function isLikelyAboveFold(img, i) { return i < 1 || /hero|logo|avatar|cover|banner/i.test(`${img.attrs.class || ''} ${img.attrs.id || ''} ${img.attrs.src || ''}`); }
function filename(src = '') { try { return decodeURIComponent(String(src).split('/').pop().split('?')[0]); } catch { return String(src).split('/').pop().split('?')[0]; } }
function hasResponsive(img) { return Boolean(img.attrs.srcset || img.attrs.sizes || img.inPicture || img.sources.length); }
function num(v) { if (v === undefined || v === true) return null; const n = Number(String(v).replace(/px$/, '')); return Number.isFinite(n) ? n : NaN; }
function estimateAltFromFilename(src = '') {
  const base = filename(src).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b(img|image|photo|pic|final|copy|web)\b/gi, '').replace(/\s+/g, ' ').trim();
  return base ? base.slice(0, 80) : '';
}

export function auditImages(html, options = {}) {
  const profile = KNOWN_PROFILES.has(options.profile) ? options.profile : 'generic';
  const images = extractImages(html);
  const issues = [];
  if (!images.length) issues.push({ severity: 'warn', code: 'no-images', message: 'No <img> tags found.', fix: 'Point the CLI at HTML that contains images.' });
  images.forEach((img, i) => {
    const a = img.attrs;
    const src = a.src || a['data-src'] || '';
    const decorative = isDecorative(img);
    if (!src) issues.push(issue('error', 'missing-src', 'Image has no src or data-src.', 'Add a valid src, or remove the image.', img));
    if (a.alt === undefined && !decorative) issues.push(issue('error', 'missing-alt', 'Image is missing alt text.', `Add concise alt text${estimateAltFromFilename(src) ? `, maybe: "${estimateAltFromFilename(src)}"` : '.'}`, img));
    if (a.alt !== undefined) {
      const alt = String(a.alt).trim();
      if (alt && GENERIC_ALT.test(alt)) issues.push(issue('warn', 'generic-alt', `Alt text "${alt}" is too generic.`, 'Describe the image purpose or content in context.', img));
      if (alt.length > 140) issues.push(issue('warn', 'alt-too-long', 'Alt text is longer than 140 characters.', 'Keep alt text concise; move long descriptions into body copy.', img));
      if (src && alt && filename(src).toLowerCase().includes(alt.toLowerCase().replace(/\s+/g, '-'))) issues.push(issue('warn', 'filename-alt', 'Alt text appears copied from the filename.', 'Write human-readable alt text instead of filename text.', img));
    }
    if (decorative && a.alt !== '') issues.push(issue('warn', 'decorative-not-empty-alt', 'Decorative image should use empty alt="".', 'Use alt="" and optionally aria-hidden="true".', img));
    const w = num(a.width), h = num(a.height);
    if (w === null || h === null) issues.push(issue('warn', 'missing-dimensions', 'Image is missing width or height.', 'Add width and height to reduce layout shift.', img));
    if (Number.isNaN(w) || Number.isNaN(h)) issues.push(issue('error', 'invalid-dimensions', 'Image width/height must be numeric.', 'Use numeric width and height attributes.', img));
    if (a.loading === undefined && !isLikelyAboveFold(img, i)) issues.push(issue('warn', 'missing-lazy-loading', 'Below-the-fold image is missing loading="lazy".', 'Add loading="lazy" for non-critical images.', img));
    if (a.loading === 'lazy' && isLikelyAboveFold(img, i)) issues.push(issue('warn', 'hero-lazy-loading', 'Likely above-the-fold image uses loading="lazy".', 'Avoid lazy loading hero/logo/first images.', img));
    if (isLikelyAboveFold(img, i) && a.fetchpriority !== 'high' && /hero|cover|banner/i.test(`${a.class || ''} ${a.id || ''} ${src}`)) issues.push(issue('warn', 'hero-no-fetchpriority', 'Likely hero image is missing fetchpriority="high".', 'Add fetchpriority="high" to important LCP images.', img));
    if (!hasResponsive(img) && profile !== 'generic') issues.push(issue('warn', 'not-responsive', 'Image has no srcset, sizes, or picture sources.', 'Use srcset/sizes or <picture> for responsive images.', img));
    if (/\.(png|jpe?g)$/i.test(src) && !hasResponsive(img) && profile !== 'generic') issues.push(issue('warn', 'legacy-format-only', 'Image appears to rely on one PNG/JPEG source.', 'Consider WebP/AVIF alternatives with <picture> or srcset.', img));
    if (a.decoding === undefined) issues.push(issue('warn', 'missing-decoding', 'Image is missing decoding hint.', 'Add decoding="async" for most non-critical images.', img));
    if (a.srcset && !a.sizes && /\s\d+w(?:,|$)/.test(a.srcset)) issues.push(issue('warn', 'srcset-widths-without-sizes', 'Width-based srcset is missing sizes.', 'Add sizes so browsers pick the right candidate.', img));
    if (profile === 'ecommerce' && !decorative && (!a.alt || !/(product|model|wearing|view|front|back|side|detail|color|size|产品|商品)/i.test(a.alt))) issues.push(issue('warn', 'ecommerce-weak-product-alt', 'Product image alt text may not describe product context.', 'Mention product name, variant, view, or key detail.', img));
    if (profile === 'article' && isLikelyAboveFold(img, i) && !a.alt) issues.push(issue('error', 'article-lead-image-no-alt', 'Article lead images need meaningful alt text unless decorative.', 'Describe the lead image for screen readers and SEO.', img));
  });
  const summary = { images: images.length, issues: issues.length, errors: issues.filter(i => i.severity === 'error').length, warnings: issues.filter(i => i.severity === 'warn').length };
  const score = Math.max(0, Math.min(100, 100 - summary.errors * 18 - summary.warnings * 5));
  return { ok: summary.errors === 0, profile, score, grade: grade(score), summary, issues, images: images.map(img => ({ index: img.index, src: img.attrs.src || img.attrs['data-src'] || '', alt: img.attrs.alt, responsive: hasResponsive(img), inPicture: img.inPicture })) };
}
function grade(score) { return score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F'; }

export function formatReport(report, format = 'text') {
  if (format === 'json') return JSON.stringify(report, null, 2) + '\n';
  if (format === 'markdown') {
    const lines = ['# Image Alt Doctor Report', '', `Profile: ${report.profile} · Grade: ${report.grade} · Score: ${report.score}/100 · Images: ${report.summary.images}`, '', `Errors: ${report.summary.errors} · Warnings: ${report.summary.warnings}`, ''];
    if (!report.issues.length) lines.push('✅ Images look accessible, responsive, and performance-friendly for this profile.');
    else lines.push('| Severity | Code | Image | Src | Fix |', '|---|---|---:|---|---|', ...report.issues.map(i => `| ${i.severity} | \`${i.code}\` | ${i.image || ''} | ${escapeMd(i.src || '')} | ${escapeMd(i.fix || i.message)} |`));
    return lines.join('\n') + '\n';
  }
  const lines = [`Image Alt Doctor: ${report.ok ? 'ok' : 'errors found'}`, `Profile: ${report.profile}`, `Grade: ${report.grade}`, `Score: ${report.score}/100`, `Images: ${report.summary.images}`, `Errors: ${report.summary.errors}`, `Warnings: ${report.summary.warnings}`];
  if (report.issues.length) lines.push('', ...report.issues.map(i => `- [${i.severity}] ${i.code}${i.src ? ` (${i.src})` : ''}: ${i.message} Fix: ${i.fix}`));
  return lines.join('\n') + '\n';
}
function escapeMd(s) { return String(s).replace(/\|/g, '\\|'); }
export function readText(file) { return file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8'); }
