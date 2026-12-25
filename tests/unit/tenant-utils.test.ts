import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTenantFromHost,
  formatTenantDisplayName,
  buildTenantUrl,
  isDemoLandingHost,
  isDemoTenantHost,
  resolveAuthTenantFromHost,
  resolveHostRouting,
} from '../../app/lib/tenant-utils.ts';

describe('extractTenantFromHost', () => {
  it('extracts subdomain tenant in development on localhost', () => {
    assert.equal(extractTenantFromHost('e2e.localhost:3001', 'development'), 'e2e');
    assert.equal(extractTenantFromHost('cytfred.localhost:3000', 'development'), 'cytfred');
    assert.equal(extractTenantFromHost('localhost:3001', 'development'), null);
    assert.equal(extractTenantFromHost('www.localhost:3000', 'development'), null);
  });

  it('extracts subdomain tenant in production on open-backstage.org', () => {
    assert.equal(extractTenantFromHost('cytfred.open-backstage.org', 'production'), 'cytfred');
    assert.equal(extractTenantFromHost('cythouston.open-backstage.org', 'production'), 'cythouston');
    assert.equal(extractTenantFromHost('open-backstage.org', 'production'), null);
    assert.equal(extractTenantFromHost('www.open-backstage.org', 'production'), null);
  });

  it('returns null for empty or unrelated hosts', () => {
    assert.equal(extractTenantFromHost('', 'production'), null);
    assert.equal(extractTenantFromHost('example.com', 'production', ''), null);
  });

  it('keeps localhost hosts off deployed production unless Playwright opts in', () => {
    assert.equal(extractTenantFromHost('qa.localhost:3001', 'production', ''), null);
    assert.equal(extractTenantFromHost('localhost:3001', 'production', ''), null);
    assert.equal(extractTenantFromHost('qa.localhost:3001', 'production', '1'), 'qa');
    assert.equal(extractTenantFromHost('localhost:3001', 'production', '1'), null);
    assert.equal(
      extractTenantFromHost('cytfred.open-backstage.org', 'production', '1'),
      'cytfred'
    );
  });

  it('keeps demo landing and nested demo tenants off the production wildcard', () => {
    assert.equal(extractTenantFromHost('demo.open-backstage.org', 'production'), null);
    assert.equal(
      extractTenantFromHost('scn-checkin-ab12.demo.open-backstage.org', 'production'),
      'scn-checkin-ab12'
    );
    assert.equal(extractTenantFromHost('demo.localhost:3001', 'development'), null);
    assert.equal(
      extractTenantFromHost('scn-checkin-ab12.demo.localhost:3001', 'development'),
      'scn-checkin-ab12'
    );
    assert.equal(extractTenantFromHost('demo.localhost:3001', 'production', ''), null);
  });
});

