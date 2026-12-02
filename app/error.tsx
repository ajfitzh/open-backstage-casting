'use client';

import RouteErrorScreen from '@/app/components/RouteErrorScreen';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorScreen
      error={error}
      reset={reset}
      fallbackHref="/"
      fallbackLabel="Back to Dashboard"
    />
  );
}
