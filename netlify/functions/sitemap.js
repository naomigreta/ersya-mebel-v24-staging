// ERSYA MEBEL — sitemap for the primary furniture pages and published products.
const BUILD_DEPLOY_CONTEXT = require('../deploy-context.js');
const SEO_PAGES = require('../../lib/seo-pages.js');
const SUPABASE_URL = 'https://waartnvrptyzqfufpmcs.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xTIrqu3MrPg9w_4La7CMbA_xxk7oOYA';
const SITE_ORIGIN = 'https://ersyafurniture.netlify.app';

function xml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
function isProduction() {
  return (process.env.ERSYA_DEPLOY_CONTEXT || BUILD_DEPLOY_CONTEXT) === 'production';
}
function reply(statusCode, body, indexAllowed) {
  const indexable = isProduction() && indexAllowed !== false;
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': indexable ? 'index, follow' : 'noindex, nofollow',
      'Cache-Control': statusCode === 200 ? 'public, max-age=0, s-maxage=60' : 'no-store'
    },
    body
  };
}
async function shouldIndex() {
  try {
    const url = new URL(`${SUPABASE_URL}/rest/v1/site_settings`);
    url.searchParams.set('select', 'allow_index');
    url.searchParams.set('limit', '1');
    const response = await fetch(url, {
      headers: { apikey: SUPABASE_ANON_KEY, Accept: 'application/json' }
    });
    if (!response.ok) return true;
    const rows = await response.json();
    return !(Array.isArray(rows) && rows[0] && rows[0].allow_index === false);
  } catch (_) {
    return true;
  }
}
function staticUrls() {
  const urls = [`  <url><loc>${SITE_ORIGIN}/</loc></url>`];
  for (const page of SEO_PAGES) {
    if (page.indexable === false) continue;
    urls.push(`  <url><loc>${xml(`${SITE_ORIGIN}/${page.slug}/`)}</loc></url>`);
  }
  return urls;
}
exports.handler = async function () {
  const indexAllowed = await shouldIndex();
  if (!indexAllowed) {
    return reply(200, '<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', false);
  }

  const urls = staticUrls();
  try {
    const endpoint = new URL(`${SUPABASE_URL}/rest/v1/products`);
    endpoint.searchParams.set('select', 'slug,updated_at');
    endpoint.searchParams.set('published', 'eq.true');
    endpoint.searchParams.set('slug', 'not.is.null');
    endpoint.searchParams.set('order', 'updated_at.desc');
    endpoint.searchParams.set('limit', '1000');

    for (let offset = 0; offset < 50000 && urls.length < 50000; offset += 1000) {
      endpoint.searchParams.set('offset', String(offset));
      const response = await fetch(endpoint, {
        headers: { apikey: SUPABASE_ANON_KEY, Accept: 'application/json' }
      });
      if (!response.ok) throw new Error(`Supabase products HTTP ${response.status}`);
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length === 0) break;

      for (const product of rows) {
        const slug = String(product.slug || '').trim();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) continue;
        const loc = `${SITE_ORIGIN}/produk/${encodeURIComponent(slug)}/`;
        const lastmod = product.updated_at && !Number.isNaN(Date.parse(product.updated_at))
          ? `<lastmod>${new Date(product.updated_at).toISOString()}</lastmod>`
          : '';
        urls.push(`  <url><loc>${xml(loc)}</loc>${lastmod}</url>`);
        if (urls.length >= 50000) break;
      }
      if (rows.length < 1000) break;
    }
  } catch (error) {
    // Keep the stable homepage and furniture-category URLs even while Supabase is unavailable.
    console.error('ERSYA sitemap product URLs skipped:', error && error.message || error);
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n${urls.join('\\n')}\\n</urlset>`;
  return reply(200, body, true);
};
