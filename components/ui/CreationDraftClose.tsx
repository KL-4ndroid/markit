'use client';

import { AppDialog } from './AppDialog';
import { Button } from './Button';

export function CreationDraftClose({ draft, onClose, hasPhoto = false }: {
  draft: {
    confirmClose: boolean;
    setConfirmClose: (value: boolean) => void;
    keep: () => boolean;
    complete: () => void;
    failed: boolean;
  };
  onClose: () => void;
  hasPhoto?: boolean;
}) {
  return (
    <AppDialog
      open={draft.confirmClose}
      onClose={() => draft.setConfirmClose(false)}
      title="保留尚未完成的草稿？"
      description="可在 30 分鐘內回到同一分頁，重新開啟表單繼續編輯。"
      size="sm"
      layer="critical"
      fitVisibleViewport
      footer={(
        <>
          <Button variant="ghost" onClick={() => draft.setConfirmClose(false)} data-local-draft="">繼續編輯</Button>
          <Button variant="secondary" onClick={() => { if (draft.keep()) onClose(); }} data-local-draft="">保留草稿</Button>
          <Button variant="danger" onClick={() => { draft.complete(); onClose(); }} data-local-draft="">捨棄草稿</Button>
        </>
      )}
    >
      {draft.failed && <p role="alert">暫時無法儲存草稿。請重試或繼續編輯。</p>}
      <p className="text-sm leading-6 text-muted-foreground">
        {hasPhoto ? '草稿只保留欄位內容，封面照片需要重新選取。' : '捨棄後會清除此分頁的草稿。'}
      </p>
    </AppDialog>
  );
}
