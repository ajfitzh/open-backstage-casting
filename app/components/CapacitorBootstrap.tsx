"use client";

import { useEffect } from "react";
import {
  enrollNativeBiometricSession,
  initNativeStatusBar,
  isNativeCapacitor,
  registerNativeDeepLinkAuthListener,
} from "@/app/lib/capacitor-native";

const PUBLIC_AUTH_PATHS = ["/login", "/signup", "/forgot-password", "/reset-password"];

function isOnTenantSubdomain(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  if (host === "open-backstage.org" || host === "www.open-backstage.org" || host === "localhost") {
    return false;
  }
  return host.endsWith(".open-backstage.org") || host.endsWith(".localhost");
}

export default function CapacitorBootstrap() {
  useEffect(() => {
    if (!isNativeCapacitor()) return;

    void initNativeStatusBar();
    let cleanup: (() => void) | undefined;
    void registerNativeDeepLinkAuthListener().then((fn) => {
      cleanup = fn;
    });

    // Silently enroll/refresh the iOS Keychain Face ID token once per app session
    // whenever the user is authenticated inside a tenant workspace.
    const pathname = window.location.pathname || "/";
    const isAuthPage = PUBLIC_AUTH_PATHS.some((p) => pathname.startsWith(p));
    if (isOnTenantSubdomain() && !isAuthPage) {
      const cacheKey = `thespis_bio_enrolled_${window.location.hostname}`;
      if (!sessionStorage.getItem(cacheKey)) {
        void enrollNativeBiometricSession().then((ok) => {
          if (ok) sessionStorage.setItem(cacheKey, "1");
        });
      }
    }

    return () => {
      cleanup?.();
    };
  }, []);

  return null;
}
