"use client";

import React from "react";
import {
  Camera,
  Check,
  ClipboardCheck,
  Loader2,
  Package,
  QrCode,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import CameraQrScanner from "../CameraQrScanner";
import { CastMeasurementItem, GarmentWithQr } from "../costumeTypes";
import AddGarmentForm from "./AddGarmentForm";

interface GarmentInventoryViewProps {
  tenant?: string;
  productionId?: number;
  showTitle: string;
  castList: CastMeasurementItem[];
  filteredGarments: GarmentWithQr[];
  scanQuery: string;
  setScanQuery: (val: string) => void;
  scanResult: GarmentWithQr | null;
  setScanResult: (val: GarmentWithQr | null) => void;
  scanError: string | null;
  setScanError: (val: string | null) => void;
  searchingSku: boolean;
  cameraScannerOpen: boolean;
  setCameraScannerOpen: (val: boolean) => void;
  handleSkuLookup: (e: React.FormEvent) => void;
  handleCameraDecoded: (decodedText: string) => void;
  costumeLoadOutProgress: { totalTracked: number; returned: number; percentReturned: number };
  stillCheckedOutGarments: GarmentWithQr[];
  onlyCheckedOut: boolean;
  setOnlyCheckedOut: React.Dispatch<React.SetStateAction<boolean>>;
  confirmBulkReturn: boolean;
  setConfirmBulkReturn: React.Dispatch<React.SetStateAction<boolean>>;
  bulkReturning: boolean;
  bulkReturnNotice: { type: "success" | "error"; text: string } | null;
  setBulkReturnNotice: (val: { type: "success" | "error"; text: string } | null) => void;
  handleBulkReturnShowGarments: () => void;
  checkingOutId: number | null;
  handleGarmentCheckout: (
    garmentId: number,
    nextStatus: "Checked Out" | "Available",
    assignedPersonId?: number | null
  ) => Promise<void>;
  showAddForm: boolean;
  setShowAddForm: (val: boolean) => void;
  category: string;
  setCategory: (val: string) => void;
  skuInput: string;
  setSkuInput: (val: string) => void;
  binLocation: string;
  setBinLocation: (val: string) => void;
  notes: string;
  setNotes: (val: string) => void;
  chest: string;
  setChest: (val: string) => void;
  waist: string;
  setWaist: (val: string) => void;
  hips: string;
  setHips: (val: string) => void;
  inseam: string;
  setInseam: (val: string) => void;
  shoeSize: string;
  setShoeSize: (val: string) => void;
  photoUrl: string | null;
  uploadingPhoto: boolean;
  savingGarment: boolean;
  garmentError: string | null;
  handlePhotoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCreateGarment: (e: React.FormEvent) => void;
  handleDeleteGarment: (garmentId: number) => void;
  selectedForPrint: Set<number>;
  togglePrintSelection: (id: number) => void;
}

export default function GarmentInventoryView({
  tenant,
  productionId = 0,
  showTitle,
  castList,
  filteredGarments,
  scanQuery,
  setScanQuery,
  scanResult,
  setScanResult,
  scanError,
  setScanError,
  searchingSku,
  cameraScannerOpen,
  setCameraScannerOpen,
  handleSkuLookup,
  handleCameraDecoded,
  costumeLoadOutProgress,
  stillCheckedOutGarments,
  onlyCheckedOut,
  setOnlyCheckedOut,
  confirmBulkReturn,
  setConfirmBulkReturn,
  bulkReturning,
  bulkReturnNotice,
  setBulkReturnNotice,
  handleBulkReturnShowGarments,
  checkingOutId,
  handleGarmentCheckout,
  showAddForm,
  setShowAddForm,
  category,
  setCategory,
  skuInput,
  setSkuInput,
  binLocation,
  setBinLocation,
  notes,
  setNotes,
  chest,
  setChest,
  waist,
  setWaist,
  hips,
  setHips,
  inseam,
  setInseam,
  shoeSize,
  setShoeSize,
  photoUrl,
  uploadingPhoto,
  savingGarment,
  garmentError,
  handlePhotoUpload,
  handleCreateGarment,
  handleDeleteGarment,
  selectedForPrint,
  togglePrintSelection,
}: GarmentInventoryViewProps) {
  return (
    <div className="space-y-6">
      {/* Scan / Search Bar */}
      <form
        onSubmit={handleSkuLookup}
        className="flex flex-col sm:flex-row gap-3 bg-zinc-950 border border-white/10 rounded-2xl p-4"
      >
        <div className="relative flex-1">
          <ScanLine
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-pink-500"
          />
          <input
            type="text"
            value={scanQuery}
            onChange={(e) => {
              setScanQuery(e.target.value);
              setScanError(null);
            }}
            placeholder="Scan QR / barcode or search SKU, category, rack, or bin..."
            className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500"
          />
        </div>
        <button
          type="submit"
          disabled={searchingSku || !scanQuery.trim()}
          className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white rounded-xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2"
        >
          {searchingSku ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Search size={14} />
          )}
          Lookup SKU
        </button>
        <button
          type="button"
          onClick={() => setCameraScannerOpen(true)}
          className="px-5 py-2.5 bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/40 text-pink-200 rounded-xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-colors"
        >
          <Camera size={14} /> Scan with Camera
        </button>
      </form>

      {cameraScannerOpen && (
        <CameraQrScanner
          title="Wardrobe QR Scanner"
          subtitle="Scan any garment QR tag to view measurements, check it out to a cast member, or check it back in."
          onScan={handleCameraDecoded}
          onClose={() => setCameraScannerOpen(false)}
        />
      )}

      {/* Show Costume Load-Out & Strike Return Bar */}
      <div className="bg-zinc-950 border border-white/10 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-pink-500/15 border border-pink-500/30 flex items-center justify-center shrink-0">
              <ClipboardCheck size={16} className="text-pink-400" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-white">
                {showTitle} Costume Return Checklist
              </p>
              <p className="text-[11px] text-zinc-400">
                {costumeLoadOutProgress.totalTracked === 0
                  ? "Assign garments below to a cast member to track show load-out & strike returns."
                  : `${costumeLoadOutProgress.returned} of ${costumeLoadOutProgress.totalTracked} pulled pieces returned (${stillCheckedOutGarments.length} still checked out)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyCheckedOut((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors ${
                onlyCheckedOut
                  ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                  : "bg-zinc-900 border-white/10 text-zinc-300 hover:border-white/25"
              }`}
            >
              Still Checked Out ({stillCheckedOutGarments.length})
            </button>

            {stillCheckedOutGarments.length > 0 && tenant && productionId > 0 && (
              <button
                type="button"
                disabled={bulkReturning}
                onClick={() => {
                  setConfirmBulkReturn((prev) => !prev);
                  setBulkReturnNotice(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw size={13} />
                Strike Night: Return All Checked-Out ({stillCheckedOutGarments.length})
              </button>
            )}

            {costumeLoadOutProgress.totalTracked > 0 && (
              <div className="flex items-center gap-2 min-w-[130px]">
                <div className="flex-1 h-2 bg-zinc-900 rounded-full overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${costumeLoadOutProgress.percentReturned}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-black text-emerald-400">
                  {costumeLoadOutProgress.percentReturned}%
                </span>
              </div>
            )}
          </div>
        </div>

        {confirmBulkReturn && stillCheckedOutGarments.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-bold text-amber-200">
              Confirm Strike Night return? This will check in{" "}
              <span className="text-white font-black">
                {stillCheckedOutGarments.length}
              </span>{" "}
              checked-out garment{stillCheckedOutGarments.length === 1 ? "" : "s"} for{" "}
              {showTitle} back to <span className="text-emerald-300">Available</span>.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={bulkReturning}
                onClick={() => setConfirmBulkReturn(false)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkReturning}
                onClick={handleBulkReturnShowGarments}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {bulkReturning ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                {bulkReturning ? "Returning..." : "Confirm Bulk Return"}
              </button>
            </div>
          </div>
        )}

        {bulkReturnNotice && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border ${
              bulkReturnNotice.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-red-500/10 border-red-500/30 text-red-300"
            }`}
          >
            {bulkReturnNotice.text}
          </div>
        )}
      </div>

      {scanError && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs font-bold text-amber-300">
          {scanError}
        </div>
      )}

      {scanResult && (
        <div className="bg-pink-500/10 border border-pink-500/30 rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={scanResult.qrDataUrl}
            alt={`QR code for ${scanResult.sku}`}
            className="w-24 h-24 rounded-xl bg-white p-1.5 shrink-0"
          />
          <div className="flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-widest text-pink-400">
                Scanned Match
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-900 text-xs font-mono font-bold text-white">
                {scanResult.sku}
              </span>
            </div>
            <p className="text-white font-bold">
              {scanResult.category} •{" "}
              <span className="text-zinc-300">
                {scanResult.binLocation || "Unassigned Bin"}
              </span>
            </p>
            {scanResult.notes && (
              <p className="text-xs text-zinc-400">{scanResult.notes}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <select
                disabled={checkingOutId === scanResult.id}
                value={scanResult.assignedPersonId ? String(scanResult.assignedPersonId) : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    void handleGarmentCheckout(scanResult.id, "Checked Out", Number(val));
                  }
                }}
                className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
              >
                <option value="">Assign to Cast Member...</option>
                {castList.map((actor) => (
                  <option key={actor.personId} value={String(actor.personId)}>
                    {actor.name} ({actor.role})
                  </option>
                ))}
              </select>
              {scanResult.status === "Checked Out" && (
                <button
                  type="button"
                  disabled={checkingOutId === scanResult.id}
                  onClick={() => handleGarmentCheckout(scanResult.id, "Available")}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase flex items-center gap-1"
                >
                  <RotateCcw size={12} /> Return to Bin
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setScanResult(null)}
            className="p-2 rounded-lg bg-zinc-900 text-zinc-400 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Add Garment Form */}
      {showAddForm && (
        <AddGarmentForm
          category={category}
          setCategory={setCategory}
          skuInput={skuInput}
          setSkuInput={setSkuInput}
          binLocation={binLocation}
          setBinLocation={setBinLocation}
          notes={notes}
          setNotes={setNotes}
          chest={chest}
          setChest={setChest}
          waist={waist}
          setWaist={setWaist}
          hips={hips}
          setHips={setHips}
          inseam={inseam}
          setInseam={setInseam}
          shoeSize={shoeSize}
          setShoeSize={setShoeSize}
          photoUrl={photoUrl}
          uploadingPhoto={uploadingPhoto}
          savingGarment={savingGarment}
          garmentError={garmentError}
          onClose={() => setShowAddForm(false)}
          handlePhotoUpload={handlePhotoUpload}
          handleCreateGarment={handleCreateGarment}
        />
      )}

      {/* Garment Inventory Grid */}
      {filteredGarments.length === 0 ? (
        <div className="bg-zinc-950 border border-dashed border-zinc-800 rounded-2xl p-12 text-center space-y-3">
          <QrCode size={40} className="mx-auto text-zinc-700" />
          <h3 className="text-lg font-black text-white">No Garments Stocked Yet</h3>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Add costumes, shoes, or props to generate instant printable QR code tags and
            automatically match stock pieces to cast measurements.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredGarments.map((item) => {
            const isSelected = selectedForPrint.has(item.id);
            return (
              <div
                key={item.id}
                className={`bg-zinc-950 border rounded-2xl p-4 flex flex-col gap-4 transition-all ${
                  isSelected
                    ? "border-pink-500 ring-1 ring-pink-500/40"
                    : "border-white/5 hover:border-white/15"
                }`}
              >
                <div className="flex gap-4">
                  {/* Photo or QR Thumbnail */}
                  <div className="w-24 h-24 rounded-xl bg-zinc-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {item.photoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.photoUrl}
                        alt={item.sku}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package size={28} className="text-zinc-700" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-black text-pink-400">
                        {item.sku}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteGarment(item.id)}
                        className="text-zinc-600 hover:text-red-400 transition-colors"
                        title="Delete garment"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <h4 className="text-sm font-black text-white truncate">
                      {item.category}
                    </h4>
                    <p className="text-xs text-zinc-400 truncate">
                      {item.binLocation || "No bin location"}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-mono text-zinc-400">
                      {item.chest != null && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900">
                          C:{item.chest}&quot;
                        </span>
                      )}
                      {item.waist != null && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900">
                          W:{item.waist}&quot;
                        </span>
                      )}
                      {item.hips != null && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900">
                          H:{item.hips}&quot;
                        </span>
                      )}
                      {item.inseam != null && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900">
                          I:{item.inseam}&quot;
                        </span>
                      )}
                      {item.shoeSize != null && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900">
                          Shoe:{item.shoeSize}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Embedded QR Code */}
                  <div className="shrink-0 bg-white p-1.5 rounded-xl self-start">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.qrDataUrl}
                      alt={`QR ${item.sku}`}
                      className="w-16 h-16"
                    />
                  </div>
                </div>

                {item.notes && (
                  <p className="text-xs text-zinc-400 line-clamp-2 border-t border-white/5 pt-2.5">
                    {item.notes}
                  </p>
                )}

                {/* Show Check-Out / Cast Assignment Strip */}
                <div className="border-t border-white/5 pt-2.5 flex flex-wrap items-center justify-between gap-2">
                  {item.status === "Checked Out" ? (
                    <div className="flex items-center justify-between w-full gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-black truncate">
                        <User size={11} />
                        {item.assignedPersonName || item.assignedProductionTitle || "Checked Out"}
                      </span>
                      <button
                        type="button"
                        disabled={checkingOutId === item.id}
                        onClick={() => handleGarmentCheckout(item.id, "Available")}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw size={10} /> Return
                      </button>
                    </div>
                  ) : (
                    <select
                      disabled={checkingOutId === item.id}
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "show-only") {
                          void handleGarmentCheckout(item.id, "Checked Out", null);
                        } else if (val) {
                          void handleGarmentCheckout(item.id, "Checked Out", Number(val));
                        }
                      }}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-zinc-300"
                    >
                      <option value="">Pull / Assign to Cast for {showTitle}...</option>
                      <option value="show-only">Check Out to Show Rack (Unassigned)</option>
                      {castList.map((actor) => (
                        <option key={actor.personId} value={String(actor.personId)}>
                          {actor.name} — {actor.role}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 mt-auto">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => togglePrintSelection(item.id)}
                      className="rounded border-zinc-700 bg-zinc-900 text-pink-600"
                    />
                    Select for label print
                  </label>
                  <span className="text-[10px] font-mono text-zinc-600 truncate max-w-[140px]">
                    {item.qrCodeValue}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
