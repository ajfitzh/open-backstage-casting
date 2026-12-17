// app/actions/phase2-ops.ts
"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import { and, eq, or } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import {
  requireAuthenticatedUser,
  requirePermission,
  requireStaffAccess,
} from "@/app/lib/auth-guard";
import {
  cancelTicketOrderPg,
  createPromoCodePg,
  getOrderForResendPg,
  listPromoCodesPg,
  sellDoorTicketsPg,
  submitFamilyConflictPg,
  togglePromoCodePg,
  updateAssignmentCastTrackPg,
  updateFamilyConflictPg,
  validatePromoCodePg,
  withdrawFamilyConflictPg,
} from "@/app/lib/db/phase2-repo";
import { formatPerformanceCalendarDate } from "@/app/lib/performance-date";
import {
  buildRehearsalReportEmailHtml,
  type PromoDiscountType,
} from "@/app/lib/phase2-helpers";
import {
  createPromoCodeSchema,
  formatZodError,
  listPromoCodesSchema,
  sellDoorTicketsSchema,
  sendRehearsalReportEmailSchema,
  submitFamilyConflictSchema,
  ticketOrderIdActionSchema,
  togglePromoCodeSchema,
  updateAssignmentCastTrackSchema,
  updateFamilyConflictSchema,
  validatePromoCodeSchema,
  withdrawFamilyConflictSchema,
} from "@/app/lib/action-schemas";

export async function sellDoorTicketsAction(
  tenant: string,
  performanceId: number,
  input: {
    buyerName: string;
    buyerEmail?: string;
    quantity: number;
    paymentMethod: "cash" | "comp" | "card_terminal";
  }
) {
  const parsed = sellDoorTicketsSchema.safeParse({ tenant, performanceId, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await sellDoorTicketsPg(parsed.data.tenant, parsed.data.performanceId, parsed.data.input);
  if (!res.success) return res;

  // Optionally email QR tickets if a real buyer email was entered and Resend is configured
  const cleanEmail = (parsed.data.input.buyerEmail || "").trim().toLowerCase();
  if (
    process.env.RESEND_API_KEY &&
    cleanEmail &&
    cleanEmail.includes("@") &&
    !cleanEmail.endsWith(".local")
  ) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: process.env.EMAIL_FROM_ADDRESS || "Box Office <tickets@open-backstage.org>",
        to: cleanEmail,
        subject: `Your Tickets: ${res.performanceLabel} (${res.orgName})`,
        html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e4e4e7;border-radius:12px;">
          <h2 style="margin:0 0 10px;">Your Box Office Tickets</h2>
          <p>Hi ${parsed.data.input.buyerName || "Guest"},</p>
          <p>Here are your ticket code(s) for <strong>${res.performanceLabel}</strong> (${formatPerformanceCalendarDate(res.performanceDate, res.orgTimezone)}):</p>
          <ul style="font-family:monospace;font-size:15px;">
            ${res.tickets.map((t) => `<li>${t.code}</li>`).join("")}
          </ul>
          <p style="font-size:12px;color:#71717a;">Show these codes at the door for scanning.</p>
        </div>`,
      });
    } catch (err) {
      console.error("[DoorSales] Email receipt failed:", err);
    }
  }

  revalidatePath(`/${parsed.data.tenant}/box-office`);
  revalidatePath(`/${parsed.data.tenant}/tickets`);
  revalidatePath(`/${parsed.data.tenant}/reports`);
  return res;
}

export async function cancelTicketOrderAction(tenant: string, orderId: number) {
  const parsed = ticketOrderIdActionSchema.safeParse({ tenant, orderId });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await cancelTicketOrderPg(parsed.data.tenant, parsed.data.orderId);
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/box-office`);
    revalidatePath(`/${parsed.data.tenant}/tickets`);
    revalidatePath(`/${parsed.data.tenant}/reports`);
  }
  return res;
}

