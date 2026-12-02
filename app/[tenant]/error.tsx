'use client';

import { useParams } from 'next/navigation';
import RouteErrorScreen from '@/app/components/RouteErrorScreen';

export default function TenantError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams<{ tenant?: string | string[] }>();
  const tenant = Array.isArray(params?.tenant) ? params.tenant[0] : params?.tenant;
  const fallbackHref = tenant ? `/${tenant}` : '/';

  return (
    <RouteErrorScreen
      error={error}
      reset={reset}
      fallbackHref={fallbackHref}
      fallbackLabel="Back to Dashboard"
    />
  );
}
