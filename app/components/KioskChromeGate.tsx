"use client";

import React, { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function KioskChromeGateInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isKioskPath = Boolean(
    pathname?.includes("/stage-feed") ||
      pathname?.includes("/stage-clock") ||
      pathname?.includes("/captions")
  );
  const isKiosk = isKioskPath && searchParams?.get("kiosk") === "1";

  if (isKiosk) return null;
  return <>{children}</>;
}

/**
 * Hides workspace navigation chrome (sidebar, header, banners, intercom bar)
 * when a dedicated greenroom/lobby/supertitles TV loads `?kiosk=1`.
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
