'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const config = fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8');

// Netlify normalizes paths before matching redirects. Adding/removing a trailing
// slash via a redirect can therefore make the source and destination identical.
assert.doesNotMatch(
  config,
  /from\s*=\s*"\/produk\/:slug"\s*\n\s*to\s*=\s*"\/produk\/:slug\/"\s*\n\s*status\s*=\s*301/i,
  'Product route must not contain a trailing-slash self-redirect'
);

// Keep the two server-side rewrites required for organic discovery and product HTML.
assert.match(config, /from\s*=\s*"\/produk\/:slug\/"[\s\S]*?to\s*=\s*"\/.netlify\/functions\/product-page\?slug=:slug"[\s\S]*?status\s*=\s*200/i,
  'Product detail URLs must continue to rewrite to the SEO product-page function');
assert.match(config, /from\s*=\s*"\/sitemap\.xml"[\s\S]*?to\s*=\s*"\/.netlify\/functions\/sitemap"[\s\S]*?status\s*=\s*200/i,
  'Sitemap must continue to rewrite to the dynamic sitemap function');
assert.match(config, /publish\s*=\s*"public"/, 'Publish directory must remain public');
assert.match(config, /directory\s*=\s*"netlify\/functions"/, 'Netlify Functions directory must remain unchanged');

console.log('SEO routing regression smoke tests passed.');
