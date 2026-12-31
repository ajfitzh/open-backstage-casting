"use client";

import React, { useMemo, useState } from 'react';
import { Loader2, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { updateUserRoles } from '@/app/actions/admin';
import {
  createPersonAdmin,
  deletePersonAdmin,
  setLinkedAppleEmail,
  updatePersonAdmin,
} from '@/app/actions/admin-crud';
import { sendAdminInviteAction } from '@/app/actions/password-reset';
import { ASSIGNABLE_GLOBAL_ROLES } from '@/app/lib/permissions';
import type { DirectoryPerson } from './types';

interface TeamRolesSectionProps {
  tenant: string;
  peopleList: DirectoryPerson[];
  onPeopleListChange: React.Dispatch<React.SetStateAction<DirectoryPerson[]>>;
  canManagePeople?: boolean;
}

export function TeamRolesSection({
  tenant,
  peopleList,
  onPeopleListChange,
  canManagePeople = true,
}: TeamRolesSectionProps) {
  const [peopleSearch, setPeopleSearch] = useState('');
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [draftRoles, setDraftRoles] = useState<string[]>([]);
  const [draftPersonName, setDraftPersonName] = useState('');
  const [draftPersonEmail, setDraftPersonEmail] = useState('');
  const [draftPersonPhone, setDraftPersonPhone] = useState('');
  const [draftLinkedAppleEmail, setDraftLinkedAppleEmail] = useState('');
  const [savingRolesId, setSavingRolesId] = useState<number | null>(null);
  const [deletingPersonId, setDeletingPersonId] = useState<number | null>(null);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [newPersonForm, setNewPersonForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    roles: ['Staff'] as string[],
  });
  const [creatingPerson, setCreatingPerson] = useState(false);
  const [adminNotice, setAdminNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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

  const startEditingRoles = (person: DirectoryPerson) => {
    setEditingPersonId(person.id);
    setDraftRoles(person.roles);
    setDraftPersonName(person.name || '');
    setDraftPersonEmail(person.email || '');
    setDraftPersonPhone(person.phone || '');
    setDraftLinkedAppleEmail(person.linkedAppleEmail || '');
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

    const appleRes = await setLinkedAppleEmail(
      tenant,
      personId,
      draftLinkedAppleEmail.trim() || null
    );
    if (!appleRes.success) {
      setSavingRolesId(null);
      setAdminNotice({
        type: 'error',
        text: appleRes.error || 'Failed to update linked Apple ID email.',
      });
      return;
    }

    if (!canManagePeople) {
      setSavingRolesId(null);
      onPeopleListChange((prev) =>
        prev.map((p) =>
          p.id === personId
            ? {
                ...p,
                linkedAppleEmail: appleRes.linkedAppleEmail || '',
                appleSubjectCaptured: Boolean(appleRes.appleSubjectCaptured),
                appleLastUsedAt: appleRes.appleLastUsedAt ?? null,
              }
            : p
        )
      );
      setEditingPersonId(null);
      setAdminNotice({ type: 'success', text: 'Linked Apple ID email saved.' });
      return;
    }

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
      onPeopleListChange((prev) =>
        prev.map((p) =>
          p.id === personId
            ? {
                ...p,
                name: draftPersonName.trim() || p.name,
                email: draftPersonEmail.trim(),
                phone: draftPersonPhone.trim(),
                roles: updatedRoles,
                linkedAppleEmail: appleRes.linkedAppleEmail || '',
                appleSubjectCaptured: Boolean(appleRes.appleSubjectCaptured),
                appleLastUsedAt: appleRes.appleLastUsedAt ?? null,
              }
            : p
        )
      );
      setEditingPersonId(null);
      setAdminNotice({ type: 'success', text: 'Person details and roles saved.' });
    } else {
      setAdminNotice({
        type: 'error',
        text: detailsRes.error || rolesRes.error || 'Failed to update person.',
      });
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
      onPeopleListChange((prev) => [res.person!, ...prev]);
      setNewPersonForm({ fullName: '', email: '', phone: '', roles: ['Staff'] });
      setShowAddPerson(false);
      setAdminNotice({
        type: 'success',
        text: `Added "${res.person.name}" to workspace directory.`,
      });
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
      onPeopleListChange((prev) => prev.filter((p) => p.id !== person.id));
      if (editingPersonId === person.id) setEditingPersonId(null);
      setAdminNotice({ type: 'success', text: `Deleted "${person.name}".` });
    } else {
      setAdminNotice({ type: 'error', text: res.error || 'Could not delete person.' });
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">
            People &amp; Roles
          </h2>
          <p className="text-zinc-500 text-sm">
            Add, edit, remove people in this workspace and manage their global RBAC roles directly.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">
            {peopleList.length} People
          </span>
          {canManagePeople && (
          <button
            type="button"
            onClick={() => setShowAddPerson((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Plus size={14} /> Add Person
          </button>
          )}
        </div>
      </div>

      {canManagePeople && showAddPerson && (
        <form
          onSubmit={handleCreatePerson}
          className="p-5 rounded-2xl bg-black/30 border border-blue-500/30 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-widest text-blue-400">
              Add New Person to Workspace
            </h3>
            <button
              type="button"
              onClick={() => setShowAddPerson(false)}
              className="text-zinc-500 hover:text-white"
            >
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
          <button
            type="button"
            onClick={() => setPeopleSearch('')}
            className="text-zinc-500 hover:text-white"
          >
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
                    <p className="text-sm font-bold text-white">
                      {person.name || 'Unnamed Person'}
                    </p>
                    <p className="text-xs text-zinc-500">{person.email || 'No email on file'}</p>
                    {person.linkedAppleEmail ? (
                      <p className="text-[11px] text-zinc-400">
                        Linked Apple ID: {person.linkedAppleEmail}
                        {person.appleSubjectCaptured ? ' · signed in' : ' · not used yet'}
                      </p>
                    ) : null}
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
                            setAdminNotice({
                              type: 'error',
                              text: res.error || 'Could not create invite.',
                            });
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
                      onClick={() =>
                        isEditing ? setEditingPersonId(null) : startEditingRoles(person)
                      }
                      className="px-3 py-1 rounded-lg text-xs font-bold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
                    >
                      {isEditing ? 'Cancel' : canManagePeople ? 'Edit Roles' : 'Link Apple ID'}
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="pt-3 border-t border-white/5 space-y-3">
                    {canManagePeople && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                          Full Name
                        </label>
                        <input
                          value={draftPersonName}
                          onChange={(e) => setDraftPersonName(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                          Email
                        </label>
                        <input
                          type="email"
                          value={draftPersonEmail}
                          onChange={(e) => setDraftPersonEmail(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                          Phone
                        </label>
                        <input
                          value={draftPersonPhone}
                          onChange={(e) => setDraftPersonPhone(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                    </div>
                    )}
                    <div>
                      <label
                        htmlFor={`linked-apple-email-${person.id}`}
                        className="block text-[10px] font-bold uppercase text-zinc-500 mb-1"
                      >
                        Linked Apple ID email
                      </label>
                      <input
                        id={`linked-apple-email-${person.id}`}
                        type="email"
                        value={draftLinkedAppleEmail}
                        onChange={(e) => setDraftLinkedAppleEmail(e.target.value)}
                        placeholder="name@icloud.com"
                        className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-xs text-white"
                      />
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {person.appleSubjectCaptured
                          ? `Apple ID linked${person.appleLastUsedAt ? ` · last used ${new Date(person.appleLastUsedAt).toLocaleString()}` : ''}.`
                          : person.linkedAppleEmail
                            ? 'Saved. Apple ID has not signed in yet.'
                            : 'Leave blank to keep this person on their primary email and Google login.'}
                      </p>
                    </div>
                    {canManagePeople && (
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
                    )}
                    <div className="flex items-center justify-between pt-1">
                      {canManagePeople ? (
                      <button
                        type="button"
                        disabled={deletingPersonId === person.id}
                        onClick={() => handleDeletePerson(person)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        {deletingPersonId === person.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Trash2 size={12} />
                        )}
                        Delete Person
                      </button>
                      ) : (
                        <span />
                      )}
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
  );
}
