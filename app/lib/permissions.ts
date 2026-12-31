export type Permission = 
  | 'view_financials' 
  | 'edit_compliance' 
  | 'view_sensitive_reports' 
  | 'manage_casting'
  | 'view_cast_list'
  | 'view_billing'
  | 'view_auditions'
  | 'manage_committees'
  | 'view_checkin';

// 1. GLOBAL ROLES
const GLOBAL_ROLES: Record<string, Permission[]> = {
  // Aimee & Admins: See Everything
'Executive Director': [
      'view_financials', 'edit_compliance', 'view_sensitive_reports', 
      'manage_casting', 'view_cast_list', 'view_billing', 'view_auditions', 
      'manage_committees', 'view_checkin' // 🟢 2. Assign to Executive Director
  ],
  'Admin': [
      'view_financials', 'edit_compliance', 'view_sensitive_reports', 
      'manage_casting', 'view_cast_list', 'view_billing', 'view_auditions', 
      'manage_committees', 'view_checkin' // 🟢 3. Assign to Admin
  ],

  // Krista: Money & Risk
  'Finance Manager': [
      'view_financials', 'view_billing', 'view_sensitive_reports'
  ],

  // Jenny: Logistics + Casting
  'Production Coordinator': [
      'edit_compliance', 'manage_casting', 'view_cast_list', 'view_sensitive_reports', 'view_auditions', 'manage_committees', 'view_checkin'
  ],
  
  // Elizabeth: Education + Casting Visibility
  'Education Coordinator': [
      'edit_compliance', 'view_cast_list', 'view_sensitive_reports', 'view_auditions'
  ],

  // Generic Staff
  'Staff': [
      'view_cast_list', 'manage_casting', 'edit_compliance', 'view_auditions', 'view_checkin'
  ],
  'Director': [
      'manage_casting', 'view_cast_list', 'view_sensitive_reports', 'view_auditions'
  ],
// 🟢 ADD THIS: Give Contractors a baseline view so the dashboard doesn't look broken
'Contractor': [
    'view_cast_list' 
],
  // 🛡️ THE NEW HYPER-FOCUSED ROLE 🛡️
  'Committee Team': [
      'manage_committees'
  ],
  'Check In Team': [
      'view_checkin'
  ],
  
  // Parents
  'Parent/Guardian': ['view_billing']
};

// 2. PRODUCTION ROLES
const PRODUCTION_ROLES: Record<string, Permission[]> = {
  'Director': [
      'manage_casting', 'view_cast_list', 'view_sensitive_reports', 'view_auditions'
  ],
  'Music Director': [
      'manage_casting', 'view_cast_list', 'view_auditions'
  ],
  'Choreographer': [
      'manage_casting', 'view_cast_list', 'view_auditions'
  ],
  // Stage Manager runs the rehearsal book, so this production role can edit blocking and scripts.
  'Stage Manager': [
      'manage_casting', 'view_cast_list', 'edit_compliance', 'view_auditions', 'manage_committees', 'view_checkin'
  ],
  'Producer': [
      'view_financials', 'view_sensitive_reports', 'view_cast_list', 'edit_compliance', 'view_auditions', 'manage_committees', 'view_checkin'
  ]
};

export const ASSIGNABLE_GLOBAL_ROLES = Object.keys(GLOBAL_ROLES);

export const STAFF_PERMISSIONS: Permission[] = [
  'view_cast_list',
  'view_financials',
  'edit_compliance',
  'manage_casting',
  'manage_committees',
  'view_checkin',
  'view_auditions',
];

function parseRoles(roleInput: string | string[] | null | undefined): string[] {
  if (!roleInput) return [];
  if (Array.isArray(roleInput)) return roleInput.map((r) => r.trim()).filter(Boolean);
  return roleInput.split(',').map((r) => r.trim()).filter(Boolean);
}

export function isAdminRole(globalRole: string | string[] | null | undefined): boolean {
  const roles = parseRoles(globalRole);
  return roles.includes('Admin') || roles.includes('Executive Director');
}

/**
 * Platform operators only. An organization Admin or Executive Director is not a
 * platform admin, even when that role is copied onto a shared session cookie.
 */
export function isPlatformAdminRole(globalRole: string | string[] | null | undefined): boolean {
  return parseRoles(globalRole).includes('SuperAdmin');
}

export function isStaffRole(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null
): boolean {
  const roles = parseRoles(globalRole);
  if (roles.includes('SuperAdmin') || roles.includes('Teacher')) return true;
  return STAFF_PERMISSIONS.some((perm) => hasPermission(globalRole || '', productionRole, perm));
}

export function canViewContactInfo(
  userRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null
): boolean {
  return isStaffRole(userRole, productionRole);
}

const INTERCOM_FULL_ROLES = new Set([
  'Admin',
  'Executive Director',
  'SuperAdmin',
  'Director',
  'Staff',
  'Production Coordinator',
  'Education Coordinator',
  'Finance Manager',
]);

const INTERCOM_CREW_ONLY_ROLES = new Set([
  'Check In Team',
]);

function hasProductionStaffRole(productionRole: string | string[] | null | undefined): boolean {
  const prodRoles = parseRoles(productionRole);
  return prodRoles.some((r) => Boolean(PRODUCTION_ROLES[r]));
}

export function canPageDownstairs(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  if (isOnShowTeam) return true;
  if (hasProductionStaffRole(productionRole)) return true;
  const roles = parseRoles(globalRole);
  return roles.some((r) => INTERCOM_FULL_ROLES.has(r));
}

