import { previewMemberEntitlement, type EntitlementIntent } from './member-entitlement-intent';

type Actor = { principalRef: string; sessionRef: string };
type Preview = {
  ref: string;
  actor: Actor;
  ownerId: string;
  intent: EntitlementIntent;
  reason: 'support_resolution' | 'approved_exception';
  expectedVersion: string;
  issuedAtMs: number;
  validUntilMs: number;
};

type Receipt = { ref: string; previewRef: string };
type Plan = Extract<Awaited<ReturnType<typeof previewMemberEntitlement>>, { outcome: 'proposed' }>['next'];
type LockedTarget = Parameters<typeof previewMemberEntitlement>[0] & { version: string };
type Confirmation = { outcome: 'committed'; receiptRef: string } |
  { outcome: 'invalid' | 'forbidden' | 'conflict' | 'unavailable' };

type Transaction = {
  loadPreview(ref: string): Promise<Preview | null>;
  /** Current evidence with exact owner scope, action capability and recent MFA. */
  authorize(actor: Actor, ownerId: string, action: EntitlementIntent['action'], nowMs: number): Promise<boolean>;
  findReceipt(principalRef: string, key: string): Promise<Receipt | null>;
  lockTarget(ownerId: string): Promise<LockedTarget | null>;
  /**
   * Fixed operation using locked state. The new row, audit and idempotency
   * receipt must commit together, or the transaction must reject. Enforce
   * preview and grant expiry at write time and uniqueness for both the
   * consumed preview and the actor-scoped key.
   */
  record(input: { preview: Preview; key: string; target: LockedTarget; next: Plan }): Promise<Receipt>;
};

type Ports = {
  currentActor(): Promise<Actor | null>;
  now(): number;
  maxGrantMs: number;
  /** Resolves only after COMMIT. Roll back if any callback operation throws. */
  serializable(operation: (transaction: Transaction) => Promise<Confirmation>): Promise<Confirmation>;
};

const refPattern = /^[A-Za-z0-9_-]{16,96}$/;
const maxPreviewAgeMs = 5 * 60 * 1000;

function parseConfirmation(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 2 || !Object.hasOwn(input, 'previewRef') ||
      !Object.hasOwn(input, 'idempotencyKey')) return null;
  const { previewRef, idempotencyKey } = input as Record<string, unknown>;
  if (typeof previewRef !== 'string' || typeof idempotencyKey !== 'string' ||
      !refPattern.test(previewRef) || !refPattern.test(idempotencyKey)) return null;
  return { previewRef, idempotencyKey };
}

/** Confirmation orchestration for isolated tests. Requires trusted server ports. */
export async function confirmMemberEntitlement(input: unknown, ports: Ports): Promise<Confirmation> {
  const request = parseConfirmation(input);
  if (!request) return { outcome: 'invalid' };
  try {
    const actor = await ports.currentActor();
    if (!actor?.principalRef || !actor.sessionRef) return { outcome: 'forbidden' };
    return await ports.serializable(async tx => {
      const preview = await tx.loadPreview(request.previewRef);
      if (!preview || preview.ref !== request.previewRef ||
          preview.actor.principalRef !== actor.principalRef || preview.actor.sessionRef !== actor.sessionRef ||
          !await tx.authorize(actor, preview.ownerId, preview.intent.action, ports.now())) {
        return { outcome: 'forbidden' };
      }
      const previous = await tx.findReceipt(actor.principalRef, request.idempotencyKey);
      if (previous) {
        return previous.previewRef === preview.ref
          ? { outcome: 'committed', receiptRef: previous.ref }
          : { outcome: 'conflict' };
      }
      const target = await tx.lockTarget(preview.ownerId);
      if (!target || target.ownerId !== preview.ownerId || preview.expectedVersion !== target.version) {
        return { outcome: 'conflict' };
      }
      const now = ports.now();
      if (!Number.isSafeInteger(now) || !Number.isSafeInteger(preview.issuedAtMs) ||
          !Number.isSafeInteger(preview.validUntilMs) || preview.issuedAtMs > now ||
          preview.validUntilMs <= now || preview.validUntilMs - preview.issuedAtMs > maxPreviewAgeMs) {
        return { outcome: 'conflict' };
      }
      const decision = await previewMemberEntitlement(target, preview.intent, now, ports.maxGrantMs);
      if (decision.outcome !== 'proposed') return { outcome: 'conflict' };
      const beforeWrite = ports.now();
      if (beforeWrite < now || beforeWrite >= preview.validUntilMs ||
          !await tx.authorize(actor, preview.ownerId, preview.intent.action, beforeWrite)) {
        return { outcome: 'forbidden' };
      }
      const receipt = await tx.record({ preview, key: request.idempotencyKey, target, next: decision.next });
      if (!receipt.ref || receipt.previewRef !== preview.ref) throw Error('Invalid transaction receipt');
      return { outcome: 'committed', receiptRef: receipt.ref };
    });
  } catch {
    return { outcome: 'unavailable' };
  }
}
