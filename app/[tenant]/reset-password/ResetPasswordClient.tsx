"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lock, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { completePasswordResetAction } from "@/app/actions/password-reset";

interface ResetPasswordClientProps {
  tenant: string;
  orgName: string;
  logoUrl?: string;
  primaryColor?: string;
}

export default function ResetPasswordClient({
  tenant,
  orgName,
  logoUrl = "",
  primaryColor = "",
}: ResetPasswordClientProps) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.trim().length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    const res = await completePasswordResetAction(tenant, token, password);
    setSubmitting(false);

    if (!res.success) {
      setError(res.error || "Could not update password.");
    } else {
      setDone(true);
    }
  };

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-theme-surface="parent"
      className="min-h-screen bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-white flex items-center justify-center p-4 focus:outline-none"
    >
      <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-8 rounded-3xl shadow-sm dark:shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div
            className="w-14 h-14 bg-blue-500/10 border border-blue-500/20 rounded-2xl flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400 overflow-hidden"
            style={primaryColor ? { borderColor: primaryColor } : undefined}
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={orgName}
                className="w-full h-full object-contain p-2"
              />
            ) : (
              <Lock size={26} />
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Choose New Password
          </h1>
          <p
            className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400"
            style={primaryColor ? { color: primaryColor } : undefined}
          >
            {orgName}
          </p>
        </div>

        {!token ? (
          <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 text-xs text-center space-y-2">
            <AlertCircle size={20} className="mx-auto" />
            <p>Missing reset token. Please open the link from your email or request a new one.</p>
            <Link href="/forgot-password" className="inline-block underline font-semibold text-slate-900 dark:text-white">
              Request New Reset Link
            </Link>
          </div>
        ) : done ? (
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-sm text-center space-y-3">
            <CheckCircle2 size={26} className="mx-auto text-emerald-600 dark:text-emerald-400" />
            <p className="font-bold text-slate-900 dark:text-white">Password Updated!</p>
            <p className="text-xs text-slate-600 dark:text-zinc-300">You can now sign in with your new password.</p>
            <Link
              href="/login"
              className="block w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl text-xs uppercase tracking-wider text-center"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-300 text-xs">
                {error}
              </div>
            )}
            <input
              type="password"
              aria-label="New password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 8 characters)"
              className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 px-4 py-3.5 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:border-blue-500 outline-none transition-all"
            />
            <input
              type="password"
              aria-label="Confirm new password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm new password"
              className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 px-4 py-3.5 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:border-blue-500 outline-none transition-all"
            />
            <button
              type="submit"
              disabled={submitting || !password || !confirm}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors mt-1"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : "Save New Password"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
