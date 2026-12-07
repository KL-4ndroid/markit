import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const form = fs.readFileSync(path.join(root, 'components/recurring-operations/FixedScheduleForm.tsx'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'components/ui/FullScreenForm.tsx'), 'utf8');

assert.match(shell, /h-\[100dvh\]/);
assert.match(shell, /overflow-y-auto/);
assert.match(shell, /safe-area-inset-bottom/);
const weekdaySelector = fs.readFileSync(path.join(root, 'components/recurring-operations/WeekdaySelector.tsx'), 'utf8');
const future = fs.readFileSync(path.join(root, 'components/recurring-operations/FutureScheduleEditDialog.tsx'), 'utf8');
assert.match(form, /<WeekdaySelector fieldProps=\{props\}/);
assert.match(future, /<WeekdaySelector label="未來每週營業日"/);
assert.match(weekdaySelector, /grid-cols-4 gap-2 sm:grid-cols-7/);
assert.match(weekdaySelector, /min-h-11 min-w-0/);
assert.match(weekdaySelector, /type="button" aria-pressed=\{selected\}/);
assert.match(form, /disabled=\{isSubmitting\}/);
assert.match(form, /type="number" inputMode="decimal"/);
assert.match(future, /type="number" inputMode="decimal"/);
assert.match(form, /min-w-0 max-w-full/);
assert.match(future, /min-w-0 max-w-full/);
assert.match(future, /<AppDialog\s+fitVisibleViewport\s+scopeDateTimePicker/);
assert.match(form, /focusFirstInvalidField\(formRef\.current\)/);
assert.match(form, /<form ref=\{formRef\}/);
const appDialog = fs.readFileSync(path.join(root, 'components/ui/AppDialog.tsx'), 'utf8');
const timePicker = fs.readFileSync(path.join(root, 'components/ui/TimePicker.tsx'), 'utf8');
const focusHelper = fs.readFileSync(path.join(root, 'components/ui/focusFirstInvalidField.ts'), 'utf8');
assert.match(appDialog, /scopeDateTimePicker = false/);
assert.match(appDialog, /data-mux-picker-host=\{fitDialog && scopeDateTimePicker/);
assert.match(timePicker, /aria-invalid=\{ariaInvalid\}/);
assert.match(focusHelper, /button:not\(:disabled\)/);
assert.match(form, /grid gap-4 sm:grid-cols-2/);
assert.match(form, /FormSectionDisclosure title="更多預設"/);
assert.match(form, /import \{ DatePicker \} from '@\/components\/ui\/DatePicker';/);
assert.equal((form.match(/<DatePicker/g) ?? []).length, 2);
assert.match(form, /<DatePicker \{\.\.\.props\} minDate=\{today\} value=\{startDate\}/);
assert.match(form, /<DatePicker \{\.\.\.props\} minDate=\{startDate\} value=\{endDate\}/);
assert.doesNotMatch(form, /type="date"/);
const requiredSection = form.slice(
  form.indexOf('<section className="japanese-surface-card'),
  form.indexOf('</section>') + '</section>'.length,
);
assert.doesNotMatch(requiredSection, /報名費|攤位費|保證金|租金|抽成/);

console.log('recurring operations mobile form tests passed');
