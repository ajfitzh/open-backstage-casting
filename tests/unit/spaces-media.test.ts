import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GetObjectAclCommand,
  ListObjectsV2Command,
  PutObjectAclCommand,
  type GetObjectAclCommandOutput,
  type Grant,
  type ListObjectsV2CommandOutput,
  type PutObjectAclCommandOutput,
} from "@aws-sdk/client-s3";
import {
  buildCandidateMediaRefs,
  classifySpacesMediaKey,
  decodeAndValidateMediaKeyPath,
  encodeMediaKeyToUrl,
  evaluateMediaAccess,
  isSafeMediaOrHttpsUrl,
  isSensitiveUploadFolder,
  parseSpacesMediaRef,
  toMediaUrl,
  validateDecodedMediaSegments,
  type SpacesMediaConfig,
} from "../../app/lib/spaces-media.ts";
import {
  classifyMigrationKey,
  hasPublicAclGrant,
  parseMigrationCliArgs,
  runMakeMediaPrivate,
  type SpacesAclMigrationClient,
} from "../../scripts/make-media-private.ts";

const TEST_SPACES_CONFIG: SpacesMediaConfig = {
  bucket: "cyt-fredericksburg",
  endpoint: "nyc3.digitaloceanspaces.com",
};

const ALL_USERS_READ_GRANT: Grant = {
  Grantee: {
    Type: "Group",
    URI: "http://acs.amazonaws.com/groups/global/AllUsers",
  },
  Permission: "READ",
};

const AUTH_USERS_READ_GRANT: Grant = {
  Grantee: {
    Type: "Group",
    URI: "http://acs.amazonaws.com/groups/global/AuthenticatedUsers",
  },
  Permission: "READ",
};

const OWNER_FULL_CONTROL_GRANT: Grant = {
  Grantee: {
    Type: "CanonicalUser",
    ID: "owner-123",
  },
  Permission: "FULL_CONTROL",
};

class MockSpacesAclClient implements SpacesAclMigrationClient {
  readonly listCalls: Array<{ prefix?: string; continuationToken?: string }> = [];
  readonly getAclKeys: string[] = [];
  readonly putAclCalls: Array<{ key: string; acl: string }> = [];
  private readonly pages: Map<string, { keys: string[]; nextToken?: string }>;
  private readonly acls: Map<string, Grant[]>;

  constructor(
    pages: Map<string, { keys: string[]; nextToken?: string }>,
    acls: Map<string, Grant[]>
  ) {
    this.pages = pages;
    this.acls = acls;
  }

  send(command: ListObjectsV2Command): Promise<ListObjectsV2CommandOutput>;
  send(command: GetObjectAclCommand): Promise<GetObjectAclCommandOutput>;
  send(command: PutObjectAclCommand): Promise<PutObjectAclCommandOutput>;
  async send(
    command: ListObjectsV2Command | GetObjectAclCommand | PutObjectAclCommand
  ): Promise<
    ListObjectsV2CommandOutput | GetObjectAclCommandOutput | PutObjectAclCommandOutput
  > {
    if (command instanceof ListObjectsV2Command) {
      const token = command.input.ContinuationToken;
      this.listCalls.push({
        prefix: command.input.Prefix,
        continuationToken: token,
      });
      const pageKey = token || "__first__";
      const page = this.pages.get(pageKey) ?? { keys: [] };
      const prefix = command.input.Prefix || "";
      const filteredKeys = prefix
        ? page.keys.filter((key) => key.startsWith(prefix))
        : page.keys;

      return {
        $metadata: {},
        Contents: filteredKeys.map((Key) => ({ Key })),
        IsTruncated: Boolean(page.nextToken),
        NextContinuationToken: page.nextToken,
      };
    }

    if (command instanceof GetObjectAclCommand) {
      const key = command.input.Key || "";
      this.getAclKeys.push(key);
      return {
        $metadata: {},
        Grants: this.acls.get(key) ?? [OWNER_FULL_CONTROL_GRANT],
      };
    }

    if (command instanceof PutObjectAclCommand) {
      const key = command.input.Key || "";
      const acl = String(command.input.ACL || "");
      this.putAclCalls.push({ key, acl });
      return { $metadata: {} };
    }

    throw new Error("Unsupported S3 mock command");
  }
}