export function canAccessIntercom(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  if (canPageDownstairs(globalRole, productionRole, isOnShowTeam)) return true;
  const roles = parseRoles(globalRole);
  return roles.some((r) => INTERCOM_CREW_ONLY_ROLES.has(r));
}

export function canAccessIntercomBridge(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return canPageDownstairs(globalRole, productionRole, isOnShowTeam);
}

export function canControlShowWeek(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return canPageDownstairs(globalRole, productionRole, isOnShowTeam);
}

export function canViewRunnerAlerts(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return canAccessIntercom(globalRole, productionRole, isOnShowTeam);
}

const DUTY_DIRECTOR_ROLES = new Set([
  'Admin',
  'Executive Director',
  'SuperAdmin',
  'Director',
  'Staff',
  'Production Coordinator',
]);

/**
 * Ticket scanning matches web box office / FOH (`view_checkin`) and also
 * covers directors, production staff, and show-team members who run the door
 * on iOS without a volunteer shift grant.
 */
export function canScanTickets(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  if (isOnShowTeam) return true;
  if (hasProductionStaffRole(productionRole)) return true;
  if (hasPermission(globalRole || '', productionRole, 'view_checkin')) return true;
  const roles = parseRoles(globalRole);
  return roles.some((role) => DUTY_DIRECTOR_ROLES.has(role));
}

/**
 * Person check-in uses the same web `view_checkin` gate as attendance,
 * rehearsal check-in, and FOH, plus directors / show team for mobile duty.
 */
export function canCheckInPeople(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return canScanTickets(globalRole, productionRole, isOnShowTeam);
}

/** Admins and directors can assign or revoke volunteer duty grants. */
export function canManageShiftGrants(
  globalRole: string | string[] | null | undefined
): boolean {
  if (isAdminRole(globalRole) || isPlatformAdminRole(globalRole)) return true;
  return parseRoles(globalRole).includes('Director');
}

export const LIVE_FEED_CHANNELS = ["stage", "lobby", "exterior"] as const;
export type FeedKey = (typeof LIVE_FEED_CHANNELS)[number];

export interface LiveFeedProductionSettings {
  allowParentStageFeed?: boolean;
  allowCheckInStageFeed?: boolean;
}

export function isValidFeedKey(value: unknown): value is FeedKey {
  return (
    typeof value === "string" &&
    (LIVE_FEED_CHANNELS as readonly string[]).includes(value)
  );
}

export function canPublishLiveFeed(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return canPageDownstairs(globalRole, productionRole, isOnShowTeam);
}

export function getAllowedWatchFeeds(
  globalRole: string | string[] | null | undefined,
  productionSettings?: LiveFeedProductionSettings | null,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): FeedKey[] {
  if (canPublishLiveFeed(globalRole, productionRole, isOnShowTeam)) {
    return ["stage", "lobby", "exterior"];
  }

  const roles = parseRoles(globalRole);
  if (roles.some((r) => INTERCOM_CREW_ONLY_ROLES.has(r))) {
    return productionSettings?.allowCheckInStageFeed
      ? ["stage", "lobby", "exterior"]
      : ["lobby", "exterior"];
  }

  if (
    productionSettings?.allowParentStageFeed &&
    roles.some((r) => r === "Parent/Guardian" || r === "Student")
  ) {
    return ["stage"];
  }

  return [];
}

export function canWatchLiveFeed(
  globalRole: string | string[] | null | undefined,
  feedKey: FeedKey,
  productionSettings?: LiveFeedProductionSettings | null,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return getAllowedWatchFeeds(
    globalRole,
    productionSettings,
    productionRole,
    isOnShowTeam
  ).includes(feedKey);
}

export interface ShowScriptAccessOptions {
  isAuthenticated: boolean;
  globalRole?: string | string[] | null;
  productionRole?: string | string[] | null;
  isOnShowTeam?: boolean;
  isCastForProduction?: boolean;
}

/**
 * RBAC gate for Show Hub Script link & /shows/[slug]/script route.
 * Hidden from unauthenticated visitors; accessible only to authenticated
 * Cast (for that production), Staff, Show Team, and Admin users.
 */
export function canAccessShowScript(opts: ShowScriptAccessOptions): boolean {
  if (!opts.isAuthenticated) return false;
  if (opts.isOnShowTeam) return true;
  if (isAdminRole(opts.globalRole)) return true;
  if (isStaffRole(opts.globalRole, opts.productionRole ?? null)) return true;
  if (opts.isCastForProduction) return true;
  return false;
}

export function hasPermission(
  globalRole: string | string[], 
  productionRole: string | string[] | null, 
  permission: Permission
): boolean {
  
  // 🟢 FIX: Split comma-separated roles so "Committee Team,Admin" becomes ["Committee Team", "Admin"]
  const globalRolesArray = Array.isArray(globalRole) 
    ? globalRole 
    : (globalRole || '').split(',').map(r => r.trim());

  // Check if ANY of the user's global roles have the permission
  for (const role of globalRolesArray) {
    const globalPerms = GLOBAL_ROLES[role] || [];
    if (globalPerms.includes(permission)) return true;
  }

  // 🟢 FIX: Do the same for production roles just in case!
  if (productionRole) {
    const prodRolesArray = Array.isArray(productionRole) 
      ? productionRole 
      : (productionRole || '').split(',').map(r => r.trim());

    for (const role of prodRolesArray) {
      const prodPerms = PRODUCTION_ROLES[role] || [];
      if (prodPerms.includes(permission)) return true;
    }
  }

  return false;
}