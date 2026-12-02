'use client';

import './globals.css';
import { Inter, JetBrains_Mono } from 'next/font/google';
import RouteErrorScreen from '@/app/components/RouteErrorScreen';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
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
