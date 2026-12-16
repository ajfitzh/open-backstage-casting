"use client";

import React from "react";
import { ImagePlus, Loader2, Package, QrCode, X } from "lucide-react";
import { GARMENT_CATEGORIES } from "../costumeTypes";

interface AddGarmentFormProps {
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
  onClose: () => void;
  handlePhotoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCreateGarment: (e: React.FormEvent) => void;
}

export default function AddGarmentForm({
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
  onClose,
  handlePhotoUpload,
  handleCreateGarment,
}: AddGarmentFormProps) {
  return (
    <form
      onSubmit={handleCreateGarment}
      className="bg-zinc-950 border border-pink-500/30 rounded-2xl p-6 space-y-5"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black uppercase tracking-widest text-white flex items-center gap-2">
          <Package size={16} className="text-pink-500" /> Stock New Garment / Prop
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-zinc-500 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>

      {garmentError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs font-bold text-red-400">
          {garmentError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
          >
            {GARMENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
            SKU (optional — auto-generates if blank)
          </label>
          <input
            type="text"
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
            placeholder="e.g. OB-DRES-001"
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white"
          />
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
            Rack / Bin Location
          </label>
          <input
            type="text"
            value={binLocation}
            onChange={(e) => setBinLocation(e.target.value)}
            placeholder="e.g. Rack B • Bin 04"
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
            Chest (in)
          </label>
          <input
            type="number"
            step="0.5"
            value={chest}
            onChange={(e) => setChest(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
            Waist (in)
          </label>
          <input
            type="number"
            step="0.5"
            value={waist}
            onChange={(e) => setWaist(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
            Hips (in)
          </label>
          <input
            type="number"
            step="0.5"
            value={hips}
            onChange={(e) => setHips(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
            Inseam (in)
          </label>
          <input
            type="number"
            step="0.5"
            value={inseam}
            onChange={(e) => setInseam(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
            Shoe Size
          </label>
          <input
            type="number"
            step="0.5"
            value={shoeSize}
            onChange={(e) => setShoeSize(e.target.value)}
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
            Description / Era / Care Notes
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Velvet Victorian tailcoat, dry clean only"
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
            Garment Photo (DigitalOcean Spaces)
          </label>
          <div className="flex items-center gap-3">
            <label className="cursor-pointer px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-white/10 rounded-xl text-xs font-bold text-zinc-200 flex items-center gap-2">
              {uploadingPhoto ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ImagePlus size={14} className="text-pink-400" />
              )}
              {photoUrl ? "Replace Photo" : "Upload Photo"}
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
            {photoUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={photoUrl}
                alt="Uploaded garment preview"
                className="w-11 h-11 rounded-lg object-cover border border-white/10"
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={savingGarment}
          className="px-6 py-2.5 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2"
        >
          {savingGarment ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <QrCode size={14} />
          )}
          Save &amp; Generate QR Label
        </button>
      </div>
    </form>
  );
}
