import NextAuth from "next-auth"
import { authConfig } from "@/auth.config"
import { NextResponse } from "next/server"
import { isDemoLandingHost, resolveHostRouting } from "@/app/lib/tenant-utils"
import { demoSigningSecret, isDemoModeEnabled } from "@/app/lib/demo-mode"
import { DEMO_TENANT_COOKIE, verifyDemoTenantCookieValue } from "@/app/lib/demo-tenant-cookie"

const { auth } = NextAuth(authConfig)

function rewriteDemoTenant(
  req: { url: string },
  tenant: string,
  pathname: string,
  search: string,
  isLoggedIn: boolean
) {
  const isOnLoginPage = pathname.startsWith("/login");
  const isPublicTenantRoute =
    pathname.startsWith("/audition-form") ||
    pathname.startsWith("/tickets") ||
    pathname.startsWith("/classes") ||
    pathname.startsWith("/archive") ||
    pathname.startsWith("/playbill") ||
    pathname.startsWith("/lobby") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password");

  if (!isLoggedIn && !isOnLoginPage && !isPublicTenantRoute) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (isLoggedIn && isOnLoginPage) {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.rewrite(new URL(`/${tenant}${pathname}${search}`, req.url));
}

const STATIC_ASSET_RE =
  /\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|woff2?|ttf|txt|xml|json)$/i;

export default auth(async (req) => {
  const { nextUrl } = req
  const isLoggedIn = Boolean(req.auth?.user)
  const pathname = nextUrl.pathname

  // 🟢 1. CRITICAL: API & STATIC BYPASS
  // This ensures your Stripe sandbox and other APIs never get rewritten or 
  // caught in tenant logic.
  if (
    pathname.startsWith("/api") || 
    pathname.startsWith("/_next") || 
    STATIC_ASSET_RE.test(pathname) // Catch static assets like favicon.ico without letting dotted routes bypass auth
  ) {
    return NextResponse.next();
  }

  // ==========================================
  // 2. TOP-LEVEL ROUTES (Sandbox, Legal, Public Demos)
  // ==========================================
  if (
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/terms") ||
    pathname.startsWith("/demo") ||
    pathname.startsWith("/demo-site") ||
    pathname.startsWith("/test-scenarios")
  ) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/sandbox")) {
    if (pathname !== "/sandbox/login") {
      const sandboxAuth = req.cookies.get("sandbox_access")?.value;
      const configuredSandboxPassword = process.env.SANDBOX_PASSWORD;

      if (
        !configuredSandboxPassword ||
        sandboxAuth !== configuredSandboxPassword
      ) {
        return NextResponse.redirect(new URL("/sandbox/login", req.url));
      }
    }
    return NextResponse.next();
  }

  // ==========================================
  // 3. DOMAIN & TENANT EXTRACTION
  // ==========================================
  const hostname = req.headers.get('host') || '';
  const routing = resolveHostRouting(
    hostname,
    process.env.NODE_ENV,
    process.env.PLAYWRIGHT_HTTP_ORIGIN
  );

  // ==========================================
  // 4. PUBLIC MARKETING SITE LOGIC
  // ==========================================
  if (routing.kind === "marketing") {
    if (isDemoModeEnabled() && isDemoLandingHost(hostname)) {
      const demoTenant = await verifyDemoTenantCookieValue(
        req.cookies.get(DEMO_TENANT_COOKIE)?.value,
        demoSigningSecret()
      );
      const wantsDemoHome =
        pathname === "/" ||
        pathname === "" ||
        pathname.startsWith("/demo-site");
      if (demoTenant && !pathname.startsWith("/demo-site") && pathname !== "/") {
        return rewriteDemoTenant(req, demoTenant, pathname, nextUrl.search, isLoggedIn);
      }
      if (demoTenant && pathname === "/") {
        return rewriteDemoTenant(req, demoTenant, pathname, nextUrl.search, isLoggedIn);
      }
      if (wantsDemoHome && (pathname === "/" || pathname === "")) {
        return NextResponse.rewrite(new URL(`/demo-site${nextUrl.search}`, req.url));
      }
    }
    if (
      isDemoModeEnabled() &&
      isDemoLandingHost(hostname) &&
      (pathname === "/" || pathname === "")
    ) {
      return NextResponse.rewrite(new URL(`/demo-site${nextUrl.search}`, req.url));
    }
    if (
      isDemoModeEnabled() &&
      isDemoLandingHost(hostname) &&
      pathname.startsWith("/demo-site")
    ) {
      return NextResponse.next();
    }
    return NextResponse.rewrite(new URL(`/home${pathname}${nextUrl.search}`, req.url));
  }

  // ==========================================
  // 5. TENANT DASHBOARD LOGIC (cytfred.open-backstage.org)
  // ==========================================
  if (routing.kind === "tenant") {
    const tenant = routing.tenant;
    const isOnLoginPage = pathname.startsWith("/login");
    const isPublicTenantRoute =
      pathname.startsWith("/audition-form") ||
      pathname.startsWith("/tickets") ||
      pathname.startsWith("/classes") ||
      pathname.startsWith("/archive") ||
      pathname.startsWith("/playbill") ||
      pathname.startsWith("/lobby") ||
      pathname.startsWith("/signup") ||
      pathname.startsWith("/forgot-password") ||
      pathname.startsWith("/reset-password");

    if (!isLoggedIn && !isOnLoginPage && !isPublicTenantRoute) {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    if (isLoggedIn && isOnLoginPage) {
      return NextResponse.redirect(new URL("/", req.url));
    }

    // Rewrite to the [tenant] dynamic folder
    return NextResponse.rewrite(new URL(`/${tenant}${pathname}${nextUrl.search}`, req.url));
  }

  // ==========================================
  // 6. REJECT UNKNOWN / UNRECOGNIZED HOSTS
  // ==========================================
  return new NextResponse("Not Found", { status: 404 });
})

export const config = {
  // Keeping the matcher clean
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};