describe('resolveHostRouting', () => {
  it('matches the deployed production host map and rejects localhost', () => {
    assert.deepEqual(resolveHostRouting('open-backstage.org', 'production', ''), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(resolveHostRouting('www.open-backstage.org', 'production', ''), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(resolveHostRouting('cytfred.open-backstage.org', 'production', ''), {
      kind: 'tenant',
      tenant: 'cytfred',
    });
    assert.deepEqual(resolveHostRouting('qa.localhost:3001', 'production', ''), {
      kind: 'unknown',
      tenant: null,
    });
    assert.deepEqual(resolveHostRouting('example.com', 'production', ''), {
      kind: 'unknown',
      tenant: null,
    });
  });

  it('accepts http localhost tenants only for the Playwright production server', () => {
    assert.deepEqual(resolveHostRouting('localhost:3001', 'production', '1'), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(resolveHostRouting('qa.localhost:3001', 'production', '1'), {
      kind: 'tenant',
      tenant: 'qa',
    });
    assert.deepEqual(resolveHostRouting('cytfred.open-backstage.org', 'production', '1'), {
      kind: 'tenant',
      tenant: 'cytfred',
    });
  });

  it('keeps development routing on localhost', () => {
    assert.deepEqual(resolveHostRouting('localhost:3001', 'development', ''), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(resolveHostRouting('e2e.localhost:3001', 'development', ''), {
      kind: 'tenant',
      tenant: 'e2e',
    });
    assert.deepEqual(resolveHostRouting('cytfred.open-backstage.org', 'development', ''), {
      kind: 'unknown',
      tenant: null,
    });
  });

  it('routes the demo landing host and nested scenario tenants', () => {
    assert.deepEqual(resolveHostRouting('demo.open-backstage.org', 'production', ''), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(
      resolveHostRouting('scn-auditions-ab12.demo.open-backstage.org', 'production', ''),
      { kind: 'tenant', tenant: 'scn-auditions-ab12' }
    );
    assert.deepEqual(resolveHostRouting('demo.localhost:3001', 'production', '1'), {
      kind: 'marketing',
      tenant: null,
    });
    assert.deepEqual(
      resolveHostRouting('scn-auditions-ab12.demo.localhost:3001', 'production', '1'),
      { kind: 'tenant', tenant: 'scn-auditions-ab12' }
    );
    assert.equal(isDemoLandingHost('demo.open-backstage.org', 'production'), true);
    assert.equal(isDemoTenantHost('scn-auditions-ab12.demo.open-backstage.org', 'production'), true);
    assert.equal(isDemoTenantHost('qa.open-backstage.org', 'production'), false);
  });
});

describe('resolveAuthTenantFromHost', () => {
  it('preserves the development localhost fallback and production domain parsing', () => {
    assert.equal(resolveAuthTenantFromHost('qa.localhost:3001', 'development', ''), 'qa');
    assert.equal(resolveAuthTenantFromHost('localhost:3001', 'development', ''), 'cytfred');
    assert.equal(
      resolveAuthTenantFromHost('cytfred.open-backstage.org', 'production', ''),
      'cytfred'
    );
    assert.equal(resolveAuthTenantFromHost('open-backstage.org', 'production', ''), null);
    assert.equal(resolveAuthTenantFromHost('www.open-backstage.org', 'production', ''), null);
    assert.equal(resolveAuthTenantFromHost('qa.localhost:3001', 'production', ''), 'qa.localhost');
  });

  it('uses localhost tenant rules for the Playwright production server', () => {
    assert.equal(resolveAuthTenantFromHost('qa.localhost:3001', 'production', '1'), 'qa');
    assert.equal(resolveAuthTenantFromHost('localhost:3001', 'production', '1'), 'cytfred');
    assert.equal(
      resolveAuthTenantFromHost('cytfred.open-backstage.org', 'production', '1'),
      'cytfred'
    );
    assert.equal(resolveAuthTenantFromHost('demo.open-backstage.org', 'production', ''), null);
    assert.equal(
      resolveAuthTenantFromHost('scn-cast-99.demo.open-backstage.org', 'production', ''),
      'scn-cast-99'
    );
  });
});

describe('formatTenantDisplayName', () => {
  it('prefers registry display name when available', () => {
    assert.equal(formatTenantDisplayName('cythouston', 'CYT Houston'), 'CYT Houston');
  });

  it('formats known slugs and arbitrary multi-word slugs cleanly', () => {
    assert.equal(formatTenantDisplayName('cytfred'), 'CYT Fredericksburg');
    assert.equal(formatTenantDisplayName('sandbox'), 'Staged');
    assert.equal(formatTenantDisplayName('e2e'), 'Open Backstage E2E');
    assert.equal(formatTenantDisplayName('west-side-theater'), 'West Side Theater');
  });
});

describe('buildTenantUrl', () => {
  it('builds localhost subdomain URLs preserving dev port', () => {
    assert.equal(buildTenantUrl('cytfred', 'localhost:3001', 'http', '/'), 'http://cytfred.localhost:3001/');
    assert.equal(
      buildTenantUrl('cytfred', 'localhost:3001', 'http', '/audition-form'),
      'http://cytfred.localhost:3001/audition-form'
    );
  });

  it('builds production subdomain URLs from main or www host', () => {
    assert.equal(
      buildTenantUrl('cytfred', 'open-backstage.org', 'https', '/'),
      'https://cytfred.open-backstage.org/'
    );
    assert.equal(
      buildTenantUrl('cythouston', 'www.open-backstage.org', 'https', '/login'),
      'https://cythouston.open-backstage.org/login'
    );
  });

  it('keeps demo scenario tenants on the demo host family', () => {
    assert.equal(
      buildTenantUrl('scn-checkin-ab12', 'demo.open-backstage.org', 'https', '/'),
      'https://scn-checkin-ab12.demo.open-backstage.org/'
    );
    assert.equal(
      buildTenantUrl(
        'scn-checkin-ab12',
        'scn-other-99.demo.open-backstage.org',
        'https',
        '/login'
      ),
      'https://scn-checkin-ab12.demo.open-backstage.org/login'
    );
  });
});
