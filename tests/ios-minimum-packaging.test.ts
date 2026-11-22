import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

async function main() {
  const { planIosMediaConfiguration } = await import('../scripts/configure-ios-media.mjs');
  const template = (path: string) => execFileSync('tar', ['-xOf','node_modules/@capacitor/cli/assets/ios-spm-template.tar.gz',path], {encoding:'utf8',windowsHide:true});
  const before = existsSync('ios');
  const input = { info: template('App/App/Info.plist'), project: template('App/App.xcodeproj/project.pbxproj'), privacy: null,
    packageSwift: template('App/CapApp-SPM/Package.swift') };
  const output = planIosMediaConfiguration(input);
  const targets = [...output.project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)];
  assert.ok(targets.length >= 2); assert.ok(targets.every(target => target[1] === '16.4'));
  assert.match(output.packageSwift, /platforms: \[\.iOS\("16\.4"\)\]/);
  assert.deepEqual(planIosMediaConfiguration(output), output);
  const higher = planIosMediaConfiguration({...input,packageSwift:input.packageSwift.replace('.v15','.v17')});
  assert.match(higher.packageSwift,/\.iOS\("17\.0"\)/);
  assert.ok([...higher.project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].every(value=>value[1]==='17.0'));
  assert.match(planIosMediaConfiguration({...input,packageSwift:input.packageSwift.replace('.v15','"17.10"')}).packageSwift,/\.iOS\("17\.10"\)/);
  for(const value of [null, 'not a package', input.packageSwift.replace('.v15','unknown'), input.packageSwift.replace('.v15','.v15), .iOS(.v16')]) {
    assert.throws(()=>planIosMediaConfiguration({...input,packageSwift:value}),/review_required/);
  }
  const manifest=JSON.parse(readFileSync('package.json','utf8'));
  for(const name of ['@feria/capacitor-auth-storage','@feria/capacitor-file-preview','@stallight/capacitor-purchases']) {
    const path=manifest.dependencies[name].replace(/^file:/,'');
    assert.equal(JSON.parse(readFileSync(path+'/package.json','utf8')).name,name);
  }
  const discovered=spawnSync(process.execPath,['-e',`(async()=>{const c=await require('./node_modules/@capacitor/cli/dist/config').loadConfig();const p=await require('./node_modules/@capacitor/cli/dist/plugin').getPlugins(c,'ios');const ios=await require('./node_modules/@capacitor/cli/dist/ios/common').getIOSPlugins(p);const h=require('./node_modules/@capacitor/cli/dist/util/iosplugin');console.log(JSON.stringify(await h.findPluginClasses(await h.getPluginFiles(ios))));})().catch(()=>process.exitCode=1)`],{
    encoding:'utf8',windowsHide:true,env:{...process.env,IOS_APP_ID:'dev.fixture.stallight',NEXT_PUBLIC_API_BASE_URL:'https://mobile-api.invalid',CAPACITOR_SERVER_URL:''},
  });
  assert.equal(discovered.status,0,discovered.stderr);assert.ok(JSON.parse(discovered.stdout).includes('StallightPurchasesPlugin'));
  assert.equal(existsSync('ios'),before);
  console.log('PASS CLI template minimum iOS/SPM alignment, preserve higher targets, private plugin discovery and no native generation');
}
void main();
