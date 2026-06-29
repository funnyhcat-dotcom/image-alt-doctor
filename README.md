# image-alt-doctor

Audit HTML images for alt text, lazy loading, dimensions, responsive sources, SEO, accessibility, and performance issues.

It is a practical pre-launch checker for articles, landing pages, and ecommerce pages. Dependency-free, fast, and CI-friendly.

## Quick start

```bash
npx image-alt-doctor page.html --profile article
```

```bash
npx image-alt-doctor product.html --profile ecommerce --format markdown > IMAGE_REPORT.md
npx image-alt-doctor landing.html --fail-on-error
cat index.html | npx image-alt-doctor - --profile landing
```

## What it catches

- missing `alt`
- generic alt text like `image`, `photo`, or `screenshot`
- filename-style alt text
- overly long alt text
- decorative images without `alt=""`
- missing or invalid `width` / `height`
- below-the-fold images missing `loading="lazy"`
- hero images incorrectly lazy-loaded
- hero images missing `fetchpriority="high"`
- missing `decoding="async"`
- missing responsive `srcset`, `sizes`, or `<picture>`
- width-based `srcset` without `sizes`
- ecommerce product images with weak product context

## Profiles

- `article`
- `landing`
- `ecommerce`
- `generic`

Profiles make warnings more relevant to the page type.

## Output

Reports include a score, grade, errors, warnings, and suggested fixes. Output formats: `text`, `json`, and `markdown`.

## License

MIT
