// app/components/audition-wizard/Step3Performance.tsx
"use client";

import React, { useState, useRef, useEffect } from "react";
import { UploadCloud, Sparkles, Music, Volume2, FileAudio, AlertCircle, Mic2, CheckCircle2 } from "lucide-react";
import { AuditionFormData, PRESET_SONGS } from "./types";
import { DEFERRED_TRACK_LABEL } from "@/app/lib/parent-qa-helpers";
import VocalRangeTester from "./VocalRangeTester";

interface Props {
  formData: AuditionFormData;
  updateForm: (fields: Partial<AuditionFormData>) => void;
  errors: Record<string, string>;
  setAudioFile: (file: File | null) => void;
}

export function Step3Performance({ formData, updateForm, errors, setAudioFile }: Props) {
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  
  // Local state to track which input box the string currently belongs to
  const [musicInputMode, setMusicInputMode] = useState<"file" | "link">("file");
  
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize mode if returning to a saved draft with a link
  useEffect(() => {
    if (formData.musicFileName && (formData.musicFileName.startsWith('http') || formData.musicFileName.startsWith('www'))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMusicInputMode("link");
    }
  }, [formData.musicFileName]);

  useEffect(() => {
    return () => { audioRef.current?.pause(); };
  }, []);

  const scrollToNext = (id: string) => {
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  const togglePreview = (e: React.MouseEvent, trackId: string, url: string) => {
    e.stopPropagation();
    if (!url) return;
    if (playingTrackId === trackId) {
      audioRef.current?.pause();
      setPlayingTrackId(null);
    } else {
      if (audioRef.current) audioRef.current.pause();
      audioRef.current = new Audio(url);
      audioRef.current.play();
      setPlayingTrackId(trackId);
      audioRef.current.onended = () => setPlayingTrackId(null);
    }
  };

  const handleStartTest = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setPlayingTrackId(null);
    }
  };

  return (
    <div className="space-y-8 sm:space-y-12 animate-in slide-in-from-right-8 duration-500">
      <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">The Performance</h2>
      
      {/* --- BACKING TRACK SECTION --- */}
      <div className="flex bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-2 rounded-[1.5rem] sm:rounded-[2rem]">
        <button 
          type="button" 
          onClick={() => { updateForm({ usePresetSong: false, songTitle: "", musicFileName: "", trackDeferred: false }); scrollToNext('field-songTitle'); }} 
          className={`flex-1 py-4 sm:py-6 rounded-xl sm:rounded-[1.5rem] font-black uppercase tracking-widest text-[10px] sm:text-sm transition-all flex flex-col items-center gap-2 ${!formData.usePresetSong ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200'}`}
        >
          <UploadCloud size={24} className={!formData.usePresetSong ? "text-white" : "opacity-60"} /> Upload My Own
        </button>
        <button 
          type="button" 
          onClick={() => { 
            setAudioFile(null); 
            updateForm({ usePresetSong: true, songTitle: "", musicFileName: "", trackDeferred: false }); 
            scrollToNext('field-songTitle');
          }} 
          className={`flex-1 py-4 sm:py-6 rounded-xl sm:rounded-[1.5rem] font-black uppercase tracking-widest text-[10px] sm:text-sm transition-all flex flex-col items-center gap-2 ${formData.usePresetSong ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200'}`}
        >
          <Sparkles size={24} className={formData.usePresetSong ? "text-white" : "opacity-60"} /> Easy-Start / House Track
        </button>
      </div>

      {formData.usePresetSong ? (
        <div id="field-songTitle" className={`space-y-6 animate-in slide-in-from-top-4 p-4 rounded-3xl scroll-mt-24 ${errors.songTitle ? "bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-800" : ""}`}>
          <p className="text-slate-600 dark:text-zinc-400 font-medium text-sm sm:text-base text-center max-w-xl mx-auto">
            Don&apos;t have an MP3 ready? Pick &quot;Happy Birthday&quot;, House Accompaniment, or an Easy-Start preset — we&apos;ve got you covered at auditions!
          </p>
          {errors.songTitle && <p className="text-red-700 dark:text-red-400 text-sm uppercase font-black text-center animate-pulse flex justify-center items-center gap-2"><AlertCircle size={16}/>{errors.songTitle}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {PRESET_SONGS.map(s => {
              const isSelected = formData.songTitle === s.title;
              const isPlaying = playingTrackId === s.id;
              return (
                <div key={s.id} className="relative group">
                  <button type="button" onClick={() => { updateForm({ songTitle: s.title, trackDeferred: false }); scrollToNext('field-vocalRange'); }} className={`w-full p-6 sm:p-8 rounded-[1.5rem] sm:rounded-[2rem] border-2 text-left transition-all ${isSelected ? "bg-blue-600 border-blue-600 text-white shadow-md scale-[1.02]" : "bg-white dark:bg-zinc-900 text-slate-900 dark:text-white border-slate-200 dark:border-zinc-800 hover:border-blue-500"}`}>
                    <Music size={24} className={`mb-3 ${isSelected ? "text-white" : "text-blue-600 dark:text-blue-400"} opacity-70`} />
                    <p className="font-black text-sm sm:text-xl uppercase italic leading-tight pr-8">{s.title}</p>
                    {s.subtitle && (
                      <p className={`mt-1.5 text-xs font-medium ${isSelected ? "text-blue-100" : "text-slate-600 dark:text-zinc-400"}`}>
                        {s.subtitle}
                      </p>
                    )}
                  </button>
                  {s.audioUrl ? (
                    <button
                      type="button"
                      onClick={(e) => togglePreview(e, s.id, s.audioUrl)}
                      aria-label={isPlaying ? `Stop preview for ${s.title}` : `Listen to preview for ${s.title}`}
                      className={`absolute top-4 right-4 p-3 rounded-full shadow-md transition-all active:scale-90 z-10 ${isPlaying ? "bg-amber-500 text-amber-950 animate-pulse" : isSelected ? "bg-white text-blue-700 hover:bg-blue-50" : "bg-blue-600 text-white hover:bg-blue-700"}`}
                      title={isPlaying ? "Stop Preview" : "Listen to Track"}
                    >
                      <Volume2 size={16} />
                    </button>
                  ) : (
                    <span className={`absolute top-4 right-4 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${isSelected ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700"}`}>
                      No MP3
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4 animate-in slide-in-from-top-4">
            <div id="field-songTitle" className="scroll-mt-24">
              <label className="block text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-2">
                Song Title {formData.trackDeferred ? "(Optional for now)" : ""}
              </label>
              <input type="text" required={!formData.trackDeferred} value={formData.songTitle} onChange={(e) => updateForm({ songTitle: e.target.value })} className={`w-full rounded-xl border bg-white dark:bg-zinc-950 p-6 sm:p-8 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 font-black text-xl sm:text-3xl italic outline-none shadow-xs transition-colors ${errors.songTitle ? "border-red-500 focus:ring-2 focus:ring-red-200" : "border-slate-300 dark:border-zinc-700 focus:border-blue-600"}`} placeholder="E.g. On My Own (or leave blank if undecided)" />
              {errors.songTitle && <p className="text-red-700 dark:text-red-400 text-[10px] uppercase font-bold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.songTitle}</p>}
            </div>

            {/* DEFERRED TRACK / BRINGING ACCOMPANIMENT FALLBACK */}
            <div className={`rounded-2xl border p-4 sm:p-5 transition-all ${formData.trackDeferred ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-400 dark:border-emerald-500/40" : "bg-blue-50/70 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/25"}`}>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formData.trackDeferred)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (checked) {
                      setAudioFile(null);
                    }
                    updateForm({ trackDeferred: checked });
                  }}
                  className="mt-0.5 w-5 h-5 rounded border-slate-400 text-blue-600 focus:ring-blue-500 accent-blue-600 cursor-pointer shrink-0"
                />
                <div className="space-y-1 flex-1">
                  <span className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    {DEFERRED_TRACK_LABEL}
                    {formData.trackDeferred && (
                      <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </span>
                  <p className="text-xs font-medium text-slate-600 dark:text-zinc-300 leading-relaxed">
                    Don&apos;t have an .mp3 file on hand? Check this to finish registering right now — you can upload a track later from your Family Hub or bring accompaniment to auditions.
                  </p>
                </div>
              </label>
              <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  Prefer a built-in option like Happy Birthday or House Accompaniment?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAudioFile(null);
                    updateForm({ usePresetSong: true, songTitle: PRESET_SONGS[0].title, musicFileName: "", trackDeferred: false });
                  }}
                  className="text-xs font-black text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 underline underline-offset-2"
                >
                  Use Built-In / House Track →
                </button>
              </div>
            </div>
            
            {!formData.trackDeferred && (
            <div id="field-musicFile" className="pt-6 sm:pt-8 border-t border-slate-200 dark:border-zinc-800">
              <button type="button" onClick={() => fileInputRef.current?.click()} className={`w-full p-8 sm:p-16 border-4 border-dashed rounded-[2rem] sm:rounded-[3rem] flex flex-col items-center gap-4 sm:gap-6 transition-all ${musicInputMode === "file" && formData.musicFileName ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-500 text-emerald-800 dark:text-emerald-300" : errors.musicFile ? "bg-red-50 dark:bg-red-950/20 border-red-400 text-red-700 dark:text-red-400" : "border-slate-300 dark:border-zinc-800 hover:border-blue-600 text-slate-600 dark:text-zinc-400"}`}>
                {musicInputMode === "file" && formData.musicFileName ? (
                  <><FileAudio size={48} /><span className="font-black text-sm sm:text-2xl italic">{formData.musicFileName}</span></>
                ) : (
                  <><UploadCloud size={32} /><span className="font-black uppercase tracking-widest text-[10px] sm:text-xl text-center">Upload MP3 Backing Track</span></>
                )}
                <input type="file" ref={fileInputRef} className="hidden" onChange={(e) => { 
                  if (e.target.files?.[0]) { 
                    setMusicInputMode("file");
                    setAudioFile(e.target.files[0]); 
                    updateForm({ musicFileName: e.target.files[0].name, trackDeferred: false }); 
                    scrollToNext('field-vocalRange'); 
                  } 
                }} accept="*/*" />
              </button>
              {errors.musicFile && <p className="text-red-700 dark:text-red-400 text-[10px] uppercase font-bold mt-4 text-center flex justify-center items-center gap-1"><AlertCircle size={12}/>{errors.musicFile}</p>}

              <div className="mt-6 flex items-center gap-4 w-full">
                <div className="h-px bg-slate-200 dark:bg-zinc-800 flex-1" />
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-400">OR</span>
                <div className="h-px bg-slate-200 dark:bg-zinc-800 flex-1" />
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-2 flex items-center gap-2">
                    Paste a Link Instead
                  </label>
                  <input 
                    type="url" 
                    placeholder="YouTube or Google Drive link..."
                    className="w-full bg-white dark:bg-zinc-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-medium focus:border-blue-600 outline-none"
                    value={musicInputMode === "link" ? formData.musicFileName : ''}
                    onChange={(e) => {
                      setMusicInputMode("link");
                      updateForm({ musicFileName: e.target.value, trackDeferred: false });
                      setAudioFile(null); 
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-2 flex items-center gap-2">
                    Start Time (Cue Point)
                  </label>
                  <input 
                    type="text" 
                    placeholder="e.g. 1:45 or 0:30"
                    className="w-full bg-white dark:bg-zinc-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-medium focus:border-blue-600 outline-none"
                    value={(formData as any).musicStartTime || ''}
                    onChange={(e) => {
                      updateForm({ musicStartTime: e.target.value } as any);
                    }}
                  />
                </div>
              </div>
            </div>
            )}
        </div>
      )}

      {/* LIVE VOCAL RANGE FINDER SECTION */}
      <div id="field-vocalRange" className="pt-8 sm:pt-12 border-t border-slate-200 dark:border-zinc-800 animate-in slide-in-from-bottom-4 scroll-mt-24">
        <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter mb-6 flex items-center gap-3">
           <Mic2 className="text-blue-600 dark:text-blue-500" /> Vocal Range
        </h3>
        
        {/* Manual Text Input */}
        <div className="mb-8">
          <label className="block text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-2">Write in your Voice Part or Range</label>
          <input 
            type="text" 
            required
            placeholder="e.g. Alto, Tenor, or C3-G5" 
            value={formData.vocalRange || ''} 
            onChange={e => updateForm({ vocalRange: e.target.value })} 
            className="w-full bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-800 p-4 rounded-xl font-bold outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500 shadow-xs" 
          />
        </div>

        <div className="relative">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200 dark:border-zinc-800" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white dark:bg-zinc-900 px-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-400">Or use our interactive tool</span>
          </div>
        </div>

        <div className="mt-8 space-y-6">
            {/* 🟢 FIX: Removed the duplicate warning box. It is safely embedded in the VocalRangeTester component! */}
            <VocalRangeTester 
                onStartTest={handleStartTest}
                onRangeFound={(voiceType, low, high) => {
                    updateForm({ 
                      vocalRange: `${low}-${high} (${voiceType})`,
                      voiceType: voiceType
                    });
                }} 
            />
        </div>
      </div>

    </div>
  );
}