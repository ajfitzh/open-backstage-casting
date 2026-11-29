"use client";

import { Capacitor } from "@capacitor/core";

export type HapticImpactStyle = "light" | "medium" | "heavy";
export type HapticNotificationKind = "success" | "warning" | "error";

function isNativePlatformSafe(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Triggers a native Capacitor impact haptic (Light / Medium / Heavy).
 * Silently no-ops on desktop and mobile web browsers so it never throws.
 */
export async function hapticImpact(
  style: HapticImpactStyle = "light"
): Promise<void> {
  if (!isNativePlatformSafe()) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    const impactStyle =
      style === "heavy"
        ? ImpactStyle.Heavy
        : style === "medium"
        ? ImpactStyle.Medium
        : ImpactStyle.Light;
    await Haptics.impact({ style: impactStyle });
  } catch {
    // Ignore when haptics are unavailable on the device
  }
}

export function hapticLight(): void {
  void hapticImpact("light");
}

export function hapticMedium(): void {
  void hapticImpact("medium");
}

/**
 * Triggers a native Capacitor notification haptic (Success / Warning / Error).
 * Silently no-ops on desktop and mobile web browsers.
 */
export async function hapticNotification(
  kind: HapticNotificationKind = "success"
): Promise<void> {
  if (!isNativePlatformSafe()) return;
  try {
    const { Haptics, NotificationType } = await import("@capacitor/haptics");
    const type =
      kind === "error"
        ? NotificationType.Error
        : kind === "warning"
        ? NotificationType.Warning
        : NotificationType.Success;
    await Haptics.notification({ type });
  } catch {
    // Ignore when haptics are unavailable
  }
}
