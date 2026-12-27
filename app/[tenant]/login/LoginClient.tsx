/* eslint-disable @next/next/no-html-link-for-pages */
"use client";

import { useState, useEffect, useRef, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Lock, Loader2, AlertCircle, Chrome, ScanFace, Fingerprint, FlaskConical } from "lucide-react";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import {
  type BiometricStatus,
  checkNativeBiometrics,
  startNativeAppleSignIn,
  startNativeGoogleSignIn,
  unlockWithNativeBiometrics,
  useIsNativeCapacitor,
} from "@/app/lib/capacitor-native";

type TesterAccount = { label: string; role: string; email: string; password?: string };

interface LoginClientProps {
  tenant: string;
  orgName: string;
  logoUrl?: string;
  primaryColor?: string;
  testerAccounts?: TesterAccount[];
  /** When set, Tester buttons redirect to this tenant's login for auto sign-in. */
  testerRedirectTenant?: string;
  /** When set (QA tenant handoff), sign this account in automatically on load. */
  autoTesterAccount?: { email: string; password: string } | null;
}

export default function LoginClient({
  tenant,
  orgName,
  logoUrl = "",
  primaryColor = "",
  testerAccounts = [],
  testerRedirectTenant,
  autoTesterAccount = null,
}: LoginClientProps) {
  const [showTester, setShowTester] = useState(false);
  const [testerLoadingEmail, setTesterLoadingEmail] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAppleLoading, setIsAppleLoading] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [bioStatus, setBioStatus] = useState<BiometricStatus | null>(null);
  const [error, setError] = useState("");
  const isNativeApp = useIsNativeCapacitor();
  const router = useRouter();

  useEffect(() => {
    const resetLoading = () => setIsLoading(false);
    const onVisibility = () => {
      if (document.visibilityState === "visible") resetLoading();
    };
    window.addEventListener("pageshow", resetLoading);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pageshow", resetLoading);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!isNativeApp) return;
    let active = true;
    void checkNativeBiometrics().then((status) => {
      if (active) setBioStatus(status);
    });
    return () => {
      active = false;
    };
  }, [isNativeApp]);

  const canUseFaceIdForTenant =
    isNativeApp &&
    Boolean(bioStatus?.hasSavedSession) &&
    bioStatus?.savedTenant?.toLowerCase() === tenant.toLowerCase();

  const handleBiometricLogin = async () => {
    setIsBiometricLoading(true);
    setError("");
    const result = await unlockWithNativeBiometrics(`Sign in to ${orgName}`);
    if (result.success && result.launchUrl) {
      window.location.replace(result.launchUrl);
      return;
    }
    setIsBiometricLoading(false);
    if (!result.cancelled && result.error) {
      setError(result.error);
      const refreshed = await checkNativeBiometrics();
      setBioStatus(refreshed);
    }
  };

  // 1. Handle Apple Login (native iOS sheet on Capacitor, NextAuth OAuth on Web)
  const handleAppleLogin = async () => {
    setIsAppleLoading(true);
    setError("");
    if (isNativeApp) {
      const result = await startNativeAppleSignIn(tenant);
      if (result.success && result.launchUrl) {
        window.location.replace(result.launchUrl);
        return;
      }
      setIsAppleLoading(false);
      if (!result.cancelled && result.error) {
        setError(result.error);
      }
      return;
    }
    void signIn("apple", { callbackUrl: `/` });
  };

  // 2. Handle Google Login (uses in-app SFSafariViewController + deep-link handoff on iOS)
  const handleGoogleLogin = () => {
    setIsLoading(true);
    setError("");
    if (isNativeApp) {
      void startNativeGoogleSignIn(tenant, () => setIsLoading(false));
      return;
    }
    signIn("google", { callbackUrl: `/` });
  };

  // 3. Handle Password Login
  const handleCredentialsLogin = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      setError("Invalid credentials. Please check your email and password.");
      setIsLoading(false);
    } else {
      router.refresh();
      router.push(`/`);
    }
  };

  // 4. QA Tester quick login (QA tenant only; uses real credentials sign-in)
  const handleTesterLogin = async (account: { email: string; password?: string }) => {
    setTesterLoadingEmail(account.email);
    setIsLoading(true);
    setError("");

    // Launcher tenants (e.g. cytfred) hand off to the QA tenant, which
    // auto-signs in via ?tester=<email>.
    if (testerRedirectTenant || !account.password) {
      const target = buildTenantUrl(
        testerRedirectTenant || "qa",
        window.location.host,
        window.location.protocol.replace(":", ""),
        `/login?tester=${encodeURIComponent(account.email)}`
      );
      window.location.assign(target);
      return;
    }

    const result = await signIn("credentials", {
      email: account.email,
      password: account.password,
      redirect: false,
    });
    if (result?.error) {
      setError(`Tester login failed for ${account.email}. Has the QA tenant been seeded?`);
      setIsLoading(false);
      setTesterLoadingEmail(null);
    } else {
      router.refresh();
      router.push(`/`);
    }
  };

  // Auto sign-in when arriving from a launcher tenant's Tester button.
  const autoTesterStarted = useRef(false);
  useEffect(() => {
    if (!autoTesterAccount || autoTesterStarted.current) return;
    autoTesterStarted.current = true;
    void handleTesterLogin(autoTesterAccount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTesterAccount]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-theme-surface="parent"
      className="min-h-screen bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-white flex items-center justify-center p-4 focus:outline-none"
    >
      <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-8 rounded-3xl shadow-sm dark:shadow-2xl text-center">
        <div
          className="w-16 h-16 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto border border-blue-500/20 mb-4 overflow-hidden"
          style={primaryColor ? { borderColor: primaryColor } : undefined}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={orgName}
              className="w-full h-full object-contain p-2"
            />
          ) : (
            <Lock size={32} className="text-blue-500" />
          )}
        </div>

        <div className="space-y-1 mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Portal Login
          </h1>
          <p
            className="text-blue-600 dark:text-blue-400 font-bold tracking-widest uppercase text-xs"
            style={primaryColor ? { color: primaryColor } : undefined}
          >
            {orgName}
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 p-3 rounded-xl flex items-center justify-center gap-2 text-sm font-medium mb-6">
            <AlertCircle size={16} />
            {error}
          </div>
        )}

        <div className="space-y-4">
          {canUseFaceIdForTenant && (
            <button
              onClick={handleBiometricLogin}
              type="button"
              disabled={isBiometricLoading || isLoading}
              className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl hover:bg-blue-500 transition-colors flex items-center justify-center gap-3 active:scale-95 shadow-lg disabled:opacity-50"
            >
              {isBiometricLoading ? (
                <Loader2 size={20} className="animate-spin" />
              ) : bioStatus?.biometryType === "touchId" ? (
                <Fingerprint size={20} />
              ) : (
                <ScanFace size={20} />
              )}
              {isBiometricLoading
                ? "Unlocking..."
                : bioStatus?.biometryType === "touchId"
                  ? "Sign in with Touch ID"
                  : "Sign in with Face ID"}
            </button>
          )}

          <button
            onClick={handleAppleLogin}
            type="button"
            disabled={isAppleLoading || isLoading || isBiometricLoading}
            className="w-full bg-black text-white border border-slate-300 dark:border-white/20 font-bold py-3.5 rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-950 transition-colors flex items-center justify-center gap-2.5 active:scale-95 shadow-md disabled:opacity-50"
          >
            {isAppleLoading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
              </svg>
            )}
            Sign in with Apple
          </button>

          <button
            onClick={handleGoogleLogin}
            type="button"
            disabled={isLoading || isAppleLoading || isBiometricLoading}
            className="w-full bg-white dark:bg-zinc-800 text-slate-900 dark:text-white border border-slate-200 dark:border-zinc-700 font-bold py-3.5 rounded-xl hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors flex items-center justify-center gap-3 active:scale-95 shadow-md disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 size={20} className="animate-spin text-blue-600" />
            ) : (
              <Chrome size={20} className="text-blue-600" />
            )}
            Sign in with Google
          </button>

          {testerAccounts.length > 0 && (
            <div className="rounded-xl border border-dashed border-amber-400/60 bg-amber-50 dark:bg-amber-500/5 p-3 text-left">
              <button
                type="button"
                onClick={() => setShowTester((v) => !v)}
                className="w-full flex items-center justify-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm uppercase tracking-wider"
              >
                <FlaskConical size={16} />
                Tester
              </button>
              {showTester && (
                <div className="mt-3 space-y-2">
                  {testerRedirectTenant && (
                    <p className="text-xs text-center text-amber-700/80 dark:text-amber-400/80">
                      Signs you in to the QA test site — no real data.
                    </p>
                  )}
                  {testerAccounts.map((account) => (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => handleTesterLogin(account)}
                      disabled={isLoading}
                      className="w-full flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-zinc-950 border border-amber-200 dark:border-zinc-800 px-3 py-2 text-sm hover:border-amber-400 transition-colors disabled:opacity-50"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">{account.role}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                        {account.label}
                        {testerLoadingEmail === account.email && (
                          <Loader2 size={14} className="animate-spin" />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="relative py-2">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-zinc-800"></div>
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white dark:bg-zinc-900 px-3 text-slate-500 dark:text-zinc-400 font-bold tracking-widest">
                Or
              </span>
            </div>
          </div>

          <form onSubmit={handleCredentialsLogin} className="space-y-3">
            <label htmlFor="tenant-login-email" className="sr-only">
              Email or Username
            </label>
            <input
              id="tenant-login-email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="Email or Username"
              className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-4 rounded-xl text-slate-900 dark:text-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-500 dark:placeholder:text-zinc-400"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading}
              required
            />
            <label htmlFor="tenant-login-password" className="sr-only">
              Password
            </label>
            <input
              id="tenant-login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-4 rounded-xl text-slate-900 dark:text-white focus:border-blue-500 transition-all placeholder:text-slate-500 dark:placeholder:text-zinc-400"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isLoading}
              required
            />
            <div className="flex justify-end">
              <a
                href="/forgot-password"
                className="text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 py-1 transition-colors"
              >
                Forgot password?
              </a>
            </div>
            <button
              type="submit"
              disabled={isLoading || !email || !password}
              className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl hover:bg-blue-500 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 uppercase tracking-wider active:scale-95 shadow-lg mt-1"
            >
              {isLoading ? <Loader2 className="animate-spin" size={20} /> : "Enter Dashboard"}
            </button>
          </form>

          <div className="mt-8 text-center border-t border-slate-200 dark:border-zinc-800 pt-6">
            <p className="text-slate-600 dark:text-zinc-400 text-sm mb-2">
              Don&apos;t have an account yet?
            </p>
            <a
              href="/signup"
              className="text-blue-600 dark:text-blue-500 hover:text-blue-500 dark:hover:text-blue-400 font-bold text-sm transition-colors"
            >
              Create a Free Account
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
