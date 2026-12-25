import { isDemoLandingHost } from "@/app/lib/tenant-utils";
import { isDemoModeEnabled } from "@/app/lib/demo-mode";
import { headers } from "next/headers";
import MainDomainLoginPage from "./LoginClient";

export default async function HomeLoginPage() {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host") || "";
  const showDemoEntry = isDemoModeEnabled() && isDemoLandingHost(host);
  return <MainDomainLoginPage showDemoEntry={showDemoEntry} />;
}
