/* Drive encrypted backup prep: ciphertext only, retention, scopes, UI. */
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..','..');
const html=fs.readFileSync(path.join(root,'mobile/app/src/main/assets/index.html'),'utf8');
const D=require(path.join(root,'mobile/app/src/main/assets/drive-backup.js'));
let n=0,fail=0;const ok=(c,m)=>{n++;if(!c){fail++;console.log('FAIL',m);}};
const entry={id:'wtest1',name:'Main',vault:{v:1,salt:'c2FsdA==',iv:'aXY=',ct:'Y2lwaGVy',iter:600000}};
const p=D.buildPayload(entry,{accounts:[0,1],paths:{evm:'bip44'}},1700000000000);
ok(p.kind==='venomeum-drive-backup','payload kind');
ok(p.vault.ct==='Y2lwaGVy'&&p.walletName==='Main','ciphertext+name');
ok(!JSON.stringify(p).match(/mnemonic|privateKey|seedPhrase/i),'no secret fields');
let threw=false;try{D.buildPayload({id:'x',vault:{salt:'a',iv:'b',ct:'c',mnemonic:'words'}},{});}catch(e){threw=true;}
ok(threw,'rejects vault with mnemonic key');
threw=false;try{D.parsePayload(JSON.stringify({vault:entry.vault,seedPhrase:'a b c'}));}catch(e){threw=true;}
ok(threw,'restore rejects seedPhrase file');
const r=D.parsePayload(JSON.stringify(p));
ok(r.vault.ct==='Y2lwaGVy'&&r.walletName==='Main','roundtrip parse');
ok(D.scopeFor('appdata').endsWith('drive.appdata'),'appdata scope');
ok(D.scopeFor('file').endsWith('drive.file'),'drive.file scope');
ok(D.uploadMeta(entry,'appdata').parents[0]==='appDataFolder','appdata parent');
ok(!D.uploadMeta(entry,'file').parents,'visible file no appdata parent');
ok(D.listQuery(entry,'appdata').includes('spaces=appDataFolder'),'list appdata space');
ok(!D.listQuery(entry,'file').includes('spaces='),'list file space');
ok(D.fileName(entry,1700000000000).startsWith('venomeum-backup-'),'filename prefix');
const files=Array.from({length:8},(_,i)=>({id:String(i),name:'f'+i,createdTime:'2026-01-0'+(i+1)}));
const plan=D.retentionPlan(files,5);
ok(plan.keep.length===5&&plan.delete.length===3,'retention keep5 prune3');
ok(plan.keep[0].id==='7','retention newest first');
ok(D.retentionPlan(files,99).keep.length===5,'retention clamped max5');
ok(D.retentionPlan(files,1).keep.length===3,'retention clamped min3');
// UI additive, existing features kept
for(const id of ['driveClientId','driveDest','driveSchedule','driveLast','driveBackupNow','driveRestoreBtn','driveDisconnectBtn','profBackupBtn','profRemoveBtn'])
  ok(html.includes('id="'+id+'"'),'ui '+id);
ok(html.includes('Hidden App Data (private)'),'destination appdata label');
ok(html.includes('Drive folder (visible file)'),'destination file label');
ok(html.includes('Auto after changes / daily'),'auto schedule');
ok(html.includes('Back up now to Drive')&&html.includes('Restore from Drive'),'actions');
ok(html.includes('Disconnect / delete Drive backups'),'disconnect/delete');
ok(html.includes('NOT bundled/enabled in v0.4.9')&&!html.includes('<script src="drive-backup.js">'),'prep gated, module not bundled v0.4.7');
ok(html.includes('never a raw phrase or private key'),'ciphertext-only copy');
ok(fs.readFileSync(path.join(root,'mobile/app/src/main/assets/drive-backup.js'),'utf8').includes('file:// WebView yet'),'graceful file:// limitation');
ok(html.includes('maybeAutoDriveBackup'),'auto hook');
ok(html.includes("localStorage.setItem('vw_drive_client_id'"),'BYOK client id saved');
ok(!html.includes('drive_client_secret')&&!html.includes('CLIENT_SECRET'),'no secret in APK');
// v0.4.7 theme release: drive prep still gated off
ok(html.includes("const VW_VERSION='0.4.9'")&&html.includes('const DRIVE_BACKUP_ENABLED=false'),'v0.4.7, drive gated');
console.log(`drive-backup: ${n-fail}/${n} passed`);
process.exit(fail?1:0);
