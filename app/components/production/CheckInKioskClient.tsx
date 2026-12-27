// app/components/production/CheckInKioskClient.tsx
"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Search,
    UserCheck,
    UserMinus,
    LogOut,
    Clock,
    CheckCircle2,
    Camera,
    WifiOff,
    RefreshCw,
} from 'lucide-react';
import { toggleAttendance } from '@/app/actions/attendance';
import { toast } from '@/app/components/ToastProvider';
import CameraQrScanner from './CameraQrScanner';
import { parseStudentQrPayload } from '@/app/lib/features-helpers';
import { hapticLight } from '@/app/lib/haptics';
import {
    applyOptimisticAttendanceMutation,
    collapseOfflineAttendanceQueue,
    dropQueuedAttendanceForPerson,
    mergeOfflineAttendanceQueue,
    type OfflineCheckInMutation,
} from '@/app/lib/show-week-types';

interface KioskEvent {
    id: number;
    name?: string;
    date: string;
    startTime?: string;
    endTime?: string;
}

interface KioskCastMember {
    personId: number;
    name: string;
    role?: string;
}

interface KioskAttendanceRecord {
    personId: number | null;
    checkIn?: string | null;
    checkOut?: string | null;
    status?: string | null;
}

interface CachedKioskSnapshot {
    castList: KioskCastMember[];
    attendance: KioskAttendanceRecord[];
    updatedAt: string;
}

