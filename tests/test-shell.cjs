// Static shell checks: manifest, permissions, no external resources, no seed export.
const fs = require('fs'), path = require('path'), assert = require('assert');
const ext = path.join(__dirname, '..', 'extension');
let n = 0; const ok = (c, m) => { assert(c, m); console.log('ok', ++n, '-', m); };
const man = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
ok(man.manifest_version === 3 && man.version === '0.4.9', 'MV3 v0.4.9');
ok(JSON.stringify(man.permissions.sort()) === '["alarms","storage"]', 'permissions storage+alarms only');
ok(man.host_permissions.every(h => h.startsWith('https://') && !h.includes('*://')), 'enumerated https host_permissions');
ok(JSON.stringify(man.optional_host_permissions) === '["https://*/*"]', 'optional https host permission for registry RPCs');
const all = ['background.js','content.js','inject.js','popup.js','approval.js','crypto.js']
  .map(f => fs.readFileSync(path.join(ext, f), 'utf8')).join('\n');
ok(!/eval\(|new Function/.test(all), 'no eval/Function');
ok(!/export.*(seed|mnemonic|private)/i.test(all), 'no seed/key export path');
ok(all.includes('isVenomeumWallet') && all.includes('isMetaMask: false') || all.includes('isMetaMask:false'), 'coexist identity');
ok(all.includes('600000'), 'PBKDF2 600k');
ok(all.includes('Simulation'), 'simulation preview present');
ok(all.includes('UNLIMITED allowance'), 'unlimited allowance warning');
const html = fs.readFileSync(path.join(ext,'popup.html'),'utf8') + fs.readFileSync(path.join(ext,'approval.html'),'utf8');
ok(!/src="https?:|href="https?:\/\/[^"]*\.css/.test(html), 'no external resources in HTML');
console.log('\nALL PASS (' + n + ' assertions)');
