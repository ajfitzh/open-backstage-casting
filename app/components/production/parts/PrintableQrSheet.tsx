"use client";

import React from "react";
import { GarmentWithQr } from "../costumeTypes";

interface PrintableQrSheetProps {
  showTitle: string;
  printableGarments: GarmentWithQr[];
}

export default function PrintableQrSheet({
  showTitle,
  printableGarments,
}: PrintableQrSheetProps) {
  return (
    <div className="hidden print:block bg-white text-black p-4">
      <h1 className="text-lg font-bold mb-4">
        {showTitle} — Wardrobe Inventory QR Labels ({printableGarments.length})
      </h1>
      <div className="grid grid-cols-3 gap-4">
        {printableGarments.map((item) => (
          <div
            key={item.id}
            className="border border-black rounded-lg p-3 flex items-center gap-3 break-inside-avoid"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.qrDataUrl} alt={item.sku} className="w-20 h-20 shrink-0" />
            <div className="min-w-0 text-xs">
              <div className="font-mono font-bold text-sm">{item.sku}</div>
              <div className="font-semibold">{item.category}</div>
              {item.binLocation && <div>Bin: {item.binLocation}</div>}
              <div className="text-[10px] mt-1 font-mono">
                {[
                  item.chest != null ? `C:${item.chest}` : null,
                  item.waist != null ? `W:${item.waist}` : null,
                  item.hips != null ? `H:${item.hips}` : null,
                  item.inseam != null ? `I:${item.inseam}` : null,
                  item.shoeSize != null ? `Shoe:${item.shoeSize}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
