'use strict';

const crypto = require('node:crypto');
const SUPABASE_URL = String(process.env.ERSYA_SUPABASE_URL || 'https://waartnvrptyzqfufpmcs.supabase.co').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.ERSYA_SUPABASE_ANON_KEY || 'sb_publishable_xTIrqu3MrPg9w_4La7CMbA_xxk7oOYA';
const GA4_PROPERTY_ID = String(process.env.ERSYA_GA4_PROPERTY_ID || '').trim();
const GSC_SITE_URL = String(process.env.ERSYA_GSC_SITE_URL || 'https://ersyafurniture.netlify.app/').trim();
const SERVICE_ACCOUNT_JSON = process.env.ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON || '';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters.readonly'
].join(' ');

function reply(statusCode, payload) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    },
    body: JSON.stringify(payload)
  };
}
function plain(value, max = 240) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
async function requireAdmin(token) {
  const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!auth.ok) throw Object.assign(new Error('Sesi login tidak valid. Silakan masuk kembali.'), { statusCode: 401 });
  const user = await auth.json();
  if (!user || !user.id) throw Object.assign(new Error('Akun login tidak ditemukan.'), { statusCode: 401 });
  const url = new URL(`${SUPABASE_URL}/rest/v1/profiles`);
  url.searchParams.set('id', `eq.${user.id}`);
  url.searchParams.set('select', 'role');
  url.searchParams.set('limit', '1');
  const profile = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!profile.ok) throw Object.assign(new Error('Hak akses Admin tidak dapat diverifikasi.'), { statusCode: 403 });
  const rows = await profile.json();
  if (!Array.isArray(rows) || String(rows[0]?.role || '').toLowerCase() !== 'admin') {
    throw Object.assign(new Error('Laporan statistik hanya tersedia untuk Admin.'), { statusCode: 403 });
  }
}
function base64url(value) {
  return Buffer.from(value).toString('base64url');
}
function createServiceAssertion(serviceAccount) {
  if (!serviceAccount || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('Kredensial Google service account tidak lengkap.');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: SCOPES,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + '.' + claims;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(unsigned), serviceAccount.private_key);
  return unsigned + '.' + signature.toString('base64url');
}
async function getGoogleAccessToken(serviceAccount) {
  const assertion = createServiceAssertion(serviceAccount);
  const form = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion
  });
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    signal: AbortSignal.timeout(9000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    throw new Error('Google menolak kredensial service account. Periksa JSON kunci dan izin akun layanan.');
  }
  return payload.access_token;
}
async function googlePost(url, accessToken, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = plain(payload?.error?.message || `Google API HTTP ${response.status}`);
    throw new Error(message || 'Google API tidak dapat membaca laporan.');
  }
  return payload;
}
function metric(row, index) {
  return Number(row?.metricValues?.[index]?.value || 0);
}
function dimension(row, index) {
  return plain(row?.dimensionValues?.[index]?.value || '(tidak diketahui)', 180);
}
function isoDaysAgo(days, offset = 0) {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - days - offset);
  return date.toISOString().slice(0, 10);
}
async function getAnalyticsReports(accessToken, days) {
  if (!/^\d{4,12}$/.test(GA4_PROPERTY_ID)) throw new Error('ID Properti GA4 belum diatur di Netlify.');
  const property = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:batchRunReports`;
  const range = [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }];
  const response = await googlePost(property, accessToken, {
    requests: [
      { dateRanges: range, metrics: [{ name: 'totalUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }] },
      { dateRanges: range, dimensions: [{ name: 'date' }], metrics: [{ name: 'totalUsers' }, { name: 'sessions' }], orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 100 },
      { dateRanges: range, dimensions: [{ name: 'deviceCategory' }], metrics: [{ name: 'sessions' }, { name: 'totalUsers' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 10 },
      { dateRanges: range, dimensions: [{ name: 'city' }], metrics: [{ name: 'sessions' }, { name: 'totalUsers' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 8 },
      { dateRanges: range, dimensions: [{ name: 'pagePathPlusQueryString' }], metrics: [{ name: 'screenPageViews' }, { name: 'totalUsers' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 8 }
    ]
  });
  const reports = response.reports || [];
  const summary = reports[0]?.rows?.[0];
  const daily = (reports[1]?.rows || []).map(row => {
    const rawDate = dimension(row, 0);
    const date = /^\d{8}$/.test(rawDate) ? rawDate.slice(0, 4) + '-' + rawDate.slice(4, 6) + '-' + rawDate.slice(6, 8) : rawDate;
    return { date, users: metric(row, 0), sessions: metric(row, 1) };
  });
  const devices = (reports[2]?.rows || []).map(row => ({ device: dimension(row, 0), sessions: metric(row, 0), users: metric(row, 1) }));
  const cities = (reports[3]?.rows || []).map(row => ({ city: dimension(row, 0), sessions: metric(row, 0), users: metric(row, 1) }));
  const pages = (reports[4]?.rows || []).map(row => ({ path: dimension(row, 0), views: metric(row, 0), users: metric(row, 1) }));
  return {
    summary: { users: metric(summary, 0), sessions: metric(summary, 1), views: metric(summary, 2) },
    daily, devices, cities, pages
  };
}
async function getSearchConsoleQueries(accessToken, days) {
  const startDate = isoDaysAgo(days - 1);
  const endDate = isoDaysAgo(3);
  if (!/^https:\/\//i.test(GSC_SITE_URL)) throw new Error('Alamat properti Search Console harus berupa URL HTTPS.');
  const endpoint = 'https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(GSC_SITE_URL) + '/searchAnalytics/query';
  const payload = await googlePost(endpoint, accessToken, {
    startDate,
    endDate,
    dimensions: ['query'],
    rowLimit: 10,
    type: 'web'
  });
  const rows = (payload.rows || []).map(row => ({
    query: plain(row.keys?.[0] || '(kueri tidak diketahui)', 180),
    clicks: Number(row.clicks || 0),
    impressions: Number(row.impressions || 0),
    ctr: Number(row.ctr || 0),
    position: Number(row.position || 0)
  }));
  return { startDate, endDate, rows };
}
exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return reply(204, {});
  if (event.httpMethod !== 'GET') return reply(405, { ok: false, error: 'Gunakan metode GET.' });
  try {
    const authorization = event.headers?.authorization || event.headers?.Authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!match) throw Object.assign(new Error('Sesi Admin tidak ditemukan. Silakan masuk kembali.'), { statusCode: 401 });
    await requireAdmin(match[1]);

    const rawDays = String(event.queryStringParameters?.days || '30');
    const days = [7, 30, 90].includes(Number(rawDays)) ? Number(rawDays) : 30;
    const missing = [];
    if (!SERVICE_ACCOUNT_JSON) missing.push('ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!GA4_PROPERTY_ID) missing.push('ERSYA_GA4_PROPERTY_ID');
    if (missing.length) {
      return reply(200, {
        ok: true,
        configured: false,
        missing,
        gscSiteUrl: GSC_SITE_URL,
        message: 'Hubungkan kredensial Google dan ID Properti GA4 di Environment Variables Netlify. Petunjuk tersedia di paket deploy.'
      });
    }

    let serviceAccount;
    try { serviceAccount = JSON.parse(SERVICE_ACCOUNT_JSON); }
    catch (_) { throw Object.assign(new Error('Format ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON service account yang valid.'), { statusCode: 503 }); }
    const accessToken = await getGoogleAccessToken(serviceAccount);
    const [analyticsResult, searchResult] = await Promise.allSettled([
      getAnalyticsReports(accessToken, days),
      getSearchConsoleQueries(accessToken, days)
    ]);
    const analytics = analyticsResult.status === 'fulfilled'
      ? { ...analyticsResult.value, error: null }
      : { summary: null, daily: [], devices: [], cities: [], pages: [], error: plain(analyticsResult.reason?.message || 'Laporan GA4 belum dapat dibaca.') };
    const searchConsole = searchResult.status === 'fulfilled'
      ? { ...searchResult.value, error: null }
      : { startDate: isoDaysAgo(days - 1), endDate: isoDaysAgo(3), rows: [], error: plain(searchResult.reason?.message || 'Laporan Search Console belum dapat dibaca.') };
    return reply(200, {
      ok: true,
      configured: true,
      days,
      updatedAt: new Date().toISOString(),
      gscSiteUrl: GSC_SITE_URL,
      analytics,
      searchConsole
    });
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error('ERSYA analytics dashboard error:', plain(error?.message || error));
    return reply(status, { ok: false, error: plain(error?.message || 'Laporan statistik tidak dapat dimuat.') });
  }
};
