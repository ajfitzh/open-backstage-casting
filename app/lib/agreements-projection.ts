// app/lib/agreements-projection.ts
// Minimal household-scoped projection for GET /api/v1/agreements (TASK-073).

export interface RawAgreementRow {
  id: number;
  productionId: number | null;
  personId: number | null;
  docType: string | null;
  signedAt: string | null;
  // Unrelated fields dropped from listing metadata:
  signerEmail?: string | null;
  parentSignerName?: string | null;
  initials?: string | null;
  performerBio?: string | null;
  congratsAd?: string | null;
}

export interface AgreementSummary {
  id: number;
  productionId: number | null;
  personId: number | null;
  docType: string;
  status: "signed" | "pending";
  signedAt: string | null;
}

export function projectAgreementRow(row: RawAgreementRow): AgreementSummary {
  const isSigned = typeof row.signedAt === "string" && row.signedAt.trim().length > 0;
  return {
    id: row.id,
    productionId: row.productionId,
    personId: row.personId,
    docType: row.docType?.trim() || "agreement",
    status: isSigned ? "signed" : "pending",
    signedAt: isSigned ? row.signedAt!.trim() : null,
  };
}
