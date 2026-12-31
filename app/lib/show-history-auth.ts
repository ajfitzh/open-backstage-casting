import { NextRequest } from "next/server";
import {
  MobileAuthError,
  requireMobileBearer,
  type MobileBearerPayload,
  type MobileScope,
} from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg, findBestPersonByEmail } from "@/app/lib/db/core-repo";
import { memberCanReadShowHistory } from "@/app/lib/show-history";

export const SHOW_HISTORY_SCOPES: MobileScope[] = ["parent", "actor", "staff"];

export interface ShowHistoryMemberDeps {
  getOrganizationBySlug?: typeof getOrganizationBySlugPg;
  findPersonByEmail?: typeof findBestPersonByEmail;
}

export async function requireShowHistoryMember(
  req: NextRequest,
  deps: ShowHistoryMemberDeps = {}
): Promise<{
  bearer: MobileBearerPayload;
  organizationId: number;
  orgName: string;
}> {
  const bearer = await requireMobileBearer(req, SHOW_HISTORY_SCOPES);
  const getOrg = deps.getOrganizationBySlug ?? getOrganizationBySlugPg;
  const findPerson = deps.findPersonByEmail ?? findBestPersonByEmail;
  const org = await getOrg(bearer.tenant);
  if (!org) {
    throw new MobileAuthError("Organization not found.", 404);
  }

  const person = await findPerson(
    org.id,
    bearer.email.trim().toLowerCase()
  );
  const access = memberCanReadShowHistory({
    authenticated: true,
    memberOfTokenOrg: Boolean(person),
  });
  if (!access.ok) {
    throw new MobileAuthError(access.error, access.status);
  }

  return { bearer, organizationId: org.id, orgName: org.name };
}
