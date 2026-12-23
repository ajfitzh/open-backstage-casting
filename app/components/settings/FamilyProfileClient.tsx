// app/components/settings/FamilyProfileClient.tsx
"use client";

import React, { useEffect, useState } from "react";
import { User, Home, HeartPulse, Shirt, Phone, Save, CheckCircle2, ShieldAlert, SunMoon, ZoomIn, Calendar, Camera, Loader2, AlertCircle } from "lucide-react";
import { updateStudentMasterProfile } from "@/app/actions/family";
import { toast } from "@/app/components/ToastProvider";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";
import PhotoLightboxModal from "@/app/components/PhotoLightboxModal";
import CameraPhotoCaptureModal from "@/app/components/CameraPhotoCaptureModal";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  formatPhoneNumberInput,
  normalizeDateOfBirthInput,
  parseLegacyEmergencyContact,
  parseTargetStudentIdFromLocation,
  validateDateOfBirth,
  validateEmergencyContactPhone,
} from "@/app/lib/parent-qa-helpers";

const T_SHIRT_SIZES = ["Youth S", "Youth M", "Youth L", "Adult S", "Adult M", "Adult L", "Adult XL", "Adult XXL"];

interface FamilyMemberProfile {
  id: number;
  firstName?: string;
  lastName?: string;
  headshot?: string | null;
  dobValue?: string;
  dateOfBirth?: string;
  address?: string;
  emergencyContact?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  tShirtSize?: string;
  allergies?: string;
  tylenol?: boolean;
  ibuprofen?: boolean;
  phoneE164?: string;
  smsOptIn?: boolean;
}

function hydrateFamilyMember(raw: FamilyMemberProfile): FamilyMemberProfile {
  const parsedEmergency = parseLegacyEmergencyContact(
    raw.emergencyContactName ?? raw.emergencyContact,
    raw.emergencyContactPhone
  );
  const normalizedDob = normalizeDateOfBirthInput(raw.dobValue ?? raw.dateOfBirth);
  return {
    ...raw,
    dobValue: normalizedDob,
    dateOfBirth: normalizedDob || "Not Set",
    emergencyContactName: parsedEmergency.name,
    emergencyContactPhone: parsedEmergency.phone,
  };
}

