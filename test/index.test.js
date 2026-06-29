import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAttrs, extractImages, auditImages, formatReport } from '../src/index.js';

test('parses image attributes', () => {
  assert.deepEqual(parseAttrs('src="a.jpg" alt="A" loading=lazy'), { src: 'a.jpg', alt: 'A', loading: 'lazy' });
});

test('extracts regular and picture images', () => {
  const imgs = extractImages('<picture><source srcset="a.webp"><img src="a.jpg" alt="A"></picture><img src="b.jpg" alt="B">');
  assert.equal(imgs.length, 2);
  assert.equal(imgs[0].inPicture, true);
});

test('accepts a solid article image set', () => {
  const html = '<img class="hero" src="hero.avif" alt="Team reviewing launch dashboard" width="1200" height="630" fetchpriority="high" decoding="async" srcset="hero-600.avif 600w, hero-1200.avif 1200w" sizes="100vw"><img src="chart.svg" alt="Revenue chart rising from January to March" width="640" height="360" loading="lazy" decoding="async">';
  const r = auditImages(html, { profile: 'article' });
  assert.equal(r.summary.errors, 0);
});

test('detects missing alt and bad dimensions', () => {
  const r = auditImages('<img src="product.jpg" width="wide"><img>', { profile: 'ecommerce' });
  assert.ok(r.summary.errors >= 3);
});

test('detects generic alt and missing performance hints', () => {
  const r = auditImages('<img src="photo.jpg" alt="image" width="100" height="100">', { profile: 'landing' });
  assert.ok(r.summary.warnings >= 2);
});

test('formats reports', () => {
  const r = auditImages('<img src="x.svg" alt="Decorative flourish" width="1" height="1" loading="lazy" decoding="async">');
  assert.match(formatReport(r, 'text'), /Image Alt/);
  assert.match(formatReport(r, 'markdown'), /Report/);
  assert.doesNotThrow(() => JSON.parse(formatReport(r, 'json')));
});
