import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function toHttpReachabilityUrl(livekitUrl: string): string | null {
  const trimmed = livekitUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("wss://")) {
    return `https://${trimmed.slice("wss://".length)}`;
  }
  if (trimmed.startsWith("ws://")) {
    return `http://${trimmed.slice("ws://".length)}`;
  }
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

export async function GET() {
  const livekitUrl = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!livekitUrl || !apiKey || !apiSecret) {
    return NextResponse.json({ available: false }, { status: 200 });
  }

  const httpUrl = toHttpReachabilityUrl(livekitUrl);
  if (!httpUrl) {
    return NextResponse.json({ available: false }, { status: 200 });
  }

  try {
    await fetch(httpUrl, {
      method: "GET",
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    return NextResponse.json({ available: true }, { status: 200 });
  } catch {
    return NextResponse.json({ available: false }, { status: 200 });
  }
}
