/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CheckCircle2, Send, Search, Clock, Plus, User, Trash2, Edit, Lock, CalendarOff } from "lucide-react";
import {
  cancelAudition,
  lookupExistingAuditions,
  submitRealAudition,
} from "@/app/actions/auditions";
import { toast } from "@/app/components/ToastProvider";
import { setAccountPassword } from "@/app/actions/auth";
import { AuditionFormData, AuditionSlot, INITIAL_DATA, PRESET_SONGS } from "@/app/components/audition-wizard/types";
import { Step1ActorInfo } from "@/app/components/audition-wizard/Step1ActorInfo";
import { Step2CastingDetails } from "@/app/components/audition-wizard/Step2CastingDetails";
import { Step3Performance } from "@/app/components/audition-wizard/Step3Performance";
import { Step4AuditionTime } from "@/app/components/audition-wizard/Step4AuditionTime";
import { Step5Conflicts } from "@/app/components/audition-wizard/Step5Conflicts";
import { Step6Committees } from "@/app/components/audition-wizard/Step6Committees";
import { Step7Commitment } from "@/app/components/audition-wizard/Step7Commitment";
import EditAuditionForm from "@/app/components/casting/EditAuditionForm";
import { uploadPublicAuditionFile } from "@/app/lib/public-audition-upload-client";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  DEFERRED_TRACK_DEFAULT_SONG,
  validateAuditionPerformanceStep,
} from "@/app/lib/parent-qa-helpers";
import {
  buildAuditionPrefillPatch,
  calculateAgeOnDate,
  type LinkedChildProfile,
} from "@/app/lib/audition-prefill";

interface ExistingAudition { id: number; name: string; time: string; song: string; rawAuditionData?: unknown; isCheckedIn?: boolean; }
interface Props {
  tenant: string;
  productionId: number;
  auditionUploadIntent: string;
  productionTitle: string;
  productionType?: string;
  productionImage?: string | null;
  slots: AuditionSlot[];
  initialEmail?: string; 
  isGuest?: boolean;
  initialExistingAuditions?: ExistingAudition[];
  linkedChildren?: LinkedChildProfile[];
  productionReferenceDate?: string | null;
  initialStudentId?: number | null;
}

