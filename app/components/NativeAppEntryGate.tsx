"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, Fingerprint, Loader2, LogOut, ScanFace, ShieldCheck } from "lucide-react";
import {
  type BiometricStatus,
  checkNativeBiometrics,
  clearNativeBiometricSession,
  startNativeAppleSignIn,
  startNativeGoogleSignIn,
  unlockWithNativeBiometrics,
  useIsNativeCapacitor,
} from "@/app/lib/capacitor-native";

export default function NativeAppEntryGate() {
  const isNativeApp = useIsNativeCapacitor();
  const [status, setStatus] = useState<BiometricStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [unlocking, setUnlocking] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoPromptedRef = useRef(false);

  const handleBiometricUnlock = async (orgLabel?: string) => {
    setUnlocking(true);
    setError(null);
    const result = await unlockWithNativeBiometrics(
      orgLabel ? `Unlock ${orgLabel} in Thespis` : "Unlock your Thespis workspace"
    );

    if (result.success && result.launchUrl) {
      window.location.replace(result.launchUrl);
      return;
    }

    setUnlocking(false);
    if (!result.cancelled && result.error) {
      setError(result.error);
      // Re-check status in case an expired token was cleared
      const refreshed = await checkNativeBiometrics();
      if (refreshed) setStatus(refreshed);
    }
  };

  useEffect(() => {
    if (!isNativeApp) return;
    let active = true;

    void checkNativeBiometrics().then((bio) => {
      if (!active) return;
      setStatus(bio);
      setChecking(false);

      if (bio?.hasSavedSession && !autoPromptedRef.current) {
        autoPromptedRef.current = true;
        void handleBiometricUnlock(bio.savedOrgName || bio.savedTenant);
      }
    });

    const resetLoading = () => setGoogleLoading(false);
    window.addEventListener("pageshow", resetLoading);
    return () => {
      active = false;
      window.removeEventListener("pageshow", resetLoading);
    };
  }, [isNativeApp]);

  // Web browsers see the normal public marketing page untouched
  if (!isNativeApp) return null;

  const biometryLabel =
    status?.biometryType === "faceId"
      ? "Face ID"
      : status?.biometryType === "touchId"
        ? "Touch ID"
        : status?.biometryType === "opticId"
          ? "Optic ID"
          : "Passcode";

  const handleSwitchAccount = async () => {
    await clearNativeBiometricSession();
    setError(null);
    const refreshed = await checkNativeBiometrics();
    setStatus(refreshed);
  };

  const handleAppleSignIn = async () => {
    setAppleLoading(true);
    setError(null);
    const result = await startNativeAppleSignIn();
    if (result.success && result.launchUrl) {
      window.location.replace(result.launchUrl);
      return;
    }
    setAppleLoading(false);
    if (!result.cancelled && result.error) {
      setError(result.error);
    }
  };

  const handleGoogleSignIn = () => {
    setGoogleLoading(true);
    setError(null);
    void startNativeGoogleSignIn(undefined, () => setGoogleLoading(false));
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#081124] text-white flex flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm space-y-7 text-center">
        {/* Thespis Brand Mark */}
        <div className="flex flex-col items-center gap-3.5">
          <img
            src="/logo.svg"
            alt="Thespis"
            className="w-20 h-20 rounded-[22px] shadow-2xl shadow-blue-950/80 ring-1 ring-white/10"
          />
          <div>
            <h1 className="text-2xl font-black tracking-[0.14em] uppercase text-white">
              THESPIS
            </h1>
            <p className="text-xs text-slate-400 font-medium mt-1">
              {status?.hasSavedSession
                ? status.savedOrgName || status.savedTenant
                : "Theater & Performing Arts Portal"}
            </p>
          </div>
        </div>

        {checking ? (
          <div className="py-8 flex flex-col items-center gap-3 text-slate-400">
            <Loader2 size={24} className="animate-spin text-sky-400" />
            <span className="text-xs font-semibold tracking-wide">Preparing workspace...</span>
          </div>
        ) : status?.hasSavedSession ? (
          /* RETURNING USER: FACE ID UNLOCK */
          <div className="bg-slate-900/70 border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-400/25 text-sky-300 text-[10px] font-bold uppercase tracking-widest">
                <ShieldCheck size={12} /> Saved Workspace
              </div>
              <p className="text-base font-bold text-white pt-1">
                {status.savedOrgName || status.savedTenant}
              </p>
              {status.savedEmail && (
                <p className="text-xs text-slate-400 truncate">{status.savedEmail}</p>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={unlocking}
              onClick={() => handleBiometricUnlock(status.savedOrgName || status.savedTenant)}
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-bold text-sm rounded-2xl transition-all flex items-center justify-center gap-2.5 shadow-lg shadow-blue-950/60 disabled:opacity-60"
            >
              {unlocking ? (
                <Loader2 size={18} className="animate-spin" />
              ) : status.biometryType === "touchId" ? (
                <Fingerprint size={18} />
              ) : (
                <ScanFace size={18} />
              )}
              {unlocking ? "Unlocking..." : `Unlock with ${biometryLabel}`}
            </button>

            <button
              type="button"
              disabled={unlocking}
              onClick={handleSwitchAccount}
              className="w-full py-2.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <LogOut size={13} /> Switch Workspace or Sign Out
            </button>
          </div>
        ) : (
          /* FIRST-TIME USER: 1-TAP GOOGLE SIGN-IN (AUTO-ROUTES TO SINGLE ORG) */
          <div className="bg-slate-900/70 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <p className="text-xs text-slate-300 leading-relaxed">
              Sign in once and we&apos;ll take you straight to your theater workspace — with{" "}
              <span className="text-sky-300 font-semibold">{biometryLabel}</span> ready on your
              next launch.
            </p>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={appleLoading || googleLoading}
              onClick={handleAppleSignIn}
              className="w-full py-3.5 px-4 bg-black hover:bg-zinc-900 active:scale-[0.98] text-white border border-white/20 font-bold text-sm rounded-2xl transition-all flex items-center justify-center gap-2.5 shadow-lg disabled:opacity-50"
            >
              {appleLoading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                </svg>
              )}
              Continue with Apple
            </button>

            <button
              type="button"
              disabled={googleLoading || appleLoading}
              onClick={handleGoogleSignIn}
              className="w-full py-3.5 px-4 bg-white hover:bg-zinc-200 active:scale-[0.98] text-black font-black uppercase text-xs tracking-widest rounded-2xl transition-all flex items-center justify-center gap-3 shadow-lg disabled:opacity-50"
            >
              {googleLoading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="currentColor"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              <Link
                href="/login"
                className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200 transition-colors"
              >
                Sign in with Email
              </Link>
              <Link
                href="/workspaces?choose=1"
                className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
              >
                <Building2 size={13} /> Browse Organizations
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
