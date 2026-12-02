'use client';

import './globals.css';
import RouteErrorScreen from '@/app/components/RouteErrorScreen';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-zinc-950 text-zinc-100 min-h-screen antialiased font-sans">
        <RouteErrorScreen
          error={error}
          reset={reset}
          fallbackHref="/"
          fallbackLabel="Back to Dashboard"
          useAnchor
        />
      </body>
    </html>
  );
}
