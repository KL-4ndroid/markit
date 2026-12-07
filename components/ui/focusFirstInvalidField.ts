/** UI-only focus behavior. Never changes validation, data or submission. */
export function focusFirstInvalidField(form: HTMLFormElement | null): void {
  const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!invalid) return;
  const target = invalid.getAttribute('role') === 'group'
    ? invalid.querySelector<HTMLElement>('button:not(:disabled)')
    : invalid;
  target?.focus();
}
