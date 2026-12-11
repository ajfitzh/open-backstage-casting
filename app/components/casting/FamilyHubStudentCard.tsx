// app/components/casting/FamilyHubStudentCard.tsx
"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { Clock, AlertCircle, CheckCircle2, PenTool, Lock, Ticket, Megaphone, CreditCard, Loader2, QrCode, MapPin, Mic, Package, Shirt, Sparkles, BookOpen, Info, ZoomIn } from "lucide-react";
import AcceptRoleModal from "./AcceptRoleModal";
import EditAuditionForm from "./EditAuditionForm"; // 🟢 NEW IMPORT
import StudentQrPassModal from "./StudentQrPassModal";
import CalendarSubscribeMenu from "./CalendarSubscribeMenu";
import PhotoLightboxModal from "@/app/components/PhotoLightboxModal";
import { saveStudentBio, saveCongratsAd, saveTicketsSold } from "@/app/actions/auditions";
import { hasPopulatedShowPlot } from "@/app/lib/show-week-types";
import { buildShowSlug } from "@/app/lib/script-helpers";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  buildFamilyProfileStudentHref,
  buildKidBlockingHref,
  CAST_BIO_HELPER_CAPTION,
  CAST_BIO_TOOLTIP_COPY,
  CONGRATS_AD_HELPER_CAPTION,
  CONGRATS_AD_TOOLTIP_COPY,
} from "@/app/lib/parent-qa-helpers";
import type { AuditionFormData } from "@/app/components/audition-wizard/types";
import type { StudentShowPlotDto } from "@/app/lib/show-week-types";

type ShowPlotFields = Pick<StudentShowPlotDto, "micNumber" | "personalProps" | "quickChanges">;

interface FamilyStudent {
  id: number;
  name: string;
  status?: string | null;
  studentId?: number | null;
  personId?: number | null;
  bio?: string | null;
  congratsAd?: string | null;
  ticketsSold?: number | null;
  headshot?: string | null;
  rawAuditionData?: Partial<AuditionFormData> | null;
  signatures?: string | null;
  paidFees?: boolean | null;
  productionFeeStatus?: string | null;
  showPlot?: ShowPlotFields | null;
  checkedIn?: boolean | null;
  timeSlot?: string | null;
  role?: string | null;
}

interface FamilyShow {
  id: number;
  title: string;
  image?: string | null;
  productionFee?: number | string | null;
}

interface FamilyHubStudentCardProps {
  student: FamilyStudent;
  show: FamilyShow;
  tenant: string;
  userEmail: string;
  hasSharedBlocking?: boolean;
  hasScript?: boolean;
  showPlot?: ShowPlotFields | null;
  calendarFeedPath?: string;
  organizationWaiverText?: string | null;
}

function errorMessage(err: unknown): string | undefined {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return undefined;
}

