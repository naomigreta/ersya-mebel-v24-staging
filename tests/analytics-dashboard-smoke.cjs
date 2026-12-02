'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const envKeys = [
  'ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON',
  'ERSYA_GA4_PROPERTY_ID',
  'ERSYA_GSC_SITE_URL'
];
const oldEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const originalFetch = global.fetch;

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}
async function run() {
  const keyPair = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  const serviceAccount = {
    type: 'service_account',
    client_email: 'ersya-analytics-test@example.iam.gserviceaccount.com',
    private_key: keyPair.privateKey,
    token_uri: 'https://oauth2.googleapis.com/token'
  };

  let cashierMode = false;
  const calls = [];
  global.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user')) return jsonResponse({ id: 'admin-user-1' });
    if (url.includes('/rest/v1/profiles')) return jsonResponse([{ role: cashierMode ? 'cashier' : 'admin' }]);
    if (url === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(String(init.body || ''));
      const assertion = form.get('assertion') || '';
      const parts = assertion.split('.');
      assert.equal(parts.length, 3, 'service-account assertion must be a signed JWT');
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      assert.ok(claims.scope.includes('https://www.googleapis.com/auth/analytics.readonly'));
      assert.ok(claims.scope.includes('https://www.googleapis.com/auth/webmasters.readonly'));
      return jsonResponse({ access_token: 'test-google-access-token', token_type: 'Bearer', expires_in: 3600 });
    }
    if (url.includes('analyticsdata.googleapis.com/v1beta/properties/123456789:batchRunReports')) {
      const body = JSON.parse(init.body || '{}');
      assert.equal(body.requests.length, 5, 'GA4 batch must request summary, daily, devices, cities, and popular pages');
      return jsonResponse({
        reports: [
          { rows: [{ metricValues: [{ value: '31' }, { value: '44' }, { value: '127' }] }] },
          { rows: [{ dimensionValues: [{ value: '20261201' }], metricValues: [{ value: '8' }, { value: '10' }] }] },
          { rows: [{ dimensionValues: [{ value: 'mobile' }], metricValues: [{ value: '30' }, { value: '22' }] }] },
          { rows: [{ dimensionValues: [{ value: 'Jepara' }], metricValues: [{ value: '20' }, { value: '14' }] }] },
          { rows: [{ dimensionValues: [{ value: '/furniture-besi-custom/' }], metricValues: [{ value: '55' }, { value: '18' }] }] }
        ]
      });
    }
    if (url.includes('searchconsole.googleapis.com/webmasters/v3/sites/') && url.includes('/searchAnalytics/query')) {
      const body = JSON.parse(init.body || '{}');
      assert.deepEqual(body.dimensions, ['query']);
      assert.equal(body.type, 'web');
      return jsonResponse({
        rows: [{ keys: ['furniture besi custom'], clicks: 6, impressions: 91, ctr: 6 / 91, position: 8.4 }]
      });
    }
    throw new Error('Unexpected fetch in analytics smoke test: ' + url);
  };

  process.env.ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON = '';
  process.env.ERSYA_GA4_PROPERTY_ID = '';
  process.env.ERSYA_GSC_SITE_URL = 'https://ersyafurniture.netlify.app/';
  delete require.cache[require.resolve('../netlify/functions/analytics-dashboard.js')];
  let handler = require('../netlify/functions/analytics-dashboard.js').handler;

  const noToken = await handler({ httpMethod: 'GET', headers: {} });
  assert.equal(noToken.statusCode, 401, 'analytics endpoint must reject requests without an Admin bearer token');

  const missingConfig = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer test-supabase-token' }
  });
  assert.equal(missingConfig.statusCode, 200);
  const missingPayload = JSON.parse(missingConfig.body);
  assert.equal(missingPayload.configured, false);
  assert.deepEqual(missingPayload.missing.sort(), ['ERSYA_GA4_PROPERTY_ID', 'ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON'].sort());

  process.env.ERSYA_GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(serviceAccount);
  process.env.ERSYA_GA4_PROPERTY_ID = '123456789';
  delete require.cache[require.resolve('../netlify/functions/analytics-dashboard.js')];
  handler = require('../netlify/functions/analytics-dashboard.js').handler;

  cashierMode = true;
  const cashier = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer test-supabase-token' }
  });
  assert.equal(cashier.statusCode, 403, 'cashier role must not access visitor statistics');
  cashierMode = false;

  const report = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer test-supabase-token' },
    queryStringParameters: { days: '30' }
  });
  assert.equal(report.statusCode, 200);
  const payload = JSON.parse(report.body);
  assert.equal(payload.ok, true);
  assert.equal(payload.configured, true);
  assert.equal(payload.analytics.summary.users, 31);
  assert.equal(payload.analytics.summary.sessions, 44);
  assert.equal(payload.analytics.summary.views, 127);
  assert.equal(payload.analytics.daily[0].date, '2026-12-01');
  assert.equal(payload.analytics.devices[0].device, 'mobile');
  assert.equal(payload.analytics.cities[0].city, 'Jepara');
  assert.equal(payload.analytics.pages[0].path, '/furniture-besi-custom/');
  assert.equal(payload.searchConsole.rows[0].query, 'furniture besi custom');
  assert.equal(payload.searchConsole.rows[0].clicks, 6);
  assert.equal(report.headers['Cache-Control'], 'no-store, max-age=0');
  assert.ok(calls.some(call => call.url.includes('analyticsdata.googleapis.com')));
  assert.ok(calls.some(call => call.url.includes('searchconsole.googleapis.com')));
  console.log('Analytics dashboard smoke tests passed: Admin-only auth, missing-config state, signed Google service account, GA4 visitor/device/city/page reports, and Search Console queries.');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  global.fetch = originalFetch;
  for (const key of envKeys) {
    if (oldEnv[key] === undefined) delete process.env[key];
    else process.env[key] = oldEnv[key];
  }
});
