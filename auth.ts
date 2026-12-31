// auth.ts
import NextAuth from "next-auth"
import Apple from "next-auth/providers/apple"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import { headers } from "next/headers"
import bcrypt from "bcryptjs" // 🟢 NEW: Added bcryptjs for secure password comparison
import { authConfig } from "@/auth.config"

// Use the updated standalone functions from our refactored baserow.ts
import { findUserByEmail, createGoogleUser } from "@/app/lib/baserow"
import { resolveAppleUserForTenant } from "@/app/lib/apple-identity"
import { verifyHandoffToken } from "@/app/lib/workspace-handoff"
import { resolveAuthTenantFromHost } from "@/app/lib/tenant-utils"
import {
  createSyntheticDevelopmentAdmin,
  createUnresolvedHandoffIdentity,
  hasConfiguredDatabase,
  isDevelopmentPasswordBypass,
} from "@/app/lib/auth-policy"
import { resolveAppleClientSecret } from "@/app/lib/apple-auth"

// --- TENANT HELPER ---
// Dynamically extracts the tenant so auth knows which database to query
async function getTenantContext() {
  const hostList = await headers();
  const host = hostList.get("x-forwarded-host") || hostList.get("host") || "";
  const fromHost = resolveAuthTenantFromHost(host);
  if (fromHost) return fromHost;
  const { resolveDemoTenantFromCookie } = await import("@/app/lib/demo-tenant");
  return resolveDemoTenantFromCookie({
    host,
    cookieHeader: hostList.get("cookie"),
  });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),

    ...(process.env.APPLE_ID
      ? [
          Apple({
            clientId: process.env.APPLE_ID,
            clientSecret: resolveAppleClientSecret() || "",
          }),
        ]
      : []),

    Credentials({
      name: "Casting Portal",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        handoffToken: { label: "Handoff Token", type: "text" }
      },
      async authorize(credentials) {
        // 🟢 ONE-CLICK WORKSPACE & NATIVE IOS HANDOFF (Signed short-lived token)
        if (typeof credentials?.handoffToken === "string" && credentials.handoffToken) {
          const hostList = await headers();
          const host = hostList.get("x-forwarded-host") || hostList.get("host") || "";
          const { resolveDemoTenantFromHandoffToken } = await import("@/app/lib/demo-tenant");
          // A fresh practice theater replaces the previous demo cookie. The
          // handoff token names the theater this sign-in is for.
          const tenant =
            (await resolveDemoTenantFromHandoffToken(credentials.handoffToken, host)) ||
            (await getTenantContext());
          const expectedScope = tenant || "__main__";

          const payload = verifyHandoffToken(credentials.handoffToken, expectedScope);
          if (!payload) return null;

          if (tenant) {
            const existingUser = await findUserByEmail(tenant, payload.email);
            if (existingUser) return existingUser;
          }

          return createUnresolvedHandoffIdentity(
            payload,
            tenant
          );
        }

        // 🟢 Require both email and password
        if (!credentials?.email || !credentials?.password) return null;

        // Clean up autofill spaces!
        const email = (credentials.email as string).trim();
        const rawPassword = credentials.password as string;
        
        console.log(`\n🔐 --- LOGIN ATTEMPT ---`);
        console.log(`📧 Email: [REDACTED]`);

        // Await the async tenant context
        const tenant = await getTenantContext();
        console.log(`🏢 Tenant Context: "${tenant}"`);

        if (!tenant) {
            console.log("❌ Failed: No tenant context found.");
            return null;
        }

        const developmentBypass =
          isDevelopmentPasswordBypass(
            process.env.NODE_ENV,
            rawPassword
          );

        const databaseConfigured = hasConfiguredDatabase({
          databaseUrl: process.env.DATABASE_URL,
          databaseUrlUnpooled:
            process.env.DATABASE_URL_UNPOOLED,
        });

        // Preserve the documented local/Playwright bypass without requiring a
        // database. It is unreachable in production.
        if (developmentBypass && !databaseConfigured) {
          console.warn(
            "⚠️ DEV MODE: Using synthetic local Admin without a configured database."
          );
          return createSyntheticDevelopmentAdmin(email);
        }

        const user = await findUserByEmail(tenant, email);

        if (developmentBypass) {
          console.warn(
            "⚠️ DEV MODE: Bypassing password verification."
          );
          return (
            user || createSyntheticDevelopmentAdmin(email)
          );
        }

        // --- NORMAL PROD LOGIN ---
        if (user) {
            console.log(`✅ Success! Found user in Baserow.`);
            
            // SECURITY FIX: Actually check the password!
            if (!user.appPassword) {
                console.log(`❌ Failed: User found, but no password set (Guest account).`);
                return null;
            }

            // Compare the typed password against the hash saved in Baserow
            const isValid = await bcrypt.compare(rawPassword, user.appPassword);
            
            if (isValid) {
                console.log(`✅ Success! Valid password match.`);
                return user;
            } else {
                console.log(`❌ Failed: Invalid password.`);
                return null;
            }
        } 
        
        console.log(`❌ Failed: Email not found in Baserow PEOPLE table.`);
        return null;
      }
    })
  ],
  callbacks: {
    ...authConfig.callbacks,

    async signIn({ user, account }) {
      if (account?.provider === "apple") {
        const tenant = await getTenantContext();
        // On the main platform domain (open-backstage.org), allow OAuth sign-in
        // so /workspaces can look up organizations by primary or linked Apple email.
        if (!tenant) return true;

        const resolved = await resolveAppleUserForTenant(
          tenant,
          {
            sub: account.providerAccountId || "",
            email: user.email || "",
            name: user.name || "",
          },
          { autoCreate: true }
        );
        if (!resolved) return false;
        user.id = resolved.id;
        user.email = resolved.email;
        (user as any).role = resolved.role;
        return true;
      }

      if (account?.provider === "google") {
        const tenant = await getTenantContext(); 
        // On the main platform domain (open-backstage.org), allow OAuth sign-in
        // so /workspaces can look up all organizations matching the user's email.
        if (!tenant) return true; 

        const email = user.email || "";
        const baserowUser = await findUserByEmail(tenant, email);

        if (baserowUser) {
          user.id = baserowUser.id;
          (user as any).role = baserowUser.role;
          return true; 
        } else {
          try {
            console.log(`🆕 New ${account.provider} User. Auto-registering to ${tenant}...`);
            await createGoogleUser(tenant, {
              ...user,
              name: user.name || email.split("@")[0] || "Member",
            });
            return true; 
          } catch (error) {
            console.error("❌ Auto-registration failed:", error);
            return false; 
          }
        }
      }
      return true;
    },

    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        if (user.email) token.email = user.email;
        
        if (account?.provider === "apple") {
            const tenant = await getTenantContext(); 
            if (tenant) {
              const resolved = await resolveAppleUserForTenant(tenant, {
                sub: account.providerAccountId || "",
                email: user.email || (typeof token.email === "string" ? token.email : ""),
                name: user.name || "",
              });
              if (resolved) {
                token.id = resolved.id; 
                token.role = resolved.role;
                token.email = resolved.email;
              }
            }
        } else if (account?.provider === "google" && !token.role) {
            const tenant = await getTenantContext(); 
            if (tenant) {
              const baserowUser = await findUserByEmail(tenant, user.email || "");
              if (baserowUser) {
                token.id = baserowUser.id; 
                token.role = baserowUser.role;
              }
            }
        }
      }
      return token;
    },
  },
})