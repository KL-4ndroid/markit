/**
 * Markit design tokens — 版面層 token（間距/字階/圓角/觸控）。
 * 色彩 token 的唯一來源是 app/globals.css 的 CSS 變數 + tailwind.config.ts，
 * 本檔只以 var() 引用，不複製色值，避免兩處漂移。規則見根目錄 DESIGN.md。
 */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, '2xl': 24, '3xl': 32, '4xl': 40, '5xl': 48 } as const;
export const pagePadding = { mobile: 16, tablet: 24, desktop: 32, maxContentWidth: 1152 } as const;
export const typeScale = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30 } as const;
export const radius = { sm: 12, control: 16, card: 24, dialog: 24 } as const;
export const touchTarget = { min: 44, primaryButtonHeight: 48, listRowMinHeight: 52 } as const;
export const colorVar = {
  primary: 'rgb(var(--brand-primary))', secondary: 'rgb(var(--brand-secondary))',
  background: 'rgb(var(--brand-background))', card: 'rgb(var(--brand-card))',
  foreground: 'rgb(var(--brand-foreground))', mutedForeground: 'rgb(var(--brand-muted-foreground))',
  danger: 'rgb(var(--brand-danger))', warn: 'rgb(var(--brand-warn))', info: 'rgb(var(--brand-info))',
} as const;
export const breakpoints = { sm: 640, md: 768, lg: 1024 } as const;
export const motion = {
  duration: { fast: 120, base: 200, slow: 320 },
  easing: { enter: 'cubic-bezier(0, 0, 0.2, 1)', exit: 'cubic-bezier(0.4, 0, 1, 1)', standard: 'cubic-bezier(0.2, 0, 0, 1)' },
} as const;
