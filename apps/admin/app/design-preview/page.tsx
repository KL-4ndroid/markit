import { notFound } from 'next/navigation';
import { DesignPreview } from './preview';

export const dynamic = 'force-dynamic';

// This design-only surface is never available under a production build.
// No query, cookie, request header or user-selectable permission can enable it.
export default function PreviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <DesignPreview />;
}
