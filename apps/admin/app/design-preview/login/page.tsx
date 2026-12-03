import { notFound } from 'next/navigation';
import { LoginPreview } from './preview';
import './preview.css';

export const dynamic = 'force-dynamic';

// Local design preview only. No query or runtime flag enables it in production.
export default function LoginPreviewPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <LoginPreview />;
}
