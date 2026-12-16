"use client";

import React from "react";
import { AlertCircle, Check, Loader2, Package, Pencil, X } from "lucide-react";
import { evaluateGarmentFit } from "@/app/lib/db/role-helpers";
import { CastMeasurementItem, GarmentWithQr } from "../costumeTypes";

interface CastMeasurementsTableProps {
  castList: CastMeasurementItem[];
  garments: GarmentWithQr[];
  missingCount: number;
  editingPersonId: number | null;
  measureDraft: {
    height: string;
    chest: string;
    waist: string;
    hips: string;
    inseam: string;
    shoeSize: string;
  };
  savingMeasure: boolean;
  setMeasureDraft: React.Dispatch<
    React.SetStateAction<{
      height: string;
      chest: string;
      waist: string;
      hips: string;
      inseam: string;
      shoeSize: string;
    }>
  >;
  setEditingPersonId: (id: number | null) => void;
  startEditMeasurements: (actor: CastMeasurementItem) => void;
  handleSaveMeasurements: (personId: number) => void;
}

export default function CastMeasurementsTable({
  castList,
  garments,
  missingCount,
  editingPersonId,
  measureDraft,
  savingMeasure,
  setMeasureDraft,
  setEditingPersonId,
  startEditMeasurements,
  handleSaveMeasurements,
}: CastMeasurementsTableProps) {
  return (
    <div className="space-y-6">
      {missingCount > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-center gap-3">
          <AlertCircle className="text-amber-500 shrink-0" size={18} />
          <p className="text-xs font-bold text-amber-400">
            {missingCount} cast {missingCount === 1 ? "member has" : "members have"} missing
            height/measurements. Click the edit icon on any row to log measurements directly.
          </p>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/5 bg-zinc-950">
        <table className="w-full text-left text-sm text-zinc-300">
          <thead className="bg-black/40 text-[10px] font-black uppercase tracking-widest text-zinc-500">
            <tr>
              <th className="px-5 py-4">Actor</th>
              <th className="px-5 py-4">Role</th>
              <th className="px-4 py-4">Height</th>
              <th className="px-4 py-4">Chest</th>
              <th className="px-4 py-4">Waist</th>
              <th className="px-4 py-4">Hips</th>
              <th className="px-4 py-4">Inseam</th>
              <th className="px-4 py-4">Shoe</th>
              <th className="px-4 py-4">Best Stock Match</th>
              <th className="px-4 py-4 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {castList.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-6 py-12 text-center text-zinc-500">
                  No cast members or auditionees found for this production yet.
                </td>
              </tr>
            ) : (
              castList.map((actor) => {
                const isEditing = editingPersonId === actor.personId;
                const bestMatch = garments.find(
                  (g) => evaluateGarmentFit(g, actor).status === "Great Fit"
                );

                return (
                  <tr
                    key={actor.personId}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-5 py-4 font-bold text-white whitespace-nowrap">
                      {actor.name}
                    </td>
                    <td className="px-5 py-4 text-pink-400 font-medium whitespace-nowrap">
                      {actor.role}
                    </td>
                    {isEditing ? (
                      <>
                        {(
                          ["height", "chest", "waist", "hips", "inseam", "shoeSize"] as const
                        ).map((field) => (
                          <td key={field} className="px-2 py-2">
                            <input
                              type="number"
                              step="0.5"
                              value={measureDraft[field]}
                              onChange={(e) =>
                                setMeasureDraft((prev) => ({
                                  ...prev,
                                  [field]: e.target.value,
                                }))
                              }
                              className="w-16 bg-zinc-900 border border-white/15 rounded-lg px-2 py-1 text-xs font-mono text-white"
                              placeholder="-"
                            />
                          </td>
                        ))}
                        <td className="px-4 py-4 text-xs text-zinc-500">Saving…</td>
                        <td className="px-4 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={savingMeasure}
                              onClick={() => handleSaveMeasurements(actor.personId)}
                              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                              title="Save measurements"
                            >
                              {savingMeasure ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Check size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPersonId(null)}
                              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                              title="Cancel"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td
                          className={`px-4 py-4 font-mono ${
                            !actor.height ? "text-red-400 font-bold" : ""
                          }`}
                        >
                          {actor.height ? `${actor.height}"` : "Missing"}
                        </td>
                        <td className="px-4 py-4 font-mono">{actor.chest ?? "-"}</td>
                        <td className="px-4 py-4 font-mono">{actor.waist ?? "-"}</td>
                        <td className="px-4 py-4 font-mono">{actor.hips ?? "-"}</td>
                        <td className="px-4 py-4 font-mono">{actor.inseam ?? "-"}</td>
                        <td className="px-4 py-4 font-mono">{actor.shoeSize ?? "-"}</td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          {bestMatch ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <Package size={12} /> {bestMatch.sku}
                              {bestMatch.binLocation ? ` (${bestMatch.binLocation})` : ""}
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => startEditMeasurements(actor)}
                            className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300"
                            title="Edit actor measurements"
                          >
                            <Pencil size={14} />
                          </button>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
