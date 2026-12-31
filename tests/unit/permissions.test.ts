import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hasPermission,
  isAdminRole,
  isStaffRole,
  canAccessIntercom,
  canPageDownstairs,
  canAccessIntercomBridge,
  LIVE_FEED_CHANNELS,
  isValidFeedKey,
  canPublishLiveFeed,
  getAllowedWatchFeeds,
  canWatchLiveFeed,
  canScanTickets,
  canCheckInPeople,
  canManageShiftGrants,
  ASSIGNABLE_GLOBAL_ROLES,
  type Permission,
} from '../../app/lib/permissions.ts';

describe('hasPermission', () => {
  const allPermissions: Permission[] = [
    'view_financials',
    'edit_compliance',
    'view_sensitive_reports',
    'manage_casting',
    'view_cast_list',
    'view_billing',
    'view_auditions',
    'manage_committees',
    'view_checkin',
  ];

  it('grants every permission to Admin and Executive Director', () => {
    for (const perm of allPermissions) {
      assert.equal(hasPermission('Admin', null, perm), true, `Admin should have ${perm}`);
      assert.equal(hasPermission('Executive Director', null, perm), true, `Executive Director should have ${perm}`);
    }
  });

  it('restricts Finance Manager to financial, billing, and sensitive reports', () => {
    assert.equal(hasPermission('Finance Manager', null, 'view_financials'), true);
    assert.equal(hasPermission('Finance Manager', null, 'view_billing'), true);
    assert.equal(hasPermission('Finance Manager', null, 'view_sensitive_reports'), true);
    assert.equal(hasPermission('Finance Manager', null, 'manage_casting'), false);
    assert.equal(hasPermission('Finance Manager', null, 'manage_committees'), false);
  });

  it('restricts Parent/Guardian to billing only', () => {
    assert.equal(hasPermission('Parent/Guardian', null, 'view_billing'), true);
    assert.equal(hasPermission('Parent/Guardian', null, 'view_cast_list'), false);
    assert.equal(hasPermission('Parent/Guardian', null, 'view_auditions'), false);
  });

  it('grants Check In Team check-in access only and hides casting/financials', () => {
    assert.equal(hasPermission('Check In Team', null, 'view_checkin'), true);
    assert.equal(hasPermission('Check In Team', null, 'manage_casting'), false);
    assert.equal(hasPermission('Check In Team', null, 'view_financials'), false);
    assert.equal(hasPermission('Check In Team', null, 'view_cast_list'), false);
    assert.equal(isAdminRole('Check In Team'), false);
  });

  it('grants global Director creative permissions without financials or admin', () => {
    assert.equal(hasPermission('Director', null, 'view_cast_list'), true);
    assert.equal(hasPermission('Director', null, 'view_auditions'), true);
    assert.equal(hasPermission('Director', null, 'manage_casting'), true);
    assert.equal(hasPermission('Director', null, 'view_financials'), false);
    assert.equal(isAdminRole('Director'), false);
  });

  it('supports comma-separated multi-role strings', () => {
    assert.equal(hasPermission('Committee Team, Finance Manager', null, 'manage_committees'), true);
    assert.equal(hasPermission('Committee Team, Finance Manager', null, 'view_financials'), true);
    assert.equal(hasPermission('Committee Team, Finance Manager', null, 'manage_casting'), false);
  });

  it('supports array roles for both global and production roles', () => {
    assert.equal(hasPermission(['Contractor'], ['Director'], 'manage_casting'), true);
    assert.equal(hasPermission(['Contractor'], ['Director'], 'view_financials'), false);
    assert.equal(hasPermission(['Parent/Guardian'], ['Stage Manager', 'Producer'], 'view_financials'), true);
  });

  it('combines global role and production role permissions', () => {
    assert.equal(hasPermission('Contractor', 'Stage Manager', 'edit_compliance'), true);
    assert.equal(hasPermission('Contractor', 'Stage Manager', 'manage_committees'), true);
    assert.equal(hasPermission('Contractor', 'Stage Manager', 'view_financials'), false);
  });

  it('returns false for empty or unknown roles', () => {
    assert.equal(hasPermission('', null, 'view_cast_list'), false);
    assert.equal(hasPermission('Guest', 'Audience', 'view_cast_list'), false);
  });
});

