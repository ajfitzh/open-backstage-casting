import { NextRequest, NextResponse } from "next/server";
import {
  submitFamilyConflictPg,
  updateFamilyConflictPg,
  withdrawFamilyConflictPg,
} from "@/app/lib/db/phase2-repo";
import {
  MobileAuthError,
  requireMobileBearer,
  type MobileScope,
} from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const FAMILY_SCOPES: MobileScope[] = ["parent", "actor", "staff"];

function mobileErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MobileAuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: NO_STORE_HEADERS }
    );
  }
  console.error(fallback, error);
  return NextResponse.json(
    { error: fallback },
    { status: 500, headers: NO_STORE_HEADERS }
  );
}

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

function readPositiveInt(
  value: unknown,
  field: string
): { ok: true; value: number } | { ok: false; error: string } {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    !Number.isSafeInteger(value) ||
    value <= 0
  ) {
    return { ok: false, error: `${field} must be a positive integer.` };
  }
  return { ok: true, value };
}

function readOptionalPositiveInt(
  value: unknown,
  field: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: null };
  const parsed = readPositiveInt(value, field);
  if (!parsed.ok) return parsed;
  return { ok: true, value: parsed.value };
}

function readConflictType(
  value: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Conflict type is required." };
  }
  const conflictType = value.trim();
  if (!conflictType) {
    return { ok: false, error: "Conflict type is required." };
  }
  if (conflictType.length > 80) {
    return { ok: false, error: "Conflict type is too long." };
  }
  return { ok: true, value: conflictType };
}

function readNotes(
  value: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: "" };
  if (typeof value !== "string") {
    return { ok: false, error: "Notes must be a string." };
  }
  if (value.length > 2000) {
    return { ok: false, error: "Notes are too long." };
  }
  return { ok: true, value };
}

async function readJsonObject(
  req: NextRequest
): Promise<
  { ok: true; value: Record<string, unknown> } | { ok: false; response: NextResponse }
> {
  try {
    const body = (await req.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, response: jsonError("Invalid request payload.", 400) };
    }
    return { ok: true, value: body as Record<string, unknown> };
  } catch {
    return { ok: false, response: jsonError("Invalid JSON body.", 400) };
  }
}

function parseConflictIdParam(
  raw: string | null
): { ok: true; conflictId: number } | { ok: false; error: string } {
  if (!raw || !/^[1-9]\d*$/.test(raw.trim())) {
    return { ok: false, error: "conflictId must be a positive integer." };
  }
  const conflictId = Number(raw.trim());
  if (!Number.isSafeInteger(conflictId) || conflictId <= 0) {
    return { ok: false, error: "conflictId must be a positive integer." };
  }
  return { ok: true, conflictId };
}

export async function POST(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, FAMILY_SCOPES);
    const body = await readJsonObject(req);
    if (!body.ok) return body.response;

    const productionId = readPositiveInt(body.value.productionId, "productionId");
    if (!productionId.ok) return jsonError(productionId.error, 400);

    const studentExternalId = readPositiveInt(
      body.value.studentExternalId,
      "studentExternalId"
    );
    if (!studentExternalId.ok) return jsonError(studentExternalId.error, 400);

    const eventExternalId = readOptionalPositiveInt(
      body.value.eventExternalId,
      "eventExternalId"
    );
    if (!eventExternalId.ok) return jsonError(eventExternalId.error, 400);

    const conflictType = readConflictType(body.value.conflictType);
    if (!conflictType.ok) return jsonError(conflictType.error, 400);

    const notes = readNotes(body.value.notes);
    if (!notes.ok) return jsonError(notes.error, 400);

    const result = await submitFamilyConflictPg(
      principal.tenant,
      productionId.value,
      principal.email,
      {
        studentExternalId: studentExternalId.value,
        eventExternalId: eventExternalId.value,
        conflictType: conflictType.value,
        notes: notes.value,
      }
    );
    if (!result.success) {
      return jsonError(result.error, 400);
    }

    return NextResponse.json(
      { ok: true, conflictId: result.conflict.id },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return mobileErrorResponse(error, "Unable to submit conflict.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, FAMILY_SCOPES);
    const body = await readJsonObject(req);
    if (!body.ok) return body.response;

    const conflictId = readPositiveInt(body.value.conflictId, "conflictId");
    if (!conflictId.ok) return jsonError(conflictId.error, 400);

    const conflictType = readConflictType(body.value.conflictType);
    if (!conflictType.ok) return jsonError(conflictType.error, 400);

    const notes = readNotes(body.value.notes);
    if (!notes.ok) return jsonError(notes.error, 400);

    const result = await updateFamilyConflictPg(
      principal.tenant,
      principal.email,
      conflictId.value,
      {
        conflictType: conflictType.value,
        notes: notes.value,
      }
    );
    if (!result.success) {
      return jsonError(result.error, 400);
    }

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return mobileErrorResponse(error, "Unable to update conflict.");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, FAMILY_SCOPES);
    const parsed = parseConflictIdParam(req.nextUrl.searchParams.get("conflictId"));
    if (!parsed.ok) return jsonError(parsed.error, 400);

    const result = await withdrawFamilyConflictPg(
      principal.tenant,
      principal.email,
      parsed.conflictId
    );
    if (!result.success) {
      return jsonError(result.error, 400);
    }

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return mobileErrorResponse(error, "Unable to withdraw conflict.");
  }
}
