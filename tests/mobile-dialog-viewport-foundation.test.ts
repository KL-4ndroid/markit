import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bindVisibleViewportFrame } from '../lib/layout/visible-viewport-frame';
import type { VisibleViewport, ViewportPort } from '../lib/platform/contracts/viewport';

const listeners = new Set<(value: VisibleViewport | null) => void>();
let unsubscribeCount = 0;
const subscribe: ViewportPort['subscribe'] = listener => {
  listeners.add(listener);
  return () => { listeners.delete(listener); unsubscribeCount++; };
};
const makeFrame = (compactHeight = 320) => {
  const values = new Map<string, string>();
  let compact = false;
  const detach = bindVisibleViewportFrame({
    setProperty: (name, value) => { values.set(name, value); },
    removeProperty: name => values.delete(name),
  }, subscribe, value => { compact = value; }, compactHeight);
  return { values, detach, compact: () => compact };
};
const emit = (value: VisibleViewport | null) => listeners.forEach(listener => listener(value));
const outer = makeFrame();
const stale = [...listeners][0];
emit({ height: 844, top: 0 });
assert.equal(outer.values.get('--workspace-visible-height'), '844px');
assert.equal(outer.values.get('--workspace-visible-top'), '0px');
const inner = makeFrame();
assert.equal(listeners.size, 2);
emit({ height: 482, top: 38 });
for (const frame of [outer, inner]) {
  assert.equal(frame.values.get('--workspace-visible-height'), '482px');
  assert.equal(frame.values.get('--workspace-visible-top'), '38px');
  assert.equal(frame.compact(), false);
}
emit({ height: 240, top: 25 });
assert.equal(inner.compact(), true);
inner.detach();
inner.detach();
assert.equal(unsubscribeCount, 1);
assert.equal(inner.values.size, 0);
assert.equal(inner.compact(), false);
assert.equal(outer.values.get('--workspace-visible-height'), '240px');
emit(null); // pinch zoom or invalid sample returns to CSS fallback
assert.equal(outer.values.size, 0);
assert.equal(outer.compact(), false);
emit({ height: 844, top: 0 });
assert.equal(outer.values.get('--workspace-visible-height'), '844px');
outer.detach();
stale({height: 400, top: 20});
assert.equal(outer.values.size, 0);
assert.equal(listeners.size, 0);
assert.equal(unsubscribeCount, 2);
const formFrame = makeFrame(420);
emit({height:419,top:0});
assert.equal(formFrame.compact(), true);
emit({height:420,top:0});
assert.equal(formFrame.compact(), false);
formFrame.detach();
assert.equal(listeners.size, 0);

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const css = read('app/globals.css').slice(read('app/globals.css').indexOf('/* MUX-02a:'));
const dialog = read('components/ui/AppDialog.tsx');
assert.match(dialog, /fitVisibleViewport = false/);
assert.match(dialog, /presentation === 'center' && fitVisibleViewport/);
assert.match(dialog, /presentation === 'sheet' && fitVisibleViewport/);
assert.match(dialog, /const fitDialog = fitCenter \|\| fitSheet/);
assert.match(dialog, /fitSheet && 'mobile-dialog-fit-sheet-frame'/);
assert.match(read('components/ui/ContextHelp.tsx'), /presentation="sheet" fitVisibleViewport/);
assert.match(dialog, /ref=\{observeFrame && open \? viewportFrame : undefined\}/);
assert.match(read('components/recurring-operations/AddOperationDialog.tsx'), /fitVisibleViewport/);
assert.match(css, /height: var\(--workspace-visible-height, 100dvh\)/);
assert.match(css, /max-height: 100%/);
assert.match(css, /data-viewport-compact="true"/);
assert.match(css, /env\(safe-area-inset-bottom\)/);
assert.doesNotMatch(read('lib/layout/visible-viewport-frame.ts'), /\b(?:window|document|navigator)\s*\./);
const form = read('components/ui/FullScreenForm.tsx');
assert.match(form,/fitVisibleViewport = false/);
assert.match(form,/useVisibleViewportFrame\(420\)/);
assert.match(form,/ref=\{fitVisibleViewport && open \? viewportFrame : undefined\}/);
assert.match(form,/mobile-form-fit-footer/);
assert.match(form,/onClose=\{dismissible \? onClose : \(\) => \{\}\}/);
for (const path of ['components/markets/EditMarketForm.tsx','components/recurring-operations/FixedScheduleForm.tsx']) {
  assert.match(read(path),/<FullScreenForm\s+fitVisibleViewport/);
}
const add = read('components/markets/AddMarketForm.tsx');
assert.match(add,/<FullScreenForm\s+fitVisibleViewport/);
assert.match(add,/title="保留尚未完成的市集草稿？"\s+fitVisibleViewport/);
assert.match(add,/presentation="workspace"/);
assert.match(form,/data-mux-picker-host=\{fitVisibleViewport \? 'true' : undefined\}/);
assert.match(read('lib/date-time-picker/DateTimePicker.js'),/closest\?\.\('\[data-mux-picker-host="true"\]'\)/);
assert.match(css,/\.mobile-form-fit-frame\s*\{[^}]*height: var\(--workspace-visible-height, 100dvh\)/);
assert.match(css,/\.mobile-form-fit-frame\[data-viewport-compact="true"\] \.mobile-form-fit-body/);
assert.match(css,/max-height: 419px/);
console.log('MUX-02 viewport binding lifecycle, stacked frames, zoom fallback and full-screen opt-in contracts passed');