export async function resendTicketOrderEmailAction(tenant: string, orderId: number) {
  const parsed = ticketOrderIdActionSchema.safeParse({ tenant, orderId });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!process.env.RESEND_API_KEY) {
    return { success: false as const, error: "RESEND_API_KEY is not configured." };
  }

  const order = await getOrderForResendPg(parsed.data.tenant, parsed.data.orderId);
  if (!order) return { success: false as const, error: "Order not found." };
  if (!order.buyerEmail || order.buyerEmail.endsWith(".local")) {
    return { success: false as const, error: "Order has no deliverable email address." };
  }
  if (order.codes.length === 0) {
    return { success: false as const, error: "No active tickets remaining on this order." };
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({
      from: process.env.EMAIL_FROM_ADDRESS || "Box Office <tickets@open-backstage.org>",
      to: order.buyerEmail,
      subject: `Resent Tickets: ${order.productionTitle} — ${order.performanceLabel}`,
      html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e4e4e7;border-radius:12px;">
        <h2 style="margin:0 0 10px;">Your Tickets for ${order.productionTitle}</h2>
        <p>Hi ${order.buyerName},</p>
        <p>Here are your active ticket code(s) for <strong>${order.performanceLabel}</strong> (${formatPerformanceCalendarDate(order.performanceDate, order.orgTimezone)}):</p>
        <ul style="font-family:monospace;font-size:15px;">
          ${order.codes.map((c) => `<li>${c}</li>`).join("")}
        </ul>
      </div>`,
    });
    return { success: true as const, email: order.buyerEmail };
  } catch (err) {
    console.error("[ResendTickets] Failed:", err);
    return { success: false as const, error: "Failed to send email." };
  }
}

export async function listPromoCodesAction(tenant: string, productionId?: number) {
  const parsed = listPromoCodesSchema.safeParse({ tenant, productionId });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error), promos: [] };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error, promos: [] };
  const promos = await listPromoCodesPg(parsed.data.tenant, parsed.data.productionId);
  return { success: true as const, promos };
}

export async function createPromoCodeAction(
  tenant: string,
  input: {
    productionId?: number | null;
    code: string;
    discountType: PromoDiscountType;
    discountValue: number;
    maxUses?: number | null;
  }
) {
  const parsed = createPromoCodeSchema.safeParse({ tenant, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await createPromoCodePg(parsed.data.tenant, parsed.data.input);
  if (res.success) revalidatePath(`/${parsed.data.tenant}/box-office`);
  return res;
}

export async function togglePromoCodeAction(tenant: string, promoId: number, active: boolean) {
  const parsed = togglePromoCodeSchema.safeParse({ tenant, promoId, active });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await togglePromoCodePg(parsed.data.tenant, parsed.data.promoId, parsed.data.active);
  if (res.success) revalidatePath(`/${parsed.data.tenant}/box-office`);
  return res;
}

export async function validatePromoCodeAction(
  tenant: string,
  rawCode: string,
  unitPriceCents: number,
  quantity: number
) {
  const parsed = validatePromoCodeSchema.safeParse({ tenant, rawCode, unitPriceCents, quantity });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  return await validatePromoCodePg(
    parsed.data.tenant,
    parsed.data.rawCode,
    parsed.data.unitPriceCents,
    parsed.data.quantity
  );
}

export async function updateAssignmentCastTrackAction(
  tenant: string,
  productionId: number,
  assignmentId: number,
  castTrack: string
) {
  const parsed = updateAssignmentCastTrackSchema.safeParse({
    tenant,
    productionId,
    assignmentId,
    castTrack,
  });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await updateAssignmentCastTrackPg(
    parsed.data.tenant,
    parsed.data.assignmentId,
    parsed.data.castTrack
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/casting`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/cast`);
  }
  return res;
}

export async function submitFamilyConflictAction(
  tenant: string,
  productionId: number,
  input: {
    studentExternalId: number;
    eventExternalId?: number | null;
    conflictType: string;
    notes: string;
  }
) {
  const parsed = submitFamilyConflictSchema.safeParse({ tenant, productionId, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireAuthenticatedUser();
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await submitFamilyConflictPg(
    parsed.data.tenant,
    parsed.data.productionId,
    guard.user.email,
    parsed.data.input
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/conflicts`);
  }
  return res;
}

export async function updateFamilyConflictAction(
  tenant: string,
  productionId: number,
  conflictId: number,
  input: {
    conflictType: string;
    notes: string;
  }
) {
  const parsed = updateFamilyConflictSchema.safeParse({ tenant, productionId, conflictId, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireAuthenticatedUser();
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await updateFamilyConflictPg(
    parsed.data.tenant,
    guard.user.email,
    parsed.data.conflictId,
    parsed.data.input
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/conflicts`);
  }
  return res;
}

export async function withdrawFamilyConflictAction(
  tenant: string,
  productionId: number,
  conflictId: number
) {
  const parsed = withdrawFamilyConflictSchema.safeParse({ tenant, productionId, conflictId });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireAuthenticatedUser();
  if (!guard.ok) return { success: false as const, error: guard.error };
  const res = await withdrawFamilyConflictPg(
    parsed.data.tenant,
    guard.user.email,
    parsed.data.conflictId
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/conflicts`);
  }
  return res;
}

export async function sendRehearsalReportEmailAction(
  tenant: string,
  productionId: number,
  input: {
    reportDate: string;
    presentCount: number;
    lateNames: string[];
    absentNames: string[];
    highlights: string;
    techCostumeNotes: string;
  }
) {
  const parsed = sendRehearsalReportEmailSchema.safeParse({ tenant, productionId, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) return { success: false as const, error: "PostgreSQL required." };
  if (!process.env.RESEND_API_KEY) {
    return { success: false as const, error: "RESEND_API_KEY is not configured." };
  }

  const org = await getOrganizationBySlugPg(parsed.data.tenant);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const prod = await resolveOrgRowByPkThenBaserowId(
    db,
    schema.productions,
    org.id,
    parsed.data.productionId
  );
  if (!prod) return { success: false as const, error: "Production not found." };

  // Find creative team + production staff emails
  const teamRows = await db
    .select({ email: schema.people.email })
    .from(schema.showTeam)
    .innerJoin(schema.people, eq(schema.showTeam.personId, schema.people.id))
    .where(
      and(
        eq(schema.showTeam.organizationId, org.id),
        eq(schema.showTeam.productionId, prod.id)
      )
    );

  const recipients = Array.from(
    new Set(
      [
        guard.user.email,
        ...teamRows.map((r) => (r.email || "").trim().toLowerCase()),
      ].filter((e) => e && e.includes("@"))
    )
  );

  const html = buildRehearsalReportEmailHtml({
    orgName: org.name,
    productionTitle: prod.title,
    reportDate: input.reportDate,
    stageManagerName: guard.user.name || guard.user.email,
    presentCount: input.presentCount,
    lateNames: input.lateNames,
    absentNames: input.absentNames,
    highlights: input.highlights,
    techCostumeNotes: input.techCostumeNotes,
  });

  const resend = new Resend(process.env.RESEND_API_KEY);
  await resend.emails.send({
    from: process.env.EMAIL_FROM_ADDRESS || "Stage Management <reports@open-backstage.org>",
    to: recipients,
    subject: `Rehearsal Report: ${prod.title} (${input.reportDate})`,
    html,
  });

  return { success: true as const, recipientCount: recipients.length };
}
