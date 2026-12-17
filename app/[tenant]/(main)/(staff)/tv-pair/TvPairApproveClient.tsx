"use client";

import { useState, type FormEvent } from "react";

export default function TvPairApproveClient() {
  const [code, setCode] = useState("");
  const [productionId, setProductionId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);

    const parsedProductionId = Number(productionId);
    try {
      const response = await fetch("/api/v1/tv/pair/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          code: code.trim(),
          productionId: parsedProductionId,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; code?: string; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not approve that code.");
        return;
      }
      setMessage(`Approved ${data.code ?? code.trim()}. The Apple TV can finish pairing.`);
      setCode("");
    } catch {
      setError("Could not reach the pairing service.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="tv-pair-code" className="block text-sm font-semibold text-zinc-200">
          Pairing code
        </label>
        <input
          id="tv-pair-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-lg tracking-[0.3em] text-white outline-none focus:border-emerald-500"
          placeholder="000000"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="tv-pair-production" className="block text-sm font-semibold text-zinc-200">
          Production id
        </label>
        <input
          id="tv-pair-production"
          name="productionId"
          type="number"
          min={1}
          step={1}
          required
          value={productionId}
          onChange={(event) => setProductionId(event.target.value)}
          className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white outline-none focus:border-emerald-500"
          placeholder="1"
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="text-sm text-emerald-300">
          {message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-60"
      >
        {submitting ? "Approving..." : "Approve Apple TV"}
      </button>
    </form>
  );
}
