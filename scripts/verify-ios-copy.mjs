// Verify the input to Xcode, including Capacitor's actual plugin registration list.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createIosBootstrapConfig } from './lib/ios-bootstrap-config.cjs';

const requiredClasses = ['AppPlugin', 'AppLauncherPlugin', 'CAPCameraPlugin', 'CAPNetworkPlugin',
  'ClipboardPlugin', 'FilesystemPlugin', 'SharePlugin', 'FeriaAuthStoragePlugin',
  'FeriaFilePreviewPlugin', 'StallightPurchasesPlugin'];

function list(root, prefix = '') {
  if (!lstatSync(join(root, prefix)).isDirectory()) throw new Error('ios_directory_required');
  return readdirSync(join(root, prefix), { withFileTypes: true }).flatMap(entry => {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) return list(root, name);
    if (!entry.isFile()) throw new Error('ios_unexpected_entry');
    return [name];
  });
}

export function verifyIosCopy(root, env) {
  const expected = createIosBootstrapConfig(env);
  const app = join(root, 'ios/App/App');
  const native = JSON.parse(readFileSync(join(app, 'capacitor.config.json'), 'utf8'));
  if (native.appId !== expected.appId || native.webDir !== expected.webDir ||
    native.appName !== expected.appName || native.loggingBehavior !== 'none' ||
    native.server?.url !== undefined || native.server?.hostname !== 'localhost' ||
    native.server?.iosScheme !== 'capacitor' || native.server?.cleartext !== false) {
    throw new Error('ios_copy_config_mismatch');
  }
  const classes = native.packageClassList;
  if (!Array.isArray(classes) || classes.length !== requiredClasses.length ||
    requiredClasses.some(name => !classes.includes(name))) throw new Error('ios_plugin_list_mismatch');
  const web = join(root, expected.webDir);
  const copied = join(app, 'public');
  const files = new Set(list(web));
  if (!files.has('index.html')) throw new Error('ios_index_missing');
  const count = files.size;
  for (const path of list(copied)) {
    // With no Cordova plugins, Capacitor 8 writes exactly these empty placeholders.
    const data = readFileSync(join(copied, path));
    if (['cordova.js', 'cordova_plugins.js'].includes(path) && data.length === 0 && !files.has(path)) continue;
    if (!files.delete(path) || !data.equals(readFileSync(join(web, path)))) throw new Error('ios_copy_mismatch');
  }
  if (files.size) throw new Error('ios_copy_incomplete');
  return { verifiedFiles: count, pluginClasses: classes.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(JSON.stringify(verifyIosCopy(fileURLToPath(new URL('..', import.meta.url)), process.env)));
  } catch (error) {
    const code = /^ios_[a-z_]+$/.test(error.message) ? error.message : 'ios_copy_check_failed';
    console.error(JSON.stringify({ ok: false, code }));
    process.exitCode = 1;
  }
}
