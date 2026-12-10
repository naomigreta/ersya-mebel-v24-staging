'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pages = require('../lib/seo-pages.js');
const root = path.join(__dirname, '..', 'public');
const buildContext = process.env.ERSYA_DEPLOY_CONTEXT || require('../netlify/deploy-context.js');
const serviceSlugs = new Set(['pintu-henderson', 'pintu-lipat-besi', 'kanopi-besi', 'pagar-besi', 'teralis-besi']);
const primarySlugs = new Set(['furniture-besi-custom', 'furniture-cafe', 'kursi-cafe-besi', 'meja-cafe-besi', 'mebel-besi-jepara']);
assert.equal(pages.length, 10, 'Expected ten existing SEO landing pages; no new service pages are added');
const slugs = new Set();
const titles = new Set();
for (const page of pages) {
  assert.match(page.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(!slugs.has(page.slug), 'Duplicate SEO page slug: ' + page.slug);
  assert.ok(!titles.has(page.title), 'Duplicate SEO page title: ' + page.title);
  slugs.add(page.slug);
  titles.add(page.title);
  const file = path.join(root, page.slug, 'index.html');
  assert.ok(fs.existsSync(file), 'Missing generated page: ' + page.slug);
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /<title>[^<]+<\/title>/, page.slug + ': title missing');
  assert.match(html, /<meta name="description" content="[^"]+"/, page.slug + ': description missing');
  const expectedRobots = buildContext === 'production'
    ? (serviceSlugs.has(page.slug) ? /<meta name="robots" content="noindex,follow">/ : /<meta name="robots" content="index,follow,max-image-preview:large">/)
    : /<meta name="robots" content="noindex,nofollow">/;
  assert.match(html, expectedRobots, page.slug + ': robots directive must match page role and deployment context');
  if (serviceSlugs.has(page.slug)) assert.equal(page.indexable, false, page.slug + ' must remain accessible but noindex');
  if (primarySlugs.has(page.slug)) assert.notEqual(page.indexable, false, page.slug + ' must remain a primary indexable furniture page');
  if (buildContext === 'production') {
    assert.match(html, /G-PH87X8PJG9/, page.slug + ': GA4 measurement ID missing');
  } else {
    assert.doesNotMatch(html, /G-PH87X8PJG9/, page.slug + ': GA4 must not run on preview deploys');
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/ersyafurniture\.netlify\.app\/[a-z0-9-]+\/">/, page.slug + ': canonical missing');
  assert.match(html, /<h1>[^<]+<\/h1>/, page.slug + ': H1 missing');
  assert.match(html, /application\/ld\+json/, page.slug + ': structured data missing');
  assert.match(html, /href="https:\/\/wa\.me\/6285803133261\?text=/, page.slug + ': WhatsApp CTA missing');
  assert.ok(page.sections.length >= 2, page.slug + ': insufficient unique content sections');
  for (const related of page.related) assert.ok(slugs.has(related) || pages.some(item => item.slug === related), page.slug + ': related link target missing');
}
console.log('SEO landing-page smoke tests passed for ' + pages.length + ' pages.');
