const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stampHomepage } = require('../scripts/inject-deploy-context.cjs');
const script = path.resolve(__dirname, '../scripts/inject-deploy-context.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ersya-context-test-'));
try {
  const productionFile = path.join(dir, 'production.js');
  execFileSync(process.execPath, [script, productionFile], { env: { ...process.env, CONTEXT: 'production' } });
  assert.equal(require(productionFile), 'production', 'Netlify production build context must be embedded for serverless runtime');

  const previewFile = path.join(dir, 'preview.js');
  execFileSync(process.execPath, [script, previewFile], { env: { ...process.env, CONTEXT: 'deploy-preview' } });
  assert.equal(require(previewFile), 'deploy-preview', 'Netlify Deploy Preview context must be embedded for serverless runtime');

  const branchFile = path.join(dir, 'branch.js');
  execFileSync(process.execPath, [script, branchFile], { env: { ...process.env, CONTEXT: 'staging' } });
  assert.equal(require(branchFile), 'staging', 'custom branch contexts must remain non-production');

  const publicDir = path.join(dir, 'public');
  fs.mkdirSync(publicDir, { recursive: true });
  const homeFile = path.join(publicDir, 'index.html');
  const homepageFixture = '<html lang="id"><head><meta name="robots" content="index,follow"><meta name="googlebot" content="index,follow"></head><body><script>r.content=(settings.allow_index!==false)?\'index,follow\':\'noindex,nofollow\';let c=document.querySelector(\'link[rel="canonical"]\');</script></body></html>';

  fs.writeFileSync(homeFile, homepageFixture, 'utf8');
  stampHomepage('production', publicDir);
  let home = fs.readFileSync(homeFile, 'utf8');
  assert.match(home, /data-deploy-context="production"/, 'production context must be stamped on the homepage');
  assert.match(home, /name="robots" content="index,follow"/, 'production homepage must remain indexable');
  assert.match(home, /name="googlebot" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"/);
  assert.match(home, /dataset.deployContext===\'production\'/, 'site settings must not override the production context guard');

  fs.writeFileSync(homeFile, homepageFixture, 'utf8');
  stampHomepage('deploy-preview', publicDir);
  home = fs.readFileSync(homeFile, 'utf8');
  assert.match(home, /data-deploy-context="deploy-preview"/);
  assert.match(home, /name="robots" content="noindex,nofollow"/, 'preview homepage must remain noindex');
  assert.match(home, /name="googlebot" content="noindex,nofollow"/);

  console.log('Deploy context smoke tests passed: functions and homepage robots metadata are context-aware.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
