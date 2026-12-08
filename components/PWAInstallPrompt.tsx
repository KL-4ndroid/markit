'use client';
import { APP_BRAND } from '@/lib/app-brand';

import { useEffect, useState } from 'react';
import { X, Download, Share } from 'lucide-react';
import { AppDialog } from '@/components/ui/AppDialog';
import { type CoordinatedOverlayProps } from '@/components/global-overlays/overlay-types';

/**
 * PWA 安裝提示組件
 * 支援 iOS 和 Android 的安裝引導
 * 只在第一次訪問時自動顯示，之後需要從設置頁面手動觸發
 */
interface PWAInstallPromptProps extends CoordinatedOverlayProps {
  manualTrigger?: boolean;
}

export function PWAInstallPrompt({
  manualTrigger = false,
  isSuppressed = false,
  onVisibilityChange,
}: PWAInstallPromptProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'desktop' | null>(null);

  useEffect(() => {
    onVisibilityChange?.(showPrompt && platform !== null);
  }, [onVisibilityChange, platform, showPrompt]);

  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);

  useEffect(() => {
    // 檢查是否已安裝
    const isInstalled = window.matchMedia('(display-mode: standalone)').matches ||
                       (window.navigator as any).standalone ||
                       document.referrer.includes('android-app://');

    if (isInstalled) {
      return;
    }

    // 檢測平台
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(userAgent);
    const isAndroid = /android/.test(userAgent);
    const isInStandaloneMode = ('standalone' in window.navigator) && (window.navigator as any).standalone;

    if (isIOS && !isInStandaloneMode) {
      setPlatform('ios');
    } else if (isAndroid) {
      setPlatform('android');
    } else {
      setPlatform('desktop');
    }

    // Android/Desktop: 監聽安裝提示事件
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setPlatform('android');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    let promptTimer: ReturnType<typeof setTimeout> | undefined;
    // 只在第一次訪問時自動顯示
    if (!manualTrigger) {
      const hasShownBefore = localStorage.getItem('pwa-install-first-shown');
      
      if (!hasShownBefore) {
        // 第一次訪問，延遲 3 秒顯示
        promptTimer = setTimeout(() => {
          setShowPrompt(true);
          localStorage.setItem('pwa-install-first-shown', 'true');
        }, 3000);
      }
    } else {
      // 手動觸發（從設置頁面）
      setShowPrompt(true);
    }

    return () => {
      if (promptTimer !== undefined) clearTimeout(promptTimer);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, [manualTrigger]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;

    // 顯示安裝提示
    deferredPrompt.prompt();

    // 等待用戶選擇
    await deferredPrompt.userChoice;

    setDeferredPrompt(null);
    setShowPrompt(false);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
  };

  if (!showPrompt || isSuppressed) return null;

  // iOS 安裝引導
  if (platform === 'ios') {
    return (
      <AppDialog open title={`將${APP_BRAND.name}加到主畫面`} size="sm" fitVisibleViewport onClose={handleDismiss}>
          <p className="text-sm text-muted-foreground mb-6">
            加入後可直接從主畫面開啟{APP_BRAND.name}。
          </p>

          <div className="space-y-4 mb-6">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center text-sm font-medium">
                1
              </div>
              <div className="flex-1">
                <p className="text-sm text-foreground">
                  點擊底部的 <Share className="w-4 h-4 inline text-foreground" /> <strong>分享</strong> 按鈕
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center text-sm font-medium">
                2
              </div>
              <div className="flex-1">
                <p className="text-sm text-foreground">
                  向下滾動並選擇 <strong>「加入主畫面」</strong>
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center text-sm font-medium">
                3
              </div>
              <div className="flex-1">
                <p className="text-sm text-foreground">
                  點擊右上角的 <strong>「加入」</strong> 完成安裝
                </p>
              </div>
            </div>
          </div>

          <div className="bg-cat-clothing rounded-xl p-4">
            <p className="text-xs text-muted-foreground">
              💡 加入主畫面後，點一下圖示即可開啟。
            </p>
          </div>

          <button
            onClick={handleDismiss}
            className="min-h-11 w-full mt-4 px-6 py-3 rounded-2xl bg-soft-pink text-foreground hover:bg-soft-pink/80 transition-colors font-medium"
          >
            我知道了
          </button>
      </AppDialog>
    );
  }

  // Android/Desktop 安裝提示
  if (platform === 'android' || platform === 'desktop') {
    return (
      <div role="region" aria-label="安裝應用程式" className="fixed bottom-20 left-4 right-4 z-dialog max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain sm:left-auto sm:right-4 sm:max-w-md">
        <div className="japanese-surface-card p-6">
          <div className="flex flex-wrap items-start gap-3">
            <div className="flex-shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center">
              <Download className="w-6 h-6 text-white" />
            </div>

            <div className="min-w-0 flex-1 basis-32">
              <h3 className="text-base font-medium text-foreground mb-1">
                安裝{APP_BRAND.name}
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                安裝到您的裝置，享受更快速的啟動和離線使用！
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleInstall}
                  disabled={!deferredPrompt}
                  className="min-h-11 flex-1 px-4 py-2 disabled:opacity-50 rounded-xl bg-primary text-white hover:bg-primary/85 transition-colors font-medium text-sm"
                >
                  立即安裝
                </button>
                <button
                  onClick={handleDismiss}
                  className="min-h-11 px-4 py-2 rounded-xl bg-soft-pink text-muted-foreground hover:bg-soft-pink/80 transition-colors font-medium text-sm"
                >
                  稍後
                </button>
              </div>
            </div>

            <button
              onClick={handleDismiss}
              aria-label="關閉安裝提示"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full hover:bg-soft-pink transition-colors"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
