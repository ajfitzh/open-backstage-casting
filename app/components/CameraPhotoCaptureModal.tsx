"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Camera, Upload, X } from "lucide-react";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  getCameraPermissionGuidance,
  type CameraPermissionGuidance,
} from "@/app/lib/parent-qa-helpers";

interface CameraPhotoCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  onPhotoSelected: (file: File) => void;
}

export default function CameraPhotoCaptureModal({
  isOpen,
  onClose,
  title = "Take Profile Photo",
  onPhotoSelected,
}: CameraPhotoCaptureModalProps) {
  const [cameraReady, setCameraReady] = useState(false);
  const [guidance, setGuidance] = useState<CameraPermissionGuidance | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCaptureRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const s = videoRef.current.srcObject as MediaStream;
      s.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopStream();
    setCameraReady(false);
    setGuidance(null);
    onClose();
  }, [onClose, stopStream]);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    (async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraReady(false);
          setGuidance(getCameraPermissionGuidance({ name: "UnsupportedError" }));
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setGuidance(null);
        setCameraReady(true);
      } catch (err) {
        if (cancelled) return;
        setCameraReady(false);
        setGuidance(getCameraPermissionGuidance(err));
      }
    })();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, stopStream]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose]);

  const handleSnapLivePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 900;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopStream();
        onPhotoSelected(file);
        handleClose();
      },
      "image/jpeg",
      0.88
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopStream();
    onPhotoSelected(file);
    handleClose();
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[230] bg-slate-950/80 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/15 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera size={17} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {guidance ? (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/35 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  size={18}
                  className="text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                />
                <div className="space-y-1">
                  <p className="text-xs font-black uppercase tracking-wide text-amber-950 dark:text-amber-200">
                    {guidance.title}
                  </p>
                  <p className="text-xs font-medium text-amber-900 dark:text-amber-200/90 leading-relaxed">
                    {guidance.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => nativeCaptureRef.current?.click()}
                className={getSemanticButtonClass(
                  "primary",
                  "w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                )}
              >
                <Camera size={15} /> Take Photo or Choose from Library
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="aspect-[4/5] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-white/10 relative">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <canvas ref={canvasRef} className="hidden" />
                {!cameraReady && (
                  <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-300">
                    Starting camera...
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={!cameraReady}
                onClick={handleSnapLivePhoto}
                className={getSemanticButtonClass(
                  "primary",
                  "w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                )}
              >
                <Camera size={15} /> Capture Photo
              </button>
            </div>
          )}

          {/* Native iOS / iPadOS / Android reliable file+camera fallback */}
          <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-2">
            {!guidance && (
              <button
                type="button"
                onClick={() => nativeCaptureRef.current?.click()}
                className={getSemanticButtonClass(
                  "secondary",
                  "flex-1 py-2.5 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                <Camera size={14} /> Native Camera
              </button>
            )}
            <button
              type="button"
              onClick={() => libraryInputRef.current?.click()}
              className={getSemanticButtonClass(
                "secondary",
                "flex-1 py-2.5 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
              )}
            >
              <Upload size={14} /> Choose from Library
            </button>
          </div>

          <input
            ref={nativeCaptureRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={handleFileChange}
          />
          <input
            ref={libraryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </div>
    </div>,
    document.querySelector("[data-theme-surface]") ?? document.body
  );
}
