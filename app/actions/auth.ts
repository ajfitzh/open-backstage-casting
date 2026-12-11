// app/actions/auth.ts
"use server";
import {
  registerUserSchema,
  setAccountPasswordSchema,
  upgradeGuestToUserSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import bcrypt from "bcryptjs";
import {
  commitAuthorizedPasswordChangePg,
  getPasswordAccountPg,
  loadPasswordTokenProofPg,
  registerUserPg,
} from "@/app/lib/db/core-repo";
import { getAuthenticatedUser } from "@/app/lib/auth-guard";
import { validateNewPassword } from "@/app/lib/phase1-helpers";
import { decidePasswordChange, type PasswordChangeIntent } from "@/app/lib/p0-auth";

async function applyPasswordChange(
  tenant: string,
  email: string,
  rawPassword: string,
  rawToken: string | null | undefined,
  intent: PasswordChangeIntent
) {
  const pwCheck = validateNewPassword(rawPassword);
  if (!pwCheck.ok) return { success: false as const, error: pwCheck.error };

  try {
    const [account, token, session] = await Promise.all([
      getPasswordAccountPg(tenant, email),
      rawToken ? loadPasswordTokenProofPg(tenant, rawToken) : Promise.resolve(null),
      getAuthenticatedUser(),
    ]);

    const decision = decidePasswordChange({
      intent,
      accountExists: account.exists,
      hasPassword: account.exists ? account.hasPassword : false,
      roles: account.exists ? account.roles : [],
      targetEmail: email,
      sessionEmail: session?.email ?? null,
      token,
    });
    if (!decision.ok) return { success: false as const, error: decision.error };

    const hashedPassword = await bcrypt.hash(rawPassword.trim(), 10);
    return await commitAuthorizedPasswordChangePg(tenant, email, hashedPassword, {
      allowOverwrite: decision.allowOverwrite,
      upgradeGuest: decision.upgradeGuest,
      rawToken: decision.consumeToken ? rawToken : null,
    });
  } catch (error) {
    console.error("Failed to set password:", error);
    return { success: false as const, error: "Something went wrong." };
  }
}

export async function setAccountPassword(
  tenant: string,
  email: string,
  rawPassword: string,
  rawToken?: string | null
) {
  const parsed = setAccountPasswordSchema.safeParse({ tenant, email, rawPassword, rawToken });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  return applyPasswordChange(tenant, email, rawPassword, rawToken, "set_password");
}

export async function upgradeGuestToUser(
  tenant: string,
  email: string,
  passwordRaw: string,
  rawToken?: string | null
) {
  const parsed = upgradeGuestToUserSchema.safeParse({ tenant, email, passwordRaw, rawToken });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  return applyPasswordChange(tenant, email, passwordRaw, rawToken, "upgrade_guest");
}

export async function registerUser(
  tenant: string,
  data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }
) {
  const parsed = registerUserSchema.safeParse({ tenant, data });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  try {
    const hashedPassword = await bcrypt.hash(data.password, 10);
    return await registerUserPg(tenant, {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      hashedPassword,
    });
  } catch (error) {
    console.error("Registration error:", error);
    return { success: false, error: "An unexpected error occurred." };
  }
}