export default function CheckInKioskClient({
    tenant,
    productionId,
    event,
    castList,
    initialAttendance,
}: {
    tenant: string;
    productionId: number;
    event: KioskEvent;
    castList: KioskCastMember[];
    initialAttendance: KioskAttendanceRecord[];
}) {
    const cacheKey = `ob:checkin:v1:${tenant}:${event.id}`;
    const queueKey = `ob:checkin:queue:v1:${tenant}:${event.id}`;

    const [search, setSearch] = useState("");
    const [effectiveCastList, setEffectiveCastList] = useState<KioskCastMember[]>(castList || []);
    const [localAttendance, setLocalAttendance] = useState<KioskAttendanceRecord[]>(initialAttendance || []);
    const [pendingQueue, setPendingQueue] = useState<OfflineCheckInMutation[]>([]);
    const [isOnline, setIsOnline] = useState<boolean>(true);
    const [isFlushing, setIsFlushing] = useState<boolean>(false);
    const [processingIds, setProcessingIds] = useState<Set<number>>(() => new Set());
    const [scannerOpen, setScannerOpen] = useState(false);
    const [lastScanBanner, setLastScanBanner] = useState<string | null>(null);

    const queueRef = useRef<OfflineCheckInMutation[]>([]);
    const flushingRef = useRef<boolean>(false);
    const inFlightPersonIdsRef = useRef<Set<number>>(new Set());

    const persistSnapshot = useCallback(
        (roster: KioskCastMember[], attendance: KioskAttendanceRecord[]) => {
            try {
                const payload: CachedKioskSnapshot = {
                    castList: roster,
                    attendance,
                    updatedAt: new Date().toISOString(),
                };
                window.localStorage.setItem(cacheKey, JSON.stringify(payload));
            } catch {
                // Ignore quota / storage errors
            }
        },
        [cacheKey]
    );

    const persistQueue = useCallback(
        (nextQueue: OfflineCheckInMutation[]) => {
            queueRef.current = nextQueue;
            setPendingQueue(nextQueue);
            try {
                window.localStorage.setItem(queueKey, JSON.stringify(nextQueue));
            } catch {
                // Ignore storage errors
            }
        },
        [queueKey]
    );

    const flushOfflineQueue = useCallback(async () => {
        if (flushingRef.current) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) return;
        const currentQueue = collapseOfflineAttendanceQueue(queueRef.current);
        if (currentQueue.length === 0) return;
        if (currentQueue.length !== queueRef.current.length) {
            persistQueue(currentQueue);
        }

        flushingRef.current = true;
        setIsFlushing(true);

        const remaining: OfflineCheckInMutation[] = [];
        let flushedCount = 0;

        for (let i = 0; i < currentQueue.length; i++) {
            const item = currentQueue[i];
            try {
                const res = await toggleAttendance(
                    tenant,
                    productionId,
                    item.personId,
                    event.id,
                    item.action,
                    item.timestamp
                );
                if (res.success) {
                    flushedCount += 1;
                } else {
                    // Stop and keep this + subsequent mutations in order for next retry
                    remaining.push(...currentQueue.slice(i));
                    break;
                }
            } catch {
                remaining.push(...currentQueue.slice(i));
                break;
            }
        }

        persistQueue(remaining);
        flushingRef.current = false;
        setIsFlushing(false);

        if (flushedCount > 0 && remaining.length === 0) {
            toast.success(
                `Synced ${flushedCount} queued check-in${flushedCount === 1 ? "" : "s"}!`
            );
        } else if (remaining.length > 0) {
            toast.error(
                `Sync failed — ${remaining.length} check-in${remaining.length === 1 ? "" : "s"} kept queued for retry.`
            );
        }
    }, [event.id, persistQueue, productionId, tenant]);

    // Hydrate cache + queued mutations on mount and wire online/offline listeners
    useEffect(() => {
        const initTimer = window.setTimeout(() => {
            setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);

            let hydratedRoster = castList || [];
            let hydratedAttendance = initialAttendance || [];
            let savedQueue: OfflineCheckInMutation[] = [];

            try {
                const rawQueue = window.localStorage.getItem(queueKey);
                if (rawQueue) {
                    const parsedQueue = JSON.parse(rawQueue);
                    if (Array.isArray(parsedQueue)) {
                        savedQueue = parsedQueue.filter(
                            (q): q is OfflineCheckInMutation =>
                                Boolean(q && typeof q.id === "string" && typeof q.personId === "number")
                        );
                    }
                }

                const rawCache = window.localStorage.getItem(cacheKey);
                if (rawCache) {
                    const parsedCache = JSON.parse(rawCache) as Partial<CachedKioskSnapshot>;
                    if (hydratedRoster.length === 0 && Array.isArray(parsedCache.castList)) {
                        hydratedRoster = parsedCache.castList;
                    }
                    if (hydratedAttendance.length === 0 && Array.isArray(parsedCache.attendance)) {
                        hydratedAttendance = parsedCache.attendance;
                    }
                }
            } catch {
                // Ignore malformed cache
            }

            savedQueue = collapseOfflineAttendanceQueue(savedQueue);
            const mergedAttendance = mergeOfflineAttendanceQueue(hydratedAttendance, savedQueue);
            setEffectiveCastList(hydratedRoster);
            setLocalAttendance(mergedAttendance);
            queueRef.current = savedQueue;
            setPendingQueue(savedQueue);
            persistSnapshot(hydratedRoster, mergedAttendance);

            if (savedQueue.length > 0 && (typeof navigator === "undefined" || navigator.onLine)) {
                void flushOfflineQueue();
            }
        }, 0);

        const handleOnline = () => {
            setIsOnline(true);
            void flushOfflineQueue();
        };
        const handleOffline = () => {
            setIsOnline(false);
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);
        return () => {
            window.clearTimeout(initTimer);
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
        };
    }, [cacheKey, castList, flushOfflineQueue, initialAttendance, persistSnapshot, queueKey]);

    const presentCount = useMemo(
        () => localAttendance.filter((a) => Boolean(a.checkIn) && !a.checkOut && a.status !== "Unexcused Absence").length,
        [localAttendance]
    );

    // Filter cast list based on search (to quickly find kids in a 100-person cast)
    const filteredCast = effectiveCastList.filter((c) =>
        c.name.toLowerCase().includes(search.toLowerCase())
    );

    // Get a student's current status for today's event
    const getStudentStatus = (personId: number) => {
        return localAttendance.find(a => a.personId === personId);
    };

    const enqueueOfflineMutation = useCallback(
        (personId: number, action: "IN" | "OUT" | "ABSENT", timestamp: string) => {
            const mutation: OfflineCheckInMutation = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                personId,
                action,
                timestamp,
            };
            const nextQueue = collapseOfflineAttendanceQueue([...queueRef.current, mutation]);
            persistQueue(nextQueue);
        },
        [persistQueue]
    );

    const handleAction = async (personId: number, action: "IN" | "OUT" | "ABSENT") => {
        if (inFlightPersonIdsRef.current.has(personId)) {
            return;
        }
        inFlightPersonIdsRef.current.add(personId);
        setProcessingIds((prev) => {
            const next = new Set(prev);
            next.add(personId);
            return next;
        });

        const now = new Date().toISOString();

        // Apply instantaneous optimistic update and persist to localStorage immediately
        setLocalAttendance((prev) => {
            const next = applyOptimisticAttendanceMutation(prev, personId, action, now);
            persistSnapshot(effectiveCastList, next);
            return next;
        });
        hapticLight();

        // If browser is offline, queue immediately without waiting for network timeout
        if (typeof navigator !== "undefined" && !navigator.onLine) {
            setIsOnline(false);
            enqueueOfflineMutation(personId, action, now);
            toast.info("Saved offline — will sync automatically when back online.");
            inFlightPersonIdsRef.current.delete(personId);
            setProcessingIds((prev) => {
                const next = new Set(prev);
                next.delete(personId);
                return next;
            });
            return;
        }

        try {
            const res = await toggleAttendance(
                tenant,
                productionId,
                personId,
                event.id,
                action,
                now
            );
            if (res.success) {
                const nextQueue = dropQueuedAttendanceForPerson(queueRef.current, personId);
                if (nextQueue.length !== queueRef.current.length) {
                    persistQueue(nextQueue);
                }
            } else {
                // Queue for retry instead of losing the check-in tap
                enqueueOfflineMutation(personId, action, now);
                toast.info("Connection hiccup — check-in queued for auto-sync.");
            }
        } catch {
            enqueueOfflineMutation(personId, action, now);
            toast.info("Offline — check-in queued for auto-sync.");
        } finally {
            inFlightPersonIdsRef.current.delete(personId);
            setProcessingIds((prev) => {
                const next = new Set(prev);
                next.delete(personId);
                return next;
            });
        }
    };

    const handleQrScan = async (decoded: string) => {
        setScannerOpen(false);
        const parsed = parseStudentQrPayload(decoded);
        if (!parsed) {
            toast.error(`Unrecognized QR pass: "${decoded}"`);
            return;
        }
        const actor = effectiveCastList.find((c) => Number(c.personId) === parsed.studentId);
        if (!actor) {
            toast.error(`Student ID #${parsed.studentId} is not on this show's cast list.`);
            return;
        }

        const current = getStudentStatus(actor.personId);
        const isCheckedIn = Boolean(current?.checkIn);
        const isCheckedOut = Boolean(current?.checkOut);

        if (isCheckedOut) {
            setLastScanBanner(`${actor.name} is already checked out for today.`);
            toast.info(`${actor.name} already checked out.`);
            return;
        }

        const nextAction: "IN" | "OUT" = isCheckedIn ? "OUT" : "IN";
        await handleAction(actor.personId, nextAction);
        const verb = nextAction === "IN" ? "Checked IN" : "Checked OUT";
        setLastScanBanner(`✓ ${actor.name} (${actor.role}) — ${verb}`);
        toast.success(`${actor.name} ${verb}!`);
    };

    const queuedCount = pendingQueue.length;

    return (
        <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in pb-[calc(env(safe-area-inset-bottom)+5.5rem)]">
            
            {/* KIOSK HEADER */}
            <div className="bg-blue-600 rounded-3xl p-6 md:p-8 flex flex-col lg:flex-row items-center justify-between gap-5 shadow-xl text-white">
                <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2 justify-center lg:justify-start">
                        <span className="px-3 py-1 bg-blue-950/60 text-white rounded-full text-[10px] font-black uppercase tracking-widest backdrop-blur-md">
                            Live Kiosk Mode
                        </span>
                        <span className="px-3 py-1 bg-emerald-500/25 border border-emerald-300/30 rounded-full text-[10px] font-black uppercase tracking-widest">
                            {presentCount} / {effectiveCastList.length} In Building
                        </span>
                        {(!isOnline || queuedCount > 0) && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/25 border border-amber-300/50 text-amber-100 rounded-full text-[10px] font-black uppercase tracking-widest">
                                <WifiOff size={12} />
                                {!isOnline
                                    ? `Offline — ${queuedCount} queued`
                                    : isFlushing
                                    ? `Syncing ${queuedCount} queued...`
                                    : `${queuedCount} queued`}
                            </span>
                        )}
                        {isOnline && queuedCount > 0 && !isFlushing && (
                            <button
                                type="button"
                                onClick={() => void flushOfflineQueue()}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-950/60 hover:bg-blue-950/80 text-white text-[10px] font-black uppercase tracking-widest transition-colors"
                            >
                                <RefreshCw size={11} /> Sync Now
                            </button>
                        )}
                    </div>
                    <h1 className="text-3xl md:text-4xl font-black uppercase italic tracking-tighter text-center lg:text-left leading-none mb-1">
                        {event.name}
                    </h1>
                    <p className="text-blue-50 font-medium text-center lg:text-left flex items-center justify-center lg:justify-start gap-2 text-sm">
                        <Clock size={16} /> {new Date(event.date).toLocaleDateString()} • {event.startTime} - {event.endTime}
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
                    <div className="relative flex-1 lg:w-80">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-blue-300" size={20} />
                        <input 
                            type="text" 
                            aria-label="Search student name"
                            placeholder="Search student name..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-blue-700/50 border-2 border-blue-400 rounded-2xl py-3.5 pl-12 pr-4 text-white placeholder:text-blue-300 font-bold text-base outline-none focus:border-white transition-all shadow-inner"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="px-5 py-3.5 rounded-2xl bg-white text-blue-700 hover:bg-blue-50 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg shrink-0 active:scale-95 transition-all"
                    >
                        <Camera size={18} /> Scan QR
                    </button>
                </div>
            </div>

            {lastScanBanner && (
                <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-2xl px-5 py-3.5 flex items-center justify-between text-emerald-300 text-sm font-bold animate-in fade-in">
                    <span>{lastScanBanner}</span>
                    <button
                        type="button"
                        onClick={() => setLastScanBanner(null)}
                        className="text-xs text-emerald-400/70 hover:text-white"
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {scannerOpen && (
                <CameraQrScanner
                    title="Rehearsal QR Check-In"
                    subtitle="Scan any student's digital Family Hub QR pass to tap them IN or OUT instantly."
                    onScan={(decoded) => {
                        void handleQrScan(decoded);
                    }}
                    onClose={() => setScannerOpen(false)}
                />
            )}

            {/* THE CAST GRID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCast.map((actor) => {
                    const statusRecord = getStudentStatus(actor.personId);
                    const isCheckedIn = !!statusRecord?.checkIn;
                    const isCheckedOut = !!statusRecord?.checkOut;
                    const isAbsent = statusRecord?.status === "Unexcused Absence";
                    const isProcessing = processingIds.has(actor.personId);

                    return (
                        <div key={actor.personId} className="bg-zinc-900 border border-white/5 rounded-2xl p-4 flex flex-col justify-between shadow-lg">
                            <div className="flex items-center gap-3 mb-4">
                                <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 border-2 ${
                                    isAbsent ? "bg-red-500/20 border-red-500 text-red-500" :
                                    isCheckedOut ? "bg-zinc-800 border-zinc-600 text-zinc-500" :
                                    isCheckedIn ? "bg-emerald-500/20 border-emerald-500 text-emerald-500" :
                                    "bg-blue-500/10 border-blue-500/30 text-blue-400"
                                }`}>
                                    {isAbsent ? <UserMinus size={24} /> : <UserCheck size={24} />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h2 className="text-lg font-black text-white truncate">{actor.name}</h2>
                                    <p className="text-[10px] font-bold uppercase tracking-widest truncate text-zinc-500">
                                        {actor.role}
                                    </p>
                                </div>
                            </div>

                            {/* TOUCH ACTIONS */}
                            <div className="grid grid-cols-2 gap-2 mt-auto">
                                {!isCheckedIn && !isAbsent && (
                                    <>
                                        <button 
                                            type="button"
                                            aria-label={`Tap In ${actor.name}`}
                                            onClick={() => handleAction(actor.personId, "IN")}
                                            disabled={isProcessing}
                                            className="col-span-2 py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black text-sm uppercase tracking-widest active:scale-95 transition-all shadow-lg flex justify-center items-center gap-2 disabled:opacity-50 select-none touch-manipulation [-webkit-touch-callout:none]"
                                        >
                                            <UserCheck size={18} /> Tap In
                                        </button>
                                        <button 
                                            type="button"
                                            aria-label={`Mark ${actor.name} Absent`}
                                            onClick={() => handleAction(actor.personId, "ABSENT")}
                                            disabled={isProcessing}
                                            className="col-span-2 py-3 mt-1 bg-zinc-950 border border-zinc-800 hover:border-red-500 text-zinc-500 hover:text-red-500 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all select-none touch-manipulation [-webkit-touch-callout:none]"
                                        >
                                            Mark Absent
                                        </button>
                                    </>
                                )}

                                {isCheckedIn && !isCheckedOut && !isAbsent && (
                                    <button 
                                        type="button"
                                        aria-label={`Tap Out ${actor.name}`}
                                        onClick={() => handleAction(actor.personId, "OUT")}
                                        disabled={isProcessing}
                                        className="col-span-2 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-black text-sm uppercase tracking-widest active:scale-95 transition-all shadow-lg flex justify-center items-center gap-2 disabled:opacity-50 select-none touch-manipulation [-webkit-touch-callout:none]"
                                    >
                                        <LogOut size={18} /> Tap Out
                                    </button>
                                )}

                                {isCheckedOut && (
                                    <div className="col-span-2 py-4 bg-zinc-950 border border-zinc-800 text-zinc-500 rounded-xl font-black text-sm uppercase tracking-widest text-center flex justify-center items-center gap-2">
                                        <CheckCircle2 size={18} /> Checked Out
                                    </div>
                                )}

                                {isAbsent && (
                                    <div className="col-span-2 py-4 bg-red-500/10 border border-red-500/30 text-red-500 rounded-xl font-black text-sm uppercase tracking-widest text-center flex flex-col justify-center items-center gap-1">
                                        <UserMinus size={18} />
                                        <span className="text-[10px]">Absent</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