describe("spaces-media URL/key parsing and encoding", () => {
  it("parses /api/media, virtual-hosted, CDN, and path-style Spaces URLs", () => {
    assert.equal(
      parseSpacesMediaRef(
        "/api/media/tenants/cytfred/headshots/171234-Jane%20Doe.jpg",
        TEST_SPACES_CONFIG
      ),
      "tenants/cytfred/headshots/171234-Jane Doe.jpg"
    );

    assert.equal(
      parseSpacesMediaRef(
        "/api/media/tenants/qa/headshots/Headshot%20(Final)%3Av2.jpg?t=123#frag",
        TEST_SPACES_CONFIG
      ),
      "tenants/qa/headshots/Headshot (Final):v2.jpg"
    );

    assert.equal(
      parseSpacesMediaRef(
        "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/tenants/cytfred/auditions/12/video/clip%20(1)%3Aintro.mp4",
        TEST_SPACES_CONFIG
      ),
      "tenants/cytfred/auditions/12/video/clip (1):intro.mp4"
    );

    assert.equal(
      parseSpacesMediaRef(
        "https://cyt-fredericksburg.nyc3.cdn.digitaloceanspaces.com/headshots/alice.jpg",
        TEST_SPACES_CONFIG
      ),
      "headshots/alice.jpg"
    );

    assert.equal(
      parseSpacesMediaRef(
        "https://nyc3.digitaloceanspaces.com/cyt-fredericksburg/1700001234-audition%20take.mp4",
        TEST_SPACES_CONFIG
      ),
      "1700001234-audition take.mp4"
    );
  });

  it("rejects traversal, backslashes, encoded slashes, control chars, other buckets, and non-Spaces refs", () => {
    const rejectedInputs = [
      null,
      undefined,
      "",
      "   ",
      "data:image/png;base64,iVBORw0KGgo=",
      "blob:https://open-backstage.org/123",
      "javascript:alert(1)",
      "https://cdn.example.com/headshots/jane.jpg",
      "https://youtube.com/watch?v=dQw4w9WgXcQ",
      "https://other-bucket.nyc3.digitaloceanspaces.com/tenants/qa/headshots/jane.jpg",
      "https://nyc3.digitaloceanspaces.com/other-bucket/tenants/qa/headshots/jane.jpg",
      "/api/media/",
      "/api/media//tenants/qa/headshots/a.jpg",
      "/api/media/tenants/qa/headshots/a.jpg/",
      "/api/media/tenants/../backups/dump.sql",
      "/api/media/tenants/%2e%2e/backups/dump.sql",
      "/api/media/tenants/./headshots/a.jpg",
      "/api/media/tenants/qa/headshots/foo\\bar.jpg",
      "/api/media/tenants/qa/headshots/foo%5cbar.jpg",
      "/api/media/tenants/qa/headshots/foo%5Cbar.jpg",
      "/api/media/tenants/qa/headshots/foo%2fbar.jpg",
      "/api/media/tenants/qa/headshots/bad\x00file.jpg",
      "/api/media/tenants/qa/headshots/bad%00file.jpg",
      "/api/media/tenants/qa/headshots/bad\nfile.jpg",
      "/api/media/tenants/qa/headshots/%ZZbad.jpg",
      "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/tenants/%2e%2e/scripts/secret.sh",
      "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/scripts/../headshots/secret.jpg",
    ];

    for (const input of rejectedInputs) {
      assert.equal(
        parseSpacesMediaRef(input, TEST_SPACES_CONFIG),
        null,
        `Expected null for ${String(input)}`
      );
    }

    assert.equal(decodeAndValidateMediaKeyPath("tenants/qa//a.jpg"), null);
    assert.equal(validateDecodedMediaSegments(["tenants", "..", "a.jpg"]), null);
    assert.equal(validateDecodedMediaSegments(["tenants", "a/b", "c.jpg"]), null);
    assert.equal(validateDecodedMediaSegments(["tenants", "a\\b", "c.jpg"]), null);
    assert.equal(validateDecodedMediaSegments([]), null);
    assert.equal(
      validateDecodedMediaSegments(["tenants", "qa", "headshots", "Headshot (Final):1.jpg"]),
      "tenants/qa/headshots/Headshot (Final):1.jpg"
    );
  });

  it("maps Spaces URLs via toMediaUrl and passes non-Spaces values through unchanged", () => {
    assert.equal(
      toMediaUrl(
        "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/tenants/cytfred/headshots/Jane (Lead):1.jpg",
        TEST_SPACES_CONFIG
      ),
      "/api/media/tenants/cytfred/headshots/Jane%20(Lead)%3A1.jpg"
    );

    assert.equal(
      toMediaUrl(
        "https://nyc3.digitaloceanspaces.com/cyt-fredericksburg/tenants/cytfred/auditions/5/video/take%201.mp4",
        TEST_SPACES_CONFIG
      ),
      "/api/media/tenants/cytfred/auditions/5/video/take%201.mp4"
    );

    // Idempotent on existing /api/media refs
    assert.equal(
      toMediaUrl("/api/media/tenants/qa/headshots/Jane%20Doe.jpg", TEST_SPACES_CONFIG),
      "/api/media/tenants/qa/headshots/Jane%20Doe.jpg"
    );

    // Passthrough for external, data:, null, undefined, and empty
    assert.equal(
      toMediaUrl("https://cdn.example.org/headshot.jpg", TEST_SPACES_CONFIG),
      "https://cdn.example.org/headshot.jpg"
    );
    assert.equal(
      toMediaUrl("https://www.youtube.com/watch?v=abc", TEST_SPACES_CONFIG),
      "https://www.youtube.com/watch?v=abc"
    );
    assert.equal(
      toMediaUrl("data:image/png;base64,AAA", TEST_SPACES_CONFIG),
      "data:image/png;base64,AAA"
    );
    assert.equal(toMediaUrl(null, TEST_SPACES_CONFIG), null);
    assert.equal(toMediaUrl(undefined, TEST_SPACES_CONFIG), undefined);
    assert.equal(toMediaUrl("", TEST_SPACES_CONFIG), "");

    assert.equal(
      encodeMediaKeyToUrl("tenants/qa/headshots/a b:c.jpg"),
      "/api/media/tenants/qa/headshots/a%20b%3Ac.jpg"
    );

    const refs = buildCandidateMediaRefs(
      "tenants/cytfred/headshots/Jane Doe.jpg",
      TEST_SPACES_CONFIG
    );
    assert.ok(refs.includes("/api/media/tenants/cytfred/headshots/Jane%20Doe.jpg"));
    assert.ok(
      refs.includes(
        "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/tenants/cytfred/headshots/Jane%20Doe.jpg"
      )
    );
    assert.ok(
      refs.includes(
        "https://nyc3.digitaloceanspaces.com/cyt-fredericksburg/tenants/cytfred/headshots/Jane%20Doe.jpg"
      )
    );
  });

  it("identifies sensitive upload folders accurately", () => {
    assert.equal(isSensitiveUploadFolder("headshots"), true);
    assert.equal(isSensitiveUploadFolder("HEADSHOTS"), true);
    assert.equal(isSensitiveUploadFolder("auditions"), true);
    assert.equal(isSensitiveUploadFolder("gallery"), true);
    assert.equal(isSensitiveUploadFolder("uploads"), true);
    assert.equal(isSensitiveUploadFolder("posters"), false);
    assert.equal(isSensitiveUploadFolder("blocking-audio"), false);
  });
});

