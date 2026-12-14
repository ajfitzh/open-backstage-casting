"use client";

import React, { useState } from "react";
import { Step1ActorInfo } from "@/app/components/audition-wizard/Step1ActorInfo";
import { Step2CastingDetails } from "@/app/components/audition-wizard/Step2CastingDetails";
import { Step3Performance } from "@/app/components/audition-wizard/Step3Performance";
import { Step5Conflicts } from "@/app/components/audition-wizard/Step5Conflicts";
import { Step6Committees } from "@/app/components/audition-wizard/Step6Committees";
import { AuditionFormData, INITIAL_DATA, PRESET_SONGS } from "@/app/components/audition-wizard/types";
import { updateAuditionDetails } from "@/app/actions/family";
import { uploadPublicAuditionFile } from "@/app/lib/public-audition-upload-client";
import { CheckCircle2, Loader2, User, Theater, Music, CalendarOff, Users, Lock } from "lucide-react";

interface EditAuditionFormProps {
  tenant: string;
  auditionId: number;
  productionId?: number;
  auditionUploadIntent?: string;
  initialData: Partial<AuditionFormData>;
  isReadOnly?: boolean; // 🟢 FIX: Allow the component to accept a read-only flag
  onSuccess?: () => void;
}

const TABS = [
  { id: 1, label: "Actor", icon: User },
  { id: 2, label: "Casting", icon: Theater },
  { id: 3, label: "Music", icon: Music },
  { id: 4, label: "Conflicts", icon: CalendarOff },
  { id: 5, label: "Committees", icon: Users },
];

