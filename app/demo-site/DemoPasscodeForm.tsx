"use client";

import { useState } from "react";
import { submitDemoPasscodeAction } from "./actions";

export default function DemoPasscodeForm({
  status,
}: {
  status?: string | null;
}) {
  const [passcode, setPasscode] = useState("");

  return (
    <form action={submitDemoPasscodeAction} className="space-y-4">
      <label className="block text-left">
        <span className="block text-sm font-semibold text-zinc-200 mb-2">
          Enter the 4-digit demo code
        </span>
        <input
          type="text"
          name="passcode"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={4}
          value={passcode}
          onChange={(event) =>
            setPasscode(event.target.value.replace(/\D/g, "").slice(0, 4))
          }
          className="w-full rounded-2xl border border-white/15 bg-zinc-950 px-4 py-4 text-center text-3xl tracking-[0.6em] text-white outline-none focus:border-blue-400"
          aria-label="4-digit demo code"
          required
        />
      </label>
      {status === "wrong" ? (
        <p className="text-sm text-amber-300">That code did not work. Try again.</p>
      ) : null}
      {status === "wait" ? (
        <p className="text-sm text-amber-300">
          Too many tries. Please wait a few minutes and try again.
        </p>
      ) : null}
      <button
        type="submit"
        className="w-full rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 text-base"
      >
        Open the demo
      </button>
    </form>
  );
}
