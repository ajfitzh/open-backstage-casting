"use client";

import React, { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function KioskChromeGateInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isKiosk =
    Boolean(pathname?.includes("/stage-feed")) &&
    searchParams?.get("kiosk") === "1";

  if (isKiosk) return null;
  return <>{children}</>;
}

/**
 * Hides workspace navigation chrome (sidebar, header, banners, intercom bar)
 * when a dedicated greenroom/lobby TV box loads `/stage-feed?kiosk=1`.
 */
export default function KioskChromeGate({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<>{children}</>}>
      <KioskChromeGateInner>{children}</KioskChromeGateInner>
    </Suspense>
  );
}
