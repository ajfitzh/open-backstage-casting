"use client";

import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

export interface BiometricStatus {
  available: boolean;
  biometryType: "faceId" | "touchId" | "opticId" | "biometrics" | "none";
  hasSavedSession: boolean;
  savedTenant: string;
  savedOrgName: string;
  savedEmail: string;
}

interface BiometricAuthResult {
  success: boolean;
  token?: string;
  tenant?: string;
  orgName?: string;
  email?: string;
  cancelled?: boolean;
  error?: string;
}

interface NativeAppleSignInResult {
  success: boolean;
  identityToken?: string;
  authorizationCode?: string;
  user?: string;
  email?: string;
  fullName?: string;
  cancelled?: boolean;
  error?: string;
}

interface ThespisAuthPluginInterface {
  checkBiometrics(): Promise<BiometricStatus>;
  saveSession(options: {
    token: string;
    tenant: string;
    orgName: string;
    email: string;
  }): Promise<{ saved: boolean }>;
  authenticateWithBiometrics(options: {
    reason?: string;
  }): Promise<BiometricAuthResult>;
  clearSession(): Promise<{ cleared: boolean }>;
  signInWithApple(): Promise<NativeAppleSignInResult>;
}

// Compatibility contract: keep the historical native bridge name stable so
// existing iOS builds and upgrades continue to resolve the registered plugin.
const ThespisAuth = registerPlugin<ThespisAuthPluginInterface>("ThespisAuth");

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => {};

export function useIsNativeCapacitor(): boolean {
  return useSyncExternalStore(noopSubscribe, isNativeCapacitor, () => false);
}

export async function initNativeStatusBar(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({ style: Style.Dark });
    if (Capacitor.getPlatform() === "android") {
      await StatusBar.setBackgroundColor({ color: "#081124" });
    }
  } catch {
    // Ignore when running outside native shell
  }
}

export async function triggerHaptic(
  kind: "light" | "medium" | "success" | "error" = "light"
): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
    if (kind === "success") {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (kind === "error") {
      await Haptics.notification({ type: NotificationType.Error });
    } else {
      await Haptics.impact({
        style: kind === "medium" ? ImpactStyle.Medium : ImpactStyle.Light,
      });
    }
  } catch {
    // Ignore when haptics are unavailable
  }
}

export async function checkNativeBiometrics(): Promise<BiometricStatus | null> {
  if (!isNativeCapacitor()) return null;
  try {
    return await ThespisAuth.checkBiometrics();
  } catch {
    return null;
  }
}

/**
 * Silently mints a 90-day biometric device token for the active tenant session
 * and stores it in the iOS Keychain so future launches unlock straight into the
 * workspace with Face ID.
 */
