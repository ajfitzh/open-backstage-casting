// app/components/audition-wizard/Step1ActorInfo.tsx
"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { Camera, Image as ImageIcon, AlertCircle, AlertTriangle, ZoomIn } from "lucide-react";
import PhotoLightboxModal from "@/app/components/PhotoLightboxModal";
import {
  getCameraPermissionGuidance,
  type CameraPermissionGuidance,
} from "@/app/lib/parent-qa-helpers";
import { AuditionFormData, GRADES } from "./types";

interface Props {
  formData: AuditionFormData;
  updateForm: (fields: Partial<AuditionFormData>) => void;
  errors: Record<string, string>;
}

export function Step1ActorInfo({ formData, updateForm, errors }: Props) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraGuidance, setCameraGuidance] = useState<CameraPermissionGuidance | null>(null);
  const [isHeadshotPreviewOpen, setIsHeadshotPreviewOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headshotInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  
  // 🟢 FIX: Store the stream in a ref so we can stop it even after the DOM unmounts
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    // 1. Stop via our saved stream reference
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    // 2. Fallback check for the video element
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const context = canvasRef.current.getContext("2d");
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
      context?.drawImage(videoRef.current, 0, 0);
      updateForm({ headshotUrl: canvasRef.current.toDataURL("image/jpeg") });
      setCameraGuidance(null);
      stopCamera();
    }
  };

  const handleHeadshotFile = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (f) => {
      updateForm({ headshotUrl: f.target?.result as string });
      setCameraGuidance(null);
    };
    reader.readAsDataURL(file);
  };

  const startCamera = () => {
    setCameraGuidance(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraGuidance(getCameraPermissionGuidance({ name: "UnsupportedError" }));
      return;
    }

    setIsCameraOpen(true);
    setTimeout(() => { 
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } })
        .then(s => { 
          streamRef.current = s; // Save the stream specifically
          if (videoRef.current) videoRef.current.srcObject = s; 
        })
        .catch(err => {
          stopCamera();
          setCameraGuidance(getCameraPermissionGuidance(err));
        });
    }, 100);
  };

  return (
    <div className="space-y-8 sm:space-y-12 animate-in slide-in-from-right-8 duration-500">
      <div className="flex flex-col md:flex-row gap-8 sm:gap-12">
        <div className="w-full md:w-64 space-y-4">
            <div className="aspect-[4/5] bg-slate-100 dark:bg-zinc-950 rounded-[1.5rem] sm:rounded-[2.5rem] border-2 border-dashed border-slate-300 dark:border-zinc-800 overflow-hidden relative shadow-inner group">
              {isCameraOpen ? (
                  <><video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover scale-x-[-1]" /><canvas ref={canvasRef} className="hidden" /></>
              ) : formData.headshotUrl ? (
                <button
                  type="button"
                  onClick={() => setIsHeadshotPreviewOpen(true)}
                  className="w-full h-full relative block focus:outline-none focus:ring-2 focus:ring-blue-500"
                  title="Preview headshot"
                  aria-label="Preview headshot"
                >
                  <img src={formData.headshotUrl} alt="Headshot" className="w-full h-full object-cover object-top" />
                  <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-slate-900 text-sm font-semibold shadow">
                      <ZoomIn size={13} /> Preview
                    </span>
                  </span>
                </button>
              ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 dark:text-zinc-500 gap-4"><ImageIcon size={48} className="opacity-35" /><p className="text-sm font-semibold">Headshot Required</p></div>
              )}
            </div>

            {cameraGuidance && (
              <div
                role="alert"
                className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/35 p-3.5 space-y-2.5 text-left"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle size={15} className="text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-amber-950 dark:text-amber-200 leading-snug">
                      {cameraGuidance.title}
                    </p>
                    <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200/90 leading-relaxed">
                      {cameraGuidance.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="w-full bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                >
                  <Camera size={13} /> Take Photo or Choose from Library
                </button>
              </div>
            )}

            <div className="flex gap-2">
              {isCameraOpen ? (
                <>
                  <button type="button" onClick={capturePhoto} className="flex-1 bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"><Camera size={14} /> Capture</button>
                  <button type="button" onClick={stopCamera} className="px-4 bg-white hover:bg-slate-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold border border-slate-300 dark:border-zinc-700 transition-colors">Cancel</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={startCamera} className="flex-1 bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm">
                    <Camera size={14} /> {formData.headshotUrl ? "Retake" : "Camera"}
                  </button>
                  <button type="button" onClick={() => headshotInputRef.current?.click()} className="flex-1 bg-white hover:bg-slate-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold border border-slate-300 dark:border-zinc-700 transition-colors">
                    Upload {formData.headshotUrl ? "New" : ""}
                  </button>
                </>
              )}
              <input
                type="file"
                ref={nativeCameraInputRef}
                className="hidden"
                accept="image/*"
                capture="user"
                onChange={(e) => {
                  handleHeadshotFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <input
                type="file"
                ref={headshotInputRef}
                className="hidden"
                accept="image/*"
                onChange={(e) => {
                  handleHeadshotFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
        </div>
        
        <div className="flex-1 space-y-6 sm:space-y-10">
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">The Actor</h2>
            
            {/* CYT REGISTRATION GATEKEEPER */}
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 p-4 sm:p-5 rounded-2xl mb-6">
              <h3 className="text-amber-900 dark:text-amber-300 font-black uppercase tracking-widest text-xs flex items-center gap-2 mb-2">
                <AlertCircle size={16} /> Stop! CYT Registration Required
              </h3>
              <p className="text-amber-900/90 dark:text-amber-200/90 text-xs sm:text-sm font-medium mb-4">
                For this trial production, you <strong>must</strong> be officially registered for the show on the main CYT website before filling out this digital audition paperwork.
              </p>
              <label className="flex items-start gap-3 cursor-pointer group">
                <input 
                  type="checkbox" 
                  required 
            checked={formData.cytWebsiteRegistered || false}
            onChange={e => updateForm({ cytWebsiteRegistered: e.target.checked })}
                  className="mt-0.5 w-5 h-5 rounded border-amber-400 text-blue-600 focus:ring-blue-500 accent-blue-600 cursor-pointer"
                />
                <span className="text-sm font-bold text-amber-950 dark:text-amber-100 group-hover:text-amber-800 dark:group-hover:text-white transition-colors">
                  I confirm that I have already registered this student for the show on the main CYT website.
                </span>
              </label>
            </div>

            <div className="space-y-4 sm:space-y-6">
              <div id="field-fullName">
                <label className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 mb-2">Full Name</label>
                <input 
                  type="text" 
                  required
                  value={formData.fullName} 
                  onChange={e => updateForm({fullName: e.target.value})} 
                  className={`w-full p-4 rounded-xl bg-white dark:bg-zinc-950 text-slate-900 dark:text-white border font-bold outline-none text-lg transition-colors focus:ring-2 ${errors.fullName ? "border-red-500 bg-red-50 dark:bg-red-950/20 focus:ring-red-200" : "border-slate-300 dark:border-zinc-800 focus:border-blue-600 focus:ring-blue-200"}`} 
                />
                {errors.fullName && <p className="text-red-700 dark:text-red-400 text-sm font-semibold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.fullName}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div id="field-dob">
                    <label className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 mb-2">DOB</label>
                    <input 
                      type="date" 
                      required
                      value={formData.dob} 
                      onChange={e => updateForm({ dob: e.target.value })} 
                      className={`w-full p-4 rounded-xl bg-white dark:bg-zinc-950 text-slate-900 dark:text-white border font-bold outline-none text-lg transition-colors focus:ring-2 ${errors.dob ? "border-red-500 bg-red-50 dark:bg-red-950/20 focus:ring-red-200" : "border-slate-300 dark:border-zinc-800 focus:border-blue-600 focus:ring-blue-200"}`} 
                    />
                    {errors.dob && <p className="text-red-700 dark:text-red-400 text-sm font-semibold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.dob}</p>}
                  </div>
                  <div id="field-grade">
                    <label className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 mb-2">Grade</label>
                    <div className={`grid grid-cols-4 gap-1.5 p-1 rounded-xl transition-colors ${errors.grade ? "bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-800" : ""}`}>
                      {GRADES.map(g => (
                        <button key={g} type="button" onClick={() => updateForm({ grade: g })} className={`py-2 rounded-lg font-black text-[9px] border transition-all ${formData.grade === g ? "bg-blue-600 border-blue-600 text-white shadow-xs" : "bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>{g}</button>
                      ))}
                    </div>
                    {errors.grade && <p className="text-red-700 dark:text-red-400 text-sm font-semibold mt-2 flex items-center gap-1"><AlertCircle size={12}/>{errors.grade}</p>}
                  </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-3">
                <div>
                  <label htmlFor="field-phoneE164" className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 mb-1.5">
                    Parent / Cast Mobile Phone (Optional)
                  </label>
                  <input
                    id="field-phoneE164"
                    type="tel"
                    inputMode="tel"
                    placeholder="(555) 123-4567"
                    value={formData.phoneE164 || ""}
                    onChange={(e) => updateForm({ phoneE164: e.target.value })}
                    className="w-full p-3.5 rounded-xl bg-white dark:bg-zinc-900 text-slate-900 dark:text-white border border-slate-300 dark:border-zinc-800 font-bold outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200 transition-colors"
                  />
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.smsOptIn)}
                    onChange={(e) => updateForm({ smsOptIn: e.target.checked })}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 accent-blue-600"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 leading-snug">
                    Opt in to optional SMS alerts for rehearsal changes, call notices, and urgent announcements. Reply STOP anytime.
                  </span>
                </label>
              </div>
            </div>
        </div>
      </div>

      <PhotoLightboxModal
        isOpen={isHeadshotPreviewOpen}
        onClose={() => setIsHeadshotPreviewOpen(false)}
        imageUrl={formData.headshotUrl || null}
        title={formData.fullName ? `${formData.fullName} — Headshot` : "Actor Headshot"}
        subtitle="Audition Profile Photo"
      />
    </div>
  );
}