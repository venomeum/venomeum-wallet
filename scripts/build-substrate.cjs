// Bundle Substrate bridge for the mobile WebView (IIFE, no remote code).
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
(async () => {
  const out = path.join(__dirname, '..', 'mobile', 'app', 'src', 'main', 'assets', 'substrate-bundle.js');
  const res = await esbuild.build({
    entryPoints: [path.join(__dirname, '..', 'src', 'substrate-bridge.js')],
    bundle: true, format: 'iife', platform: 'browser', target: 'chrome120',
    minify: true, legalComments: 'inline', outfile: out, logLevel: 'info',
    define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    inject: [path.join(__dirname, 'buffer-shim.js')],
  });
  const kb = (fs.statSync(out).size / 1024).toFixed(0);
  console.log(`substrate-bundle.js ${kb} KiB`);
  if (res.warnings.length) console.log('warnings:', res.warnings.length);
})().catch((e) => { console.error(e); process.exit(1); });
