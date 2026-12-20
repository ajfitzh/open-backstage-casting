"use client";

import React, { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { LogOut, ArrowLeftRight } from "lucide-react";

export function RestrictedAccessActions() {
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut({ callbackUrl: "/login" });
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-sm">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 font-semibold text-sm transition-colors"
      >
        <LogOut size={16} />
        {signingOut ? "Signing out..." : "Sign Out"}
      </button>
      <Link
        href="/login"
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-100 hover:bg-zinc-800 font-semibold text-sm transition-colors"
      >
        <ArrowLeftRight size={16} />
        Switch Workspace
      </Link>
    </div>
  );
}
