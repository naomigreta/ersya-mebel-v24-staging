'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const context = process.env.ERSYA_DEPLOY_CONTEXT || require('../netlify/deploy-context.js');

assert.match(html, /<title>Mebel Besi Jepara &amp; Furniture Besi Kayu \| ERSYA MEBEL<\/title>/);
assert.match(html, /meta content="ERSYA MEBEL Jepara mengerjakan mebel besi, meja besi[^"]*" name="description"/);
assert.match(html, /<h1>Mebel Besi Jepara dan Furniture Besi-Kayu untuk Cafe, Resto, dan Rumah<\/h1>/);
assert.match(html, /ERSYA MEBEL berfokus pada mebel besi Jepara dan furniture kombinasi besi-kayu/);
assert.match(html, /rel="canonical" href="https:\/\/ersyafurniture\.netlify\.app\//);
assert.equal((html.match(/<h1\b/gi) || []).length, 1, 'Homepage must keep exactly one H1');
assert.doesNotMatch(html, /href=["']\/(?:pintu-henderson|pintu-lipat-besi|kanopi-besi|pagar-besi|teralis-besi)\//, 'secondary service pages must not compete in homepage navigation');

if (context === 'production') {
  assert.match(html, /<meta name="robots" content="index,follow">/);
  assert.match(html, /<meta name="googlebot" content="index,follow,max-image-preview:large/);
} else {
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(html, /<meta name="googlebot" content="noindex,nofollow">/);
}
console.log('Homepage SEO smoke tests passed: furniture keyword focus, single H1, canonical and deployment robots.');
