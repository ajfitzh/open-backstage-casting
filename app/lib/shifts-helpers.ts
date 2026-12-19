// app/lib/shifts-helpers.ts
import { NextResponse } from "next/server";
import { MobileAuthError, type MobileScope } from "@/app/lib/mobile-bearer";
import { ShiftError } from "@/app/lib/db/shifts-repo";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export const SHIFT_SCOPES: MobileScope[] = ["parent", "actor", "staff"];

export function shiftErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MobileAuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: NO_STORE_HEADERS }
    );
  }
  if (error instanceof ShiftError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: NO_STORE_HEADERS }
    );
  }
  console.error(fallback, error);
  return NextResponse.json(
    { error: fallback },
    { status: 500, headers: NO_STORE_HEADERS }
  );
}
