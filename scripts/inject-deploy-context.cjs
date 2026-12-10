#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');

function resolveDeployContext(env = process.env) {
  const value = String(env.CONTEXT || 'local').trim();
  return value || 'local';
}
function sourceFor(context) {
  return `'use strict';\\n// Generated during Netlify build. Do not edit by hand.\\nmodule.exports = ${JSON.stringify(String(context || 'local'))};\\n`;
}
function stampHomepage(context, publicDir = path.join(__dirname, '..', 'public')) {
  const file = path.join(publicDir, 'index.html');
  if (!fs.existsSync(file)) throw new Error('Homepage public/index.html is missing.');
  let html = fs.readFileSync(file, 'utf8');
  const production = context === 'production';
  const robots = production ? 'index,follow' : 'noindex,nofollow';
  const googlebot = production
    ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
    : 'noindex,nofollow';

  if (!/<html\\b[^>]*lang=["']id["'][^>]*>/i.test(html)) {
    throw new Error('Homepage Indonesian HTML root was not found; deploy context was not stamped.');
  }
  html = html.replace(/<html\\b([^>]*)>/i, function (_, attrs) {
    const cleaned = attrs.replace(/\\sdata-deploy-context=["'][^"']*["']/i, '');
    return '<html' + cleaned + ' data-deploy-context="' + context.replace(/[^a-z0-9-]/gi, '') + '">';
  });

  let robotsFound = false;
  html = html.replace(/<meta\\b(?=[^>]*name=["']robots["'])[^>]*>/i, function () {
    robotsFound = true;
    return '<meta name="robots" content="' + robots + '">';
  });
  let googlebotFound = false;
  html = html.replace(/<meta\\b(?=[^>]*name=["']googlebot["'])[^>]*>/i, function () {
    googlebotFound = true;
    return '<meta name="googlebot" content="' + googlebot + '">';
  });
  if (!robotsFound || !googlebotFound) {
    throw new Error('Homepage robots/googlebot metadata is missing; deploy context cannot be safely applied.');
  }
  const oldRuntimeRule = "r.content=(settings.allow_index!==false)?'index,follow':'noindex,nofollow';";
  const newRuntimeRule = "r.content=(document.documentElement.dataset.deployContext==='production' && settings.allow_index!==false)?'index,follow':'noindex,nofollow';";
  if (!html.includes(oldRuntimeRule)) {
    throw new Error('Homepage site-settings robots rule changed; update the deploy-context guard explicitly.');
  }
  html = html.replace(oldRuntimeRule, newRuntimeRule);
  const googlebotRuntimeRule = "r.content=(document.documentElement.dataset.deployContext==='production' && settings.allow_index!==false)?'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1':'noindex,nofollow';";
  const googlebotSetter = "let c=document.querySelector('link[rel=\"canonical\"]');";
  if (html.includes(googlebotSetter)) {
    const insertion = "let g=document.querySelector('meta[name=\"googlebot\"]');if(!g){g=document.createElement('meta');g.name='googlebot';document.head.appendChild(g)} g.content=" + "((document.documentElement.dataset.deployContext==='production' && settings.allow_index!==false)?'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1':'noindex,nofollow');";
    if (!html.includes("g.content=((document.documentElement.dataset.deployContext==='production'")) {
      html = html.replace(googlebotSetter, insertion + googlebotSetter);
    }
  }
  return fs.writeFileSync(file, html, 'utf8');
}
function writeContextFile(outputPath = path.join(__dirname, '..', 'netlify', 'deploy-context.js'), env = process.env) {
  const context = resolveDeployContext(env);
  fs.writeFileSync(outputPath, sourceFor(context), 'utf8');
  return context;
}
if (require.main === module) {
  const outputPath = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const context = writeContextFile(outputPath);
  stampHomepage(context);
  console.log(`Netlify deploy context stamped: ${context}`);
}
module.exports = { resolveDeployContext, sourceFor, writeContextFile, stampHomepage };
