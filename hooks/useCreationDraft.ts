'use client';

import { useEffect, useRef, useState } from 'react';
import { clearFormData, loadFormData, saveFormData } from '@/lib/form-autosave';
import { scheduleFormDraftSave } from '@/lib/form-draft-scheduler';
import { getLifecyclePort } from '@/lib/platform/lifecycle-capability';

// Mount once per open owner editor, keyed by actor. Never persist permissions,
// confirmation state, attachments or a command to replay.
export function useCreationDraft<T extends object>(
  kind: 'add-product' | 'weekly-schedule',
  ownerId: string,
  initial: () => T,
  accepts: (data: unknown) => data is T,
) {
  const [session] = useState(() => {
    const id = kind + ':' + ownerId;
    const empty = initial();
    const saved = loadFormData(id);
    const restored = saved?.formId === id && accepts(saved.data) ? saved.data : null;
    return { id, empty, restored };
  });
  const [values, setValues] = useState<T>(session.restored ?? session.empty);
  const [failed, setFailed] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const finished = useRef(false);
  const pending = useRef<(() => boolean) | null>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(session.empty);

  useEffect(() => {
    if (finished.current || values === session.restored) return;
    if (!dirty) {
      pending.current = null;
      if (values !== session.empty) clearFormData(session.id);
      setFailed(false);
      return;
    }
    const save = () => saveFormData(session.id, values);
    pending.current = save;
    return scheduleFormDraftSave(() => {
      if (finished.current) return;
      const ok = save();
      if (ok) pending.current = null;
      setFailed(!ok);
    }, getLifecyclePort());
  }, [values, dirty, session]);

  // An entitlement change may remove the editor before the debounce expires.
  useEffect(() => () => {
    if (!finished.current) pending.current?.();
  }, []);

  const complete = () => {
    finished.current = true;
    pending.current = null;
    clearFormData(session.id);
  };

  function keep() {
    if (!saveFormData(session.id, values)) {
      setFailed(true);
      return false;
    }
    finished.current = true;
    pending.current = null;
    return true;
  }

  return {
    values, setValues, dirty, restored: !!session.restored, failed,
    confirmClose, setConfirmClose, keep, complete,
  };
}
