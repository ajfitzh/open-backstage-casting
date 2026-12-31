import type { SignedAgreementRecord } from '@/app/lib/parent-hub-helpers';
import type { OrganizationBillingSummary } from '@/app/lib/db/core-repo';
import type { OrgModules } from '@/app/lib/org-modules';
import type {
  AuditionSlotSummary,
  ShowTeamMemberSummary,
  SimpleOption,
} from '../ShowLaunchPanel';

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
  linkedAppleEmail?: string;
  appleSubjectCaptured?: boolean;
  appleLastUsedAt?: string | null;
}

export interface SettingsShow {
  id: number;
  title?: string;
  location?: string;
  season?: string;
  productionFee?: number | null;
  status?: string;
  image?: string | null;
}

export interface PermissionGrant {
  label: string;
  granted: boolean;
  level?: string;
  desc: string;
}

export interface SettingsProps {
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
  orgEnabledModules?: OrgModules;
  signedAgreements?: SignedAgreementRecord[];
  organizationWaiverText?: string | null;
}