export default function AuditionWizardClient({
  tenant,
  productionId,
  auditionUploadIntent,
  productionTitle,
  productionType = "",
  productionImage = null,
  slots,
  initialEmail,
  isGuest,
  initialExistingAuditions,
  linkedChildren = [],
  productionReferenceDate = null,
  initialStudentId = null,
}: Props) {
  const STORAGE_KEY = `cyt_audition_draft_${productionId}`;
  const isLiteShow =
    /\blite\b/i.test(productionType) ||
    /\b(cyt\s*lite|lite\s*show|kids)\b/i.test(productionTitle);

  const [view, setView] = useState<"login" | "hub" | "wizard">(initialEmail ? "hub" : "login");
  const [existingAuditions, setExistingAuditions] = useState<ExistingAudition[]>(initialExistingAuditions || []);

  const [currentStep, setCurrentStep] = useState(1); 
  const [maxStepReached, setMaxStepReached] = useState(1);
  const [formData, setFormData] = useState<AuditionFormData>(INITIAL_DATA);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [lookupData, setLookupData] = useState({ email: initialEmail || "", dob: "" });
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [assignedAuditionNumber, setAssignedAuditionNumber] = useState<string | null>(null);
  const [isCanceling, setIsCanceling] = useState<number | null>(null);
  
  const [editingAudition, setEditingAudition] = useState<ExistingAudition | null>(null);
  const [isViewOnly, setIsViewOnly] = useState(false); // 🟢 FIX: Track if we are in Read-Only mode
  const [showCommitteeGuide, setShowCommitteeGuide] = useState(false);
  
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const totalSteps = 7;

  // ACCOUNT CLAIMING STATE
  const [isSettingPassword, setIsSettingPassword] = useState(false);
  const [passwordSetSuccess, setPasswordSetSuccess] = useState(false);
  const [accountSetup, setAccountSetup] = useState<"passwordless" | "has_password" | "unavailable" | null>(null);
  const [setupToken, setSetupToken] = useState<string | null>(null);

  useEffect(() => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentStep]);

  useEffect(() => {
    if (view === "wizard") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) try { setFormData(JSON.parse(saved)); } catch (e) {}
    }
  }, [view, STORAGE_KEY]);

  useEffect(() => {
    if (view === "wizard" && currentStep > maxStepReached) setMaxStepReached(currentStep);
    if (view === "wizard" && currentStep > 0 && !isSuccess) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...formData, headshotUrl: null })); } 
      catch (e) { console.warn("Could not save to localStorage."); }
    }
  }, [formData, currentStep, isSuccess, maxStepReached, view, STORAGE_KEY]);

  const updateForm = (fields: Partial<AuditionFormData>) => {
    setFormData((prev) => ({ ...prev, ...fields }));
    const newErrors = { ...errors };
    Object.keys(fields).forEach(key => delete newErrors[key]);
    if (fields.trackDeferred) {
      delete newErrors.musicFile;
      delete newErrors.songTitle;
    }
    setErrors(newErrors);
  };

  const handleSetPassword = async (formDataEvent: FormData) => {
    const password = formDataEvent.get("password") as string;
    if (!password) return;
    
    setIsSettingPassword(true);
    const result = await setAccountPassword(tenant, lookupData.email, password, setupToken);
    
    if (result.success) {
      setPasswordSetSuccess(true);
    } else {
      toast.error(result.error || "Failed to set password. Please try again.");
    }
    setIsSettingPassword(false);
  };

  const handleNext = () => {
    const newErrors: Record<string, string> = {};

    if (currentStep === 1) {
      if (!formData.fullName) newErrors.fullName = "Please enter your full name.";
      if (!formData.dob) newErrors.dob = "Date of birth is required.";
      if (!formData.grade) newErrors.grade = "Please select a grade.";
    }
    if (currentStep === 2) {
      if (!formData.heightFt || !formData.heightIn) newErrors.height = "Please select your height.";
      if (!formData.hairColor) newErrors.hairColor = "Please select your hair color.";
    }
    if (currentStep === 3) {
      Object.assign(newErrors, validateAuditionPerformanceStep(formData));
    }
    if (currentStep === 4) {
      if (!formData.auditionSlotId) newErrors.auditionSlotId = "Please select an audition time slot.";
    }
    if (currentStep === 5) {
      if (!formData.callbackStatus) newErrors.callbackStatus = "Please select your callback availability.";
    }
    if (currentStep === 6 && !isLiteShow) {
      if (!formData.preShow1) newErrors.preShow1 = "Please select at least your 1st Pre-Show committee choice (or click Flexible).";
      if (!formData.show1) newErrors.show1 = "Please select at least your 1st Show Week committee choice (or click Flexible).";
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstErrorId = Object.keys(newErrors)[0];
      document.getElementById(`field-${firstErrorId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setErrors({});
    setCurrentStep((p) => Math.min(p + 1, totalSteps));
  };

  const handleUnlockProfile = async () => {
    setIsProcessing(true);
    const found = await lookupExistingAuditions(tenant, lookupData.email, productionId);
    setExistingAuditions(found);
    setView("hub");
    setIsProcessing(false);
  };

  const startNewAudition = () => {
    setFormData(INITIAL_DATA);
    setCurrentStep(1); setMaxStepReached(1); setIsSuccess(false); setAssignedAuditionNumber(null);
    setPasswordSetSuccess(false); setAccountSetup(null); setSetupToken(null);
    setView("wizard");
  };

  const returnToHub = async () => {
    setIsProcessing(true);
    const found = await lookupExistingAuditions(tenant, lookupData.email, productionId);
    setExistingAuditions(found);
    setIsSuccess(false); setView("hub"); setIsProcessing(false);
  };

  const handleCancelAudition = async (auditionId: number, name: string) => {
    if (!window.confirm(`Are you sure you want to cancel the audition for ${name}? This cannot be undone.`)) return;
    setIsCanceling(auditionId);
    const res = await cancelAudition(tenant, auditionId, lookupData.email);
    if (res.success) setExistingAuditions(prev => prev.filter(a => a.id !== auditionId));
    else toast.error("Failed to cancel. Please try again.");
    setIsCanceling(null);
  };

  const uploadToSpaces = async (
    file: File | Blob,
    filename: string,
    type: string
  ) => {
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
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};
    if (!formData.studentSignature) newErrors.studentSignature = "Student must sign.";
    if (!formData.parentSignature) newErrors.parentSignature = "Parent must sign.";
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      document.getElementById('field-signatures')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setIsProcessing(true);
    try {
      let finalHeadshotUrl = formData.headshotUrl;
      let finalMusicUrl: string | null = null;

      if (formData.headshotUrl && formData.headshotUrl.startsWith('data:')) {
        const res = await fetch(formData.headshotUrl);
        const blob = await res.blob();
        finalHeadshotUrl = await uploadToSpaces(blob, `headshot-${Date.now()}.jpg`, blob.type || 'image/jpeg');
      }

      if (!formData.usePresetSong && !formData.trackDeferred) {
        if (audioFile) {
          finalMusicUrl = await uploadToSpaces(audioFile, audioFile.name, audioFile.type || 'audio/mpeg');
        } else if (
      formData.musicFileName &&
      (/^https?:\/\//i.test(formData.musicFileName.trim()) ||
        formData.musicFileName.trim().startsWith("/api/media/"))
    ) {
          finalMusicUrl = formData.musicFileName.trim();
        }
      }

      const selectedPreset = PRESET_SONGS.find(s => s.title === formData.songTitle);
      const resolvedSongTitle =
        formData.songTitle.trim() ||
        (formData.trackDeferred ? DEFERRED_TRACK_DEFAULT_SONG : "");

      const payloadToSubmit = {
        ...formData,
        songTitle: resolvedSongTitle,
        headshotUrl: finalHeadshotUrl,
        musicFileUrl: finalMusicUrl,
        studentSignature: "Agreed via Click",
        parentSignature: "Agreed via Click",
        practiceAudio: selectedPreset?.audioUrl || null,
        practiceLyrics: selectedPreset?.lyricsUrl || null,
      };

      const result = await submitRealAudition(tenant, productionId, payloadToSubmit, lookupData.email);

      if (result?.success) {
        setIsSuccess(true);
        setPasswordSetSuccess(false);
        setAccountSetup(result.accountSetup ?? "unavailable");
        setSetupToken(result.setupToken ?? null);
        setAssignedAuditionNumber(result.auditionNumber?.toString() || null);
        localStorage.removeItem(STORAGE_KEY);
      } else {
        toast.error(result?.error || "Something went wrong saving your audition. Please try again.");
      }
    } catch (error) {
      console.error(error);
      toast.error("Upload failed. Please check your connection or bucket configuration.");
    } finally {
      setIsProcessing(false);
    }
  };

  // Safe parser for Modal
  const getModalData = () => {
    if (!editingAudition) return {};
    let parsed = editingAudition.rawAuditionData;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch(e) { parsed = {}; }
    }
    return parsed || { fullName: editingAudition.name };
  };

  const firstName = formData.fullName.split(" ")[0] || "Actor";
  const selectedSlot = slots.find(s => s.id === formData.auditionSlotId);

  // === SUCCESS VIEW ===
  if (isSuccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 pb-20">
        <div className="bg-white dark:bg-zinc-900 p-8 sm:p-12 rounded-[2rem] sm:rounded-[3rem] shadow-md dark:shadow-2xl text-center max-w-lg w-full border border-slate-200 dark:border-zinc-800">
          <CheckCircle2 size={64} className="text-emerald-600 dark:text-emerald-500 mx-auto mb-6" />
          <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white mb-4">Wish Granted!</h2>
          
          <div className="space-y-4 mb-6">
            <p className="text-blue-700 dark:text-blue-400 font-black text-lg sm:text-2xl uppercase italic tracking-tight">
              {firstName} is set up for {selectedSlot?.time}!
            </p>
            <p className="text-slate-600 dark:text-zinc-400 text-sm font-medium">
              A confirmation email has been sent to:<br/>
              <span className="font-bold text-slate-900 dark:text-white">{lookupData.email}</span>
            </p>
          </div>

          {assignedAuditionNumber && (
            <div className="mb-8 p-6 sm:p-8 bg-blue-50 dark:bg-blue-900/20 border-2 border-blue-500 rounded-[2rem] animate-in zoom-in-95 duration-500 delay-300">
                <p className="text-blue-700 dark:text-blue-400 font-bold uppercase tracking-widest text-xs mb-2">Your Audition Number</p>
                <p className="text-5xl sm:text-7xl font-black text-blue-800 dark:text-blue-300 italic tracking-tighter">
                  #{assignedAuditionNumber}
                </p>
                <p className="text-blue-800/85 dark:text-blue-300/85 text-xs font-medium mt-3 leading-relaxed">
                  Please remember this number! We will use it to easily identify you during auditions and callbacks.
                </p>
            </div>
          )}

          {passwordSetSuccess ? (
            <div className="mt-8 mb-8 p-6 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 rounded-2xl flex items-center gap-3 text-left">
               <CheckCircle2 className="text-emerald-700 dark:text-emerald-500 shrink-0" size={24} />
               <div>
                 <h4 className="text-emerald-900 dark:text-emerald-400 font-black uppercase tracking-widest text-sm">Account Secured</h4>
                 <p className="text-emerald-800 dark:text-emerald-400/90 text-xs font-medium mt-1">Your password is set. You can now securely log in when the Cast List drops!</p>
               </div>
            </div>
          ) : accountSetup === "passwordless" && setupToken ? (
            <div className="mt-8 mb-8 p-6 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-2xl text-left">
              <div className="flex items-start gap-4">
                <Lock className="text-amber-700 dark:text-amber-500 shrink-0 mt-1" size={24} />
                <div className="w-full">
                  <h4 className="text-amber-950 dark:text-amber-400 font-black uppercase tracking-widest text-sm mb-1">
                    Secure Your Family Hub
                  </h4>
                  <p className="text-slate-700 dark:text-zinc-400 text-xs font-medium mb-4">
                    To securely view the cast list when it drops and accept roles, you need to secure this email address with a password.
                  </p>
                  <form action={handleSetPassword} className="flex flex-col sm:flex-row gap-2">
                    <input 
                      type="password" 
                      name="password"
                      placeholder="Create a password..." 
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="flex-1 bg-white dark:bg-zinc-950 border border-amber-300 dark:border-amber-500/30 rounded-xl px-4 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600"
                    />
                    <button 
                      type="submit"
                      disabled={isSettingPassword}
                      className={getSemanticButtonClass(
                        "primary",
                        "px-4 py-3 sm:py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-colors whitespace-nowrap disabled:opacity-50"
                      )}
                    >
                      {isSettingPassword ? "Saving..." : "Lock Account"}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-8 mb-8 p-6 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl text-left">
              <div className="flex items-start gap-4">
                <Lock className="text-slate-500 dark:text-zinc-500 shrink-0 mt-1" size={24} />
                <div className="w-full">
                  <h4 className="text-slate-900 dark:text-white font-black uppercase tracking-widest text-sm mb-1">
                    {accountSetup === "has_password" ? "Sign In To Your Family Hub" : "Finish Account Setup"}
                  </h4>
                  <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium mb-4">
                    {accountSetup === "has_password"
                      ? "This email already has a password. Sign in to view the cast list, or reset your password if you need a new one."
                      : "We could not start a password setup from this page. Sign in, or use Forgot Password to choose a password for this email."}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Link
                      href="/login"
                      className={getSemanticButtonClass(
                        "primary",
                        "px-4 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-center transition-colors"
                      )}
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/forgot-password"
                      className={getSemanticButtonClass(
                        "secondary",
                        "px-4 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-center transition-colors"
                      )}
                    >
                      Reset Password
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          <div className="space-y-3 mt-4">
            <button
              type="button"
              onClick={startNewAudition}
              className={getSemanticButtonClass(
                "primary",
                "w-full font-black py-4 sm:py-5 rounded-2xl uppercase tracking-widest text-xs sm:text-sm transition-all active:scale-95 text-center"
              )}
            >
              + Add Another Student
            </button>
            <button
              type="button"
              onClick={returnToHub}
              disabled={isProcessing}
              className={getSemanticButtonClass(
                "secondary",
                "w-full font-black py-4 sm:py-5 rounded-2xl uppercase tracking-widest text-xs sm:text-sm transition-all active:scale-95 text-center disabled:opacity-50"
              )}
            >
              Back to My Hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === MAIN VIEW ===
  return (
    <div className="py-4 px-2 sm:px-4 flex flex-col items-center justify-center font-sans overflow-x-hidden">
      <div className="max-w-3xl w-full space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 shrink-0">
          <button
            type="button"
            onClick={() => setView(initialEmail ? "hub" : "login")}
            className={getSemanticButtonClass(
              "secondary",
              "px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1 transition-colors"
            )}
          >
            <ChevronLeft size={15} /> Exit
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <ParentThemeToggle variant="compact" />
            <span className="inline-flex items-center gap-2 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white border border-slate-200 dark:border-zinc-700 px-3 py-1.5 rounded-full text-sm font-semibold shadow-xs">
              {productionImage && (
                 
                <img src={productionImage} alt="" className="w-4 h-4 rounded-full object-cover" />
              )}
              {productionTitle}
            </span>
          </div>
        </div>

        {productionImage && (view === "login" || view === "hub") && (
          <div className="max-w-xl mx-auto overflow-hidden rounded-3xl border border-slate-200 dark:border-zinc-800 shadow-sm dark:shadow-lg max-h-48 relative">
            { }
            <img
              src={productionImage}
              alt={productionTitle}
              className="w-full h-48 object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-5">
              <p className="text-white font-black uppercase italic tracking-tight text-xl drop-shadow">
                {productionTitle} Auditions
              </p>
            </div>
          </div>
        )}

        {/* --- LOGIN VIEW --- */}
        {view === "login" && (
          <div className="bg-white dark:bg-zinc-900 shadow-sm dark:shadow-xl rounded-[1.5rem] sm:rounded-[2.5rem] p-6 sm:p-10 max-w-xl mx-auto border border-slate-200 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-300">
             <div className="text-center mb-6 sm:mb-8">
              <Search size={40} className="text-blue-600 dark:text-blue-500 mx-auto mb-4" />
              <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">Welcome</h2>
              <p className="text-slate-600 dark:text-zinc-400 mt-2 text-sm font-medium">Verify your email to find your family profile.</p>
            </div>
            <form className="space-y-4 sm:space-y-6" onSubmit={(e) => { e.preventDefault(); handleUnlockProfile(); }}>
              <input
                type="email"
                required
                placeholder="Parent Email"
                value={lookupData.email}
                onChange={e => setLookupData({...lookupData, email: e.target.value})}
                className="w-full rounded-xl sm:rounded-2xl border border-slate-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 p-4 sm:p-5 font-bold outline-none focus:border-blue-600 shadow-xs"
              />
              <button
                type="submit"
                disabled={isProcessing}
                className={getSemanticButtonClass(
                  "primary",
                  "w-full py-4 sm:py-5 rounded-xl sm:rounded-2xl font-black uppercase tracking-widest text-sm transition-colors disabled:opacity-50"
                )}
              >
                {isProcessing ? "Searching..." : "Unlock Profile"}
              </button>
            </form>
          </div>
        )}

        {/* --- HUB VIEW --- */}
        {view === "hub" && (
          <div className="bg-white dark:bg-zinc-900 shadow-sm dark:shadow-xl rounded-[1.5rem] sm:rounded-[2.5rem] p-6 sm:p-10 max-w-2xl mx-auto border border-slate-200 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-300">
             <div className="text-center mb-8">
              <User size={40} className="text-blue-600 dark:text-blue-500 mx-auto mb-4" />
              <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">Your Hub</h2>
              <p className="text-slate-600 dark:text-zinc-400 mt-2 text-sm font-medium">Signed in as <span className="font-bold text-slate-900 dark:text-white">{lookupData.email}</span></p>
            </div>
            
            {linkedChildren.length > 0 && (
              <div className="mb-8 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-zinc-300">
                    Who is auditioning?
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(INITIAL_DATA);
                      setCurrentStep(1);
                      setView("wizard");
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-500 dark:text-blue-400"
                  >
                    <Plus size={14} />
                    <span>Add a new child</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {linkedChildren.map((child) => {
                    const age = calculateAgeOnDate(child.dob, productionReferenceDate);
                    const isSelected = initialStudentId === child.id;
                    return (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            ...buildAuditionPrefillPatch(child),
                          }));
                          setCurrentStep(1);
                          setView("wizard");
                        }}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          isSelected
                            ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40"
                            : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400"
                        }`}
                      >
                        <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                          {child.headshotUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={child.headshotUrl}
                              alt={child.fullName}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User size={18} className="text-slate-500 dark:text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {child.fullName}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-zinc-400">
                            {age !== null ? `Age ${age}` : "Age TBA"}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-4 mb-8">
              {existingAuditions.length > 0 ? (
                existingAuditions.map(audition => {
                  // 🟢 FIX: Safely parse JSON for the inline Conflicts view
                  let parsedData: { conflicts?: unknown } = {};
                  if (audition.rawAuditionData) {
                    try {
                      const raw = typeof audition.rawAuditionData === 'string'
                        ? JSON.parse(audition.rawAuditionData)
                        : audition.rawAuditionData;
                      if (raw && typeof raw === 'object') parsedData = raw as { conflicts?: unknown };
                    } catch {
                      parsedData = {};
                    }
                  }
                  const conflictLabel = typeof parsedData.conflicts === 'string' ? parsedData.conflicts : '';

                  return (
                    <div key={audition.id} className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <h4 className="font-black text-lg text-slate-900 dark:text-white tracking-tighter">{audition.name}</h4>
                          <p className="text-xs text-slate-600 dark:text-zinc-400 font-bold flex items-center gap-2 mt-1"><Clock size={12} className="text-blue-600 dark:text-blue-500" /> {audition.time}</p>
                          
                          {/* 🟢 FIX: At-a-glance conflicts view */}
                          <div className="mt-3 max-w-sm">
                            {conflictLabel ? (
                              <p className="text-[10px] sm:text-xs text-amber-900 dark:text-amber-300 font-bold flex items-start gap-1.5 bg-amber-50 dark:bg-amber-900/15 p-2 rounded-lg border border-amber-300 dark:border-amber-800/50">
                                <CalendarOff size={14} className="shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" /> 
                                <span className="line-clamp-2">{conflictLabel}</span>
                              </p>
                            ) : (
                              <p className="text-[10px] sm:text-xs text-emerald-800 dark:text-emerald-400 font-bold flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-900/15 p-2 rounded-lg border border-emerald-200 dark:border-emerald-900/40">
                                <CheckCircle2 size={14} /> No conflicts
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                          {audition.isCheckedIn ? (
                            <button 
                              type="button"
                              onClick={() => { setEditingAudition(audition); setIsViewOnly(true); }}
                              className={getSemanticButtonClass(
                                "secondary",
                                "px-4 py-3 rounded-xl transition-all text-sm font-semibold flex items-center justify-center gap-2"
                              )}
                            >
                              <Lock size={14} /> View
                            </button>
                          ) : (
                            <>
                              <button 
                                type="button"
                                onClick={() => { setEditingAudition(audition); setIsViewOnly(false); }} 
                                className={getSemanticButtonClass(
                                  "secondary",
                                  "px-4 py-3 rounded-xl transition-all text-sm font-semibold flex items-center justify-center gap-2"
                                )}
                              >
                                <Edit size={14} /> Edit
                              </button>
                              <button 
                                type="button"
                                onClick={() => handleCancelAudition(audition.id, audition.name)} 
                                disabled={isCanceling === audition.id}
                                aria-label={`Withdraw audition for ${audition.name}`}
                                title="Withdraw audition"
                                className={getSemanticButtonClass(
                                  "destructive",
                                  "p-3 rounded-xl transition-all flex items-center justify-center disabled:opacity-50"
                                )}
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 bg-slate-50 dark:bg-zinc-950 rounded-3xl border border-dashed border-slate-300 dark:border-zinc-800">
                  <p className="text-slate-600 dark:text-zinc-400 font-bold text-sm">No students registered for this show yet.</p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={startNewAudition}
              className={getSemanticButtonClass(
                "primary",
                "w-full py-4 sm:py-5 rounded-xl sm:rounded-2xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 transition-colors"
              )}
            >
              <Plus size={18} /> Register a Student
            </button>
          </div>
        )}

        {/* --- WIZARD VIEW --- */}
        {view === "wizard" && (
          <div className="bg-white dark:bg-zinc-900 shadow-md dark:shadow-2xl rounded-[1.5rem] sm:rounded-[3rem] border border-slate-200 dark:border-zinc-800 overflow-hidden flex flex-col sm:max-h-[85vh]">
            <div className="bg-slate-50 dark:bg-zinc-950 p-4 sm:p-6 border-b border-slate-200 dark:border-zinc-800 flex justify-between items-center shrink-0">
               <div className="flex gap-1 sm:gap-1.5">
                 {[1,2,3,4,5,6,7].map(i => (
                   <button 
                    key={i} type="button" disabled={i > maxStepReached} onClick={() => setCurrentStep(i)}
                    aria-label={`Step ${i}`}
                    className={`h-1.5 sm:h-2 w-4 sm:w-10 rounded-full transition-all duration-300 ${i === currentStep ? "bg-blue-600 scale-y-125" : i < currentStep ? "bg-slate-800 dark:bg-white" : "bg-slate-300 dark:bg-zinc-800"} ${i <= maxStepReached ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`} 
                   />
                 ))}
               </div>
               <span className="text-sm font-semibold text-slate-600 dark:text-zinc-400">Step {currentStep}/7</span>
            </div>

            <div ref={scrollContainerRef} className="p-5 sm:p-10 overflow-y-auto custom-scrollbar flex-1">
              <form onSubmit={handleSubmit} className="space-y-10 sm:space-y-12 pb-4">
                
                {currentStep === 1 && <Step1ActorInfo formData={formData} updateForm={updateForm} errors={errors} />}
                {currentStep === 2 && <Step2CastingDetails formData={formData} updateForm={updateForm} errors={errors} />}
                {currentStep === 3 && <Step3Performance formData={formData} updateForm={updateForm} errors={errors} setAudioFile={setAudioFile} />}
                {currentStep === 4 && <Step4AuditionTime formData={formData} updateForm={updateForm} errors={errors} slots={slots} />}
                {currentStep === 5 && <Step5Conflicts formData={formData} updateForm={updateForm} errors={errors} />}
                {currentStep === 6 && <Step6Committees formData={formData} updateForm={updateForm} errors={errors} setShowCommitteeGuide={setShowCommitteeGuide} isLiteShow={isLiteShow} />}
                {currentStep === 7 && <Step7Commitment formData={formData} updateForm={updateForm} errors={errors} />}
              
              </form>
            </div>

            <div className="mt-auto p-4 sm:p-6 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex justify-between items-center shrink-0">
                <button
                  type="button"
                  onClick={() => currentStep === 1 ? setView("hub") : setCurrentStep(p => p - 1)}
                  className={getSemanticButtonClass(
                    "secondary",
                    "px-4 sm:px-8 py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold transition-all flex items-center gap-2"
                  )}
                >
                  <ChevronLeft size={18} /> {currentStep === 1 ? "Cancel" : "Back"}
                </button>
                {currentStep < 7 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className={getSemanticButtonClass(
                      "primary",
                      "px-6 sm:px-12 py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold flex items-center gap-2 active:scale-95 transition-all"
                    )}
                  >
                    Next <ChevronRight size={18} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    onClick={handleSubmit}
                    disabled={isProcessing}
                    className={getSemanticButtonClass(
                      "primary",
                      "px-6 sm:px-12 py-3 sm:py-4 rounded-xl sm:rounded-2xl text-sm font-semibold flex items-center gap-2 active:scale-95 transition-all disabled:opacity-50"
                    )}
                  >
                    {isProcessing ? "Processing..." : "Submit"} <Send size={18} />
                  </button>
                )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL OVERLAY FOR EDITING EXISTING AUDITIONS */}
      {editingAudition && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 dark:bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto pt-20">
          <div className="w-full max-w-3xl relative mb-20 animate-in fade-in zoom-in-95 duration-200">
            <button 
              type="button"
              onClick={() => setEditingAudition(null)}
              className="absolute -top-12 right-0 px-3 py-1.5 rounded-lg bg-white/95 text-slate-900 hover:bg-white dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 font-bold tracking-widest uppercase text-xs shadow-sm transition-colors"
            >
              Close
            </button>
            <EditAuditionForm 
              tenant={tenant} 
              auditionId={editingAudition.id} 
              productionId={productionId}
              auditionUploadIntent={auditionUploadIntent}
              isReadOnly={isViewOnly} // 🟢 FIX: Tell the form to lock inputs
              initialData={getModalData()} // 🟢 FIX: Use our safe parser
              onSuccess={() => {
                setEditingAudition(null);
                setIsViewOnly(false);
                returnToHub(); 
              }} 
            />
          </div>
        </div>
      )}

    </div>
  );
}