/** A web reload can destroy in-memory drafts. In-app navigation does not. */
export function warnOnPageExit() {
  if (typeof window === 'undefined') return () => {};
  function warn(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }
  window.addEventListener('beforeunload', warn);
  return () => window.removeEventListener('beforeunload', warn);
}
