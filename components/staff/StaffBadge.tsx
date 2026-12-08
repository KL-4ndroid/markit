/**
 * 員工身份標籤
 * 
 * 顯示在頂部 Header，標識當前為員工模式
 */

'use client';

import { UserCircle } from 'lucide-react';

interface StaffBadgeProps {
  tone?: 'inverse' | 'default';
  /** Preserve the exact badge geometry without exposing a loading label. */
  placeholder?: boolean;
}

export function StaffBadge({ tone = 'inverse', placeholder = false }: StaffBadgeProps) {
  const classes = tone === 'inverse'
    ? (placeholder ? 'bg-white/20 text-transparent' : 'bg-white/20 text-white')
    : (placeholder ? 'border border-transparent bg-white/20 text-transparent' : 'border border-primary/15 bg-primary/10 text-primary');

  return (
    <div aria-hidden={placeholder || undefined} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${classes}`}>
      <UserCircle className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="text-xs font-medium">員工模式</span>
    </div>
  );
}
