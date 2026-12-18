/* v0.5.6 launch-crash fix: v0.5.4/v0.5.5 vendored WebViewAssetLoader
 * subset missing Pair/MimeUtil/ApiHelperForN -> NoClassDefFoundError
 * in onCreate before UI. Own asset server, same origin, no jar. */
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..','..');
const java=fs.readFileSync(path.join(root,'mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'),'utf8');
const build=fs.readFileSync(path.join(root,'mobile/scripts/build-apk.sh'),'utf8');
const fdroid=fs.readFileSync(path.join(root,'mobile/scripts/build-fdroid.sh'),'utf8');
const html=fs.readFileSync(path.join(root,'mobile/app/src/main/assets/index.html'),'utf8');
let n=0,fail=0;const ok=(c,m)=>{n++;if(!c){fail++;console.log('FAIL',m);}};
ok(!java.includes('import androidx'),'no androidx import');
ok(!java.includes('new WebViewAssetLoader'),'no assetloader construct');
ok(java.includes('serveWalletAsset(request.getUrl())'),'own asset server wired');
ok(java.includes('"https://appassets.androidplatform.net/assets/index.html"'),'origin unchanged');
ok(java.includes('name.contains("..")'),'traversal guard');
ok(java.includes('name.contains("/")'),'flat names only');
ok(java.includes('"text/html"')&&java.includes('"text/javascript"'),'mime html/js');
ok(java.includes('s.setAllowFileAccess(false)'),'file access still off');
ok(java.includes('KEY_ORIGIN_MIGRATED'),'migration kept');
ok(!build.includes('WEBKIT_JAR')&&!fdroid.includes('WEBKIT_JAR'),'jar out of builds');
ok(build.includes('--version-code 38 --version-name 0.5.6'),'vc38');
ok(html.includes('Wallet v0.5.6'),'version label');
ok(JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version==='0.5.6','pkg');
// every asset referenced by index.html exists flat in assets/
const A=path.join(root,'mobile/app/src/main/assets');
for(const m of html.matchAll(/(?:src|href)="([a-z0-9._-]+\.(?:js|css|jpg|png))"/gi))
  ok(fs.existsSync(path.join(A,m[1])),'asset exists '+m[1]);
console.log(`v056 ${n-fail}/${n}`);process.exit(fail?1:0);
