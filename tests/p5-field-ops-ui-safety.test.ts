import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type TestFn = () => void;

const tests: Array<{ name: string; fn: TestFn }> = [];
const projectRoot = join(__dirname, '..');

function runTest(name: string, fn: TestFn): void {
  tests.push({ name, fn });
}

function readProjectFile(path: string): string {
  return readFileSync(join(projectRoot, path), 'utf8');
}

const fieldNotesPanelSource = readProjectFile('components/markets/FieldNotesPanel.tsx');
const marketReferenceNotePanelSource = readProjectFile('components/markets/MarketReferenceNotePanel.tsx');
const checklistPanelSource = readProjectFile('components/markets/ChecklistPanel.tsx');
const marketFieldOpsSectionSource = readProjectFile('components/markets/MarketFieldOpsSection.tsx');
const staffMarketDetailSource = readProjectFile('components/markets/StaffMarketDetailView.tsx');
const ownerMarketDetailSource = readProjectFile('components/markets/MarketDetailScreen.tsx');

const forbiddenPanelPatterns = [
  /useUserRole/,
  /useAuth/,
  /@\/lib\/supabase/,
  /@\/lib\/sync/,
  /pending-operation-model/,
  /cache-replacement-preview/,
  /role-capabilities/,
  /staffRole/,
  /isOwner/,
];

function assertNoForbiddenPanelImports(source: string, label: string): void {
  for (const pattern of forbiddenPanelPatterns) {
    assert.doesNotMatch(source, pattern, `${label} must remain prop-driven and low-risk`);
  }
}

runTest('Field Ops panels remain prop-driven and avoid sensitive layers', () => {
  assertNoForbiddenPanelImports(fieldNotesPanelSource, 'FieldNotesPanel');
  assertNoForbiddenPanelImports(marketReferenceNotePanelSource, 'MarketReferenceNotePanel');
  assertNoForbiddenPanelImports(checklistPanelSource, 'ChecklistPanel');

  assert.match(fieldNotesPanelSource, /interface FieldNotesPanelProps[\s\S]*canManage:\s*boolean/);
  assert.match(marketReferenceNotePanelSource, /interface MarketReferenceNotePanelProps[\s\S]*note\?:\s*string \| null/);
  assert.match(checklistPanelSource, /interface ChecklistPanelProps[\s\S]*canManage:\s*boolean/);
  assert.match(checklistPanelSource, /interface ChecklistPanelProps[\s\S]*canToggle:\s*boolean/);
});

runTest('MarketFieldOpsSection only passes capability props to child panels', () => {
  assert.match(marketFieldOpsSectionSource, /canManageFieldNotes:\s*boolean/);
  assert.match(marketFieldOpsSectionSource, /referenceNote\?:\s*string \| null/);
  assert.match(marketFieldOpsSectionSource, /<MarketReferenceNotePanel note=\{referenceNote\}/);
  assert.match(marketFieldOpsSectionSource, /canManageChecklist:\s*boolean/);
  assert.match(marketFieldOpsSectionSource, /canToggleChecklistItem:\s*boolean/);
  assert.match(marketFieldOpsSectionSource, /<FieldNotesPanel[\s\S]*canManage=\{canManageFieldNotes\}/);
  assert.match(
    marketFieldOpsSectionSource,
    /<ChecklistPanel[\s\S]*canManage=\{canManageChecklist\}[\s\S]*canToggle=\{canToggleChecklistItem\}/
  );
  assert.doesNotMatch(marketFieldOpsSectionSource, /useUserRole|useAuth|staffRole|isOwner/);
});

runTest('Staff and owner market detail keep Field Ops permission wiring explicit', () => {
  assert.match(staffMarketDetailSource, /canManageFieldNotes=\{canManageFieldNotes\}/);
  assert.match(staffMarketDetailSource, /referenceNote=\{market\.notes\}/);
  assert.match(staffMarketDetailSource, /canManageChecklist=\{canManageChecklist\}/);
  assert.match(staffMarketDetailSource, /canToggleChecklistItem=\{canToggleChecklistItem\}/);

  assert.match(ownerMarketDetailSource, /canManageFieldNotes=\{canManageOwnerFieldOps\}/);
  assert.match(ownerMarketDetailSource, /referenceNote=\{market\.notes\}/);
  assert.match(ownerMarketDetailSource, /canManageChecklist=\{canManageOwnerFieldOps\}/);
  assert.match(ownerMarketDetailSource, /canToggleChecklistItem=\{canManageOwnerFieldOps\}/);
  assert.match(ownerMarketDetailSource, /canManageOwnerFieldOps = marketWorkspacePhase !== 'ended'/);
});

runTest('Field Ops UI guardrail avoids Gate D production wiring', () => {
  const combinedSource = [
    fieldNotesPanelSource,
    marketReferenceNotePanelSource,
    checklistPanelSource,
    marketFieldOpsSectionSource,
    staffMarketDetailSource,
    ownerMarketDetailSource,
  ].join('\n');

  assert.doesNotMatch(combinedSource, /pending-operation-model|cache-replacement-preview/);
  assert.doesNotMatch(combinedSource, /pending_operations/);
});

runTest('MUX-03c-1 field ops controls retain accessible touch targets and width', () => {
  assert.match(checklistPanelSource, /aria-pressed=\{item.completed\}/);
  assert.match(checklistPanelSource, /flex flex-wrap gap-2 sm:flex-nowrap/);
  assert.match(checklistPanelSource, /aria-label="編輯現場待辦內容"/);
  assert.match(checklistPanelSource, /h-11 w-11 shrink-0/);
  assert.match(fieldNotesPanelSource, /min-w-0 max-w-full resize-y/);
  assert.match(fieldNotesPanelSource, /h-11 w-11 shrink-0/);
  assert.match(fieldNotesPanelSource, /whitespace-pre-wrap break-words/);
});

runTest('MUX-03c-2 journal and template input layout contracts', () => {
  const journal = readProjectFile('components/markets/MarketJournalWorkspace.tsx');
  const followup = readProjectFile('components/markets/JournalChecklistDialog.tsx');
  const template = readProjectFile('components/markets/PreparationTemplatePanel.tsx');
  assert.match(journal, /min-w-0 max-w-full resize-y rounded-xl/);
  assert.match(journal, /p-3 text-base leading-6/);
  assert.match(followup, /<AppDialog\s+fitVisibleViewport\s+open/);
  assert.match(followup, /dismissible=\{!busy\}/);
  assert.match(followup, /min-w-0 max-w-full resize-y/);
  assert.match(template, /min-w-0 max-w-full resize-y/);
  assert.match(template, /min-h-11 w-full min-w-0 max-w-full/);
});

function main(): void {
  let failed = 0;

  for (const test of tests) {
    try {
      test.fn();
      console.log(`PASS ${test.name}`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${test.name}`);
      console.error(error);
    }
  }

  if (failed > 0) {
    throw new Error(`${failed} Field Ops UI safety tests failed`);
  }
}

main();