describe("spaces-media key allowlist and access control matrix", () => {
  it("classifies allowed keys vs denied prefixes", () => {
    assert.deepEqual(classifySpacesMediaKey("tenants/qa/headshots/123-face.jpg"), {
      allowed: true,
      category: "personal",
      folder: "headshots",
      tenant: "qa",
    });

    assert.deepEqual(classifySpacesMediaKey("tenants/qa/auditions/44/video/clip.mp4"), {
      allowed: true,
      category: "personal",
      folder: "auditions",
      tenant: "qa",
    });

    assert.deepEqual(classifySpacesMediaKey("tenants/qa/gallery/stage.jpg"), {
      allowed: true,
      category: "tenant-gallery",
      folder: "gallery",
      tenant: "qa",
    });

    assert.deepEqual(classifySpacesMediaKey("tenants/qa/uploads/costume.jpg"), {
      allowed: true,
      category: "tenant-uploads",
      folder: "uploads",
      tenant: "qa",
    });

    for (const folder of [
      "posters",
      "blocking-audio",
      "syllabi",
      "playbills",
    ] as const) {
      assert.deepEqual(classifySpacesMediaKey(`tenants/qa/${folder}/asset.png`), {
        allowed: true,
        category: "public-asset",
        folder,
        tenant: "qa",
      });
    }

    assert.deepEqual(classifySpacesMediaKey("headshots/legacy.jpg"), {
      allowed: true,
      category: "personal",
      folder: "headshots",
      tenant: null,
    });

    assert.deepEqual(classifySpacesMediaKey("1710000123-audition.mp4"), {
      allowed: true,
      category: "personal",
      folder: "legacy-root",
      tenant: null,
    });

    assert.deepEqual(classifySpacesMediaKey("equipment/mic-pack.jpg"), {
      allowed: true,
      category: "public-asset",
      folder: "equipment",
      tenant: null,
    });

    assert.deepEqual(classifySpacesMediaKey("playbills/2025-show.jpg"), {
      allowed: true,
      category: "public-asset",
      folder: "playbills",
      tenant: null,
    });

    const deniedKeys = [
      "backups/postgres/2026-12-01.sql.gpg",
      "scripts/rotate-keys.sh",
      "tracks/click-track.mp3",
      "tenants/qa/mailbox-private/123-letter.pdf",
      "tenants/qa/uploads/mailbox-private/nested.pdf",
      "tenants/qa/unknown-folder/file.png",
      "tenants/qa/headshots",
      "tenants/Bad Tenant!/headshots/a.jpg",
      "1710000123-nested/file.jpg",
      "random-unlisted-file.png",
      "tenants/../backups/dump.sql",
    ];

    for (const key of deniedKeys) {
      const res = classifySpacesMediaKey(key);
      assert.equal(res.allowed, false, `Expected denial for ${key}`);
    }
  });

  it("enforces anonymous, household, staff, view_auditions, cross-tenant, and playbill/lobby access rules", () => {
    const qaHeadshot = classifySpacesMediaKey("tenants/qa/headshots/jane.jpg");
    const qaAudition = classifySpacesMediaKey("tenants/qa/auditions/9/video/v.mp4");
    const qaPoster = classifySpacesMediaKey("tenants/qa/posters/show.jpg");
    const legacyRoot = classifySpacesMediaKey("171000123-headshot.jpg");
    const deniedBackup = classifySpacesMediaKey("backups/postgres/nightly.sql");

    // Denied prefix -> 404 even for staff
    assert.deepEqual(
      evaluateMediaAccess({
        classification: deniedBackup,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: true,
        viewerOwnsMedia: true,
      }),
      { allowed: false, status: 404, reason: "Key not in media allowlist." }
    );

    // Cross-tenant -> 404 even for authenticated staff
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaHeadshot,
        hostTenant: "other-tenant",
        isPublicPlaybillOrLobbyHeadshot: true,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: true,
        viewerOwnsMedia: true,
      }),
      { allowed: false, status: 404, reason: "Cross-tenant media access denied." }
    );

    // Public asset on matching tenant -> allowed anonymously
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaPoster,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    // Anonymous on non-public headshot -> 401
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaHeadshot,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 401, reason: "Authentication required." }
    );

    // Anonymous on public playbill/lobby headshot or legacy-root -> allowed
    for (const cls of [qaHeadshot, legacyRoot]) {
      assert.deepEqual(
        evaluateMediaAccess({
          classification: cls,
          hostTenant: "qa",
          isPublicPlaybillOrLobbyHeadshot: true,
          viewerAuthenticated: false,
          viewerIsTenantMember: false,
          viewerHasStaffAccess: false,
          viewerHasViewAuditionsPermission: false,
          viewerOwnsMedia: false,
        }),
        { allowed: true }
      );
    }

    // Anonymous on audition video -> 401 even if flag is true (playbill exception never covers auditions)
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaAudition,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: true,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 401, reason: "Authentication required." }
    );

    // Authenticated non-member of host tenant -> 404 (no leak)
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaHeadshot,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: true,
        viewerOwnsMedia: true,
      }),
      { allowed: false, status: 404, reason: "Media not found." }
    );

    // Signed-in regular member who doesn't own the media -> 404 (no existence leak)
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaAudition,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 404, reason: "Media not found." }
    );

    // Signed-in household owner -> allowed for headshots and auditions
    for (const cls of [qaHeadshot, qaAudition]) {
      assert.deepEqual(
        evaluateMediaAccess({
          classification: cls,
          hostTenant: "qa",
          isPublicPlaybillOrLobbyHeadshot: false,
          viewerAuthenticated: true,
          viewerIsTenantMember: true,
          viewerHasStaffAccess: false,
          viewerHasViewAuditionsPermission: false,
          viewerOwnsMedia: true,
        }),
        { allowed: true }
      );
    }

    // Member with view_auditions permission -> allowed
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaAudition,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: true,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    // Staff member -> allowed
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaHeadshot,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    // Worship slides classification & access matrix
    const qaWorshipSlide = classifySpacesMediaKey(
      "tenants/qa/present-slides/171000-sermon.png"
    );
    assert.deepEqual(qaWorshipSlide, {
      allowed: true,
      category: "worship-slides",
      folder: "present-slides",
      tenant: "qa",
    });

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaWorshipSlide,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: true,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 401, reason: "Authentication required." }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaWorshipSlide,
        hostTenant: "other",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
        viewerHasManageCastingPermission: true,
      }),
      { allowed: false, status: 404, reason: "Cross-tenant media access denied." }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaWorshipSlide,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
        viewerHasManageCastingPermission: false,
      }),
      { allowed: false, status: 404, reason: "Media not found." }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaWorshipSlide,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
        viewerHasManageCastingPermission: true,
      }),
      { allowed: true }
    );

    assert.equal(
      isSafeMediaOrHttpsUrl("/api/media/tenants/qa/present-slides/123-slide.png"),
      true
    );
    assert.equal(isSafeMediaOrHttpsUrl("https://cdn.example.org/slide.png"), true);
    assert.equal(isSafeMediaOrHttpsUrl("/api/media/../secret.png"), false);
    assert.equal(isSafeMediaOrHttpsUrl("javascript:alert(1)"), false);
  });

  it("enforces access rules for tenant-gallery and tenant-uploads", () => {
    const qaGallery = classifySpacesMediaKey("tenants/qa/gallery/123-curtain-call.jpg");
    const qaUpload = classifySpacesMediaKey("tenants/qa/uploads/123-costume.jpg");

    // tenant-gallery: anonymous denied unless public show cover
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaGallery,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        isPublicShowCoverImage: false,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 401, reason: "unauthenticated" }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaGallery,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        isPublicShowCoverImage: true,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    // tenant-gallery: signed-in tenant member allowed, cross-tenant denied
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaGallery,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaGallery,
        hostTenant: "other",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: true,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 404, reason: "Cross-tenant media access denied." }
    );

    // tenant-uploads: anonymous denied unless public show cover or playbill headshot
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaUpload,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        isPublicShowCoverImage: false,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 401, reason: "unauthenticated" }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaUpload,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        isPublicShowCoverImage: true,
        viewerAuthenticated: false,
        viewerIsTenantMember: false,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    // tenant-uploads: plain member denied (404); staff, view_cast_list, or owner allowed
    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaUpload,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerHasViewCastListPermission: false,
        viewerOwnsMedia: false,
      }),
      { allowed: false, status: 404, reason: "forbidden" }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaUpload,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerHasViewCastListPermission: true,
        viewerOwnsMedia: false,
      }),
      { allowed: true }
    );

    assert.deepEqual(
      evaluateMediaAccess({
        classification: qaUpload,
        hostTenant: "qa",
        isPublicPlaybillOrLobbyHeadshot: false,
        viewerAuthenticated: true,
        viewerIsTenantMember: true,
        viewerHasStaffAccess: false,
        viewerHasViewAuditionsPermission: false,
        viewerHasViewCastListPermission: false,
        viewerOwnsMedia: true,
      }),
      { allowed: true }
    );
  });
});

