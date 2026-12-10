'use strict';

const fs = require('node:fs');
const path = require('node:path');
const pages = require('../lib/seo-pages.js');
const SITE = 'https://ersyafurniture.netlify.app';
const PHONE = '6285803133261';
const buildContext = require('../netlify/deploy-context.js');
const production = (process.env.ERSYA_DEPLOY_CONTEXT || buildContext) === 'production';
function robotsForPage(page) {
  if (!production) return 'noindex,nofollow';
  return page.indexable === false ? 'noindex,follow' : 'index,follow,max-image-preview:large';
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}
function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

const bySlug = new Map(pages.map(function (page) { return [page.slug, page]; }));
for (const page of pages) {
  const canonical = SITE + '/' + page.slug + '/';
  const robots = robotsForPage(page);
  const sections = page.sections.map(function (section) {
    return '<section><h2>' + esc(section.h) + '</h2>' + section.p.map(function (paragraph) {
      return '<p>' + esc(paragraph) + '</p>';
    }).join('') + '</section>';
  }).join('');
  const faqHtml = page.faqs.map(function (faq) {
    return '<details><summary>' + esc(faq[0]) + '</summary><p>' + esc(faq[1]) + '</p></details>';
  }).join('');
  const relatedHtml = page.related.map(function (slug) {
    const related = bySlug.get(slug);
    if (!related) throw new Error('Unknown related SEO page: ' + slug);
    return '<li><a href="/' + related.slug + '/">' + esc(related.h1) + '</a></li>';
  }).join('');
  const waText = 'Halo ERSYA MEBEL, saya ingin konsultasi tentang ' + page.h1 + '.';
  const waUrl = 'https://wa.me/' + PHONE + '?text=' + encodeURIComponent(waText);
  const pageSchema = {
    '@context':'https://schema.org',
    '@type':'WebPage',
    'name':page.title,
    'description':page.description,
    'url':canonical,
    'inLanguage':'id-ID',
    'publisher':{'@type':'Organization','name':'ERSYA MEBEL'}
  };
  const breadcrumbSchema = {
    '@context':'https://schema.org',
    '@type':'BreadcrumbList',
    'itemListElement':[
      {'@type':'ListItem','position':1,'name':'Beranda','item':SITE + '/'},
      {'@type':'ListItem','position':2,'name':page.h1,'item':canonical}
    ]
  };
  const faqSchema = {
    '@context':'https://schema.org',
    '@type':'FAQPage',
    'mainEntity':page.faqs.map(function (faq) {
      return {'@type':'Question','name':faq[0],'acceptedAnswer':{'@type':'Answer','text':faq[1]}};
    })
  };
  const html = [
    '<!doctype html><html lang="id"><head>',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>' + esc(page.title) + '</title>',
    '<meta name="description" content="' + esc(page.description) + '">',
    '<meta name="robots" content="' + robots + '"><meta name="googlebot" content="' + robots + '">',
    '<link rel="canonical" href="' + canonical + '">',
    '<meta name="author" content="ERSYA MEBEL"><meta name="theme-color" content="#214a36">',
    production ? '<script async src="https://www.googletagmanager.com/gtag/js?id=G-PH87X8PJG9"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments);}gtag(\'js\',new Date());gtag(\'config\',\'G-PH87X8PJG9\');</script>' : '',
    '<meta property="og:type" content="website"><meta property="og:site_name" content="ERSYA MEBEL">',
    '<meta property="og:locale" content="id_ID"><meta property="og:title" content="' + esc(page.title) + '">',
    '<meta property="og:description" content="' + esc(page.description) + '"><meta property="og:url" content="' + canonical + '">',
    '<meta name="twitter:card" content="summary"><meta name="twitter:title" content="' + esc(page.title) + '">',
    '<meta name="twitter:description" content="' + esc(page.description) + '">',
    '<script type="application/ld+json">' + safeJson(pageSchema) + '</script>',
    '<script type="application/ld+json">' + safeJson(breadcrumbSchema) + '</script>',
    '<script type="application/ld+json">' + safeJson(faqSchema) + '</script>',
    '<style>',
    ':root{color-scheme:light;--ink:#20271f;--muted:#687168;--cream:#f7f2e8;--green:#214a36;--line:#e7e0d3}',
    '*{box-sizing:border-box}body{margin:0;color:var(--ink);font:16px/1.7 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}',
    'a{color:var(--green)}.wrap{width:min(920px,calc(100% - 32px));margin:auto}',
    'header{border-bottom:1px solid var(--line);background:#fff}.nav{min-height:70px;display:flex;justify-content:space-between;align-items:center;gap:18px}',
    '.brand{font-weight:900;color:var(--green);text-decoration:none}.navlinks{display:flex;gap:16px;flex-wrap:wrap;font-size:14px}.navlinks a{text-decoration:none;font-weight:700}',
    '.crumbs{font-size:13px;color:var(--muted);padding:22px 0 8px}main{padding:12px 0 56px}h1{font-size:clamp(34px,6vw,52px);line-height:1.12;margin:12px 0 20px}',
    'h2{font-size:clamp(23px,4vw,30px);line-height:1.2;margin:32px 0 10px}p{margin:0 0 14px;color:#4d584e}.intro{font-size:19px;color:#3e4c40}',
    '.panel{background:var(--cream);padding:22px;border-radius:18px;margin:24px 0}.panel h2{margin-top:0}',
    '.actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:22px}.btn{display:inline-flex;background:var(--green);color:#fff;text-decoration:none;padding:13px 18px;border-radius:12px;font-weight:800}',
    '.related,.faq{border-top:1px solid var(--line);padding-top:22px;margin-top:32px}.related li{margin:8px 0}.faq details{border:1px solid var(--line);border-radius:12px;padding:14px;margin:10px 0}.faq summary{font-weight:800;cursor:pointer}',
    'footer{background:#142019;color:#dfe5df;padding:24px 0;font-size:13px}footer a{color:#fff}',
    '@media(max-width:620px){.nav{align-items:flex-start;flex-direction:column;padding:14px 0}.navlinks{gap:11px}.intro{font-size:17px}}',
    '</style></head><body>',
    '<header><div class="wrap nav"><a class="brand" href="/">ERSYA MEBEL · JEPARA</a><nav class="navlinks"><a href="/furniture-cafe/">Furniture Cafe</a><a href="/furniture-besi-custom/">Furniture Besi</a><a href="/pintu-henderson/">Pintu Henderson</a><a href="/#produk">Katalog</a></nav></div></header>',
    '<main class="wrap"><nav class="crumbs"><a href="/">Beranda</a> / ' + esc(page.h1) + '</nav>',
    '<article><h1>' + esc(page.h1) + '</h1><p class="intro">' + esc(page.intro) + '</p>',
    sections,
    '<section class="panel"><h2>Konsultasi dengan ERSYA MEBEL</h2>',
    '<p>Sertakan jenis pekerjaan, ukuran perkiraan, foto lokasi atau referensi, jumlah kebutuhan, dan alamat proyek. Detail harga, material, pengerjaan, serta layanan di lokasi akan dikonfirmasi langsung.</p>',
    '<div class="actions"><a class="btn" href="' + waUrl + '" target="_blank" rel="noopener noreferrer">Konsultasi via WhatsApp</a><a href="/#produk">Lihat katalog produk</a></div></section>',
    '<section class="related"><h2>Halaman terkait</h2><ul>' + relatedHtml + '</ul></section>',
    '<section class="faq"><h2>Pertanyaan umum</h2>' + faqHtml + '</section>',
    '</article></main><footer><div class="wrap">© ' + new Date().getFullYear() + ' ERSYA MEBEL · Jepara, Indonesia · <a href="/">Kembali ke halaman utama</a></div></footer>',
    '</body></html>'
  ].join('');
  const output = path.join(__dirname, '..', 'public', page.slug, 'index.html');
  fs.mkdirSync(path.dirname(output), {recursive:true});
  fs.writeFileSync(output, html, 'utf8');
}
console.log('Generated ' + pages.length + ' SEO service/category landing pages (' + (production ? 'production-indexable' : 'preview-noindex') + ').');
