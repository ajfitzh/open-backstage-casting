import type { NextAuthConfig } from "next-auth";
import { isPlaywrightLocalHttpOrigin } from "./app/lib/tenant-utils";

/**
 * Deployed production uses Secure cookies scoped to .open-backstage.org.
 * Playwright CI runs `next start` on http://*.localhost, which cannot store
 * those cookies. PLAYWRIGHT_HTTP_ORIGIN=1 selects the local http policy.
 * Leave it unset on any deployed host.
 */
export function resolveAuthCookiePolicy(
  env: {
    NODE_ENV?: string;
    PLAYWRIGHT_HTTP_ORIGIN?: string;
  } = process.env
): { useSecureCookies: boolean; sharedDomain: string | undefined } {
  const secureProductionCookies =
    env.NODE_ENV === "production" &&
    !isPlaywrightLocalHttpOrigin(env.PLAYWRIGHT_HTTP_ORIGIN);
  return {
    useSecureCookies: secureProductionCookies,
    sharedDomain: secureProductionCookies ? ".open-backstage.org" : undefined,
  };
}

const { useSecureCookies, sharedDomain } = resolveAuthCookiePolicy();
const cookiePrefix = useSecureCookies ? "__Secure-" : "";

// Edge-safe NextAuth config used by middleware.ts (no bcryptjs or Node-only imports)
export const authConfig = {
  providers: [],
  cookies: {
    sessionToken: {
      name: `${cookiePrefix}authjs.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
        domain: sharedDomain,
      },
    },
    // Sign in with Apple posts back cross-site via form_post; SameSite=None is required in production
    pkceCodeVerifier: {
      name: `${cookiePrefix}authjs.pkce.code_verifier`,
      options: {
        httpOnly: true,
        sameSite: useSecureCookies ? "none" : "lax",
        path: "/",
        secure: useSecureCookies,
      },
    },
    state: {
      name: `${cookiePrefix}authjs.state`,
      options: {
        httpOnly: true,
        sameSite: useSecureCookies ? "none" : "lax",
        path: "/",
        secure: useSecureCookies,
      },
    },
  },
  callbacks: {
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      const redirectUrl = new URL(url);
      const redirectHostname = redirectUrl.hostname.toLowerCase();
      if (
        redirectHostname === "localhost" ||
        redirectHostname.endsWith(".localhost") ||
        redirectHostname === "open-backstage.org" ||
        redirectHostname.endsWith(".open-backstage.org")
      ) {
        return url;
      }
      return baseUrl;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = token.role || "Guest";
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    signOut: "/login",
    error: "/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
  trustHost: true,
} satisfies NextAuthConfig;
