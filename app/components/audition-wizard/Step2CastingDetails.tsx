// app/components/audition-wizard/Step2CastingDetails.tsx
"use client";

import React from "react";
import { Ruler, AlertCircle, Check, Sparkles } from "lucide-react";
import { AuditionFormData, HAIR_COLORS, INCHES } from "./types";

interface Props {
  formData: AuditionFormData;
  updateForm: (fields: Partial<AuditionFormData>) => void;
  errors: Record<string, string>;
}

export function Step2CastingDetails({ formData, updateForm, errors }: Props) {
  // Helper to auto-scroll to the next section after a quick-tap
  const scrollToNext = (id: string) => {
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  return (
    <div className="space-y-8 sm:space-y-12 animate-in slide-in-from-right-8 duration-500">
      <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">Casting Details</h2>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10">
        
        {/* --- HEIGHT --- */}
        <div id="field-height" className={`bg-slate-50 dark:bg-zinc-950 p-6 sm:p-8 rounded-[1.5rem] sm:rounded-[2.5rem] border space-y-6 transition-colors ${errors.height ? "border-red-500 bg-red-50/50 dark:bg-red-950/20" : "border-slate-200 dark:border-zinc-800"}`}>
          <label className="block text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-4 flex items-center gap-2"><Ruler size={16} /> Height</label>
          <div className="flex gap-2 sm:gap-4">
            {["4","5","6"].map(ft => (
              <button key={ft} type="button" onClick={() => updateForm({ heightFt: ft })} className={`flex-1 py-3 sm:py-4 rounded-xl sm:rounded-2xl font-black text-lg border transition-all ${formData.heightFt === ft ? "bg-blue-600 border-blue-600 text-white shadow-sm" : "bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>{ft}&apos;</button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1 sm:gap-2">
            {INCHES.map(inch => (
              <button key={inch} type="button" onClick={() => { updateForm({ heightIn: inch }); scrollToNext('field-hairColor'); }} className={`py-2 rounded-lg font-black text-[10px] border transition-all ${formData.heightIn === inch ? "bg-blue-600 border-blue-600 text-white shadow-xs" : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>{inch}&quot;</button>
            ))}
          </div>
          {errors.height && <p className="text-red-700 dark:text-red-400 text-[10px] uppercase font-bold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.height}</p>}
        </div>

        {/* --- HAIR COLOR --- */}
        <div id="field-hairColor" className="space-y-6 scroll-mt-24">
            <label className="block text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-4">Hair Color</label>
            <div className={`grid grid-cols-2 gap-2 p-2 rounded-2xl ${errors.hairColor ? "bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-800" : ""}`}>
              {HAIR_COLORS.map(c => (
                <button key={c} type="button" onClick={() => { updateForm({ hairColor: c }); scrollToNext('field-roles'); }} className={`py-3 sm:py-4 rounded-xl font-black text-[9px] uppercase border transition-all ${formData.hairColor === c ? "bg-blue-600 border-blue-600 text-white shadow-sm" : "bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>{c}</button>
              ))}
            </div>
            {errors.hairColor && <p className="text-red-700 dark:text-red-400 text-[10px] uppercase font-bold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.hairColor}</p>}
        </div>

        {/* --- PREFERRED ROLES (REDESIGNED TO POP) --- */}
        <div id="field-roles" className="space-y-6 md:col-span-2 pt-6 border-t border-slate-200 dark:border-zinc-800 scroll-mt-24">
          
          <div className="bg-blue-50 dark:bg-blue-900/10 border-2 border-blue-200 dark:border-blue-800 p-6 sm:p-8 rounded-[1.5rem] space-y-6">
            <div className="space-y-2">
              <label className="block text-[10px] font-black uppercase text-blue-900 dark:text-blue-300 tracking-widest mb-2">What role do you want?</label>
              <input 
                type="text" 
                required
                placeholder="E.g. The Baker, Jack, or Any" 
                value={formData.preferredRoles || ''} 
                onChange={e => updateForm({ preferredRoles: e.target.value })} 
                className="w-full p-4 rounded-xl bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-blue-300 dark:border-blue-800 font-bold outline-none text-sm transition-colors focus:ring-2 focus:ring-blue-500 shadow-xs" 
              />
            </div>
            
            <label className="flex items-center gap-3 p-4 bg-white dark:bg-zinc-900 rounded-xl border border-blue-200 dark:border-blue-800 cursor-pointer transition-colors hover:border-blue-400 shadow-xs">
              <input 
                type="checkbox" 
                checked={formData.acceptAnyRole || false} 
                onChange={e => { updateForm({ acceptAnyRole: e.target.checked }); if(e.target.checked) scrollToNext('field-romance'); }} 
                className="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 accent-blue-600 cursor-pointer" 
              />
              <span className="font-bold text-sm text-blue-950 dark:text-blue-100">I will accept any role</span>
            </label>
          </div>

          {/* --- THE FORGOTTEN FIELDS & ROMANCE TOGGLES --- */}
          <div id="field-romance" className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 scroll-mt-24">
            
            <button 
              type="button" 
              onClick={() => updateForm({ acceptRomance: !formData.acceptRomance })}
              className={`w-full p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2 transition-all text-center ${
                formData.acceptRomance
                  ? "bg-blue-50 dark:bg-blue-900/20 border-blue-600 dark:border-blue-500"
                  : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                formData.acceptRomance ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-zinc-600"
              }`}>
                {formData.acceptRomance && <Check size={14} className="text-white" />}
              </div>
              <div>
                <p className={`font-bold text-xs ${formData.acceptRomance ? "text-blue-800 dark:text-blue-300" : "text-slate-800 dark:text-zinc-200"}`}>Stage Romance</p>
                <p className="text-[10px] text-slate-600 dark:text-zinc-400 mt-1">Comfortable being cast in a role that includes romantic scene work? (Note: CYT Fred no longer allows stage kissing).</p>
              </div>
            </button>

            <button 
              type="button" 
              onClick={() => updateForm({ willingToAlterAppearance: !(formData as any).willingToAlterAppearance } as any)}
              className={`w-full p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2 transition-all text-center ${
                (formData as any).willingToAlterAppearance
                  ? "bg-blue-50 dark:bg-blue-900/20 border-blue-600 dark:border-blue-500"
                  : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                (formData as any).willingToAlterAppearance ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-zinc-600"
              }`}>
                {(formData as any).willingToAlterAppearance && <Check size={14} className="text-white" />}
              </div>
              <div>
                <p className={`font-bold text-xs ${(formData as any).willingToAlterAppearance ? "text-blue-800 dark:text-blue-300" : "text-slate-800 dark:text-zinc-200"}`}>Alter Appearance</p>
                <p className="text-[10px] text-slate-600 dark:text-zinc-400 mt-1">Willing to cut or dye hair if asked.</p>
              </div>
            </button>

            <button 
              type="button" 
              onClick={() => updateForm({ fearOfHeights: !formData.fearOfHeights })}
              className={`w-full p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2 transition-all text-center ${
                formData.fearOfHeights
                  ? "bg-amber-50 dark:bg-amber-500/15 border-amber-500"
                  : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                formData.fearOfHeights ? "border-amber-600 bg-amber-600" : "border-slate-300 dark:border-zinc-600"
              }`}>
                {formData.fearOfHeights && <Check size={14} className="text-white" />}
              </div>
              <div>
                <p className={`font-bold text-xs ${formData.fearOfHeights ? "text-amber-900 dark:text-amber-300" : "text-slate-800 dark:text-zinc-200"}`}>Fear of Heights</p>
                <p className="text-[10px] text-slate-600 dark:text-zinc-400 mt-1">Uncomfortable on scaffolding or flying.</p>
              </div>
            </button>

          </div>

          <div className="space-y-2 pt-4">
              <label className="block text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-2 flex items-center gap-2"><Sparkles size={14} /> Other Talents (Optional)</label>
              <textarea 
                placeholder="Acrobatics, juggling, plays guitar, stage combat, etc." 
                value={formData.otherTalents || ''} 
                onChange={e => updateForm({ otherTalents: e.target.value })} 
                className="w-full p-4 rounded-xl bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-800 font-bold outline-none text-sm transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-200 resize-none min-h-[80px]" 
              />
          </div>

        </div>
      </div>
    </div>
  );
}