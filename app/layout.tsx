import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ToastProvider } from '@/app/components/ToastProvider';
import CapacitorBootstrap from '@/app/components/CapacitorBootstrap';
import ParentThemeColorMeta from '@/app/components/ParentThemeColorMeta';
import { getParentThemeInitScript } from '@/app/lib/parent-theme';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#09090b',
};

export const metadata: Metadata = {
  title: 'Staged',
  description: 'Open-source theater & performing arts production hub',
  icons: {
    icon: '/logo.svg',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: getParentThemeInitScript() }}
        />
      </head>
      <body
        className="bg-zinc-950 text-zinc-100 min-h-screen antialiased font-sans"
        suppressHydrationWarning={true}
      >
        <CapacitorBootstrap />
        <ParentThemeColorMeta />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
