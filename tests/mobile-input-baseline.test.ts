import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const css = read('app/globals.css');
const baseline = css.slice(css.indexOf('/* MUX-01:'), css.indexOf('/* Text-import workspace:'));
assert.ok(baseline.startsWith('/* MUX-01:'));
assert.match(baseline, /@media \(max-width: 767px\), \(hover: none\) and \(pointer: coarse\)/);
assert.match(baseline, /:root :is\(/, 'must cover portalled and logged-out controls');
assert.match(baseline, /input:not\(\[type\]\)/);
for (const type of ['text','search','email','password','number','tel','url','date','time','datetime-local','month','week']) {
  assert.ok(baseline.includes('[type="' + type + '"]'), 'missing input type: ' + type);
}
for (const type of ['checkbox','radio','hidden','file','color','range','button','submit','reset']) {
  assert.ok(!baseline.includes('[type="' + type + '"]'), 'non-text control included: ' + type);
}
assert.match(baseline, /textarea,\s*select/);
assert.match(baseline, /:not\(\.text-lg, \.text-xl, \.text-2xl/);
assert.match(baseline, /font-size:\s*max\(1rem, 16px\)/);
assert.match(baseline, /min-width:\s*0/);
assert.match(baseline, /max-width:\s*100%/);
assert.doesNotMatch(baseline, /!important|user-scalable|touch-action:\s*none|overflow:\s*hidden/);
assert.doesNotMatch(read('app/layout.tsx'), /maximumScale\s*:\s*1|userScalable\s*:\s*false/);
assert.match(css, /\.market-import-input\s*\{\s*font-size: max\(1rem, 16px\)/);

// AST inventory, not a rendered/computed-style assertion. Includes native
// inputs and the three custom picker wrappers. Dynamic props and CSS cascade
// need browser evidence; only filenames, line numbers and flags are logged.
const filePaths: string[] = [];
function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(tsx|jsx)$/.test(entry.name)) filePaths.push(path);
  }
}
for (const dir of ['app', 'components']) walk(join(root, dir));
const counts = { files: filePaths.length, native: 0, picker: 0, explicitSmall: 0, review: 0 };
const findings: string[] = [];
const ignored = new Set(['checkbox','radio','hidden','file','color','range','button','submit','reset','image']);
const tags = new Set(['input','textarea','select','DatePicker','DateMultiPicker','TimePicker']);
for (const path of filePaths.sort()) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX);
  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (tags.has(tag)) {
        const attrs = node.attributes.properties;
        const attr = (name: string) => attrs.find((item): item is ts.JsxAttribute => ts.isJsxAttribute(item) && item.name.getText(source) === name);
        const type = attr('type')?.initializer;
        const typeValue = type && ts.isStringLiteral(type) ? type.text : null;
        if (!(tag === 'input' && typeValue && ignored.has(typeValue))) {
          if (tag === 'input' || tag === 'textarea' || tag === 'select') counts.native++;
          else counts.picker++;
          const classes = attr('className')?.initializer?.getText(source) ?? '';
          const flags: string[] = [];
          // These identify risk candidates, including responsive variants,
          // not failures: the global floor should override normal utilities.
          if (/(?:^|[\s"'`:_])text-(?:xs|sm)(?=$|[\s"'`/})])/.test(classes)) {
            counts.explicitSmall++;
            flags.push('small-utility');
          }
          if (attr('style') || /(?:!text-|text-\[|text-\(|fontSize)/.test(classes)) {
            counts.review++;
            flags.push('custom-style-review');
          }
          if (flags.length) {
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            findings.push(relative(root, path) + ':' + line + ' ' + tag + ' ' + flags.join(','));
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
assert.ok(counts.files >= 234 && counts.native > 0 && counts.picker > 0, 'inventory must cover production source and picker wrappers');
assert.ok(findings.some(item => item.includes('ChecklistPanel.tsx')));
assert.ok(findings.some(item => item.includes('OwnerBrandSettingsCard.tsx')));
for (const [path, expected] of [
  ['app/products/page.tsx', 1],
  ['components/markets/ChecklistPanel.tsx', 2],
  ['components/markets/FieldNotesPanel.tsx', 2],
  ['components/markets/PreparationTemplatePanel.tsx', 3],
  ['components/settings/OwnerBrandSettingsCard.tsx', 1],
  ['components/analytics/DateRangeFilter.tsx', 1],
] as const) {
  assert.ok((read(path).match(/text-base md:text-sm/g)?.length ?? 0) >= expected, path + ' responsive input typography');
}
console.log('MUX-01 source inventory ' + JSON.stringify(counts));
for (const finding of findings) console.log('MUX-01 candidate ' + finding);
console.log('MUX-01 mobile input CSS and zoom accessibility contracts passed; physical keyboard and computed styles remain separate acceptance');
