"use client";

import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import Link from 'next/link';
import {
  User, Shield, Monitor, Lock,
  LogOut, Mail, CheckCircle2, Users,
  CreditCard, ChevronRight, Phone, MapPin,
  Save, Loader2, Upload, Search, UserCog, X, ChevronUp, Rocket, Plus, Trash2, Edit2, Camera, SunMoon, ZoomIn, Calendar, FileText
} from 'lucide-react';
import ParentThemeToggle from '@/app/components/ParentThemeToggle';
import PhotoLightboxModal from '@/app/components/PhotoLightboxModal';
import CameraPhotoCaptureModal from '@/app/components/CameraPhotoCaptureModal';
import SignedAgreementsSection from '@/app/components/casting/SignedAgreementsSection';
import type { SignedAgreementRecord } from '@/app/lib/parent-hub-helpers';
import { getSemanticButtonClass } from '@/app/lib/parent-theme';
import {
  buildFamilyProfileStudentHref,
  normalizeDateOfBirthInput,
  validateDateOfBirth,
} from '@/app/lib/parent-qa-helpers';
import { switchProduction } from '@/app/actions';
import { updateMyProfile, updateUserRoles, setProductionStatus } from '@/app/actions/admin';
import {
  createPersonAdmin,
  deletePersonAdmin,
  updatePersonAdmin,
  updateProductionDetails,
} from '@/app/actions/admin-crud';
import { sendAdminInviteAction } from '@/app/actions/password-reset';
import { clearNativeBiometricSession } from '@/app/lib/capacitor-native';
import ShowLaunchPanel, {
  type AuditionSlotSummary,
  type ShowTeamMemberSummary,
  type SimpleOption,
} from './ShowLaunchPanel';
import OrganizationBillingPanel from './OrganizationBillingPanel';
import type { OrganizationBillingSummary } from '@/app/lib/db/core-repo';
import { signOut } from "next-auth/react";
import {
  hasPermission,
  isAdminRole,
  ASSIGNABLE_GLOBAL_ROLES,
  type Permission,
} from '@/app/lib/permissions';
import { useSimulation } from '@/app/context/SimulationContext';

export interface FamilyMember {
  id: number;
  name: string;
  role: string;
  age: number;
  image: string | null;
}

export interface UserProfile {
  name: string;
  email: string;
  phone: string;
  role: string;
  id: string;
  address: string;
  dateOfBirth?: string;
  image?: string | null;
  familyMembers: FamilyMember[];
}

export interface DirectoryPerson {
  id: number;
  name: string;
  email: string;
  phone: string;
  headshot: string | null;
  roles: string[];
}

interface SettingsShow {
  id: number;
  title?: string;
  location?: string;
  season?: string;
  productionFee?: number | null;
  status?: string;
  image?: string | null;
}

interface PermissionGrant {
  label: string;
  granted: boolean;
  level?: string;
  desc: string;
}

interface SettingsProps {
  tenant: string;
  shows: SettingsShow[];
  activeId: number;
  initialUser: UserProfile;
  realProductionRole: string | null;
  directoryPeople?: DirectoryPerson[];
  seasons?: SimpleOption[];
  masterShows?: { id: number; title: string }[];
  staffPositions?: SimpleOption[];
  initialSlots?: AuditionSlotSummary[];
  initialTeam?: ShowTeamMemberSummary[];
  orgBilling?: OrganizationBillingSummary | null;
  signedAgreements?: SignedAgreementRecord[];
  organizationWaiverText?: string | null;
}

