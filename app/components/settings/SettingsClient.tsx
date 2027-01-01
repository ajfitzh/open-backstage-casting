"use client";

import React, { useCallback, useState } from 'react';
import {
  BookOpen,
  CreditCard,
  FileText,
  LayoutGrid,
  LogOut,
  Monitor,
  Rocket,
  Shield,
  Ticket,
  User,
  UserCog,
  Users,
} from 'lucide-react';
import { signOut } from 'next-auth/react';
import { getSemanticButtonClass } from '@/app/lib/parent-theme';
import { clearNativeBiometricSession } from '@/app/lib/capacitor-native';
import { canManageShiftGrants, hasPermission, isAdminRole, isStaffRole, type Permission } from '@/app/lib/permissions';
import { DEFAULT_ORG_MODULES } from '@/app/lib/org-modules';
import { useSimulation } from '@/app/context/SimulationContext';
import ShowLaunchPanel from './ShowLaunchPanel';
import OrganizationBillingPanel from './OrganizationBillingPanel';
import type {
  DirectoryPerson,
  FamilyMember,
  SettingsProps,
  SettingsShow,
  UserProfile,
} from './sections/types';
import { ProfileSection } from './sections/ProfileSection';
import { FamilySection } from './sections/FamilySection';
import { AgreementsSection } from './sections/AgreementsSection';
import { WorkspaceShowsSection } from './sections/WorkspaceShowsSection';
import { WorkspaceModulesSection } from './sections/WorkspaceModulesSection';
import { PermissionsSection } from './sections/PermissionsSection';
import { TeamRolesSection } from './sections/TeamRolesSection';
import { RoleSimulatorWidget } from './sections/RoleSimulatorWidget';

