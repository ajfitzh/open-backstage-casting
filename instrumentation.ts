import { sendOpsAlert } from "@/app/lib/ops-alerts";

interface RequestErrorRequest {
  path: string;
  method: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface RequestErrorContext {
  routerKind?: string;
  routePath?: string;
  routeType?: string;
  renderSource?: string;
  revalidateReason?: string;
  renderType?: string;
}

export async function register(): Promise<void> {
  // Next.js instrumentation hook entrypoint.
}

export async function onRequestError(
  err: unknown,
  request: RequestErrorRequest,
  context: RequestErrorContext
): Promise<void> {
  const errorName = err instanceof Error ? err.name : "Error";
  const errorMessage = err instanceof Error ? err.message : String(err);
  const digest =
    typeof err === "object" && err !== null && "digest" in err && typeof (err as { digest?: unknown }).digest === "string"
      ? (err as { digest: string }).digest
      : undefined;

  const routeLabel = context.routePath || request.path || "unknown";

  await sendOpsAlert({
    source: "next-server",
    severity: "error",
    title: `Unhandled 500 on ${request.method || "REQUEST"} ${routeLabel}`,
    message: errorMessage || "Unhandled server request error",
    fingerprint: `next-500:${request.method || "UNKNOWN"}:${routeLabel}:${errorName}`,
    metadata: {
      method: request.method,
      path: request.path,
      routePath: context.routePath,
      routeType: context.routeType,
      routerKind: context.routerKind,
      digest,
    },
  });
}
