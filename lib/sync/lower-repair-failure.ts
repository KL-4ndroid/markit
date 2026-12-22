export function classifyLowerRepairFailure(error: unknown) {
 const e = error as { name?: string; message?: string; inner?: { name?: string } } | null;
 const names = [e?.name, e?.inner?.name];
 switch(e?.message) {
 case 'Owner projection repair scope changed': return 'lower-repair-scope' as const;
 case 'Owner projection repair access changed': return 'lower-repair-access' as const;
 case 'Owner projection repair history incomplete': return 'lower-repair-history' as const;
 case 'Owner projection repair state changed': return 'lower-repair-state' as const;
 case 'Owner projection repair postcheck failed': return 'lower-repair-postcheck' as const;
 }
 if(names.some(n=>['TransactionInactiveError','PrematureCommitError','AbortError','TimeoutError','InvalidStateError'].includes(n ?? ''))) return 'lower-repair-transaction' as const;
 if(names.includes('QuotaExceededError')) return 'lower-repair-quota' as const;
 if(names.some(n=>['DataError','DataCloneError','ConstraintError','TypeError'].includes(n ?? ''))) return 'lower-repair-data' as const;
 if(names.includes('BulkError')) return 'lower-repair-bulk' as const;
 return 'lower-repair-unknown' as const;
}