describe('isAdminRole & isStaffRole', () => {
  it('identifies Admin and Executive Director as admins (including multi-role strings)', () => {
    assert.equal(isAdminRole('Admin'), true);
    assert.equal(isAdminRole('Executive Director'), true);
    assert.equal(isAdminRole('Parent/Guardian, Admin'), true);
    assert.equal(isAdminRole('Finance Manager'), false);
    assert.equal(isAdminRole('Parent/Guardian'), false);
    assert.equal(isAdminRole(null), false);
  });

  it('recognizes all staff global and production roles while excluding parents and guests', () => {
    for (const role of [
      'Admin',
      'Executive Director',
      'Finance Manager',
      'Production Coordinator',
      'Education Coordinator',
      'Staff',
      'Contractor',
      'Committee Team',
      'Teacher',
    ]) {
      assert.equal(isStaffRole(role), true, `${role} should be recognized as staff`);
    }

    assert.equal(isStaffRole('Parent/Guardian', 'Director'), true);
    assert.equal(isStaffRole('Parent/Guardian', null), false);
    assert.equal(isStaffRole('Guest', null), false);
    assert.equal(isStaffRole('', null), false);
  });

  it('exposes assignable global roles list including Admin and Parent/Guardian', () => {
    assert.ok(ASSIGNABLE_GLOBAL_ROLES.includes('Admin'));
    assert.ok(ASSIGNABLE_GLOBAL_ROLES.includes('Committee Team'));
    assert.ok(ASSIGNABLE_GLOBAL_ROLES.includes('Parent/Guardian'));
  });
});

describe('Intercom & 70V Bridge permissions', () => {
  it('allows Admin, Director, Staff, and show_team to access crew-comms, page-downstairs, and bridge', () => {
    for (const role of ['Admin', 'Director', 'Staff', 'Executive Director']) {
      assert.equal(canAccessIntercom(role, null), true);
      assert.equal(canPageDownstairs(role, null), true);
      assert.equal(canAccessIntercomBridge(role, null), true);
    }

    assert.equal(canAccessIntercom('Parent/Guardian', 'Music Director'), true);
    assert.equal(canPageDownstairs('Parent/Guardian', 'Music Director'), true);
    assert.equal(canAccessIntercomBridge('Parent/Guardian', null, true), true);
  });

  it('allows Check In Team on crew-comms only and blocks page-downstairs and bridge', () => {
    assert.equal(canAccessIntercom('Check In Team', null), true);
    assert.equal(canPageDownstairs('Check In Team', null), false);
    assert.equal(canAccessIntercomBridge('Check In Team', null), false);
  });

  it('rejects Parent/Guardian, Student, and unauthenticated roles from all intercom channels', () => {
    for (const role of ['Parent/Guardian', 'Student', 'Guest', '']) {
      assert.equal(canAccessIntercom(role, null), false);
      assert.equal(canPageDownstairs(role, null), false);
      assert.equal(canAccessIntercomBridge(role, null), false);
    }
  });
});