export default function FamilyHubStudentCard({ student, show, tenant, userEmail, hasSharedBlocking = false, hasScript = false, showPlot = null, calendarFeedPath = "", organizationWaiverText = null }: FamilyHubStudentCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditingAudition, setIsEditingAudition] = useState(false); // 🟢 NEW STATE
  const [isQrPassOpen, setIsQrPassOpen] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string; subtitle?: string } | null>(null);
  const [openInfoTip, setOpenInfoTip] = useState<"bio" | "ad" | null>(null);
  
  // Bio State
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioText, setBioText] = useState(student.bio || "");
  const [isSavingBio, setIsSavingBio] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const bioSaveLockRef = useRef(false);

  // Congrats Ad State
  const [isEditingAd, setIsEditingAd] = useState(false);
  const [adText, setAdText] = useState(student.congratsAd || "");
  const [isSavingAd, setIsSavingAd] = useState(false);
  const [adError, setAdError] = useState<string | null>(null);
  const adSaveLockRef = useRef(false);

  // Tickets State
  const [ticketsSold, setTicketsSold] = useState(student.ticketsSold || 0);
  const [editTickets, setEditTickets] = useState(student.ticketsSold || 0);
  const [isSavingTickets, setIsSavingTickets] = useState(false);

  // Payment State
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const isCast = student.status === "Cast";
  const studentPersonId = student.studentId || student.personId || student.id;
  const studentHeadshotUrl: string | null =
    student.rawAuditionData?.headshotUrl || student.headshot || null;
  const cardPhotoUrl: string | null = studentHeadshotUrl || show?.image || null;
  const cardPhotoTitle = studentHeadshotUrl
    ? `${student.name} — Headshot`
    : `${show?.title || "Show"} Poster`;
  const hasSignedLegal = student.signatures?.includes("S") && student.signatures?.includes("P");
  const isFeePaid = Boolean(student.paidFees || student.productionFeeStatus === "Paid");
  const productionFeeAmount = Number(show?.productionFee ?? 0);
  const resolvedShowPlot = showPlot || student.showPlot || null;
  const showGoBagCard = hasPopulatedShowPlot(resolvedShowPlot);

  const handlePayProductionFee = async () => {
     setIsStartingCheckout(true);
     setPaymentError(null);
     try {
       const res = await fetch("/api/checkout", {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({
           tenant,
           auditionId: student.id,
           productionId: show.id,
           returnPath: "/",
         }),
       });
       const data = await res.json().catch(() => ({}));
       if (!res.ok || !data.url) {
         throw new Error(data.error || "Could not start Stripe checkout.");
       }
       window.location.href = data.url;
     } catch (err: unknown) {
       setPaymentError(errorMessage(err) || "Payment error. Please try again.");
       setIsStartingCheckout(false);
     }
  };
  
  const wordCount = bioText.trim().split(/\s+/).filter((w: string) => w.length > 0).length;

  const handleSaveBio = async () => {
     if (bioSaveLockRef.current) return;
     bioSaveLockRef.current = true;
     setIsSavingBio(true);
     setBioError(null);
     try {
       const res = await saveStudentBio(tenant, student.id, bioText);
       if (res && typeof res === "object" && "success" in res && res.success === false) {
         setBioError(
           ("error" in res && typeof res.error === "string" && res.error) ||
             "Could not save program bio."
         );
         return;
       }
       setIsEditingBio(false);
     } catch {
       setBioError("Could not save program bio. Please try again.");
     } finally {
       bioSaveLockRef.current = false;
       setIsSavingBio(false);
     }
  };

  const handleSaveAd = async () => {
     if (adSaveLockRef.current) return;
     adSaveLockRef.current = true;
     setIsSavingAd(true);
     setAdError(null);
     try {
       const res = await saveCongratsAd(tenant, student.id, adText);
       if (res && typeof res === "object" && "success" in res && res.success === false) {
         setAdError(
           ("error" in res && typeof res.error === "string" && res.error) ||
             "Could not save congrats ad."
         );
         return;
       }
       setIsEditingAd(false);
     } catch {
       setAdError("Could not save congrats ad. Please try again.");
     } finally {
       adSaveLockRef.current = false;
       setIsSavingAd(false);
     }
  };

  const handleSaveTickets = async () => {
     setIsSavingTickets(true);
     await saveTicketsSold(tenant, student.studentId as number, show.id, editTickets);
     setTicketsSold(editTickets);
     setIsSavingTickets(false);
  };

  const secondaryChipClass = getSemanticButtonClass(
    "secondary",
    "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors"
  );

  return (
    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-3xl p-6 shadow-sm dark:shadow-xl relative">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-4">
        <div className="flex items-center gap-4 min-w-0">
          {cardPhotoUrl && (
            <button
              type="button"
              onClick={() =>
                setPreviewPhoto({
                  url: cardPhotoUrl,
                  title: cardPhotoTitle,
                  subtitle: show?.title || undefined,
                })
              }
              className="group relative w-14 h-14 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-lg shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-500"
              title={`Preview ${cardPhotoTitle}`}
              aria-label={`Preview ${cardPhotoTitle}`}
            >
              <img
                src={cardPhotoUrl}
                alt={cardPhotoTitle}
                className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-200"
              />
              <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <ZoomIn size={16} />
              </span>
            </button>
          )}
          <div className="min-w-0">
            <Link
              href={buildFamilyProfileStudentHref(studentPersonId)}
              className="inline-block max-w-full group focus:outline-none focus:underline"
              title={`Open ${student.name}'s profile in Master Family Profile`}
            >
              <h3 className="text-2xl font-black text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-400 tracking-tighter truncate transition-colors">
                {student.name}
              </h3>
            </Link>
            <p className="text-xs font-bold text-slate-600 dark:text-zinc-400 uppercase tracking-widest truncate">{show.title}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isCast && hasScript && (
            <Link
              href={`/shows/${buildShowSlug(show)}/script`}
              className={secondaryChipClass}
              title="Open Rehearsal Script & My Lines"
            >
              <BookOpen size={13} className="text-blue-600 dark:text-blue-400" /> Script
            </Link>
          )}
          {hasSharedBlocking && isCast && (
            <Link
              href={buildKidBlockingHref(show.id, studentPersonId)}
              className={secondaryChipClass}
              title={`View ${student.name}'s Stage Blocking`}
            >
              <MapPin size={13} className="text-blue-600 dark:text-blue-400" /> View Blocking
            </Link>
          )}
          {hasSharedBlocking && !isCast && (
            <span
              aria-disabled="true"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-bold tracking-wide bg-slate-100 dark:bg-zinc-950 text-slate-500 dark:text-zinc-500 border border-slate-200 dark:border-zinc-800 cursor-not-allowed select-none"
              title="Stage blocking unlocks once this student is cast in the show."
            >
              <MapPin size={13} className="opacity-60" /> Not cast in this show yet
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsQrPassOpen(true)}
            className={secondaryChipClass}
            title="Open Digital Check-In QR Pass"
          >
            <QrCode size={13} className="text-blue-600 dark:text-blue-400" /> QR Pass
          </button>
          {calendarFeedPath ? (
            <CalendarSubscribeMenu
              calendarFeedPath={calendarFeedPath}
              label="Calendar"
              triggerClassName={secondaryChipClass}
            />
          ) : null}
        </div>
      </div>

      {/* SHOW-WEEK GO-BAG / SHOW CARD */}
      {showGoBagCard && resolvedShowPlot && (
        <div className="mb-4 bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50/70 dark:from-indigo-950/60 dark:via-zinc-950 dark:to-zinc-950 border border-blue-200 dark:border-indigo-500/30 rounded-2xl p-4 space-y-3 shadow-xs dark:shadow-inner">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-black text-[10px] uppercase tracking-widest text-blue-800 dark:text-indigo-300 flex items-center gap-1.5">
              <Sparkles size={12} className="text-blue-600 dark:text-amber-400" /> Show Card
            </h4>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-500">
              Show-Week Go-Bag
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {resolvedShowPlot.micNumber && (
              <div className="rounded-xl bg-white dark:bg-zinc-900/90 border border-slate-200 dark:border-white/5 p-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-400 flex items-center gap-1 mb-1">
                  <Mic size={11} /> Mic #
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                  {resolvedShowPlot.micNumber}
                </p>
              </div>
            )}
            {resolvedShowPlot.personalProps && (
              <div className="rounded-xl bg-white dark:bg-zinc-900/90 border border-slate-200 dark:border-white/5 p-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400 flex items-center gap-1 mb-1">
                  <Package size={11} /> Personal Props
                </p>
                <p className="text-xs font-medium text-slate-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                  {resolvedShowPlot.personalProps}
                </p>
              </div>
            )}
            {resolvedShowPlot.quickChanges && (
              <div className="rounded-xl bg-white dark:bg-zinc-900/90 border border-slate-200 dark:border-white/5 p-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-indigo-700 dark:text-purple-400 flex items-center gap-1 mb-1">
                  <Shirt size={11} /> Quick-Changes
                </p>
                <p className="text-xs font-medium text-slate-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                  {resolvedShowPlot.quickChanges}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 🟢 NEW PRE-CASTING / AUDITION PHASE UI */}
      {!isCast && (
         <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                 <Clock size={18} className="text-slate-600 dark:text-zinc-400" />
              </div>
              <div>
                 <p className="font-black text-slate-900 dark:text-zinc-200 text-sm uppercase tracking-widest">
                   {student.checkedIn ? "Audition Complete" : "Audition Pending"}
                 </p>
                 <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">
                   {student.checkedIn 
                     ? "The directors are currently deliberating. Cast list drops Friday!" 
                     : `You are scheduled for ${student.timeSlot || 'your slot'}. You can update your form until you arrive.`}
                 </p>
              </div>
            </div>
            
            {!student.checkedIn && (
              <button 
                type="button"
                onClick={() => setIsEditingAudition(true)}
                className={getSemanticButtonClass(
                  "secondary",
                  "px-5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-colors shrink-0"
                )}
              >
                Edit Details
              </button>
            )}
         </div>
      )}

      {isCast && !hasSignedLegal && (
         <>
           <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/35 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center gap-4">
                 <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                    <AlertCircle size={18} className="text-amber-700 dark:text-amber-400" />
                 </div>
                 <div>
                    <p className="font-black text-amber-950 dark:text-amber-200 text-sm uppercase tracking-widest">Role Offered: {student.role || "Cast Member"}</p>
                    <p className="text-xs text-amber-900 dark:text-amber-300/90 font-semibold">Action Required: Accept your role and sign waivers to confirm casting.</p>
                 </div>
              </div>
              <button 
                 type="button"
                 onClick={() => setIsModalOpen(true)}
                 className={getSemanticButtonClass(
                   "primary",
                   "px-6 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-colors shrink-0"
                 )}
              >
                 Accept &amp; Sign
              </button>
           </div>
           <AcceptRoleModal 
             isOpen={isModalOpen}
             onClose={() => setIsModalOpen(false)}
             onSuccess={() => { setIsModalOpen(false); window.location.reload(); }}
             tenant={tenant} auditionId={student.id} studentName={student.name} roleName={student.role || "Cast Member"} showTitle={show.title} parentEmail={userEmail}
             organizationWaiverText={organizationWaiverText}
           />
         </>
      )}

      {isCast && hasSignedLegal && (
         <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
            
            <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/25 rounded-2xl p-4 flex items-center gap-4">
               <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <CheckCircle2 size={18} className="text-emerald-700 dark:text-emerald-400" />
               </div>
               <div>
                  <p className="font-black text-emerald-950 dark:text-emerald-300 text-sm uppercase tracking-widest">Role Accepted: {student.role || "Cast Member"}</p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-400/90 font-medium">Waivers signed. You are officially in the cast!</p>
               </div>
            </div>

            <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4 shadow-xs dark:shadow-inner">
               <h4 className="font-black text-[10px] uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-2 flex items-center gap-2">
                  <PenTool size={12} /> Production Action Items
               </h4>

               {/* Task 0: Production Fee */}
               <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                     <CreditCard size={16} className={isFeePaid ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"} />
                     <div>
                        <p className="font-black text-slate-900 dark:text-white text-sm">Production Fee</p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">
                           {isFeePaid
                              ? "Paid in full — thank you!"
                              : productionFeeAmount > 0
                                 ? `Balance due: $${productionFeeAmount.toFixed(2)}`
                                 : "Pay cast participation fee online via Stripe."}
                        </p>
                        {paymentError && (
                           <p className="text-xs text-red-700 dark:text-red-400 font-bold mt-1">{paymentError}</p>
                        )}
                     </div>
                  </div>
                  {isFeePaid ? (
                     <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-[10px] font-black uppercase tracking-widest shrink-0">
                        <CheckCircle2 size={12} /> Paid
                     </span>
                  ) : (
                     <button
                        type="button"
                        disabled={isStartingCheckout}
                        onClick={handlePayProductionFee}
                        className={getSemanticButtonClass(
                          "primary",
                          "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-colors disabled:opacity-50 shrink-0"
                        )}
                     >
                        {isStartingCheckout ? <Loader2 size={12} className="animate-spin" /> : <CreditCard size={12} />}
                        {isStartingCheckout
                           ? "Redirecting..."
                           : productionFeeAmount > 0
                              ? `Pay $${productionFeeAmount.toFixed(2)}`
                              : "Pay Fee"}
                     </button>
                  )}
               </div>

               {/* Task 1: Tickets Sold */}
               <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-xl overflow-hidden p-4">
                  <div className="flex justify-between items-center mb-2">
                     <div className="flex items-center gap-2">
                        <Ticket size={16} className="text-blue-600 dark:text-blue-400" />
                        <div>
                           <p className="font-black text-slate-900 dark:text-white text-sm">Tickets Sold</p>
                           <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">Goal: 20 tickets per family.</p>
                        </div>
                     </div>
                     <div className="flex items-center gap-2">
                        <span className="text-xl font-black text-blue-700 dark:text-blue-400">{ticketsSold}</span>
                        <span className="text-sm font-bold text-slate-500 dark:text-zinc-400">/ 20</span>
                     </div>
                  </div>
                  
                  <div className="w-full bg-slate-200 dark:bg-zinc-950 rounded-full h-3 mb-4 overflow-hidden border border-slate-300 dark:border-zinc-800">
                     <div 
                        className="bg-blue-600 h-3 rounded-full transition-all duration-500" 
                        style={{ width: `${Math.min((ticketsSold / 20) * 100, 100)}%` }}
                     />
                  </div>

                  <div className="flex gap-2">
                     <input 
                        type="number" 
                        min="0"
                        value={editTickets}
                        onChange={(e) => setEditTickets(parseInt(e.target.value) || 0)}
                        className="w-20 bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 rounded-lg p-2 text-sm text-center font-bold text-slate-900 dark:text-white outline-none focus:border-blue-600"
                     />
                     <button 
                        type="button"
                        onClick={handleSaveTickets}
                        disabled={isSavingTickets || editTickets === ticketsSold}
                        className={getSemanticButtonClass(
                          "primary",
                          "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                        )}
                     >
                        {isSavingTickets ? "Saving..." : "Update"}
                     </button>
                  </div>
               </div>

               {/* Task 2: Program Bio */}
               <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-xl transition-all">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4">
                     <div className="space-y-1">
                        <div className="flex items-center gap-1.5 relative">
                          <p className="font-black text-slate-900 dark:text-white text-sm">Submit Program Bio</p>
                          <button
                            type="button"
                            onClick={() => setOpenInfoTip((prev) => (prev === "bio" ? null : "bio"))}
                            aria-label="What is a Cast Bio?"
                            aria-expanded={openInfoTip === "bio"}
                            title={CAST_BIO_TOOLTIP_COPY}
                            className="p-1 rounded-full text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:text-zinc-400 dark:hover:text-blue-300 dark:hover:bg-blue-500/15 transition-colors"
                          >
                            <Info size={14} />
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">
                          {CAST_BIO_HELPER_CAPTION}
                        </p>
                        {openInfoTip === "bio" && (
                          <p className="mt-2 rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 px-3 py-2 text-xs font-medium text-blue-950 dark:text-blue-100 leading-relaxed">
                            {CAST_BIO_TOOLTIP_COPY}
                          </p>
                        )}
                     </div>
                     {!isEditingBio && (
                        <button 
                           type="button"
                           onClick={() => setIsEditingBio(true)}
                           className={getSemanticButtonClass(
                             student.bio || bioText ? "secondary" : "primary",
                             "px-5 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors shrink-0"
                           )}
                        >
                           {student.bio || bioText ? "Edit Bio" : "Write Bio"}
                        </button>
                     )}
                  </div>
                  
                  {isEditingBio && (
                     <div className="p-4 border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-black/20 animate-in slide-in-from-top-2 rounded-b-xl">
                        <textarea 
                           value={bioText}
                           onChange={(e) => {
                             setBioText(e.target.value);
                             if (bioError) setBioError(null);
                           }}
                           placeholder={`E.g. ${student.name} is thrilled to be performing in ${show.title}...`}
                           className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 rounded-xl p-4 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all min-h-[120px]"
                        />
                        {bioError && (
                          <p role="alert" className="mt-2 text-xs font-bold text-red-700 dark:text-red-400">
                            {bioError}
                          </p>
                        )}
                        <div className="flex items-center justify-between mt-3">
                           <span className={`text-xs font-bold ${wordCount > 100 ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-zinc-400'}`}>
                              {wordCount} / 100 words
                           </span>
                           <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setIsEditingBio(false)}
                                className={getSemanticButtonClass(
                                  "secondary",
                                  "px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                                )}
                              >
                                Cancel
                              </button>
                              <button 
                                 type="button"
                                 onClick={handleSaveBio}
                                 disabled={isSavingBio || wordCount > 100}
                                 className={getSemanticButtonClass(
                                   "primary",
                                   "px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50"
                                 )}
                              >
                                 {isSavingBio ? "Saving..." : "Save Bio"}
                              </button>
                           </div>
                        </div>
                     </div>
                  )}
               </div>

               {/* Task 3: Congrats Ad */}
               <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-xl transition-all">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4">
                     <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <p className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-2">
                             <Megaphone size={14} className="text-slate-500 dark:text-zinc-400" /> Submit Congrats Ad
                          </p>
                          <button
                            type="button"
                            onClick={() => setOpenInfoTip((prev) => (prev === "ad" ? null : "ad"))}
                            aria-label="What is a Congrats Ad?"
                            aria-expanded={openInfoTip === "ad"}
                            title={CONGRATS_AD_TOOLTIP_COPY}
                            className="p-1 rounded-full text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:text-zinc-400 dark:hover:text-blue-300 dark:hover:bg-blue-500/15 transition-colors"
                          >
                            <Info size={14} />
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">
                          {CONGRATS_AD_HELPER_CAPTION}
                        </p>
                        {openInfoTip === "ad" && (
                          <p className="mt-2 rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 px-3 py-2 text-xs font-medium text-blue-950 dark:text-blue-100 leading-relaxed">
                            {CONGRATS_AD_TOOLTIP_COPY}
                          </p>
                        )}
                     </div>
                     {!isEditingAd && (
                        <button 
                           type="button"
                           onClick={() => setIsEditingAd(true)}
                           className={getSemanticButtonClass(
                             student.congratsAd || adText ? "secondary" : "primary",
                             "px-5 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors shrink-0"
                           )}
                        >
                           {student.congratsAd || adText ? "Edit Ad" : "Write Ad"}
                        </button>
                     )}
                  </div>
                  
                  {isEditingAd && (
                     <div className="p-4 border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-black/20 animate-in slide-in-from-top-2 rounded-b-xl">
                        <textarea 
                           value={adText}
                           onChange={(e) => {
                             setAdText(e.target.value);
                             if (adError) setAdError(null);
                           }}
                           placeholder={`E.g. We are so proud of you, ${student.name}! Break a leg!`}
                           className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 rounded-xl p-4 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all min-h-[80px]"
                        />
                        {adError && (
                          <p role="alert" className="mt-2 text-xs font-bold text-red-700 dark:text-red-400">
                            {adError}
                          </p>
                        )}
                        <div className="flex justify-end mt-3 gap-2">
                           <button
                             type="button"
                             onClick={() => setIsEditingAd(false)}
                             className={getSemanticButtonClass(
                               "secondary",
                               "px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                             )}
                           >
                             Cancel
                           </button>
                           <button 
                              type="button"
                              onClick={handleSaveAd}
                              disabled={isSavingAd}
                              className={getSemanticButtonClass(
                                "primary",
                                "px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50"
                              )}
                           >
                              {isSavingAd ? "Saving..." : "Save Ad"}
                           </button>
                        </div>
                     </div>
                  )}
               </div>

               {/* Task 4: Locked Future Task */}
               <div className="flex items-center justify-between gap-4 p-4 bg-slate-100/80 dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-xl opacity-70 cursor-not-allowed">
                  <div>
                     <p className="font-black text-slate-700 dark:text-white text-sm flex items-center gap-2">
                        <Lock size={14} className="text-slate-500 dark:text-zinc-500" /> Cast Party Order
                     </p>
                     <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">Unlocks 2 weeks before closing night.</p>
                  </div>
               </div>

            </div>
         </div>
      )}

      {/* 🟢 DIGITAL STUDENT CHECK-IN QR PASS MODAL */}
      <StudentQrPassModal
        isOpen={isQrPassOpen}
        onClose={() => setIsQrPassOpen(false)}
        tenant={tenant}
        studentId={studentPersonId}
        studentName={student.name}
        roleName={isCast ? student.role || "Cast Member" : "Auditionee"}
        showTitle={show.title}
        calendarFeedPath={calendarFeedPath}
      />

      {/* INLINE PHOTO LIGHTBOX PREVIEW */}
      <PhotoLightboxModal
        isOpen={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        imageUrl={previewPhoto?.url || null}
        title={previewPhoto?.title || "Photo Preview"}
        subtitle={previewPhoto?.subtitle}
      />

      {/* 🟢 NEW EDIT MODAL OVERLAY */}
      {isEditingAudition && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 dark:bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto pt-20">
          <div className="w-full max-w-3xl relative mb-20">
            <button 
              type="button"
              onClick={() => setIsEditingAudition(false)}
              className="absolute -top-12 right-0 px-3 py-1.5 rounded-lg bg-white/95 text-slate-900 hover:bg-white dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 font-bold tracking-widest uppercase text-xs shadow-sm transition-colors"
            >
              Close
            </button>
            <EditAuditionForm 
              tenant={tenant} 
              auditionId={student.id} 
              /* NOTE: Ensure the parent component passing `student` includes the raw payload here 
                 or fetch it inside the Edit component if missing. */
              initialData={(student.rawAuditionData || student) as Partial<AuditionFormData>} 
              onSuccess={() => {
                setIsEditingAudition(false);
                window.location.reload(); 
              }} 
            />
          </div>
        </div>
      )}
    </div>
  );
}