export async function enrollNativeBiometricSession(): Promise<boolean> {
  if (!isNativeCapacitor()) return false;
  try {
    const res = await fetch("/api/auth/native-token", {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      token?: string;
      tenant?: string;
      orgName?: string;
      email?: string;
    };
    if (!data.token || !data.tenant) return false;

    await ThespisAuth.saveSession({
      token: data.token,
      tenant: data.tenant,
      orgName: data.orgName || data.tenant,
      email: data.email || "",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Prompts Face ID / Touch ID / Passcode, reads the Keychain device token, and
 * exchanges it over HTTPS POST for a fresh 60-second workspace handoff URL.
 */
export async function unlockWithNativeBiometrics(reason?: string): Promise<{
  success: boolean;
  launchUrl?: string;
  cancelled?: boolean;
  error?: string;
}> {
  if (!isNativeCapacitor()) {
    return { success: false, error: "Not running in native app." };
  }

  try {
    const authResult = await ThespisAuth.authenticateWithBiometrics({
      reason: reason || "Unlock your Staged workspace",
    });

    if (!authResult.success || !authResult.token || !authResult.tenant) {
      return {
        success: false,
        cancelled: authResult.cancelled,
        error: authResult.error || "Biometric authentication failed.",
      };
    }

    // Always post to the same origin to avoid WKWebView CORS preflight failures
    // when unlocking from a tenant subdomain (e.g. cytfred.open-backstage.org).
    const res = await fetch("/api/auth/biometric-exchange", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: authResult.token,
        tenant: authResult.tenant,
      }),
    });

    const payload = (await res.json()) as { launchUrl?: string; error?: string };
    if (!res.ok || !payload.launchUrl) {
      if (res.status === 401 || res.status === 403) {
        await clearNativeBiometricSession();
      }
      return {
        success: false,
        error: payload.error || "Saved session expired. Please sign in again.",
      };
    }

    await triggerHaptic("success");
    return { success: true, launchUrl: payload.launchUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not unlock with Face ID.",
    };
  }
}

export async function clearNativeBiometricSession(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await ThespisAuth.clearSession();
  } catch {
    // Ignore
  }
}

/**
 * Triggers Apple's native iOS Sign in with Apple sheet (ASAuthorizationAppleIDProvider)
 * and exchanges the verified Apple identityToken for a workspace handoff URL.
 */
export async function startNativeAppleSignIn(tenant?: string): Promise<{
  success: boolean;
  launchUrl?: string;
  cancelled?: boolean;
  error?: string;
}> {
  if (!isNativeCapacitor()) {
    return { success: false, error: "Not running in native iOS app." };
  }

  try {
    const appleResult = await ThespisAuth.signInWithApple();
    if (!appleResult.success || !appleResult.identityToken) {
      return {
        success: false,
        cancelled: appleResult.cancelled,
        error: appleResult.cancelled
          ? undefined
          : appleResult.error || "Sign in with Apple failed.",
      };
    }

    // Always post to the same origin to avoid WKWebView CORS failures on subdomains.
    const res = await fetch("/api/auth/apple-native", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityToken: appleResult.identityToken,
        fullName: appleResult.fullName || undefined,
        tenant: tenant || undefined,
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      launchUrl?: string;
      error?: string;
    };

    if (!res.ok || !payload.launchUrl) {
      return {
        success: false,
        error: payload.error || "Could not complete Sign in with Apple.",
      };
    }

    await triggerHaptic("success");
    return { success: true, launchUrl: payload.launchUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Sign in with Apple failed.",
    };
  }
}

/**
 * Opens an external checkout URL (such as Stripe Checkout) in Apple's in-app
 * SFSafariViewController so native Apple Pay is available on iOS (WKWebView blocks Apple Pay).
 */
export async function openNativeCheckoutUrl(
  url: string,
  onClosed?: () => void
): Promise<void> {
  if (!isNativeCapacitor()) {
    window.location.assign(url);
    return;
  }
  const { Browser } = await import("@capacitor/browser");
  let listenerHandle: { remove: () => Promise<void> } | null = null;
  if (onClosed) {
    listenerHandle = await Browser.addListener("browserFinished", () => {
      onClosed();
      void listenerHandle?.remove();
    });
  }
  await Browser.open({
    url,
    presentationStyle: "popover",
    toolbarColor: "#081124",
  });
}

/**
 * Opens Google OAuth inside Apple's in-app SFSafariViewController so Google allows
 * OAuth (unlike embedded WKWebView) and shares iOS Safari's saved Google session.
 * When OAuth completes, /api/auth/mobile-complete bounces back via `openbackstage://auth/callback`.
 */
export async function startNativeGoogleSignIn(
  tenant?: string,
  onSheetClosed?: () => void
): Promise<void> {
  if (!isNativeCapacitor()) return;
  const { Browser } = await import("@capacitor/browser");

  // Always launch Google OAuth on the canonical production host (www.open-backstage.org)
  // so every tenant uses one Authorized Redirect URI in Google Cloud Console and avoids
  // apex->www 307 redirects. /api/auth/mobile-complete bounces back via openbackstage://.
  const origin = window.location.host.includes("open-backstage.org")
    ? "https://www.open-backstage.org"
    : window.location.origin;
  const url = tenant
    ? `${origin}/api/auth/mobile-google?tenant=${encodeURIComponent(tenant)}`
    : `${origin}/api/auth/mobile-google`;

  let listenerHandle: { remove: () => Promise<void> } | null = null;
  if (onSheetClosed) {
    listenerHandle = await Browser.addListener("browserFinished", () => {
      onSheetClosed();
      void listenerHandle?.remove();
    });
  }

  await Browser.open({
    url,
    presentationStyle: "popover",
    toolbarColor: "#081124",
  });
}

/**
 * Listens for `openbackstage://auth/callback?...` deep links returning from
 * SFSafariViewController, dismisses the sheet, and completes the NextAuth session
 * inside the app's WKWebView via /api/auth/handoff.
 */
export async function registerNativeDeepLinkAuthListener(): Promise<() => void> {
  if (!isNativeCapacitor()) return () => {};

  const { App } = await import("@capacitor/app");
  const { Browser } = await import("@capacitor/browser");

  const handle = await App.addListener("appUrlOpen", async ({ url }) => {
    if (!url || !url.startsWith("openbackstage://auth/callback")) return;

    try {
      await Browser.close();
    } catch {
      // Sheet may already be dismissed
    }

    try {
      const parsed = new URL(url);
      const token = parsed.searchParams.get("token");
      const tenant = parsed.searchParams.get("tenant");
      const error = parsed.searchParams.get("error");

      if (error || !token) {
        window.location.href = `/login?error=${encodeURIComponent(error || "GoogleAuthFailed")}`;
        return;
      }

      const currentHost = window.location.host;
      let targetOrigin = window.location.origin;

      if (tenant && !currentHost.startsWith(`${tenant}.`)) {
        if (currentHost.includes("open-backstage.org")) {
          targetOrigin = `https://${tenant}.open-backstage.org`;
        } else if (currentHost.includes("localhost")) {
          const port = window.location.port ? `:${window.location.port}` : "";
          targetOrigin = `${window.location.protocol}//${tenant}.localhost${port}`;
        }
      }

      window.location.href = `${targetOrigin}/api/auth/handoff?token=${encodeURIComponent(token)}`;
    } catch (err) {
      console.error("[Capacitor] Deep-link auth callback error:", err);
    }
  });

  return () => {
    void handle.remove();
  };
}

/**
 * Launches the native iOS/Android barcode/QR scanner when running inside the
 * Capacitor shell. Returns the scanned raw value, or null if cancelled / unavailable.
 */
export async function scanBarcodeNative(instructions?: string): Promise<string | null> {
  if (!isNativeCapacitor()) return null;
  try {
    const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import(
      "@capacitor/barcode-scanner"
    );
    const result = await CapacitorBarcodeScanner.scanBarcode({
      hint: CapacitorBarcodeScannerTypeHint.ALL,
      scanInstructions: instructions || "Align QR code or barcode inside the frame",
    });
    if (result?.ScanResult) {
      await triggerHaptic("success");
      return result.ScanResult;
    }
    return null;
  } catch {
    return null;
  }
}