export default function FamilyProfileClient({
  tenant,
  initialFamily,
}: {
  tenant: string;
  initialFamily: FamilyMemberProfile[];
  userEmail?: string;
}) {
  const [family, setFamily] = useState<FamilyMemberProfile[]>(() =>
    (Array.isArray(initialFamily) ? initialFamily : []).map(hydrateFamilyMember)
  );
  const [savingId, setSavingId] = useState<number | null>(null);
  const [successId, setSuccessId] = useState<number | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<number | null>(null);
  const [cameraTargetPerson, setCameraTargetPerson] = useState<FamilyMemberProfile | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<number, { dob?: string; emergencyPhone?: string }>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

  useEffect(() => {
    let clearTimer: number | undefined;
    let scrollTimer: number | undefined;

    const focusStudentFromLocation = () => {
      if (typeof window === "undefined") return;
      const targetId = parseTargetStudentIdFromLocation(
        window.location.hash,
        window.location.search
      );
      if (!targetId) return;

      const matched = family.find((p) => String(p.id) === targetId);
      if (!matched) return;

      const element = document.getElementById(`student-${matched.id}`);
      if (!element) return;

      scrollTimer = window.setTimeout(() => {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);

      setHighlightedId(String(matched.id));
      if (clearTimer) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        setHighlightedId(null);
      }, 2800);
    };

    focusStudentFromLocation();
    window.addEventListener("hashchange", focusStudentFromLocation);
    return () => {
      window.removeEventListener("hashchange", focusStudentFromLocation);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      if (clearTimer) window.clearTimeout(clearTimer);
    };
  }, [family]);

  const handleUpdateField = (
    personId: number,
    field: keyof FamilyMemberProfile,
    value: string | boolean
  ) => {
    setFamily(prev =>
      prev.map((p) => {
        if (p.id !== personId) return p;
        if (field === "dobValue" && typeof value === "string") {
          return { ...p, dobValue: value, dateOfBirth: value || "Not Set" };
        }
        return { ...p, [field]: value } as FamilyMemberProfile;
      })
    );
    if (field === "dobValue" || field === "emergencyContactPhone") {
      setFieldErrors((prev) => ({
        ...prev,
        [personId]: {
          ...prev[personId],
          ...(field === "dobValue" ? { dob: undefined } : {}),
          ...(field === "emergencyContactPhone" ? { emergencyPhone: undefined } : {}),
        },
      }));
    }
  };

  const handleStudentPhotoUpload = async (person: FamilyMemberProfile, file: File) => {
    setUploadingPhotoId(person.id);
    try {
      const signRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type || "image/jpeg",
          tenant,
          folder: "headshots",
          sizeBytes: file.size,
        }),
      });
      if (!signRes.ok) {
        const err = await signRes.json().catch(() => ({}));
        throw new Error(err.error || "Upload request rejected.");
      }
      const { uploadUrl, publicUrl, headers: signedHeaders, acl, contentType } = await signRes.json();
      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: signedHeaders || {
          "Content-Type": contentType || file.type || "image/jpeg",
          "x-amz-acl": acl || "private",
        },
        body: file,
      });
      if (!putRes.ok) throw new Error("Failed to upload photo.");

      const saveRes = await updateStudentMasterProfile(tenant, person.id, {
        headshotUrl: publicUrl,
      });
      if (!saveRes.success) {
        throw new Error(saveRes.error || "Photo uploaded, but could not save to profile.");
      }
      handleUpdateField(person.id, "headshot", publicUrl);
      toast.success("Profile photo updated.");
    } catch (err: unknown) {
      toast.error(err instanceof Error && err.message ? err.message : "Could not upload photo.");
    } finally {
      setUploadingPhotoId(null);
    }
  };

  const handleSaveProfile = async (person: FamilyMemberProfile) => {
    const dobCheck = validateDateOfBirth(person.dobValue || "");
    const phoneCheck = validateEmergencyContactPhone(person.emergencyContactPhone || "");

    if (!dobCheck.ok || !phoneCheck.ok) {
      setFieldErrors((prev) => ({
        ...prev,
        [person.id]: {
          dob: dobCheck.ok ? undefined : dobCheck.error,
          emergencyPhone: phoneCheck.ok ? undefined : phoneCheck.error,
        },
      }));
      toast.error(!dobCheck.ok ? dobCheck.error : !phoneCheck.ok ? phoneCheck.error : "Please check highlighted fields.");
      return;
    }

    setSavingId(person.id);
    const res = await updateStudentMasterProfile(tenant, person.id, {
      dateOfBirth: dobCheck.value,
      address: person.address,
      emergencyContactName: person.emergencyContactName || "",
      emergencyContactPhone: phoneCheck.formatted,
      tShirtSize: person.tShirtSize,
      allergies: person.allergies,
      tylenol: person.tylenol,
      ibuprofen: person.ibuprofen,
      phoneE164: person.phoneE164 || "",
      smsOptIn: Boolean(person.smsOptIn),
    });

    if (res.success) {
      handleUpdateField(person.id, "emergencyContactPhone", phoneCheck.formatted);
      setSuccessId(person.id);
      setTimeout(() => setSuccessId(null), 3000);
    } else {
      toast.error(res.error || "Failed to save profile.");
    }
    setSavingId(null);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-blue-600 to-indigo-600 rounded-[2rem] p-8 shadow-md dark:shadow-xl text-white">
         <div>
            <h2 className="text-3xl font-semibold tracking-tight mb-2">Master Family Profile</h2>
            <p className="text-blue-100 text-sm font-medium leading-relaxed max-w-xl">
              Set this up once, and never fill out a paper medical form again. This data automatically securely attaches to your audition and class registrations.
            </p>
         </div>
      </div>

      {/* DISPLAY THEME PREFERENCE */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-[2rem] p-6 sm:p-8 shadow-sm dark:shadow-xl space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-700 dark:text-blue-400">
            <SunMoon size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 dark:text-white">
              Appearance &amp; Theme
            </h3>
            <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              Choose Light, Dark, or System appearance for parent-facing pages.
            </p>
          </div>
        </div>
        <ParentThemeToggle variant="full" />
      </section>

      <div className="space-y-6">
        {family.map((person) => {
          const isHighlighted = highlightedId === String(person.id);
          const fullName = `${person.firstName || ""} ${person.lastName || ""}`.trim() || "Student";
          const personErrors = fieldErrors[person.id] || {};
          return (
          <div
            key={person.id}
            id={`student-${person.id}`}
            className={`scroll-mt-24 bg-white dark:bg-zinc-900 rounded-[2rem] overflow-hidden transition-all duration-500 ${
              isHighlighted
                ? "border-2 border-blue-600 dark:border-blue-400 ring-4 ring-blue-500/35 dark:ring-blue-400/35 shadow-xl shadow-blue-600/10"
                : "border border-slate-200 dark:border-white/5 shadow-sm dark:shadow-2xl"
            }`}
          >
             
             {/* Header */}
             <div className="p-6 sm:p-8 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                   <div className="relative shrink-0">
                     {person.headshot ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              url: person.headshot || "",
                              title: `${fullName} — Profile Photo`,
                              subtitle: "Master Family Profile",
                            })
                          }
                          className="group relative w-16 h-16 rounded-full overflow-hidden border-2 border-slate-300 dark:border-zinc-700 hover:border-blue-600 dark:hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors block"
                          title={`Preview ${fullName}'s photo`}
                          aria-label={`Preview ${fullName}'s photo`}
                        >
                          <img src={person.headshot} alt={fullName} className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-200" />
                          <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn size={16} />
                          </span>
                        </button>
                     ) : (
                        <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center border-2 border-slate-300 dark:border-zinc-700">
                           <User size={24} className="text-slate-500 dark:text-zinc-500" />
                        </div>
                     )}
                     <button
                       type="button"
                       disabled={uploadingPhotoId === person.id}
                       onClick={() => setCameraTargetPerson(person)}
                       aria-label={`Update ${fullName}'s photo`}
                       title={`Take or upload photo for ${fullName}`}
                       className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-blue-600 hover:bg-blue-700 text-white border-2 border-white dark:border-zinc-900 flex items-center justify-center shadow-sm transition-colors disabled:opacity-50"
                     >
                       {uploadingPhotoId === person.id ? <Loader2 size={12} className="animate-spin" /> : <Camera size={12} />}
                     </button>
                   </div>
                   <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-2xl font-black text-slate-900 dark:text-white tracking-tighter">{person.firstName} {person.lastName}</h3>
                        {isHighlighted && (
                          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-500/20 border border-blue-300 dark:border-blue-500/40 text-sm font-semibold text-blue-800 dark:text-blue-200">
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-slate-600 dark:text-zinc-400 uppercase tracking-widest">
                        DOB: {person.dobValue || "Not Set"}
                      </p>
                   </div>
                </div>
                
                <button 
                  type="button"
                  onClick={() => handleSaveProfile(person)}
                  disabled={savingId === person.id}
                  className={
                    successId === person.id
                      ? "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 shadow-sm shrink-0 bg-emerald-600 text-white"
                      : getSemanticButtonClass(
                          "primary",
                          "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 active:scale-95 shrink-0 disabled:opacity-50"
                        )
                  }
                >
                  {savingId === person.id ? "Saving..." : successId === person.id ? <><CheckCircle2 size={16}/> Saved</> : <><Save size={16}/> Save Profile</>}
                </button>
             </div>

             {/* Form Body */}
             <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8 sm:gap-12">
                
                {/* Column 1: Logistics */}
                <div className="space-y-6">
                   <h4 className="text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2">
                     <Home size={14} /> Logistics &amp; Contact
                   </h4>

                   <div className="space-y-2">
                      <label htmlFor={`dob-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                        <Calendar size={12}/> Date of Birth
                      </label>
                      <input
                         id={`dob-${person.id}`}
                         type="date"
                         value={person.dobValue || ""}
                         onChange={(e) => handleUpdateField(person.id, "dobValue", e.target.value)}
                         className={`w-full bg-white dark:bg-zinc-950 border rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white outline-none transition-colors ${
                           personErrors.dob
                             ? "border-red-500 focus:border-red-600"
                             : "border-slate-300 dark:border-zinc-800 focus:border-blue-600"
                         }`}
                      />
                      {personErrors.dob && (
                        <p className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1">
                          <AlertCircle size={12} /> {personErrors.dob}
                        </p>
                      )}
                   </div>
                   
                   <div className="space-y-2">
                      <label htmlFor={`address-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400">Home Address</label>
                      <input 
                         id={`address-${person.id}`}
                         type="text" 
                         placeholder="123 Main St, Fredericksburg VA 22401"
                         value={person.address || ""}
                         onChange={(e) => handleUpdateField(person.id, 'address', e.target.value)}
                         className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 transition-colors"
                      />
                   </div>

                   {/* SPLIT EMERGENCY CONTACT FIELDS */}
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                     <div className="space-y-2">
                        <label htmlFor={`ec-name-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                          <User size={12}/> Emergency Contact Name
                        </label>
                        <input 
                           id={`ec-name-${person.id}`}
                           type="text" 
                           placeholder="Jane Doe"
                           value={person.emergencyContactName || ""}
                           onChange={(e) => handleUpdateField(person.id, 'emergencyContactName', e.target.value)}
                           className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 transition-colors"
                        />
                     </div>
                     <div className="space-y-2">
                        <label htmlFor={`ec-phone-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                          <Phone size={12}/> Emergency Contact Phone
                        </label>
                        <input 
                           id={`ec-phone-${person.id}`}
                           type="tel"
                           inputMode="tel"
                           placeholder="(555) 123-4567"
                           value={person.emergencyContactPhone || ""}
                           onChange={(e) =>
                             handleUpdateField(
                               person.id,
                               'emergencyContactPhone',
                               formatPhoneNumberInput(e.target.value)
                             )
                           }
                           className={`w-full bg-white dark:bg-zinc-950 border rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none transition-colors ${
                             personErrors.emergencyPhone
                               ? "border-red-500 focus:border-red-600"
                               : "border-slate-300 dark:border-zinc-800 focus:border-blue-600"
                           }`}
                        />
                        {personErrors.emergencyPhone && (
                          <p className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1">
                            <AlertCircle size={12} /> {personErrors.emergencyPhone}
                          </p>
                        )}
                     </div>
                   </div>

                   <div className="space-y-2">
                      <label htmlFor={`shirt-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                        <Shirt size={12}/> T-Shirt Size
                      </label>
                      <select 
                         id={`shirt-${person.id}`}
                         value={person.tShirtSize || ""}
                         onChange={(e) => handleUpdateField(person.id, 'tShirtSize', e.target.value)}
                         className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-600 transition-colors cursor-pointer"
                      >
                         <option value="" disabled>Select a size...</option>
                         {T_SHIRT_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                   </div>

                   <div className="p-4 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl space-y-3">
                      <div className="space-y-2">
                         <label htmlFor={`sms-phone-${person.id}`} className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                           <Phone size={12}/> Mobile Phone for SMS Alerts
                         </label>
                         <input
                            id={`sms-phone-${person.id}`}
                            type="tel"
                            inputMode="tel"
                            placeholder="(555) 123-4567"
                            value={person.phoneE164 || ""}
                            onChange={(e) =>
                              handleUpdateField(
                                person.id,
                                "phoneE164",
                                formatPhoneNumberInput(e.target.value)
                              )
                            }
                            className="w-full bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-800 rounded-xl p-3.5 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 transition-colors"
                         />
                      </div>
                      <label className="flex items-start justify-between gap-3 cursor-pointer group">
                         <span className="text-xs font-bold text-slate-700 dark:text-zinc-300 group-hover:text-slate-950 dark:group-hover:text-white transition-colors leading-snug">
                           Opt in to SMS notifications for rehearsal blasts, daily call notices, and urgent updates
                         </span>
                         <input
                           type="checkbox"
                           checked={Boolean(person.smsOptIn)}
                           onChange={(e) => handleUpdateField(person.id, "smsOptIn", e.target.checked)}
                           className="mt-0.5 w-5 h-5 shrink-0 rounded border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-blue-600 focus:ring-blue-600 accent-blue-600"
                         />
                      </label>
                   </div>
                </div>

                {/* Column 2: Medical */}
                <div className="space-y-6">
                   <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2">
                     <HeartPulse size={14} /> Medical &amp; Safety
                   </h4>

                   <div className="space-y-2">
                      <label className="block text-sm font-semibold text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                        <ShieldAlert size={12} className="text-amber-600 dark:text-amber-500" /> Allergies / Medical Notes
                      </label>
                      <textarea 
                         placeholder="E.g., Peanut allergy, carries epi-pen. Or type 'None'."
                         value={person.allergies || ""}
                         onChange={(e) => handleUpdateField(person.id, 'allergies', e.target.value)}
                         className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-800 rounded-xl p-4 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 transition-colors min-h-[100px]"
                      />
                   </div>

                   <div className="p-4 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl space-y-4">
                      <p className="text-sm font-semibold text-slate-600 dark:text-zinc-400 leading-relaxed">
                         Staff Medication Permission
                      </p>
                      
                      <label className="flex items-center justify-between cursor-pointer group">
                         <span className="text-sm font-bold text-slate-800 dark:text-zinc-300 group-hover:text-slate-950 dark:group-hover:text-white transition-colors">Provide Tylenol (Acetaminophen)</span>
                         <input 
                           type="checkbox" 
                           checked={person.tylenol || false}
                           onChange={(e) => handleUpdateField(person.id, 'tylenol', e.target.checked)}
                           className="w-5 h-5 rounded text-blue-600 bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 accent-blue-600" 
                         />
                      </label>

                      <div className="h-px bg-slate-200 dark:bg-zinc-800 w-full" />

                      <label className="flex items-center justify-between cursor-pointer group">
                         <span className="text-sm font-bold text-slate-800 dark:text-zinc-300 group-hover:text-slate-950 dark:group-hover:text-white transition-colors">Provide Advil/Motrin (Ibuprofen)</span>
                         <input 
                           type="checkbox" 
                           checked={person.ibuprofen || false}
                           onChange={(e) => handleUpdateField(person.id, 'ibuprofen', e.target.checked)}
                           className="w-5 h-5 rounded text-blue-600 bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 accent-blue-600" 
                         />
                      </label>
                   </div>
                </div>

              </div>
           </div>
          );
        })}
      </div>

      <PhotoLightboxModal
        isOpen={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        imageUrl={previewPhoto?.url || null}
        title={previewPhoto?.title || "Photo Preview"}
        subtitle={previewPhoto?.subtitle}
      />

      <CameraPhotoCaptureModal
        isOpen={Boolean(cameraTargetPerson)}
        onClose={() => setCameraTargetPerson(null)}
        title={
          cameraTargetPerson
            ? `Update Photo — ${cameraTargetPerson.firstName || "Student"}`
            : "Update Student Photo"
        }
        onPhotoSelected={(file) => {
          if (cameraTargetPerson) {
            handleStudentPhotoUpload(cameraTargetPerson, file);
          }
        }}
      />
    </div>
  );
}