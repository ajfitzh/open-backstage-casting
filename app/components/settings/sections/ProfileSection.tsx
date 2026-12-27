"use client";

import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  SunMoon,
  Upload,
  User,
  ZoomIn,
} from 'lucide-react';
import ParentThemeToggle from '@/app/components/ParentThemeToggle';
import PhotoLightboxModal from '@/app/components/PhotoLightboxModal';
import CameraPhotoCaptureModal from '@/app/components/CameraPhotoCaptureModal';
import { getSemanticButtonClass } from '@/app/lib/parent-theme';
import {
  normalizeDateOfBirthInput,
  validateDateOfBirth,
} from '@/app/lib/parent-qa-helpers';
import { updateMyProfile } from '@/app/actions/admin';
import type { UserProfile } from './types';

interface ProfileSectionProps {
  tenant: string;
  initialUser: UserProfile;
}

export function ProfileSection({ tenant, initialUser }: ProfileSectionProps) {
  const [fullName, setFullName] = useState(initialUser.name || '');
  const [phone, setPhone] = useState(initialUser.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(() =>
    normalizeDateOfBirthInput(initialUser.dateOfBirth)
  );
  const addressParts = (initialUser.address || '').split(',').map((s) => s.trim());
  const [streetAddress, setStreetAddress] = useState(addressParts[0] || '');
  const [city, setCity] = useState(addressParts.slice(1).join(', ') || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialUser.image || null);
  const [isAvatarPreviewOpen, setIsAvatarPreviewOpen] = useState(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const avatarSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#avatar') {
      const timer = setTimeout(() => {
        avatarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const dobCheck = validateDateOfBirth(dateOfBirth);
    if (!dobCheck.ok) {
      setProfileNotice({ type: 'error', text: dobCheck.error });
      return;
    }

    setSavingProfile(true);
    setProfileNotice(null);

    const res = await updateMyProfile(tenant, {
      fullName,
      phone,
      address: streetAddress,
      city,
      dateOfBirth: dobCheck.value,
      headshotUrl: avatarUrl || undefined,
    });

    setSavingProfile(false);
    if (res.success) {
      setProfileNotice({ type: 'success', text: 'Profile saved.' });
    } else {
      setProfileNotice({ type: 'error', text: res.error || 'Could not save profile.' });
    }
  };

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    setProfileNotice(null);
    try {
      const signRes = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type,
          folder: 'headshots',
          sizeBytes: file.size,
        }),
      });
      if (!signRes.ok) {
        const err = await signRes.json().catch(() => ({}));
        throw new Error(err.error || 'Upload request rejected.');
      }
      const {
        uploadUrl,
        publicUrl,
        headers: signedHeaders,
        acl,
        contentType,
      } = await signRes.json();
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: signedHeaders || {
          'Content-Type': contentType || file.type,
          'x-amz-acl': acl || 'private',
        },
        body: file,
      });
      if (!putRes.ok) throw new Error('Failed to upload image file.');

      setAvatarUrl(publicUrl);
      const saveRes = await updateMyProfile(tenant, { headshotUrl: publicUrl });
      if (!saveRes.success) {
        throw new Error(saveRes.error || 'Uploaded photo, but failed to save to profile.');
      }

      setProfileNotice({ type: 'success', text: 'Profile photo updated.' });
    } catch (err: unknown) {
      setProfileNotice({
        type: 'error',
        text: err instanceof Error && err.message ? err.message : 'Photo upload failed.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <>
      <form
        onSubmit={handleSaveProfile}
        className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">
              Profile &amp; Contact
            </h2>
            <p className="text-slate-600 dark:text-zinc-400 text-sm">
              Manage your personal contact information.
            </p>
          </div>
          <div className="px-3 py-1 bg-blue-50 dark:bg-blue-600/20 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-400 text-xs font-bold rounded-full uppercase tracking-wide">
            {initialUser.role}
          </div>
        </div>

        {profileNotice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs font-bold border ${
              profileNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                : 'bg-red-50 border-red-300 text-red-800 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300'
            }`}
          >
            {profileNotice.text}
          </div>
        )}

        <div
          id="avatar"
          ref={avatarSectionRef}
          className="flex items-center gap-6 pb-8 border-b border-slate-200 dark:border-white/5 scroll-mt-24"
        >
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => photoInputRef.current?.click()}
            aria-label="Change profile photo"
            title="Tap to change profile photo"
            className="group relative w-24 h-24 rounded-2xl bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-white/10 hover:border-blue-600 dark:hover:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500 flex items-center justify-center text-3xl font-black text-slate-500 dark:text-zinc-500 shadow-sm dark:shadow-2xl overflow-hidden cursor-pointer transition-all disabled:opacity-60 shrink-0"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName || 'Profile'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
            ) : fullName ? (
              fullName
                .split(' ')
                .map((n: string) => n[0])
                .join('')
                .substring(0, 2)
                .toUpperCase()
            ) : (
              'OB'
            )}
            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              {uploadingPhoto ? (
                <Loader2 size={22} className="text-white animate-spin" />
              ) : (
                <Camera size={22} className="text-white drop-shadow" />
              )}
            </div>
            <span className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/90 dark:bg-zinc-950/90 border border-white/20 text-white flex items-center justify-center shadow-lg group-hover:bg-blue-600 group-hover:border-blue-400 transition-colors">
              {uploadingPhoto ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Camera size={13} />
              )}
            </span>
          </button>
          <div className="space-y-2">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePhotoUpload(file);
                e.target.value = '';
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => setIsCameraModalOpen(true)}
                className={getSemanticButtonClass(
                  'secondary',
                  'inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50'
                )}
              >
                <Camera size={14} /> Take Photo
              </button>
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className={getSemanticButtonClass(
                  'secondary',
                  'inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50'
                )}
              >
                {uploadingPhoto ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                {uploadingPhoto ? 'Uploading...' : 'Upload New Photo'}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setIsAvatarPreviewOpen(true)}
                  className={getSemanticButtonClass(
                    'secondary',
                    'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors'
                  )}
                >
                  <ZoomIn size={14} /> Preview Photo
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-zinc-400">
              Take a photo or choose from your library (JPG, PNG, or WebP).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InputGroup label="Full Name" value={fullName} onChange={setFullName} icon={<User size={16} />} />
          <InputGroup label="Email Address" value={initialUser.email} icon={<Mail size={16} />} disabled />
          <InputGroup label="Phone Number" value={phone} onChange={setPhone} icon={<Phone size={16} />} />
          <InputGroup label="Date of Birth" value={dateOfBirth} onChange={setDateOfBirth} type="date" icon={<Calendar size={16} />} />
          <InputGroup label="City" value={city} onChange={setCity} icon={<MapPin size={16} />} />
          <InputGroup label="Street Address" value={streetAddress} onChange={setStreetAddress} icon={<MapPin size={16} />} />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={savingProfile}
            className={getSemanticButtonClass(
              'primary',
              'inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl transition-colors disabled:opacity-50'
            )}
          >
            {savingProfile ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        {/* APPEARANCE & THEME PREFERENCE */}
        <div className="pt-8 border-t border-slate-200 dark:border-white/5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <SunMoon size={16} />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Appearance &amp; Theme
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Controls Light, Dark, or System mode across Family Hub, Auditions, and Parent Settings.
              </p>
            </div>
          </div>
          <ParentThemeToggle variant="full" />
        </div>
      </form>

      <PhotoLightboxModal
        isOpen={isAvatarPreviewOpen}
        onClose={() => setIsAvatarPreviewOpen(false)}
        imageUrl={avatarUrl}
        title={fullName ? `${fullName} — Profile Photo` : 'Profile Photo'}
        subtitle="Account Profile"
      />

      <CameraPhotoCaptureModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        title="Take Profile Photo"
        onPhotoSelected={(file) => {
          handlePhotoUpload(file);
        }}
      />
    </>
  );
}

function InputGroup({
  label,
  value,
  onChange,
  icon,
  disabled,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange?: (val: string) => void;
  icon: React.ReactNode;
  disabled?: boolean;
  type?: string;
}) {
  const inputId = `profile-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className="group">
      <label htmlFor={inputId} className="block text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-widest mb-2">
        {label}
      </label>
      <div
        className={`
          flex items-center gap-3 px-4 py-3 rounded-xl border transition-all
          ${
            disabled
              ? 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-zinc-900/30 dark:border-white/5 dark:text-zinc-400 cursor-not-allowed'
              : 'bg-white border-slate-300 text-slate-900 group-hover:border-slate-400 focus-within:border-blue-600 dark:bg-black/20 dark:border-white/10 dark:text-white dark:group-hover:border-white/20 dark:focus-within:border-blue-500/50 dark:focus-within:bg-black/40'
          }
        `}
      >
        <div
          className={`${
            disabled ? 'text-slate-400 dark:text-zinc-700' : 'text-slate-500 dark:text-zinc-500'
          }`}
        >
          {icon}
        </div>
        <input
          id={inputId}
          type={type}
          value={value}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
          disabled={disabled}
          readOnly={disabled}
          className="bg-transparent outline-none w-full text-sm font-medium placeholder-slate-400 dark:placeholder-zinc-700"
        />
        {disabled && <Lock size={12} className="text-slate-400 dark:text-zinc-700" />}
      </div>
    </div>
  );
}
