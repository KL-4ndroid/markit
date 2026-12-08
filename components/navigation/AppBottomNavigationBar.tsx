'use client';

import Link from 'next/link';

import { AppNavigationIcon } from '@/components/navigation/AppNavigationIcon';
import type {
  AppNavigationItem,
  AppNavigationItemId,
} from '@/lib/navigation/app-navigation';

interface AppBottomNavigationBarProps {
  items: readonly AppNavigationItem[];
  activeItemId: AppNavigationItemId;
  onSelect?: (itemId: AppNavigationItemId) => void;
  visible?: boolean;
  showOnDesktop?: boolean;
  /** Opt in only for the authenticated AppChrome layout. */
  fitMobileShell?: boolean;
}

function NavigationItemContent({
  item,
  active,
}: {
  item: AppNavigationItem;
  active: boolean;
}) {
  return (
    <>
      <span
        className={`flex h-8 min-w-10 items-center justify-center rounded-control px-2 transition-colors ${
          active
            ? 'scale-105 bg-primary text-white shadow-atelier-key'
            : 'bg-transparent text-atelier-muted group-hover:bg-soft-pink group-hover:text-atelier-ink'
        }`}
      >
        <AppNavigationIcon itemId={item.id} />
      </span>
      <span className={`text-xs ${active ? 'font-semibold text-primary' : 'text-atelier-muted'}`}>
        {item.label}
      </span>
      {active && <span className="absolute bottom-0 h-1 w-1 rounded-full bg-atelier-clay" aria-hidden="true" />}
    </>
  );
}

export function AppBottomNavigationBar({
  items,
  activeItemId,
  onSelect,
  visible = true,
  showOnDesktop = false,
  fitMobileShell = false,
}: AppBottomNavigationBarProps) {
  // React 18 forwards inert as an unknown HTML attribute: a boolean is
  // dropped at runtime even though the JSX type accepts it. Presence of the
  // empty string enables native inert; undefined removes it on reopening.
  // Revisit this bridge when upgrading to React 19.
  const inertAttribute = visible ? undefined : ('' as unknown as boolean);
  const itemClassName = 'group relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-control transition-colors';

  return (
    <nav
      aria-label="主要導覽"
      aria-hidden={!visible || undefined}
      inert={inertAttribute}
      data-navigation-visible={visible ? 'true' : 'false'}
      className={`fixed bottom-0 left-0 right-0 z-navigation border-t border-primary/10 bg-atelier-paper/95 shadow-[0_-10px_30px_rgb(123_159_166_/_0.10)] backdrop-blur-md ${showOnDesktop ? '' : 'lg:hidden'} ${
        fitMobileShell ? 'app-bottom-navigation-fit' : 'px-2 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2.5'
      } ${visible ? '' : 'invisible pointer-events-none'}`}
    >
      <div className="app-bottom-navigation-items mx-auto flex max-w-lg items-stretch justify-around">
        {items.map(item => {
          const active = activeItemId === item.id;

          if (onSelect) {
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(item.id)}
                className={itemClassName}
              >
                <NavigationItemContent item={item} active={active} />
              </button>
            );
          }

          return (
            <Link
              key={item.id}
              href={item.path}
              aria-current={active ? 'page' : undefined}
              className={itemClassName}
            >
              <NavigationItemContent item={item} active={active} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