export default function SettingsClient({
  tenant,
  shows,
  activeId,
  initialUser,
  realProductionRole,
  directoryPeople = [],
  seasons = [],
  masterShows = [],
  staffPositions = [],
  initialSlots = [],
  initialTeam = [],
  orgBilling = null,
  signedAgreements = [],
  organizationWaiverText = null,
}: SettingsProps) {
  const [activeTab, setActiveTab] = useState('profile');
  const [godModeOpen, setGodModeOpen] = useState(false);

  // Profile form state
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
  const [profileNotice, setProfileNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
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

  // Admin: Team & Roles + People Directory CRUD state
  const [peopleList, setPeopleList] = useState<DirectoryPerson[]>(directoryPeople);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [draftRoles, setDraftRoles] = useState<string[]>([]);
  const [draftPersonName, setDraftPersonName] = useState('');
  const [draftPersonEmail, setDraftPersonEmail] = useState('');
  const [draftPersonPhone, setDraftPersonPhone] = useState('');
  const [savingRolesId, setSavingRolesId] = useState<number | null>(null);
  const [deletingPersonId, setDeletingPersonId] = useState<number | null>(null);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [newPersonForm, setNewPersonForm] = useState({ fullName: '', email: '', phone: '', roles: ['Staff'] as string[] });
  const [creatingPerson, setCreatingPerson] = useState(false);
  const [adminNotice, setAdminNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Admin: Show statuses & Production editing
  const [showList, setShowList] = useState<SettingsShow[]>(shows);
  const [updatingShowId, setUpdatingShowId] = useState<number | null>(null);
  const [editingShowId, setEditingShowId] = useState<number | null>(null);
  const [showDraft, setShowDraft] = useState({ title: '', location: '', productionFee: '0', status: 'Active' });

  const {
    role: effectiveGlobalRole,
    productionRole: effectiveProdRole,
    simulate,
    reset,
    isSimulating,
  } = useSimulation();

  const activeShow = showList.find((s) => s.id === activeId) || showList[0];

  const checkAccess = useCallback(
    (perm: Permission) => {
      const granted = hasPermission(effectiveGlobalRole, effectiveProdRole, perm);
      return {
        granted,
        level: granted ? (perm.includes('edit') || perm.includes('manage') ? 'write' : 'read') : 'locked',
      };
    },
    [effectiveGlobalRole, effectiveProdRole]
  );

  const canSeeBilling = checkAccess('view_billing').granted;
  const canSeeSystem = checkAccess('view_cast_list').granted;
  const canManageTeam = isAdminRole(effectiveGlobalRole);
  const isRealAdmin = isAdminRole(initialUser.role);

  let safeTab = activeTab;
  if (activeTab === 'billing' && !canSeeBilling) safeTab = 'profile';
  if ((activeTab === 'permissions' || activeTab === 'context') && !canSeeSystem) safeTab = 'profile';
  if ((activeTab === 'team' || activeTab === 'launch') && !canManageTeam) safeTab = 'profile';

  const filteredPeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return peopleList.slice(0, 50);
    return peopleList
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.roles.some((r) => r.toLowerCase().includes(q))
      )
      .slice(0, 50);
  }, [peopleList, peopleSearch]);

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
        body: JSON.stringify({ filename: file.name, fileType: file.type, sizeBytes: file.size }),
      });
      if (!signRes.ok) {
        const err = await signRes.json().catch(() => ({}));
        throw new Error(err.error || 'Upload request rejected.');
      }
      const { uploadUrl, publicUrl } = await signRes.json();
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, 'x-amz-acl': 'public-read' },
        body: file,
      });
      if (!putRes.ok) throw new Error('Failed to upload image file.');

      setAvatarUrl(publicUrl);
      const saveRes = await updateMyProfile(tenant, { headshotUrl: publicUrl });
      if (!saveRes.success) throw new Error(saveRes.error || 'Uploaded photo, but failed to save to profile.');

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

  const startEditingRoles = (person: DirectoryPerson) => {
    setEditingPersonId(person.id);
    setDraftRoles(person.roles);
    setDraftPersonName(person.name || '');
    setDraftPersonEmail(person.email || '');
    setDraftPersonPhone(person.phone || '');
    setAdminNotice(null);
  };

  const toggleDraftRole = (role: string) => {
    setDraftRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSaveRoles = async (personId: number) => {
    setSavingRolesId(personId);
    setAdminNotice(null);

    const [detailsRes, rolesRes] = await Promise.all([
      updatePersonAdmin(tenant, personId, {
        fullName: draftPersonName,
        email: draftPersonEmail,
        phone: draftPersonPhone,
        roles: draftRoles,
      }),
      updateUserRoles(tenant, personId, draftRoles),
    ]);
    setSavingRolesId(null);

    if (detailsRes.success || rolesRes.success) {
      const updatedRoles =
        'roles' in rolesRes && Array.isArray(rolesRes.roles) ? rolesRes.roles : draftRoles;
      setPeopleList((prev) =>
        prev.map((p) =>
          p.id === personId
            ? {
                ...p,
                name: draftPersonName.trim() || p.name,
                email: draftPersonEmail.trim(),
                phone: draftPersonPhone.trim(),
                roles: updatedRoles,
              }
            : p
        )
      );
      setEditingPersonId(null);
      setAdminNotice({ type: 'success', text: 'Person details and roles saved.' });
    } else {
      setAdminNotice({ type: 'error', text: detailsRes.error || rolesRes.error || 'Failed to update person.' });
    }
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonForm.fullName.trim()) return;
    setCreatingPerson(true);
    setAdminNotice(null);
    const res = await createPersonAdmin(tenant, {
      fullName: newPersonForm.fullName,
      email: newPersonForm.email,
      phone: newPersonForm.phone,
      roles: newPersonForm.roles,
    });
    setCreatingPerson(false);
    if (res.success && 'person' in res && res.person) {
      setPeopleList((prev) => [res.person!, ...prev]);
      setNewPersonForm({ fullName: '', email: '', phone: '', roles: ['Staff'] });
      setShowAddPerson(false);
      setAdminNotice({ type: 'success', text: `Added "${res.person.name}" to workspace directory.` });
    } else {
      setAdminNotice({ type: 'error', text: res.error || 'Could not create person.' });
    }
  };

  const handleDeletePerson = async (person: DirectoryPerson) => {
    if (!confirm(`Delete "${person.name}" from this workspace? This cannot be undone.`)) return;
    setDeletingPersonId(person.id);
    setAdminNotice(null);
    const res = await deletePersonAdmin(tenant, person.id);
    setDeletingPersonId(null);
    if (res.success) {
      setPeopleList((prev) => prev.filter((p) => p.id !== person.id));
      if (editingPersonId === person.id) setEditingPersonId(null);
      setAdminNotice({ type: 'success', text: `Deleted "${person.name}".` });
    } else {
      setAdminNotice({ type: 'error', text: res.error || 'Could not delete person.' });
    }
  };

  const startEditingShow = (show: SettingsShow) => {
    setEditingShowId(show.id);
    setShowDraft({
      title: show.title || '',
      location: show.location || '',
      productionFee: String(show.productionFee ?? 0),
      status: show.status || 'Active',
    });
  };

  const handleSaveShowDetails = async (showId: number) => {
    setUpdatingShowId(showId);
    setAdminNotice(null);
    const res = await updateProductionDetails(tenant, showId, {
      title: showDraft.title,
      location: showDraft.location,
      productionFee: Number(showDraft.productionFee || 0),
      status: showDraft.status,
    });
    setUpdatingShowId(null);
    if (res.success) {
      setShowList((prev) =>
        prev.map((s) =>
          s.id === showId
            ? {
                ...s,
                title: showDraft.title.trim() || s.title,
                location: showDraft.location.trim(),
                productionFee: Number(showDraft.productionFee || 0),
                status: showDraft.status,
              }
            : s
        )
      );
      setEditingShowId(null);
      setAdminNotice({ type: 'success', text: `Updated "${showDraft.title}".` });
    } else {
      setAdminNotice({ type: 'error', text: res.error || 'Could not update production details.' });
    }
  };

  const handleProductionStatusChange = async (showId: number, status: string) => {
    setUpdatingShowId(showId);
    setAdminNotice(null);
    const res = await setProductionStatus(tenant, showId, status);
    setUpdatingShowId(null);
    if (res.success) {
      setShowList((prev) => prev.map((s) => (s.id === showId ? { ...s, status } : s)));
      setAdminNotice({ type: 'success', text: `Production status updated to "${status}".` });
    } else {
      setAdminNotice({ type: 'error', text: res.error || 'Could not update production status.' });
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full max-w-7xl mx-auto w-full relative">
      {/* INNER SIDEBAR NAVIGATION */}
      <nav className="w-full lg:w-64 flex flex-col gap-1 shrink-0">
        <div className="px-4 py-4 mb-2">
          <h1 className="text-xl font-black italic tracking-tighter text-slate-900 dark:text-white">SETTINGS</h1>
          <p className="text-xs text-slate-600 dark:text-zinc-500 font-medium">Manage your backstage identity</p>
        </div>

        <div className="space-y-1">
          <p className="px-4 text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-600 tracking-widest mt-4 mb-2">Account</p>
          <TabButton id="profile" label="My Profile" icon={<User size={18} />} active={safeTab} onClick={setActiveTab} />
          <TabButton id="family" label="Family Members" icon={<Users size={18} />} active={safeTab} onClick={setActiveTab} />
          <TabButton id="agreements" label="Signed Agreements" icon={<FileText size={18} />} active={safeTab} onClick={setActiveTab} />

          {canSeeBilling && (
            <TabButton id="billing" label="Billing & Donations" icon={<CreditCard size={18} />} active={safeTab} onClick={setActiveTab} />
          )}
        </div>

        {canSeeSystem && (
          <div className="space-y-1 animate-in slide-in-from-left-2 fade-in duration-300">
            <p className="px-4 text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-600 tracking-widest mt-6 mb-2">System</p>
            <TabButton id="context" label="Workspace & Shows" icon={<Monitor size={18} />} active={safeTab} onClick={setActiveTab} />
            <TabButton id="permissions" label="My Clearance" icon={<Shield size={18} />} active={safeTab} onClick={setActiveTab} />
            {canManageTeam && (
              <>
                <TabButton id="launch" label="Show Launch" icon={<Rocket size={18} />} active={safeTab} onClick={setActiveTab} />
                <TabButton id="team" label="Team & Roles" icon={<UserCog size={18} />} active={safeTab} onClick={setActiveTab} />
              </>
            )}
          </div>
        )}

        <div className="mt-auto pt-6 px-4">
          <button
            type="button"
            onClick={async () => {
              await clearNativeBiometricSession();
              await signOut({ callbackUrl: '/' });
            }}
            className={getSemanticButtonClass(
              "secondary",
              "flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all w-full text-left"
            )}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </nav>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-h-[600px] bg-white dark:bg-zinc-900/50 border border-slate-200 dark:border-white/5 rounded-3xl p-6 sm:p-8 shadow-sm dark:shadow-none overflow-y-auto custom-scrollbar relative">
        {safeTab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">Profile &amp; Contact</h2>
                <p className="text-slate-600 dark:text-zinc-500 text-sm">Manage your personal contact information.</p>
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

            <div id="avatar" ref={avatarSectionRef} className="flex items-center gap-6 pb-8 border-b border-slate-200 dark:border-white/5 scroll-mt-24">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                aria-label="Change profile photo"
                title="Tap to change profile photo"
                className="group relative w-24 h-24 rounded-2xl bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-white/10 hover:border-blue-600 dark:hover:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500 flex items-center justify-center text-3xl font-black text-slate-500 dark:text-zinc-500 shadow-sm dark:shadow-2xl overflow-hidden cursor-pointer transition-all disabled:opacity-60 shrink-0"
              >
                {avatarUrl ? (
                   
                  <img src={avatarUrl} alt={fullName || 'Profile'} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" />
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
                      "secondary",
                      "inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
                    )}
                  >
                    <Camera size={14} /> Take Photo
                  </button>
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className={getSemanticButtonClass(
                      "secondary",
                      "inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
                    )}
                  >
                    {uploadingPhoto ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    {uploadingPhoto ? 'Uploading...' : 'Upload New Photo'}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setIsAvatarPreviewOpen(true)}
                      className={getSemanticButtonClass(
                        "secondary",
                        "inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors"
                      )}
                    >
                      <ZoomIn size={14} /> Preview Photo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-zinc-500">Take a photo or choose from your library (JPG, PNG, or WebP).</p>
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
                  "primary",
                  "inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl transition-colors disabled:opacity-50"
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
        )}

        {safeTab === 'family' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="flex flex-wrap justify-between items-end gap-4">
              <div>
                <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">Family Members</h2>
                <p className="text-slate-600 dark:text-zinc-500 text-sm">Manage dependants and medical forms.</p>
              </div>
              <Link
                href="/settings/family"
                className={getSemanticButtonClass(
                  "secondary",
                  "px-4 py-2 text-xs font-bold rounded-xl transition-colors"
                )}
              >
                Open Master Family Profile
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {initialUser.familyMembers.length === 0 ? (
                <div className="p-8 border border-dashed border-slate-300 dark:border-zinc-800 rounded-xl text-center text-slate-600 dark:text-zinc-500 text-sm">
                  No family members linked to your account.
                </div>
              ) : (
                initialUser.familyMembers.map((member) => (
                  <Link
                    key={member.id}
                    href={buildFamilyProfileStudentHref(member.id)}
                    className="group p-4 bg-slate-50 hover:bg-slate-100 dark:bg-black/20 dark:hover:bg-black/40 border border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10 rounded-xl transition-all flex items-center justify-between"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-slate-700 dark:text-zinc-400 overflow-hidden relative border border-slate-300 dark:border-white/5">
                        {member.image ? (
                          <img src={member.image} alt={member.name} className="w-full h-full object-cover" />
                        ) : (
                          member.name.charAt(0)
                        )}
                      </div>
                      <div>
                        <h3 className="text-slate-900 dark:text-white font-bold text-sm">{member.name}</h3>
                        <p className="text-xs text-slate-600 dark:text-zinc-500">
                          {member.role} • {member.age} yrs old
                        </p>
                      </div>
                    </div>
                    <span className="p-2 group-hover:bg-slate-200 dark:group-hover:bg-zinc-800 rounded-lg text-slate-500 group-hover:text-slate-900 dark:text-zinc-400 dark:group-hover:text-white transition-colors">
                      <ChevronRight size={16} />
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        )}

        {safeTab === 'agreements' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
            <div>
              <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">
                Signed Agreements
              </h2>
              <p className="text-slate-600 dark:text-zinc-400 text-sm">
                Review the full text and signed timestamp of every release, policy, and commitment on file for your household.
              </p>
            </div>
            <SignedAgreementsSection
              agreements={signedAgreements}
              organizationWaiverText={organizationWaiverText}
            />
          </div>
        )}

        {safeTab === 'context' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
            <div>
              <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">Workspace & Shows</h2>
              <p className="text-zinc-500 text-sm">
                Switch your active production workspace{canManageTeam ? ' or update production statuses.' : '.'}
              </p>
            </div>

            {adminNotice && (
              <div
                className={`px-4 py-3 rounded-xl text-xs font-bold border ${
                  adminNotice.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-300'
                }`}
              >
                {adminNotice.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3">
              {showList.map((show) => {
                const isEditingShow = editingShowId === show.id;
                return (
                <div
                  key={show.id}
                  className={`w-full flex flex-col gap-4 p-4 rounded-xl border transition-all ${
                    activeId === show.id
                      ? 'bg-emerald-900/10 border-emerald-500/50'
                      : 'bg-black/20 border-white/5 hover:border-white/10'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <form action={switchProduction} className="flex-1">
                    <input type="hidden" name="productionId" value={show.id} />
                    <input type="hidden" name="redirectPath" value="/settings" />
                    <button className="w-full flex items-center gap-4 text-left">
                      <div
                        className={`w-12 h-12 rounded-lg flex items-center justify-center text-lg font-black shrink-0 ${
                          activeId === show.id ? 'bg-emerald-500 text-white' : 'bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {(show.title || '?').charAt(0)}
                      </div>
                      <div>
                        <div className={`text-sm font-bold ${activeId === show.id ? 'text-white' : 'text-zinc-300'}`}>
                          {show.title}
                        </div>
                        <div className="text-xs font-medium text-zinc-500">
                          {show.location || show.season || 'Production'}
                          {show.status ? ` • ${show.status}` : ''}
                          {typeof show.productionFee === 'number' && show.productionFee > 0 ? ` • $${show.productionFee} fee` : ''}
                        </div>
                      </div>
                    </button>
                  </form>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeId === show.id && (
                      <div className="flex items-center gap-1.5 text-emerald-500 text-xs font-bold uppercase tracking-widest mr-1">
                        <CheckCircle2 size={16} /> Selected
                      </div>
                    )}
                    {canManageTeam && (
                      <>
                        <button
                          type="button"
                          onClick={() => (isEditingShow ? setEditingShowId(null) : startEditingShow(show))}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                        >
                          <Edit2 size={12} /> {isEditingShow ? 'Close' : 'Edit'}
                        </button>
                        <select
                          aria-label={`Status for ${show.title}`}
                          disabled={updatingShowId === show.id}
                          value={show.status || 'Active'}
                          onChange={(e) => handleProductionStatusChange(show.id, e.target.value)}
                          className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-200 focus:border-blue-500 outline-none disabled:opacity-50"
                        >
                          <option value="Active">Active</option>
                          <option value="Upcoming">Upcoming</option>
                          <option value="Archived">Archived</option>
                        </select>
                      </>
                    )}
                  </div>
                  </div>

                  {isEditingShow && (
                    <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Show Title</label>
                        <input
                          value={showDraft.title}
                          onChange={(e) => setShowDraft({ ...showDraft, title: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Location / Venue</label>
                        <input
                          value={showDraft.location}
                          onChange={(e) => setShowDraft({ ...showDraft, location: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Production Fee ($)</label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={showDraft.productionFee}
                          onChange={(e) => setShowDraft({ ...showDraft, productionFee: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-4 flex justify-end">
                        <button
                          type="button"
                          disabled={updatingShowId === show.id}
                          onClick={() => handleSaveShowDetails(show.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase text-white disabled:opacity-50"
                        >
                          {updatingShowId === show.id ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                          Save Show Details
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}

        {safeTab === 'permissions' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <div>
              <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">Security Clearance</h2>
              <p className="text-zinc-500 text-sm mb-4">
                Your access level for <span className="text-white font-bold">{activeShow?.title}</span>.
              </p>

              <div className="bg-zinc-900 border border-white/10 p-4 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-600/10 rounded-lg text-blue-400">
                    <Shield size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      Global Role: {effectiveGlobalRole}
                      {effectiveGlobalRole !== initialUser.role && (
                        <span className="text-red-400 ml-2 text-xs uppercase">(Simulated)</span>
                      )}
                    </h4>
                    <p className="text-xs text-zinc-500">
                      Show Role: {effectiveProdRole || 'None'}
                      {effectiveProdRole !== realProductionRole && (
                        <span className="text-red-400 ml-2 uppercase">(Simulated)</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6">
              <PermissionSection
                title="Production Management"
                permissions={[
                  { label: 'Cast Grid Access', desc: 'View master cast list.', ...checkAccess('view_cast_list') },
                  { label: 'Casting Management', desc: 'Modify roles and assignments.', ...checkAccess('manage_casting') },
                  { label: 'Compliance Data', desc: 'Access medical forms.', ...checkAccess('edit_compliance') },
                  { label: 'Check-In Kiosk', desc: 'Manage audition and rehearsal check-ins.', ...checkAccess('view_checkin') },
                  { label: 'Committees', desc: 'Assign committee volunteers and chairs.', ...checkAccess('manage_committees') },
                ]}
              />

              <PermissionSection
                title="Financials & Sensitive Data"
                permissions={[
                  { label: 'Budget Reports', desc: 'View production budget.', ...checkAccess('view_financials') },
                  { label: 'Billing & Invoices', desc: 'View personal billing history.', ...checkAccess('view_billing') },
                  { label: 'Sensitive Reports', desc: 'View incident reports.', ...checkAccess('view_sensitive_reports') },
                ]}
              />
            </div>
          </div>
        )}

        {safeTab === 'launch' && canManageTeam && (
          <ShowLaunchPanel
            tenant={tenant}
            activeShowId={activeShow?.id || activeId}
            activeShowTitle={activeShow?.title || 'Active Show'}
            activeShowImage={activeShow?.image || null}
            seasons={seasons}
            masterShows={masterShows}
            staffPositions={staffPositions}
            people={peopleList}
            initialSlots={initialSlots}
            initialTeam={initialTeam}
            onProductionCreated={(created) => setShowList((prev) => [created, ...prev])}
            onShowImageUpdated={(prodId, imageUrl) =>
              setShowList((prev) =>
                prev.map((s) => (s.id === prodId ? { ...s, image: imageUrl } : s))
              )
            }
          />
        )}

        {safeTab === 'team' && canManageTeam && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">People &amp; Roles</h2>
                <p className="text-zinc-500 text-sm">
                  Add, edit, remove people in this workspace and manage their global RBAC roles directly.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">
                  {peopleList.length} People
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddPerson((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  <Plus size={14} /> Add Person
                </button>
              </div>
            </div>

            {showAddPerson && (
              <form
                onSubmit={handleCreatePerson}
                className="p-5 rounded-2xl bg-black/30 border border-blue-500/30 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-widest text-blue-400">
                    Add New Person to Workspace
                  </h3>
                  <button type="button" onClick={() => setShowAddPerson(false)} className="text-zinc-500 hover:text-white">
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    required
                    placeholder="Full Name *"
                    value={newPersonForm.fullName}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, fullName: e.target.value })}
                    className="px-3.5 py-2 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <input
                    type="email"
                    placeholder="Email (optional)"
                    value={newPersonForm.email}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, email: e.target.value })}
                    className="px-3.5 py-2 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <input
                    placeholder="Phone (optional)"
                    value={newPersonForm.phone}
                    onChange={(e) => setNewPersonForm({ ...newPersonForm, phone: e.target.value })}
                    className="px-3.5 py-2 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[...ASSIGNABLE_GLOBAL_ROLES, 'Student', 'Teacher'].map((roleName) => {
                    const selected = newPersonForm.roles.includes(roleName);
                    return (
                      <button
                        key={roleName}
                        type="button"
                        onClick={() =>
                          setNewPersonForm((prev) => ({
                            ...prev,
                            roles: prev.roles.includes(roleName)
                              ? prev.roles.filter((r) => r !== roleName)
                              : [...prev.roles, roleName],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          selected
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {roleName}
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingPerson}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                  >
                    {creatingPerson ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    Create Person
                  </button>
                </div>
              </form>
            )}

            {adminNotice && (
              <div
                className={`px-4 py-3 rounded-xl text-xs font-bold border ${
                  adminNotice.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-300'
                }`}
              >
                {adminNotice.text}
              </div>
            )}

            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-black/30 border border-white/10 focus-within:border-blue-500/50">
              <Search size={16} className="text-zinc-500" />
              <input
                type="text"
                value={peopleSearch}
                onChange={(e) => setPeopleSearch(e.target.value)}
                placeholder="Search by name, email, or role (e.g., Admin, Finance, Committee)..."
                className="bg-transparent outline-none w-full text-sm text-white placeholder-zinc-600"
              />
              {peopleSearch && (
                <button type="button" onClick={() => setPeopleSearch('')} className="text-zinc-500 hover:text-white">
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="space-y-3">
              {filteredPeople.length === 0 ? (
                <div className="p-8 border border-dashed border-zinc-800 rounded-xl text-center text-zinc-500 text-sm">
                  No matching people found.
                </div>
              ) : (
                filteredPeople.map((person) => {
                  const isEditing = editingPersonId === person.id;
                  return (
                    <div
                      key={person.id}
                      className="p-4 bg-black/25 border border-white/5 rounded-2xl space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-white">{person.name || 'Unnamed Person'}</p>
                          <p className="text-xs text-zinc-500">{person.email || 'No email on file'}</p>
                        </div>

                        <div className="flex items-center flex-wrap gap-2">
                          {person.roles.length === 0 ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-zinc-800 text-zinc-500">
                              No Role
                            </span>
                          ) : (
                            person.roles.map((r) => (
                              <span
                                key={r}
                                className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-500/15 border border-blue-500/30 text-blue-300"
                              >
                                {r}
                              </span>
                            ))
                          )}
                          {person.email && (
                            <button
                              type="button"
                              onClick={async () => {
                                setAdminNotice(null);
                                const res = await sendAdminInviteAction(tenant, person.id, 'invite');
                                if (!res.success) {
                                  setAdminNotice({ type: 'error', text: res.error || 'Could not create invite.' });
                                  return;
                                }
                                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                  navigator.clipboard.writeText(res.inviteUrl).catch(() => {});
                                }
                                setAdminNotice({
                                  type: 'success',
                                  text: res.emailSent
                                    ? `Invite link emailed to ${res.email} (and copied to clipboard).`
                                    : `Invite link generated for ${res.email} and copied to clipboard.`,
                                });
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-bold bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 transition-colors"
                              title="Send password setup / invite link"
                            >
                              Invite
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingPersonId(null) : startEditingRoles(person))}
                            className="px-3 py-1 rounded-lg text-xs font-bold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
                          >
                            {isEditing ? 'Cancel' : 'Edit Roles'}
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-3 border-t border-white/5 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Full Name</label>
                              <input
                                value={draftPersonName}
                                onChange={(e) => setDraftPersonName(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Email</label>
                              <input
                                type="email"
                                value={draftPersonEmail}
                                onChange={(e) => setDraftPersonEmail(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Phone</label>
                              <input
                                value={draftPersonPhone}
                                onChange={(e) => setDraftPersonPhone(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {ASSIGNABLE_GLOBAL_ROLES.map((roleName) => {
                              const selected = draftRoles.includes(roleName);
                              return (
                                <button
                                  key={roleName}
                                  type="button"
                                  onClick={() => toggleDraftRole(roleName)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                    selected
                                      ? 'bg-blue-600 border-blue-500 text-white'
                                      : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                                  }`}
                                >
                                  {roleName}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              disabled={deletingPersonId === person.id}
                              onClick={() => handleDeletePerson(person)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold transition-colors disabled:opacity-50"
                            >
                              {deletingPersonId === person.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                              Delete Person
                            </button>
                            <button
                              type="button"
                              disabled={savingRolesId === person.id}
                              onClick={() => handleSaveRoles(person.id)}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors disabled:opacity-50"
                            >
                              {savingRolesId === person.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Save size={14} />
                              )}
                              Save Person
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {safeTab === 'billing' && (
          <OrganizationBillingPanel
            tenant={tenant}
            isAdmin={isRealAdmin}
            orgBilling={orgBilling}
          />
        )}
      </div>

      {/* COLLAPSIBLE ROLE SIMULATOR (ADMIN ONLY) */}
      {isRealAdmin && (
        <div className="fixed bottom-5 right-5 z-50">
          {!godModeOpen ? (
            <button
              type="button"
              onClick={() => setGodModeOpen(true)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-full border shadow-xl text-xs font-black uppercase tracking-wider backdrop-blur-md transition-all ${
                isSimulating
                  ? 'bg-red-950/90 border-red-500/60 text-red-200'
                  : 'bg-zinc-950/90 border-white/15 text-zinc-300 hover:text-white hover:border-white/30'
              }`}
            >
              <Shield size={14} className={isSimulating ? 'text-red-400' : 'text-zinc-400'} />
              {isSimulating ? `Simulating: ${effectiveGlobalRole}` : 'Role Simulator'}
              <ChevronUp size={14} />
            </button>
          ) : (
            <div className="bg-zinc-950 border border-red-500/30 shadow-2xl rounded-xl p-4 w-72 backdrop-blur-md">
              <div className="flex items-center gap-2 mb-3 text-red-400 border-b border-white/5 pb-2">
                <Shield size={14} />
                <span className="text-[10px] font-black uppercase tracking-widest">Role Simulator</span>
                <button
                  type="button"
                  onClick={reset}
                  className="ml-auto text-[10px] underline text-zinc-500 hover:text-white"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setGodModeOpen(false)}
                  aria-label="Minimize Role Simulator"
                  className="text-zinc-500 hover:text-white ml-1"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-1">Simulate Global Role</label>
                  <select
                    className="w-full bg-zinc-900 border border-white/10 rounded px-2 py-1 text-xs text-white"
                    value={isSimulating ? effectiveGlobalRole : ''}
                    onChange={(e) => simulate(e.target.value || null, effectiveProdRole)}
                  >
                    <option value="">Real ({initialUser.role})</option>
                    {ASSIGNABLE_GLOBAL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                    <option value="Student">Student</option>
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-bold text-zinc-500 uppercase block mb-1">Simulate Show Role</label>
                  <select
                    className="w-full bg-zinc-900 border border-white/10 rounded px-2 py-1 text-xs text-white"
                    value={effectiveProdRole || ''}
                    onChange={(e) =>
                      simulate(
                        effectiveGlobalRole === initialUser.role ? null : effectiveGlobalRole,
                        e.target.value || null
                      )
                    }
                  >
                    <option value="">Real ({realProductionRole || 'None'})</option>
                    <option value="Director">Director</option>
                    <option value="Music Director">Music Director</option>
                    <option value="Choreographer">Choreographer</option>
                    <option value="Stage Manager">Stage Manager</option>
                    <option value="Producer">Producer</option>
                    <option value="None">None (Standard)</option>
                  </select>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-white/5 flex gap-2 items-center">
                <div
                  className={`h-2 w-2 rounded-full ${
                    checkAccess('view_financials').granted ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                <div className="text-[10px] text-zinc-400">
                  {checkAccess('view_financials').granted ? 'Can See Financials' : 'Cannot See Financials'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <PhotoLightboxModal
        isOpen={isAvatarPreviewOpen}
        onClose={() => setIsAvatarPreviewOpen(false)}
        imageUrl={avatarUrl}
        title={fullName ? `${fullName} — Profile Photo` : "Profile Photo"}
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
    </div>
  );
}

function TabButton({
  id,
  label,
  icon,
  active,
  onClick,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: string;
  onClick: (id: string) => void;
}) {
  const isActive = active === id;
  return (
    <button
      type="button"
      onClick={() => onClick(id)}
      className={`
        group flex items-center gap-3 px-4 py-2.5 rounded-lg text-xs font-bold transition-all w-full text-left relative overflow-hidden
        ${
          isActive
            ? 'text-blue-700 bg-blue-50 dark:text-white dark:bg-zinc-800'
            : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-zinc-500 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-300'
        }
      `}
    >
      {isActive && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600 dark:bg-blue-500 rounded-r-full" />}
      <span className={`${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 group-hover:text-slate-700 dark:text-zinc-500 dark:group-hover:text-zinc-400'}`}>{icon}</span>
      {label}
    </button>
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
  return (
    <div className="group">
      <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-500 tracking-widest mb-2">{label}</label>
      <div
        className={`
          flex items-center gap-3 px-4 py-3 rounded-xl border transition-all
          ${
            disabled
              ? 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-zinc-900/30 dark:border-white/5 dark:text-zinc-600 cursor-not-allowed'
              : 'bg-white border-slate-300 text-slate-900 group-hover:border-slate-400 focus-within:border-blue-600 dark:bg-black/20 dark:border-white/10 dark:text-white dark:group-hover:border-white/20 dark:focus-within:border-blue-500/50 dark:focus-within:bg-black/40'
          }
        `}
      >
        <div className={`${disabled ? 'text-slate-400 dark:text-zinc-700' : 'text-slate-500 dark:text-zinc-500'}`}>{icon}</div>
        <input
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

function PermissionSection({ title, permissions }: { title: string; permissions: PermissionGrant[] }) {
  return (
    <div>
      <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3 border-b border-white/5 pb-2">
        {title}
      </h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {permissions.map((p, i) => (
          <div
            key={i}
            className={`p-4 rounded-xl border flex items-start gap-4 ${
              p.granted ? 'bg-zinc-900/80 border-white/10' : 'bg-transparent border-white/5 opacity-50'
            }`}
          >
            <div className={`mt-0.5 ${p.granted ? 'text-emerald-500' : 'text-zinc-600'}`}>
              {p.granted ? <CheckCircle2 size={18} /> : <Lock size={18} />}
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-center mb-1">
                <h4 className={`text-sm font-bold ${p.granted ? 'text-white' : 'text-zinc-500'}`}>{p.label}</h4>
                {p.granted && (
                  <span className="text-[10px] uppercase font-bold bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded border border-white/5">
                    {p.level}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 leading-snug">{p.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
