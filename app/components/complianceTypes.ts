export interface AdultVolunteerClearance {
  id: number;
  name: string;
  email: string;
  committee: string;
  isChair: boolean;
  backgroundCheckDate?: string | null;
}

export interface Student {
  id: string | number;
  performerId?: number;
  studentId?: number | string | null;
  name: string;
  role?: string;
  isCast?: boolean;
  showPlot?: {
    micNumber?: string | null;
    personalProps?: string | null;
    quickChanges?: string | null;
  } | null;
  avatar: string | null;
  status?: string;
  signedAgreement: boolean;
  paidFees: boolean;
  headshotSubmitted: boolean;
  measurementsTaken: boolean;

  // Audition Form Data
  castRoles?: string[];
  auditionNumber?: string;
  timeSlot?: string;
  height?: string;
  hairColor?: string;
  preferredRoles?: string;
  vocalRange?: string;
  stageRomance?: boolean;
  willingToAlterAppearance?: boolean;
  conflicts?: string;
  otherTalents?: string;
  adminNotes?: string;
  grades?: {
    vocal?: number;
    acting?: number;
    dance?: number;
    presence?: number;
    actingNotes?: string;
    musicNotes?: string;
    choreoNotes?: string;
    dropInNotes?: string;
  };
}

export interface EditDraftState {
  status: string;
  auditionNumber: string;
  paidFees: boolean;
  productionFeeStatus: string;
  signedAgreement: boolean;
  measurementsTaken: boolean;
  slotId: string;
  vocalRange: string;
  preferredRoles: string;
  otherTalents: string;
  adminNotes: string;
}

export interface EvaluatedVolunteer extends AdultVolunteerClearance {
  clearance: ReturnType<typeof import("@/app/lib/compliance-helpers").classifyBackgroundCheckStatus>;
}

export interface ComplianceDashboardProps {
  tenant?: string;
  productionId?: number;
  students?: Student[];
  productionTitle: string;
  auditionSlots?: { id: number; label: string }[];
  directoryPeople?: { id: number; name: string; email: string }[];
  adultVolunteers?: AdultVolunteerClearance[];
  onDeleteAudition?: (id: string | number) => void;
  onChangeTimeSlot?: (id: string | number, newSlotId: string) => void;
  onAssignMissingNumbers?: () => void;
}