describe("make-media-private ACL migration script", () => {
  it("parses CLI arguments safely with dry-run default", () => {
    assert.deepEqual(parseMigrationCliArgs([]), {
      apply: false,
      prefix: "",
      scope: "all",
    });
    assert.deepEqual(parseMigrationCliArgs(["--prefix=/tenants/qa/headshots/"]), {
      apply: false,
      prefix: "tenants/qa/headshots/",
      scope: "all",
    });
    assert.deepEqual(
      parseMigrationCliArgs([
        "--apply",
        "--prefix",
        "headshots/",
        "--scope=personal",
        "--limit=10",
      ]),
      {
        apply: true,
        prefix: "headshots/",
        scope: "personal",
        limit: 10,
      }
    );
    assert.throws(() => parseMigrationCliArgs(["--unknown-flag"]), /Unknown argument/);
    assert.throws(() => parseMigrationCliArgs(["--prefix"]), /Missing value/);
    assert.throws(() => parseMigrationCliArgs(["--scope=invalid"]), /Invalid --scope/);
    assert.throws(() => parseMigrationCliArgs(["--limit=0"]), /Invalid --limit/);
  });

  it("classifies sensitive media targets and protects sensitive/public non-target prefixes", () => {
    assert.deepEqual(classifyMigrationKey("headshots/legacy.jpg"), {
      action: "target",
      category: "legacy-headshots",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/headshots/p1.png"), {
      action: "target",
      category: "tenant-headshots",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/auditions/115/video/take.mp4"), {
      action: "target",
      category: "tenant-auditions",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/present-slides/123-bg.mp4"), {
      action: "target",
      category: "tenant-present-slides",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/uploads/123-costume.jpg"), {
      action: "target",
      category: "tenant-uploads",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/gallery/stage.jpg"), {
      action: "target",
      category: "tenant-gallery",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/gallery/stage.jpg", "personal"), {
      action: "skip",
      category: "non-target:tenants/gallery",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/uploads/123-costume.jpg", "personal"), {
      action: "skip",
      category: "non-target:tenants/uploads",
    });
    assert.deepEqual(classifyMigrationKey("1710001234-Final%20Clip.MOV"), {
      action: "target",
      category: "legacy-root-media",
    });

    assert.deepEqual(classifyMigrationKey("backups/postgres/2026-12.sql.gpg"), {
      action: "skip",
      category: "protected:backups",
    });
    assert.deepEqual(classifyMigrationKey("scripts/seed.ts"), {
      action: "skip",
      category: "protected:scripts",
    });
    assert.deepEqual(classifyMigrationKey("tracks/track01.mp3"), {
      action: "skip",
      category: "protected:tracks",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/mailbox-private/att.pdf"), {
      action: "skip",
      category: "protected:mailbox-private",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/headshots/mailbox-private/x.jpg"), {
      action: "skip",
      category: "protected:mailbox-private",
    });
    assert.deepEqual(classifyMigrationKey("playbills/annie.jpg"), {
      action: "skip",
      category: "protected:playbills",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/playbills/annie.jpg"), {
      action: "skip",
      category: "protected:playbills",
    });
    assert.deepEqual(classifyMigrationKey("equipment/mic.jpg"), {
      action: "skip",
      category: "protected:equipment",
    });
    assert.deepEqual(classifyMigrationKey("tenants/cytfred/posters/poster.jpg"), {
      action: "skip",
      category: "non-target:tenants/posters",
    });
    assert.deepEqual(classifyMigrationKey("1710001234-readme.txt"), {
      action: "skip",
      category: "non-target:other",
    });
  });

  it("detects public AllUsers / AuthenticatedUsers ACL grants accurately", () => {
    assert.equal(hasPublicAclGrant(undefined), false);
    assert.equal(hasPublicAclGrant([OWNER_FULL_CONTROL_GRANT]), false);
    assert.equal(hasPublicAclGrant([OWNER_FULL_CONTROL_GRANT, ALL_USERS_READ_GRANT]), true);
    assert.equal(hasPublicAclGrant([AUTH_USERS_READ_GRANT]), true);
  });

  it("paginates ListObjectsV2 in dry-run mode without modifying any object ACLs", async () => {
    const pages = new Map<string, { keys: string[]; nextToken?: string }>([
      [
        "__first__",
        {
          keys: [
            "backups/postgres/db.sql",
            "scripts/setup.sh",
            "tracks/song.mp3",
            "tenants/qa/mailbox-private/secret.pdf",
            "tenants/qa/playbills/cover.jpg",
            "equipment/spot.jpg",
            "tenants/qa/headshots/already-private.jpg",
            "tenants/qa/headshots/public-kid.jpg",
          ],
          nextToken: "page-2",
        },
      ],
      [
        "page-2",
        {
          keys: [
            "headshots/legacy-public.png",
            "tenants/qa/auditions/42/video/clip.mp4",
            "1712345678-root-video.webm",
            "tenants/qa/gallery/curtain-call.jpg",
            "tenants/qa/uploads/costume.jpg",
            "tenants/qa/present-slides/slide.png",
            "tenants/qa/posters/show-poster.jpg",
          ],
        },
      ],
    ]);

    const acls = new Map<string, Grant[]>([
      ["tenants/qa/headshots/already-private.jpg", [OWNER_FULL_CONTROL_GRANT]],
      [
        "tenants/qa/headshots/public-kid.jpg",
        [OWNER_FULL_CONTROL_GRANT, ALL_USERS_READ_GRANT],
      ],
      ["headshots/legacy-public.png", [ALL_USERS_READ_GRANT]],
      ["tenants/qa/auditions/42/video/clip.mp4", [ALL_USERS_READ_GRANT]],
      ["1712345678-root-video.webm", [ALL_USERS_READ_GRANT]],
      ["tenants/qa/gallery/curtain-call.jpg", [ALL_USERS_READ_GRANT]],
      ["tenants/qa/uploads/costume.jpg", [ALL_USERS_READ_GRANT]],
      ["tenants/qa/present-slides/slide.png", [ALL_USERS_READ_GRANT]],
    ]);

    const mockClient = new MockSpacesAclClient(pages, acls);
    const logs: string[] = [];

    const report = await runMakeMediaPrivate({
      client: mockClient,
      bucket: "cyt-fredericksburg",
      apply: false,
      log: (line) => logs.push(line),
    });

    assert.equal(report.apply, false);
    assert.equal(report.scope, "all");
    assert.equal(report.limitReached, false);
    assert.equal(report.pagesListed, 2);
    assert.equal(report.totalScanned, 15);
    assert.equal(report.targeted, 8);
    assert.equal(report.alreadyPrivate, 1);
    assert.equal(report.needsPrivatizing, 7);
    assert.equal(report.updatedToPrivate, 0);
    assert.equal(report.skippedNonTarget, 7);
    assert.equal(mockClient.putAclCalls.length, 0);

    // GetObjectAcl should ONLY have been called for the 8 targeted keys, never for skipped/protected keys
    assert.deepEqual(mockClient.getAclKeys, [
      "tenants/qa/headshots/already-private.jpg",
      "tenants/qa/headshots/public-kid.jpg",
      "headshots/legacy-public.png",
      "tenants/qa/auditions/42/video/clip.mp4",
      "1712345678-root-video.webm",
      "tenants/qa/gallery/curtain-call.jpg",
      "tenants/qa/uploads/costume.jpg",
      "tenants/qa/present-slides/slide.png",
    ]);

    assert.equal(report.countsByCategory["protected:backups"], 1);
    assert.equal(report.countsByCategory["protected:scripts"], 1);
    assert.equal(report.countsByCategory["protected:tracks"], 1);
    assert.equal(report.countsByCategory["protected:mailbox-private"], 1);
    assert.equal(report.countsByCategory["protected:playbills"], 1);
    assert.equal(report.countsByCategory["protected:equipment"], 1);
    assert.equal(report.countsByCategory["non-target:tenants/posters"], 1);
    assert.equal(report.countsByCategory["tenant-headshots"], 2);
    assert.equal(report.countsByCategory["legacy-headshots"], 1);
    assert.equal(report.countsByCategory["tenant-auditions"], 1);
    assert.equal(report.countsByCategory["tenant-gallery"], 1);
    assert.equal(report.countsByCategory["tenant-uploads"], 1);
    assert.equal(report.countsByCategory["tenant-present-slides"], 1);
    assert.equal(report.countsByCategory["legacy-root-media"], 1);
    assert.ok(logs.some((line) => line.includes("DRY-RUN")));
  });

  it("applies ACL: private only to public targeted keys matching --prefix and honors --limit", async () => {
    const pages = new Map<string, { keys: string[]; nextToken?: string }>([
      [
        "__first__",
        {
          keys: [
            "tenants/qa/headshots/mailbox-private/hidden.jpg",
            "tenants/qa/headshots/already-private.jpg",
            "tenants/qa/headshots/kid-1.jpg",
            "tenants/qa/headshots/kid-2.jpg",
            "tenants/qa/auditions/9/video/take.mp4",
          ],
        },
      ],
    ]);

    const acls = new Map<string, Grant[]>([
      ["tenants/qa/headshots/already-private.jpg", [OWNER_FULL_CONTROL_GRANT]],
      ["tenants/qa/headshots/kid-1.jpg", [OWNER_FULL_CONTROL_GRANT, ALL_USERS_READ_GRANT]],
      ["tenants/qa/headshots/kid-2.jpg", [OWNER_FULL_CONTROL_GRANT, ALL_USERS_READ_GRANT]],
    ]);

    const mockClient = new MockSpacesAclClient(pages, acls);
    const logs: string[] = [];

    const report = await runMakeMediaPrivate({
      client: mockClient,
      bucket: "cyt-fredericksburg",
      apply: true,
      prefix: "tenants/qa/headshots/",
      limit: 1,
      log: (line) => logs.push(line),
    });

    assert.equal(mockClient.listCalls[0]?.prefix, "tenants/qa/headshots/");
    assert.equal(report.limitReached, true);
    assert.equal(report.targeted, 2);
    assert.equal(report.alreadyPrivate, 1);
    assert.equal(report.needsPrivatizing, 1);
    assert.equal(report.updatedToPrivate, 1);
    assert.deepEqual(report.updatedKeys, ["tenants/qa/headshots/kid-1.jpg"]);
    assert.deepEqual(mockClient.putAclCalls, [
      { key: "tenants/qa/headshots/kid-1.jpg", acl: "private" },
    ]);
    assert.ok(logs.some((line) => line.includes("[applied] privatized")));
  });
});
