'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Home, RotateCcw } from 'lucide-react';

type RouteErrorScreenProps = {
  error: Error & { digest?: string };
  reset: () => void;
  fallbackHref: string;
  fallbackLabel?: string;
  /** Use a full navigation when the App Router itself may be unavailable. */
  useAnchor?: boolean;
};

export default function RouteErrorScreen({
  error,
  reset,
  fallbackHref,
  fallbackLabel = 'Back to Dashboard',
  useAnchor = false,
}: RouteErrorScreenProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const homeHref = '/';
  const showHomeLink = fallbackHref !== homeHref;

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-6 font-sans text-white">
      <div className="max-w-md w-full text-center space-y-8 animate-in fade-in zoom-in-95 duration-500">
        <div className="relative">
          <h1 className="text-7xl md:text-9xl font-black text-zinc-900 tracking-tighter select-none">
            500
          </h1>
        </div>

        <div className="space-y-3 relative z-10 -mt-12 md:-mt-16" role="alert">
          <h2 className="text-2xl md:text-3xl font-black uppercase italic tracking-tighter text-zinc-100">
            Hold, Please.
          </h2>
          <p className="text-zinc-500 font-medium text-sm md:text-base leading-relaxed max-w-sm mx-auto">
            This page hit a snag before it could finish. Try again, or head back and pick up where you left off.
          </p>
          {error.digest ? (
            <p className="text-zinc-600 font-medium text-[10px] uppercase tracking-widest">
              Reference {error.digest}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 pt-4 max-w-xs mx-auto">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-black py-4 rounded-xl transition-all uppercase tracking-widest text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20"
          >
            <RotateCcw size={16} /> Try again
          </button>

          {useAnchor ? (
            <a
              href={fallbackHref}
              className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold py-4 rounded-xl transition-all uppercase tracking-widest text-[10px] border border-white/5 flex items-center justify-center gap-2"
            >
              <Home size={16} /> {fallbackLabel}
            </a>
          ) : (
            <Link
              href={fallbackHref}
              className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold py-4 rounded-xl transition-all uppercase tracking-widest text-[10px] border border-white/5 flex items-center justify-center gap-2"
            >
              <Home size={16} /> {fallbackLabel}
            </Link>
          )}

          {showHomeLink ? (
            useAnchor ? (
              <a
                href={homeHref}
                className="w-full text-zinc-500 hover:text-zinc-300 font-bold py-2 transition-all uppercase tracking-widest text-[10px]"
              >
                Open Backstage Home
              </a>
            ) : (
              <Link
                href={homeHref}
                className="w-full text-zinc-500 hover:text-zinc-300 font-bold py-2 transition-all uppercase tracking-widest text-[10px]"
              >
                Open Backstage Home
              </Link>
            )
          ) : null}

          {process.env.NODE_ENV === 'development' && (
            <Link
              href="/sandbox"
              className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 font-bold py-4 rounded-xl transition-all uppercase tracking-widest text-[10px] border border-white/5"
            >
              Open E2E Sandbox
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
