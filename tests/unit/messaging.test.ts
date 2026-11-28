import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSecureAttachmentKey,
  classifyMessagingPersona,
  evaluateReplyPolicy,
  isMessageVisibleToViewer,
  MAX_SECURE_ATTACHMENT_BYTES,
  validateSecureAttachment,
  validateSignupClaim,
  validateThreadCreationPolicy,
} from "../../app/lib/messaging-helpers.ts";

test("classifyMessagingPersona separates staff, parents, and students accurately", () => {
  assert.equal(classifyMessagingPersona(["Education Coordinator"]), "staff");
  assert.equal(classifyMessagingPersona(["Teacher"]), "staff");
  assert.equal(classifyMessagingPersona(["Admin", "Parent/Guardian"]), "staff");
  assert.equal(classifyMessagingPersona(["Parent/Guardian"]), "parent");
  assert.equal(classifyMessagingPersona([], { hasLinkedChildren: true }), "parent");
  assert.equal(classifyMessagingPersona(["Student"]), "student");
  assert.equal(classifyMessagingPersona([]), "student");
});

test("Procare policy blocks all student-to-student and student-initiated threads", () => {
  const res1 = validateThreadCreationPolicy({
    senderPersona: "student",
    kind: "direct",
    recipientPersonas: ["student"],
  });
  assert.equal(res1.ok, false);

  const res2 = validateThreadCreationPolicy({
    senderPersona: "student",
    kind: "direct",
    recipientPersonas: ["staff"],
  });
  assert.equal(res2.ok, false);
});

test("Procare policy allows parent-to-coordinator direct messages but blocks parent-to-parent and parent-to-student", () => {
  const okRes = validateThreadCreationPolicy({
    senderPersona: "parent",
    kind: "direct",
    recipientPersonas: ["staff"],
  });
  assert.equal(okRes.ok, true);

  const blockedParent = validateThreadCreationPolicy({
    senderPersona: "parent",
    kind: "direct",
    recipientPersonas: ["parent"],
  });
  assert.equal(blockedParent.ok, false);

  const blockedStudent = validateThreadCreationPolicy({
    senderPersona: "parent",
    kind: "direct",
    recipientPersonas: ["student"],
  });
  assert.equal(blockedStudent.ok, false);

  const blockedBroadcast = validateThreadCreationPolicy({
    senderPersona: "parent",
    kind: "class_announcement",
    recipientPersonas: ["staff"],
  });
  assert.equal(blockedBroadcast.ok, false);
});

test("Staff can send announcements and direct messages to parents, but not 1:1 directly to a minor student", () => {
  assert.equal(
    validateThreadCreationPolicy({
      senderPersona: "staff",
      kind: "direct",
      recipientPersonas: ["parent"],
    }).ok,
    true
  );

  assert.equal(
    validateThreadCreationPolicy({
      senderPersona: "staff",
      kind: "class_announcement",
      recipientPersonas: ["parent", "parent"],
    }).ok,
    true
  );

  assert.equal(
    validateThreadCreationPolicy({
      senderPersona: "staff",
      kind: "direct",
      recipientPersonas: ["student"],
    }).ok,
    false
  );
});

test("evaluateReplyPolicy isolates parent replies on broadcasts and blocks student replies", () => {
  const studentReply = evaluateReplyPolicy({
    senderPersona: "student",
    replyPolicy: "open_two_way",
    threadKind: "direct",
  });
  assert.equal(studentReply.ok, false);

  const noReply = evaluateReplyPolicy({
    senderPersona: "parent",
    replyPolicy: "announcement_no_replies",
    threadKind: "class_announcement",
  });
  assert.equal(noReply.ok, false);

  const privateReply = evaluateReplyPolicy({
    senderPersona: "parent",
    replyPolicy: "private_replies_only",
    threadKind: "class_announcement",
  });
  assert.deepEqual(privateReply, { ok: true, isPrivateReply: true });

  const staffReply = evaluateReplyPolicy({
    senderPersona: "staff",
    replyPolicy: "announcement_no_replies",
    threadKind: "class_announcement",
  });
  assert.deepEqual(staffReply, { ok: true, isPrivateReply: false });
});

test("isMessageVisibleToViewer keeps private replies hidden from other parents", () => {
  assert.equal(
    isMessageVisibleToViewer({
      isPrivateReply: true,
      visibleToPersonId: 10,
      senderPersonId: 10,
      viewerPersonId: 10,
      viewerIsStaff: false,
    }),
    true
  );
  assert.equal(
    isMessageVisibleToViewer({
      isPrivateReply: true,
      visibleToPersonId: 10,
      senderPersonId: 10,
      viewerPersonId: 99,
      viewerIsStaff: false,
    }),
    false
  );
  assert.equal(
    isMessageVisibleToViewer({
      isPrivateReply: true,
      visibleToPersonId: 10,
      senderPersonId: 10,
      viewerPersonId: 2,
      viewerIsStaff: true,
    }),
    true
  );
});

test("validateSignupClaim enforces adult role, capacity, duplicates, and deadlines", () => {
  assert.equal(
    validateSignupClaim({
      persona: "student",
      currentClaimsCount: 0,
      capacity: 3,
      alreadyClaimed: false,
      closesAt: null,
    }).ok,
    false
  );
  assert.equal(
    validateSignupClaim({
      persona: "parent",
      currentClaimsCount: 2,
      capacity: 2,
      alreadyClaimed: false,
      closesAt: null,
    }).ok,
    false
  );
  assert.equal(
    validateSignupClaim({
      persona: "parent",
      currentClaimsCount: 1,
      capacity: 3,
      alreadyClaimed: false,
      closesAt: "2020-01-01T00:00:00.000Z",
      now: new Date("2026-01-01T00:00:00.000Z"),
    }).ok,
    false
  );
  assert.equal(
    validateSignupClaim({
      persona: "parent",
      currentClaimsCount: 1,
      capacity: 3,
      alreadyClaimed: false,
      closesAt: "2027-01-01T00:00:00.000Z",
      now: new Date("2026-01-01T00:00:00.000Z"),
    }).ok,
    true
  );
});

test("validateSecureAttachment permits PDFs/docs/images and blocks HTML/SVG/oversized files", () => {
  const pdf = validateSecureAttachment({
    filename: "../../Permission Slip 2026.pdf",
    contentType: "application/pdf",
    sizeBytes: 1024 * 500,
  });
  assert.equal(pdf.ok, true);
  if (pdf.ok) {
    assert.equal(pdf.safeFilename, "Permission-Slip-2026.pdf");
    assert.equal(
      buildSecureAttachmentKey("cytfred", pdf.safeFilename, "abc123"),
      "cytfred/mailbox-private/abc123-Permission-Slip-2026.pdf"
    );
  }

  const svg = validateSecureAttachment({
    filename: "evil.svg",
    contentType: "image/svg+xml",
    sizeBytes: 512,
  });
  assert.equal(svg.ok, false);

  const html = validateSecureAttachment({
    filename: "phish.html",
    contentType: "text/html",
    sizeBytes: 512,
  });
  assert.equal(html.ok, false);

  const huge = validateSecureAttachment({
    filename: "huge.pdf",
    contentType: "application/pdf",
    sizeBytes: MAX_SECURE_ATTACHMENT_BYTES + 1,
  });
  assert.equal(huge.ok, false);
});