describe('Live Video Feed RBAC (Stage, Lobby, Exterior)', () => {
  it('defines stage, lobby, and exterior as valid feed keys', () => {
    assert.deepEqual([...LIVE_FEED_CHANNELS], ['stage', 'lobby', 'exterior']);
    assert.equal(isValidFeedKey('stage'), true);
    assert.equal(isValidFeedKey('lobby'), true);
    assert.equal(isValidFeedKey('exterior'), true);
    assert.equal(isValidFeedKey('backstage'), false);
    assert.equal(isValidFeedKey(''), false);
    assert.equal(isValidFeedKey(null), false);
  });

  it('allows Admin, Director, Staff, and show_team to publish and watch all feeds', () => {
    for (const role of ['Admin', 'Director', 'Staff', 'Executive Director']) {
      assert.equal(canPublishLiveFeed(role), true);
      assert.deepEqual(getAllowedWatchFeeds(role), ['stage', 'lobby', 'exterior']);
      assert.equal(canWatchLiveFeed(role, 'stage'), true);
      assert.equal(canWatchLiveFeed(role, 'lobby'), true);
      assert.equal(canWatchLiveFeed(role, 'exterior'), true);
    }

    assert.equal(canPublishLiveFeed('Parent/Guardian', 'Stage Manager'), true);
    assert.equal(canPublishLiveFeed('Parent/Guardian', null, true), true);
    assert.deepEqual(getAllowedWatchFeeds('Parent/Guardian', null, null, true), [
      'stage',
      'lobby',
      'exterior',
    ]);
  });

  it('restricts Check In Team to watching lobby and exterior by default (and blocks publishing)', () => {
    assert.equal(canPublishLiveFeed('Check In Team'), false);
    assert.deepEqual(getAllowedWatchFeeds('Check In Team'), ['lobby', 'exterior']);
    assert.equal(canWatchLiveFeed('Check In Team', 'lobby'), true);
    assert.equal(canWatchLiveFeed('Check In Team', 'exterior'), true);
    assert.equal(canWatchLiveFeed('Check In Team', 'stage'), false);

    assert.deepEqual(
      getAllowedWatchFeeds('Check In Team', { allowCheckInStageFeed: true }),
      ['stage', 'lobby', 'exterior']
    );
  });

  it('blocks Parent/Guardian and Student by default, allowing stage only when allowParentStageFeed is true', () => {
    for (const role of ['Parent/Guardian', 'Student']) {
      assert.equal(canPublishLiveFeed(role), false);
      assert.deepEqual(getAllowedWatchFeeds(role), []);
      assert.equal(canWatchLiveFeed(role, 'stage'), false);

      assert.deepEqual(getAllowedWatchFeeds(role, { allowParentStageFeed: true }), ['stage']);
      assert.equal(canWatchLiveFeed(role, 'stage', { allowParentStageFeed: true }), true);
      assert.equal(canWatchLiveFeed(role, 'lobby', { allowParentStageFeed: true }), false);
      assert.equal(canWatchLiveFeed(role, 'exterior', { allowParentStageFeed: true }), false);
    }

    assert.deepEqual(getAllowedWatchFeeds('', { allowParentStageFeed: true }), []);
    assert.deepEqual(getAllowedWatchFeeds(null, { allowParentStageFeed: true }), []);
  });
});

describe('Ticket scan, check-in, and shift-grant management', () => {
  it('lets box-office roles, directors, production staff, and show team scan and check people in', () => {
    for (const role of [
      'Admin',
      'Executive Director',
      'Staff',
      'Production Coordinator',
      'Check In Team',
      'Director',
    ]) {
      assert.equal(canScanTickets(role), true, `${role} should scan tickets`);
      assert.equal(canCheckInPeople(role), true, `${role} should check people in`);
    }

    assert.equal(canScanTickets('Parent/Guardian', 'Stage Manager'), true);
    assert.equal(canCheckInPeople('Parent/Guardian', 'Producer'), true);
    assert.equal(canScanTickets('Parent/Guardian', null, true), true);
    assert.equal(canCheckInPeople('Parent/Guardian', null, true), true);
  });

  it('keeps parents, students, and unrelated staff off the door without a grant', () => {
    for (const role of ['Parent/Guardian', 'Student', 'Guest', 'Finance Manager', 'Education Coordinator', '']) {
      assert.equal(canScanTickets(role), false, `${role} should not scan tickets`);
      assert.equal(canCheckInPeople(role), false, `${role} should not check people in`);
    }
  });

  it('lets admins and directors manage shift grants', () => {
    assert.equal(canManageShiftGrants('Admin'), true);
    assert.equal(canManageShiftGrants('Executive Director'), true);
    assert.equal(canManageShiftGrants('SuperAdmin'), true);
    assert.equal(canManageShiftGrants('Director'), true);
    assert.equal(canManageShiftGrants('Staff'), false);
    assert.equal(canManageShiftGrants('Check In Team'), false);
    assert.equal(canManageShiftGrants('Parent/Guardian'), false);
  });
});