export default function EditAuditionForm({
  tenant,
  auditionId,
  productionId,
  auditionUploadIntent,
  initialData,
  isReadOnly,
  onSuccess,
}: EditAuditionFormProps) {
  
  // 🟢 FIX: Safe parsing for stringified JSON returned directly from DB fields
  const [formData, setFormData] = useState<AuditionFormData>(() => {
    let parsed = initialData;
    if (typeof initialData === 'string') {
      try { parsed = JSON.parse(initialData); } catch(e) {}
    }
    return { ...INITIAL_DATA, ...parsed };
  });
  
  const [activeTab, setActiveTab] = useState(1);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [showCommitteeGuide, setShowCommitteeGuide] = useState(false);
  
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const updateForm = (fields: Partial<AuditionFormData>) => {
    setFormData(prev => ({ ...prev, ...fields }));
    setError(null);
    setSuccess(false);
  };

  const uploadToSpaces = async (
    file: File | Blob,
    filename: string,
    type: string,
    folder: "headshots" | "auditions" = "auditions"
  ) => {
    if (productionId && auditionUploadIntent) {
      return uploadPublicAuditionFile(
        file,
        filename,
        type,
        {
          tenant,
          productionId,
          intentToken: auditionUploadIntent,
        }
      );
    }

    const response = await fetch("/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filename,
        fileType: type,
        tenant,
        folder,
        sizeBytes: file.size,
      }),
    });

    const data = await response.json();

    if (
      !response.ok ||
      !data.uploadUrl ||
      !data.publicUrl
    ) {
      throw new Error(
        data.error || "Failed to prepare upload."
      );
    }

    const uploadHeaders: Record<string, string> =
      data.headers && typeof data.headers === "object"
        ? data.headers
        : {
            "Content-Type": data.contentType || type,
            "x-amz-acl": data.acl || "private",
          };

    const uploadResponse = await fetch(
      data.uploadUrl,
      {
        method: "PUT",
        body: file,
        headers: uploadHeaders,
      }
    );

    if (!uploadResponse.ok) {
      throw new Error(
        `Upload failed (HTTP ${uploadResponse.status}).`
      );
    }

    return data.publicUrl as string;
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    
    try {
      let finalHeadshotUrl = formData.headshotUrl;
      let finalMusicUrl = formData.musicFileUrl;

      // Only upload a new headshot if they selected a new local file (data:image)
      if (formData.headshotUrl && formData.headshotUrl.startsWith('data:')) {
        const res = await fetch(formData.headshotUrl);
        const blob = await res.blob();
        finalHeadshotUrl = await uploadToSpaces(blob, `headshot-${Date.now()}.jpg`, blob.type || 'image/jpeg', 'headshots');
      }

      // Only upload new audio if they attached a new local file
      if (!formData.usePresetSong && !formData.trackDeferred) {
        if (audioFile) {
          finalMusicUrl = await uploadToSpaces(audioFile, audioFile.name, audioFile.type || 'audio/mpeg', 'auditions');
        } else if (
      formData.musicFileName &&
      (/^https?:\/\//i.test(formData.musicFileName.trim()) ||
        formData.musicFileName.trim().startsWith("/api/media/"))
    ) {
          finalMusicUrl = formData.musicFileName.trim();
        }
      } else if (formData.trackDeferred) {
        finalMusicUrl = "";
      }

      const selectedPreset = PRESET_SONGS.find(s => s.title === formData.songTitle);

      const payloadToSubmit = {
        ...formData,
        headshotUrl: finalHeadshotUrl,
        musicFileUrl: finalMusicUrl,
        practiceAudio: selectedPreset?.audioUrl || formData.practiceAudio || null,
      };

      const result = await updateAuditionDetails(tenant, auditionId, payloadToSubmit);
      
      if (result.success) {
        setSuccess(true);
        if (onSuccess) onSuccess();
      } else {
        setError(result.error || "Failed to update audition. Please try again.");
      }
    } catch (err) {
      console.error(err);
      setError("Failed to upload files. Please check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-zinc-950 rounded-[2rem] p-4 sm:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col max-h-[85vh]">
      
      {/* HEADER */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4 mb-4 shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="text-xl sm:text-2xl font-black uppercase italic tracking-tight text-zinc-900 dark:text-white">
            {isReadOnly ? "Audition Profile Viewer" : "Edit Audition Profile"}
          </h3>
          {isReadOnly && (
            <span className="bg-zinc-100 dark:bg-zinc-900 text-zinc-500 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
              <Lock size={12} /> Locked
            </span>
          )}
        </div>
        <p className="text-xs sm:text-sm text-zinc-500 font-medium mt-1">
          {isReadOnly ? "This audition has been checked in and is locked from further edits." : "Updates lock automatically when you check in on Audition Day."}
        </p>
      </div>

      {/* TABS */}
      <div className="flex gap-2 overflow-x-auto pb-3 border-b border-slate-200 dark:border-zinc-800 mb-6 shrink-0 custom-scrollbar mask-linear-fade">
        {TABS.map(t => {
          const isActive = activeTab === t.id;
          return (
            <button 
              type="button"
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 text-[10px] sm:text-xs font-black uppercase tracking-widest rounded-xl flex items-center gap-2 whitespace-nowrap transition-all border ${
                isActive 
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                  : 'bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <t.icon size={16} className={isActive ? "text-white" : "text-slate-500 dark:text-zinc-400"} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* SCROLLABLE FORM CONTENT - 🟢 FIX: wrapped in <fieldset disabled> to natively freeze all inputs inside */}
      <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 pb-6">
        <fieldset disabled={isReadOnly} className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
          {activeTab === 1 && <Step1ActorInfo formData={formData} updateForm={updateForm} errors={{}} />}
          {activeTab === 2 && <Step2CastingDetails formData={formData} updateForm={updateForm} errors={{}} />}
          {activeTab === 3 && <Step3Performance formData={formData} updateForm={updateForm} errors={{}} setAudioFile={setAudioFile} />}
          {activeTab === 4 && <Step5Conflicts formData={formData} updateForm={updateForm} errors={{}} />}
          {activeTab === 5 && <Step6Committees formData={formData} updateForm={updateForm} errors={{}} setShowCommitteeGuide={setShowCommitteeGuide} />}
        </fieldset>
      </div>

      {/* FOOTER / SAVE BUTTON */}
      <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 shrink-0 bg-white dark:bg-zinc-950">
        {error && (
          <div className="p-4 mb-4 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-sm font-bold rounded-xl border border-red-200 dark:border-red-900/50">
            {error}
          </div>
        )}

        {isReadOnly ? (
          <button 
            type="button"
            onClick={() => onSuccess && onSuccess()} 
            className="w-full bg-white hover:bg-slate-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-800 dark:text-white border border-slate-300 dark:border-zinc-700 py-4 sm:py-5 rounded-xl sm:rounded-2xl font-black uppercase tracking-widest transition-all shadow-xs text-sm flex items-center justify-center"
          >
            Close Viewer
          </button>
        ) : (
          <button 
            type="button"
            onClick={handleSave} 
            disabled={isSaving}
            className="w-full bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white py-4 sm:py-5 rounded-xl sm:rounded-2xl font-black uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] text-sm"
          >
            {isSaving ? <Loader2 size={18} className="animate-spin" /> : (success ? <CheckCircle2 size={18} /> : "Save Profile Updates")}
          </button>
        )}
      </div>

      {/* MODAL OVERLAY FOR COMMITTEE GUIDE */}
      {showCommitteeGuide && (
         <div className="fixed inset-0 bg-slate-950/75 dark:bg-zinc-950/80 backdrop-blur-sm z-[200] flex items-center justify-center p-4" onClick={() => setShowCommitteeGuide(false)}>
           <div className="bg-white dark:bg-zinc-900 w-full max-w-2xl max-h-[85vh] rounded-[2rem] shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-zinc-800" onClick={e => e.stopPropagation()}>
            
            <div className="p-6 border-b border-slate-200 dark:border-zinc-800 flex justify-between items-center bg-slate-50 dark:bg-zinc-950 shrink-0">
              <h3 className="font-black text-xl uppercase italic tracking-widest text-slate-900 dark:text-white">Committee Guide</h3>
              <button type="button" onClick={() => setShowCommitteeGuide(false)} aria-label="Close committee guide" className="text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white text-3xl leading-none">&times;</button>
            </div>
            
            <div className="p-6 overflow-y-auto custom-scrollbar space-y-8">
              {/* OMITTED FOR BREVITY */}
              <button type="button" onClick={() => setShowCommitteeGuide(false)} className="w-full mt-4 bg-white hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-800 dark:text-white border border-slate-300 dark:border-zinc-700 py-4 rounded-xl font-black uppercase tracking-widest text-xs transition-colors">
                Close Guide
              </button>
            </div>
          </div>
         </div>
      )}
    </div>
  );
}