export type { FamilyMember, UserProfile, DirectoryPerson };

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
  orgEnabledModules = DEFAULT_ORG_MODULES,
  signedAgreements = [],
  organizationWaiverText = null,
}: SettingsProps) {
  const [activeTab, setActiveTab] = useState('profile');
  const [peopleList, setPeopleList] = useState<DirectoryPerson[]>(directoryPeople);
  const [showList, setShowList] = useState<SettingsShow[]>(shows);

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
  const canLinkAppleIdentities = isStaffRole(effectiveGlobalRole);
  const isRealAdmin = isAdminRole(initialUser.role);

  let safeTab = activeTab;
  if (activeTab === 'billing' && !canSeeBilling) safeTab = 'profile';
  if ((activeTab === 'permissions' || activeTab === 'context') && !canSeeSystem) safeTab = 'profile';
  if ((activeTab === 'launch' || activeTab === 'modules') && !canManageTeam) safeTab = 'profile';
  if (activeTab === 'team' && !canManageTeam && !canLinkAppleIdentities) safeTab = 'profile';

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full max-w-7xl mx-auto w-full relative">
      {/* INNER SIDEBAR NAVIGATION */}
      <nav className="w-full lg:w-64 flex flex-col gap-1 shrink-0">
        <div className="px-4 py-4 mb-2">
          <h1 className="text-xl font-black italic tracking-tighter text-slate-900 dark:text-white">
            SETTINGS
          </h1>
          <p className="text-xs text-slate-600 dark:text-zinc-400 font-medium">
            Manage your backstage identity
          </p>
        </div>

        <div className="space-y-1">
          <p className="px-4 text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-widest mt-4 mb-2">
            Account
          </p>
          <TabButton id="profile" label="My Profile" icon={<User size={18} />} active={safeTab} onClick={setActiveTab} />
          <TabButton id="family" label="Family Members" icon={<Users size={18} />} active={safeTab} onClick={setActiveTab} />
          <TabButton id="agreements" label="Signed Agreements" icon={<FileText size={18} />} active={safeTab} onClick={setActiveTab} />

          {canSeeBilling && (
            <TabButton id="billing" label="Billing & Donations" icon={<CreditCard size={18} />} active={safeTab} onClick={setActiveTab} />
          )}
        </div>

        {canSeeSystem && (
          <div className="space-y-1 animate-in slide-in-from-left-2 fade-in duration-300">
            <p className="px-4 text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-widest mt-6 mb-2">
              System
            </p>
            <TabButton id="context" label="Workspace & Shows" icon={<Monitor size={18} />} active={safeTab} onClick={setActiveTab} />
            <TabButton id="permissions" label="My Clearance" icon={<Shield size={18} />} active={safeTab} onClick={setActiveTab} />
            {canManageTeam && (
              <>
                <TabButton id="modules" label="Workspace Modules" icon={<LayoutGrid size={18} />} active={safeTab} onClick={setActiveTab} />
                <TabButton id="launch" label="Show Launch" icon={<Rocket size={18} />} active={safeTab} onClick={setActiveTab} />
              </>
            )}
            {(canManageTeam || canLinkAppleIdentities) && (
              <TabButton id="team" label="Team & Roles" icon={<UserCog size={18} />} active={safeTab} onClick={setActiveTab} />
            )}
            {(canManageShiftGrants(initialUser.role) || isAdminRole(initialUser.role)) && (
              <a
                href={`/${tenant}/settings/shift-grants`}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all w-full text-left text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                <Ticket size={18} /> Shift Grants
              </a>
            )}
            {isStaffRole(initialUser.role) && (
              <a
                href={`/${tenant}/scripts`}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all w-full text-left text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                <BookOpen size={18} /> Script Library
              </a>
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
              'secondary',
              'flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all w-full text-left'
            )}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </nav>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-h-[600px] bg-white dark:bg-zinc-900/50 border border-slate-200 dark:border-white/5 rounded-3xl p-6 sm:p-8 shadow-sm dark:shadow-none overflow-y-auto custom-scrollbar relative">
        {safeTab === 'profile' && <ProfileSection tenant={tenant} initialUser={initialUser} />}

        {safeTab === 'family' && <FamilySection familyMembers={initialUser.familyMembers} />}

        {safeTab === 'agreements' && (
          <AgreementsSection
            signedAgreements={signedAgreements}
            organizationWaiverText={organizationWaiverText}
          />
        )}

        {safeTab === 'context' && (
          <WorkspaceShowsSection
            tenant={tenant}
            activeId={activeId}
            canManageTeam={canManageTeam}
            showList={showList}
            onShowListChange={setShowList}
          />
        )}

        {safeTab === 'permissions' && (
          <PermissionsSection
            activeShowTitle={activeShow?.title}
            effectiveGlobalRole={effectiveGlobalRole}
            effectiveProdRole={effectiveProdRole}
            realGlobalRole={initialUser.role}
            realProductionRole={realProductionRole}
            checkAccess={checkAccess}
          />
        )}

        {safeTab === 'modules' && canManageTeam && (
          <WorkspaceModulesSection tenant={tenant} initialModules={orgEnabledModules} />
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

        {safeTab === 'team' && (canManageTeam || canLinkAppleIdentities) && (
          <TeamRolesSection
            tenant={tenant}
            peopleList={peopleList}
            onPeopleListChange={setPeopleList}
            canManagePeople={canManageTeam}
          />
        )}

        {safeTab === 'billing' && (
          <OrganizationBillingPanel
            tenant={tenant}
            isAdmin={isRealAdmin}
            orgBilling={orgBilling}
          />
        )}
      </div>

      {isRealAdmin && (
        <RoleSimulatorWidget
          realGlobalRole={initialUser.role}
          realProductionRole={realProductionRole}
          effectiveGlobalRole={effectiveGlobalRole}
          effectiveProdRole={effectiveProdRole}
          isSimulating={isSimulating}
          canViewFinancials={checkAccess('view_financials').granted}
          onSimulate={simulate}
          onReset={reset}
        />
      )}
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
            : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
        }
      `}
    >
      {isActive && (
        <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600 dark:bg-blue-500 rounded-r-full" />
      )}
      <span
        className={`${
          isActive
            ? 'text-blue-600 dark:text-blue-400'
            : 'text-slate-500 group-hover:text-slate-700 dark:text-zinc-500 dark:group-hover:text-zinc-400'
        }`}
      >
        {icon}
      </span>
      {label}
    </button>
  );
}
