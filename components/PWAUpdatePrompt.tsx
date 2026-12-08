/**
 * PWA 更新提示組件
 * 當有新版本可用時，顯示友好的更新提示
 */

'use client';
import { APP_BRAND } from '@/lib/app-brand';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppDialog } from '@/components/ui/AppDialog';
import { type CoordinatedOverlayProps } from '@/components/global-overlays/overlay-types';
import { getAppPlatform } from '@/lib/platform';

export function PWAUpdatePrompt({
  isSuppressed = false,
  onVisibilityChange,
}: CoordinatedOverlayProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    onVisibilityChange?.(showPrompt);
  }, [onVisibilityChange, showPrompt]);

  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);

  useEffect(() => {
    if (getAppPlatform().kind !== 'web' || !('serviceWorker' in navigator)) return;
    const serviceWorker = navigator.serviceWorker;
    let disposed = false;
    let refreshing = false;
    let registration: ServiceWorkerRegistration | null = null;
    let worker: ServiceWorker | null = null;
    let checkInterval: ReturnType<typeof setInterval> | undefined;

    const onStateChange = () => {
      if (!disposed && worker?.state === 'installed' && serviceWorker.controller) setShowPrompt(true);
    };
    const onUpdateFound = () => {
      worker?.removeEventListener('statechange', onStateChange);
      worker = registration?.installing ?? null;
      worker?.addEventListener('statechange', onStateChange);
    };
    const onControllerChange = () => {
      if (!disposed && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    serviceWorker.addEventListener('controllerchange', onControllerChange);
    void serviceWorker.ready.then(reg => {
      if (disposed) return;
      registration = reg;
      setRegistration(reg);
      reg.addEventListener('updatefound', onUpdateFound);
      onUpdateFound();
      if (reg.waiting && serviceWorker.controller) setShowPrompt(true);
      checkInterval = setInterval(() => { void reg.update().catch(() => undefined); }, 30 * 60 * 1000);
    }).catch(() => undefined);

    return () => {
      disposed = true;
      serviceWorker.removeEventListener('controllerchange', onControllerChange);
      registration?.removeEventListener('updatefound', onUpdateFound);
      worker?.removeEventListener('statechange', onStateChange);
      if (checkInterval !== undefined) clearInterval(checkInterval);
    };
  }, []);

  const handleUpdate = () => {
    if (!registration || !registration.waiting) return;

    setIsUpdating(true);

    // 告訴新的 SW 跳過等待
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });

    // 等待控制權變更後會自動重新載入
  };

  const handleDismiss = () => {
    setShowPrompt(false);
  };

  if (!showPrompt || isSuppressed) {
    return null;
  }

  return (
    <AppDialog open title="發現新版本！" size="sm" fitVisibleViewport
      onClose={handleDismiss} dismissible={!isUpdating}>
      <div className="space-y-4 text-center">
        <p className="text-sm leading-6 text-muted-foreground">{APP_BRAND.name}有新版本可用，包含功能改進和錯誤修復。</p>
          {/* 按鈕組 */}
          <div className="space-y-3">
            {/* 立即更新按鈕 */}
            <button
              onClick={handleUpdate}
              disabled={isUpdating}
              className="min-h-11 w-full bg-gradient-to-r from-primary to-primary/85 text-white px-6 py-4 rounded-2xl font-medium hover:shadow-lg hover:shadow-primary/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isUpdating ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>更新中...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-5 h-5" />
                  <span>立即更新</span>
                </>
              )}
            </button>

            {/* 稍後提醒按鈕 */}
            <button
              onClick={handleDismiss}
              disabled={isUpdating}
              className="min-h-11 w-full bg-neutral-alt text-muted-foreground px-6 py-4 rounded-2xl font-medium hover:bg-border-hairline transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              稍後提醒
            </button>
          </div>


        <p className="text-xs text-muted-foreground" role="status">{isUpdating ? '正在等待新版接管，請保持此頁開啟。' : '請在方便時更新。'}</p>
      </div>
    </AppDialog>
  );
}
